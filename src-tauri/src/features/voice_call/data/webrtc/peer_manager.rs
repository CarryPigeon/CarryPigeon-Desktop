use anyhow::Context;
use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;
use tracing::{info, warn};

use crate::features::voice_call::domain::model::{AnswerData, OfferData};

use rtc::media_stream::MediaStreamTrack;
use rtc::peer_connection::configuration::media_engine::{MIME_TYPE_OPUS, MediaEngine};
use rtc::rtp;
use rtc::rtp_transceiver::rtp_sender::{
    RTCRtpCodec, RTCRtpCodecParameters, RTCRtpCodingParameters, RTCRtpEncodingParameters,
    RtpCodecKind,
};
use webrtc::media_stream::track_local::TrackLocal;
use webrtc::media_stream::track_local::static_rtp::TrackLocalStaticRTP;
use webrtc::media_stream::track_remote::{TrackRemote, TrackRemoteEvent};
use webrtc::peer_connection::{
    PeerConnection, PeerConnectionBuilder, PeerConnectionEventHandler, RTCConfigurationBuilder,
    RTCIceCandidateInit, RTCIceConnectionState, RTCIceGatheringState, RTCIceServer,
    RTCPeerConnectionIceEvent, RTCSessionDescription,
};

/// RTP 音频时钟步进：48kHz 下每 20ms 帧 +960 采样（RFC 3550）。
const RTP_TIMESTAMP_STEP: u64 = 960;

/// 本地 UDP 绑定地址：`0.0.0.0:0` 表示在所有本机网卡上取临时端口。
const LOCAL_UDP_ADDR: &str = "0.0.0.0:0";

#[derive(Clone)]
pub struct PeerConnectionHandle {
    pub session_id: String,
    pub connection: Arc<dyn PeerConnection>,
    pub local_track: Arc<TrackLocalStaticRTP>,
    pub ice_state_tx: tokio::sync::watch::Sender<String>,
    /// 远端音频帧接收端：首次 `on_track` 注册回调时被取出并转交回调任务。
    pub audio_rx: Arc<Mutex<Option<tokio::sync::mpsc::Receiver<Vec<u8>>>>>,
    pub seq: Arc<AtomicU64>,
    /// RTP 时间戳时钟：按 48kHz 采样数单调递增（修复墙钟毫秒截断）。
    pub timestamp: Arc<AtomicU64>,
    /// 每连接唯一的随机 SSRC（RFC 3550 禁止 0，且多路场景需可区分源）。
    pub ssrc: u32,
}

/// 生成随机 SSRC；失败时以时间熵兜底，保证非 0。
fn random_ssrc() -> u32 {
    let mut bytes = [0u8; 4];
    if getrandom::fill(&mut bytes).is_err() {
        bytes.copy_from_slice(
            &SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .subsec_nanos()
                .to_be_bytes(),
        );
    }
    let value = u32::from_be_bytes(bytes);
    if value == 0 { 1 } else { value }
}

/// 事件处理器：在连接构建时注入，负责把 webrtc 事件转发到通道。
///
/// rtc 0.21 的 PeerConnection 是 `webrtc` 门面 crate 的 trait，回调必须
/// 在 `PeerConnectionBuilder::build` 之前通过 handler 提供；因此 ICE 候选、
/// ICE 状态、gathering 状态与远端音轨都在这里转成通道消息。
struct VoicePeerHandler {
    ice_state_tx: tokio::sync::watch::Sender<String>,
    gather_tx: tokio::sync::watch::Sender<RTCIceGatheringState>,
    candidate_tx: tokio::sync::mpsc::Sender<String>,
    audio_tx: tokio::sync::mpsc::Sender<Vec<u8>>,
}

#[async_trait::async_trait]
impl PeerConnectionEventHandler for VoicePeerHandler {
    async fn on_ice_candidate(&self, event: RTCPeerConnectionIceEvent) {
        if let Ok(init) = event.candidate.to_json()
            && let Ok(json) = serde_json::to_string(&init)
        {
            let _ = self.candidate_tx.try_send(json);
        }
    }

    async fn on_ice_connection_state_change(&self, state: RTCIceConnectionState) {
        let s = format!("{:?}", state).to_lowercase();
        let _ = self.ice_state_tx.send(s);
    }

    async fn on_ice_gathering_state_change(&self, state: RTCIceGatheringState) {
        let _ = self.gather_tx.send(state);
    }

    async fn on_track(&self, track: Arc<dyn TrackRemote>) {
        let audio_tx = self.audio_tx.clone();
        tokio::spawn(async move {
            while let Some(event) = track.poll().await {
                if let TrackRemoteEvent::OnRtpPacket(pkt) = event {
                    // 应用侧尚未注册回调时丢弃本帧，避免阻塞驱动或无限增长。
                    let _ = audio_tx.try_send(pkt.payload.to_vec());
                }
            }
        });
    }
}

/// 一次连接构建的产物。
struct BuiltConnection {
    pc: Arc<dyn PeerConnection>,
    track: Arc<TrackLocalStaticRTP>,
    ice_state_tx: tokio::sync::watch::Sender<String>,
    gather_rx: tokio::sync::watch::Receiver<RTCIceGatheringState>,
    candidate_rx: tokio::sync::mpsc::Receiver<String>,
    audio_rx: tokio::sync::mpsc::Receiver<Vec<u8>>,
    ssrc: u32,
}

/// 收集初始 ICE 候选。
///
/// 说明：不再使用固定 500ms 截断——以 1.5s 无新候选为空闲判据，
/// 且必须等到 gathering complete 或触及 5s 硬上限才返回，
/// 避免弱网下候选被静默丢弃导致呼叫建立失败。
async fn gather_initial_candidates(
    mut candidate_rx: tokio::sync::mpsc::Receiver<String>,
    gather_rx: tokio::sync::watch::Receiver<RTCIceGatheringState>,
) -> Vec<String> {
    const IDLE_WINDOW: Duration = Duration::from_millis(1500);
    const HARD_DEADLINE: Duration = Duration::from_secs(5);
    let started = Instant::now();

    let mut candidates = Vec::new();
    loop {
        match tokio::time::timeout(IDLE_WINDOW, candidate_rx.recv()).await {
            Ok(Some(candidate)) => {
                candidates.push(candidate);
                continue;
            }
            Ok(None) => break, // 通道关闭
            Err(_) => {}       // 本轮空闲窗口到期，进入状态判定
        }

        if *gather_rx.borrow() == RTCIceGatheringState::Complete {
            // 排空残余候选后结束
            while let Ok(candidate) = candidate_rx.try_recv() {
                candidates.push(candidate);
            }
            break;
        }
        if started.elapsed() >= HARD_DEADLINE {
            warn!(action = "app_voice_call_ice_gathering_deadline_reached");
            break;
        }
    }
    candidates
}

pub struct WebRtcPeerManager {
    connections: Mutex<HashMap<String, PeerConnectionHandle>>,
    stun_server: String,
    turn_server: Option<String>,
}

impl Default for WebRtcPeerManager {
    fn default() -> Self {
        Self::new()
    }
}

impl WebRtcPeerManager {
    pub fn new() -> Self {
        Self {
            connections: Mutex::new(HashMap::new()),
            stun_server: "stun:stun.l.google.com:19302".to_string(),
            turn_server: None,
        }
    }

    /// 构建 MediaEngine（当前仅注册 Opus，与信令层约定保持一致）。
    fn build_media_engine() -> anyhow::Result<MediaEngine> {
        let mut media = MediaEngine::default();
        media
            .register_codec(
                RTCRtpCodecParameters {
                    rtp_codec: Self::opus_codec(),
                    payload_type: 111,
                },
                RtpCodecKind::Audio,
            )
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: register opus codec")?;
        Ok(media)
    }

    fn opus_codec() -> RTCRtpCodec {
        RTCRtpCodec {
            mime_type: MIME_TYPE_OPUS.to_string(),
            clock_rate: 48000,
            channels: 2,
            sdp_fmtp_line: "minptime=20;useinbandfec=1".to_string(),
            rtcp_feedback: vec![],
        }
    }

    fn ice_servers(&self) -> Vec<RTCIceServer> {
        let mut servers = vec![RTCIceServer {
            urls: vec![self.stun_server.clone()],
            ..Default::default()
        }];

        if let Some(ref turn) = self.turn_server {
            servers.push(RTCIceServer {
                urls: vec![turn.clone()],
                ..Default::default()
            });
        }

        servers
    }

    /// 构建本地音频轨道；SSRC 必须与发送 RTP 包时使用的一致。
    fn build_track(ssrc: u32) -> TrackLocalStaticRTP {
        let track = MediaStreamTrack::new(
            "pigeon-audio".to_string(),
            "audio".to_string(),
            "audio".to_string(),
            RtpCodecKind::Audio,
            vec![RTCRtpEncodingParameters {
                rtp_coding_parameters: RTCRtpCodingParameters {
                    rid: String::new(),
                    ssrc: Some(ssrc),
                    rtx: None,
                    fec: None,
                },
                active: true,
                codec: Self::opus_codec(),
                ..Default::default()
            }],
        );
        TrackLocalStaticRTP::new(track)
    }

    /// 构建一条 PeerConnection（含事件通道与本地轨道）。
    async fn build_connection(&self) -> anyhow::Result<BuiltConnection> {
        let media = Self::build_media_engine()?;

        let (ice_state_tx, _) = tokio::sync::watch::channel("new".to_string());
        let (gather_tx, gather_rx) = tokio::sync::watch::channel(RTCIceGatheringState::New);
        let (candidate_tx, candidate_rx) = tokio::sync::mpsc::channel::<String>(128);
        let (audio_tx, audio_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(256);

        let handler = Arc::new(VoicePeerHandler {
            ice_state_tx: ice_state_tx.clone(),
            gather_tx,
            candidate_tx,
            audio_tx,
        });

        let config = RTCConfigurationBuilder::default()
            .with_ice_servers(self.ice_servers())
            .build();

        let pc = PeerConnectionBuilder::new()
            .with_configuration(config)
            .with_media_engine(media)
            .with_handler(handler)
            .with_udp_addrs(vec![LOCAL_UDP_ADDR.to_string()])
            .build()
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED")?;
        let pc: Arc<dyn PeerConnection> = Arc::new(pc);

        let ssrc = random_ssrc();
        let track = Arc::new(Self::build_track(ssrc));
        pc.add_track(track.clone())
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: add track")?;

        Ok(BuiltConnection {
            pc,
            track,
            ice_state_tx,
            gather_rx,
            candidate_rx,
            audio_rx,
            ssrc,
        })
    }

    fn make_handle(
        session_id: &str,
        pc: Arc<dyn PeerConnection>,
        track: Arc<TrackLocalStaticRTP>,
        ice_state_tx: tokio::sync::watch::Sender<String>,
        audio_rx: tokio::sync::mpsc::Receiver<Vec<u8>>,
        ssrc: u32,
    ) -> PeerConnectionHandle {
        PeerConnectionHandle {
            session_id: session_id.to_string(),
            connection: pc,
            local_track: track,
            ice_state_tx,
            audio_rx: Arc::new(Mutex::new(Some(audio_rx))),
            seq: Arc::new(AtomicU64::new(0)),
            timestamp: Arc::new(AtomicU64::new(random_ssrc() as u64)),
            ssrc,
        }
    }

    /// Create a peer connection and generate an SDP offer (caller side)
    pub async fn create_offer(&self, session_id: &str) -> anyhow::Result<OfferData> {
        let BuiltConnection {
            pc,
            track,
            ice_state_tx,
            gather_rx,
            candidate_rx,
            audio_rx,
            ssrc,
        } = self.build_connection().await?;

        // Create SDP offer
        let offer = pc
            .create_offer(None)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: create_offer")?;

        pc.set_local_description(offer.clone())
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_local_description")?;

        // Gather initial ICE candidates（持续到 complete / 空闲超时）
        let candidates = gather_initial_candidates(candidate_rx, gather_rx).await;

        let handle = Self::make_handle(session_id, pc, track, ice_state_tx, audio_rx, ssrc);

        self.connections
            .lock()
            .await
            .insert(session_id.to_string(), handle);

        Ok(OfferData {
            sdp: offer.sdp,
            candidates,
        })
    }

    /// Create a peer connection and generate an SDP answer (callee side)
    pub async fn create_answer(
        &self,
        session_id: &str,
        offer_sdp: &str,
    ) -> anyhow::Result<AnswerData> {
        let BuiltConnection {
            pc,
            track,
            ice_state_tx,
            gather_rx,
            candidate_rx,
            audio_rx,
            ssrc,
        } = self.build_connection().await?;

        // Set remote description
        let offer_desc = RTCSessionDescription::offer(offer_sdp.to_string())
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: invalid offer SDP")?;

        pc.set_remote_description(offer_desc)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_remote_description")?;

        // Create answer
        let answer = pc
            .create_answer(None)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: create_answer")?;

        pc.set_local_description(answer.clone())
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_local_description")?;

        // Gather initial candidates（持续到 complete / 空闲超时）
        let candidates = gather_initial_candidates(candidate_rx, gather_rx).await;

        let handle = Self::make_handle(session_id, pc, track, ice_state_tx, audio_rx, ssrc);

        self.connections
            .lock()
            .await
            .insert(session_id.to_string(), handle);

        Ok(AnswerData {
            sdp: answer.sdp,
            candidates,
        })
    }

    /// Set the remote answer SDP on the caller's peer connection
    pub async fn set_remote_answer(
        &self,
        session_id: &str,
        answer_sdp: &str,
    ) -> anyhow::Result<()> {
        // 先取出句柄并释放 map 锁，避免跨 await 持锁阻塞其他会话操作。
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(session_id)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        let desc = RTCSessionDescription::answer(answer_sdp.to_string())
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: invalid answer SDP")?;

        handle
            .connection
            .set_remote_description(desc)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_remote_description (answer)")?;

        Ok(())
    }

    /// Add ICE candidates received from the remote peer via signaling
    pub async fn add_remote_candidate(
        &self,
        session_id: &str,
        candidate_json: &str,
    ) -> anyhow::Result<()> {
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(session_id)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        let candidate: RTCIceCandidateInit = serde_json::from_str(candidate_json)
            .context("VOICE_CALL_ICE_FAILED: invalid candidate JSON")?;

        handle
            .connection
            .add_ice_candidate(candidate)
            .await
            .context("VOICE_CALL_ICE_FAILED: add_ice_candidate")?;

        Ok(())
    }

    /// 把远端音频帧转交给回调（首次调用时接管连接的音频接收端）。
    async fn attach_audio_callback(
        handle: &PeerConnectionHandle,
        callback: Arc<dyn Fn(Vec<u8>) + Send + Sync>,
    ) {
        let receiver = handle.audio_rx.lock().await.take();
        if let Some(mut rx) = receiver {
            tokio::spawn(async move {
                while let Some(payload) = rx.recv().await {
                    callback(payload);
                }
            });
        }
    }

    /// Register callback for received audio data
    pub async fn on_track(
        &self,
        session_id: &str,
        callback: Arc<dyn Fn(Vec<u8>) + Send + Sync>,
    ) -> anyhow::Result<()> {
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(session_id)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        Self::attach_audio_callback(&handle, callback).await;

        Ok(())
    }

    /// Send encoded Opus audio data through the local track
    pub async fn send_audio(&self, session_id: &str, data: &[u8]) -> anyhow::Result<()> {
        // 取出句柄后立即释放 map 锁，避免跨 await 持锁（会串行阻塞所有会话）。
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(session_id)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        Self::write_audio(&handle, data).await
    }

    /// 把一帧 Opus 数据封装为 RTP 包并写入本地轨道。
    async fn write_audio(handle: &PeerConnectionHandle, data: &[u8]) -> anyhow::Result<()> {
        let seq = handle.seq.fetch_add(1, Ordering::Relaxed);
        // RTP 时钟：按 48kHz 采样数递增；SSRC 为每连接随机值。
        let timestamp = handle
            .timestamp
            .fetch_add(RTP_TIMESTAMP_STEP, Ordering::Relaxed) as u32;
        let pkt = rtp::Packet {
            header: rtp::header::Header {
                version: 2,
                padding: false,
                extension: false,
                marker: false,
                payload_type: 111,
                sequence_number: seq as u16,
                timestamp,
                ssrc: handle.ssrc,
                csrc: vec![],
                extension_profile: 0,
                extensions: vec![],
                extensions_padding: 0,
            },
            payload: bytes::Bytes::from(data.to_vec()),
        };

        handle
            .local_track
            .write_rtp(pkt)
            .await
            .context("VOICE_CALL_AUDIO_ENCODE_FAILED: write_rtp")?;

        Ok(())
    }

    /// Watch ICE connection state changes
    pub async fn ice_state_rx(
        &self,
        session_id: &str,
    ) -> anyhow::Result<tokio::sync::watch::Receiver<String>> {
        let conns = self.connections.lock().await;
        let handle = conns
            .get(session_id)
            .context("VOICE_CALL_SESSION_NOT_FOUND")?;

        Ok(handle.ice_state_tx.subscribe())
    }

    pub async fn has_connection(&self, session_id: &str) -> bool {
        self.connections.lock().await.contains_key(session_id)
    }

    /// Close and clean up
    pub async fn close_peer_connection(&self, session_id: &str) -> anyhow::Result<()> {
        if let Some(handle) = self.connections.lock().await.remove(session_id) {
            handle
                .connection
                .close()
                .await
                .context("VOICE_CALL_PEER_CONNECTION_FAILED: close")?;
            info!(action = "app_voice_call_peer_connection_closed", session_id = %session_id);
        }
        Ok(())
    }

    // ── Conference multi-participant methods ──────────────────────

    fn conn_key(session_id: &str, participant_id: &str) -> String {
        format!("{}:{}", session_id, participant_id)
    }

    pub async fn create_offer_for(
        &self,
        session_id: &str,
        participant_id: &str,
    ) -> anyhow::Result<OfferData> {
        let key = Self::conn_key(session_id, participant_id);
        let BuiltConnection {
            pc,
            track,
            ice_state_tx,
            gather_rx,
            candidate_rx,
            audio_rx,
            ssrc,
        } = self.build_connection().await?;

        let offer = pc
            .create_offer(None)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: create_offer")?;

        pc.set_local_description(offer.clone())
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_local_description")?;

        let candidates = gather_initial_candidates(candidate_rx, gather_rx).await;

        let handle = Self::make_handle(&key, pc, track, ice_state_tx, audio_rx, ssrc);

        self.connections.lock().await.insert(key, handle);

        Ok(OfferData {
            sdp: offer.sdp,
            candidates,
        })
    }

    pub async fn create_answer_for(
        &self,
        session_id: &str,
        participant_id: &str,
        offer_sdp: &str,
    ) -> anyhow::Result<AnswerData> {
        let key = Self::conn_key(session_id, participant_id);
        let BuiltConnection {
            pc,
            track,
            ice_state_tx,
            gather_rx,
            candidate_rx,
            audio_rx,
            ssrc,
        } = self.build_connection().await?;

        let offer_desc = RTCSessionDescription::offer(offer_sdp.to_string())
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: invalid offer SDP")?;

        pc.set_remote_description(offer_desc)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_remote_description")?;

        let answer = pc
            .create_answer(None)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: create_answer")?;

        pc.set_local_description(answer.clone())
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_local_description")?;

        let candidates = gather_initial_candidates(candidate_rx, gather_rx).await;

        let handle = Self::make_handle(&key, pc, track, ice_state_tx, audio_rx, ssrc);

        self.connections.lock().await.insert(key, handle);

        Ok(AnswerData {
            sdp: answer.sdp,
            candidates,
        })
    }

    pub async fn set_remote_answer_for(
        &self,
        session_id: &str,
        participant_id: &str,
        answer_sdp: &str,
    ) -> anyhow::Result<()> {
        let key = Self::conn_key(session_id, participant_id);
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(&key)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        let desc = RTCSessionDescription::answer(answer_sdp.to_string())
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: invalid answer SDP")?;

        handle
            .connection
            .set_remote_description(desc)
            .await
            .context("VOICE_CALL_PEER_CONNECTION_FAILED: set_remote_description (answer)")?;

        Ok(())
    }

    pub async fn add_remote_candidate_for(
        &self,
        session_id: &str,
        participant_id: &str,
        candidate_json: &str,
    ) -> anyhow::Result<()> {
        let key = Self::conn_key(session_id, participant_id);
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(&key)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        let candidate: RTCIceCandidateInit = serde_json::from_str(candidate_json)
            .context("VOICE_CALL_ICE_FAILED: invalid candidate JSON")?;

        handle
            .connection
            .add_ice_candidate(candidate)
            .await
            .context("VOICE_CALL_ICE_FAILED: add_ice_candidate")?;

        Ok(())
    }

    pub async fn on_track_from(
        &self,
        session_id: &str,
        participant_id: &str,
        callback: Arc<dyn Fn(Vec<u8>) + Send + Sync>,
    ) -> anyhow::Result<()> {
        let key = Self::conn_key(session_id, participant_id);
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(&key)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        Self::attach_audio_callback(&handle, callback).await;

        Ok(())
    }

    pub async fn send_audio_to(
        &self,
        session_id: &str,
        participant_id: &str,
        data: &[u8],
    ) -> anyhow::Result<()> {
        let key = Self::conn_key(session_id, participant_id);
        let handle = {
            let conns = self.connections.lock().await;
            conns
                .get(&key)
                .context("VOICE_CALL_SESSION_NOT_FOUND")?
                .clone()
        };

        Self::write_audio(&handle, data).await
    }

    pub async fn close_peer_connection_for(
        &self,
        session_id: &str,
        participant_id: &str,
    ) -> anyhow::Result<()> {
        let key = Self::conn_key(session_id, participant_id);
        if let Some(handle) = self.connections.lock().await.remove(&key) {
            handle
                .connection
                .close()
                .await
                .context("VOICE_CALL_PEER_CONNECTION_FAILED: close")?;
            info!(action = "app_voice_call_peer_connection_closed", session_id = %key);
        }
        Ok(())
    }

    pub async fn close_all_for_session(&self, session_id: &str) {
        let prefix = format!("{}:", session_id);
        let keys: Vec<String> = {
            self.connections
                .lock()
                .await
                .keys()
                .filter(|k| k.starts_with(&prefix))
                .cloned()
                .collect()
        };
        for key in keys {
            if let Some(handle) = self.connections.lock().await.remove(&key) {
                let _ = handle.connection.close().await;
                info!(action = "app_voice_call_peer_connection_closed", session_id = %key);
            }
        }
    }

    pub async fn get_participant_ids(&self, session_id: &str) -> Vec<String> {
        let prefix = format!("{}:", session_id);
        self.connections
            .lock()
            .await
            .keys()
            .filter(|k| k.starts_with(&prefix))
            .map(|k| k[prefix.len()..].to_string())
            .collect()
    }
}
