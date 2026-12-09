//! Tauri 应用入口：main。
//!
//! 约定：注释中文，日志英文（tracing）。
//!
//! 启动失败可视化：
//! release 包使用 `windows_subsystem = "windows"`，没有控制台，panic 信息会完全丢失，
//! 表现为「双击没反应」。因此这里在进入 `run()` 之前挂一个 panic hook 与启动诊断日志
//! （写入系统临时目录），并把启动阶段的失败用系统消息框展示出来。
// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Write;
use std::time::Instant;

/// 启动诊断日志文件名（写入系统临时目录，避免依赖应用数据目录的权限）。
const STARTUP_LOG: &str = "carrypigeon-startup.log";

/// 进程启动时刻，用于判断 panic 是否发生在启动阶段。
static STARTED_AT: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();

fn startup_log_path() -> std::path::PathBuf {
    std::env::temp_dir().join(STARTUP_LOG)
}

/// 追加一行启动诊断信息。
///
/// 诊断本身不能影响启动，因此任何 IO 失败都直接忽略。
fn startup_log(line: &str) {
    let path = startup_log_path();
    let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    else {
        return;
    };
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    let _ = writeln!(file, "[{secs}] {line}");
    let _ = file.flush();
}

#[cfg(windows)]
mod win_diag {
    //! 最小化的 Windows 诊断封装（用 extern 声明，避免为此新增依赖）。
    use std::os::raw::c_void;

    const TOKEN_QUERY: u32 = 0x0008;
    const TOKEN_INTEGRITY_LEVEL: u32 = 25;
    const MB_ICONERROR: u32 = 0x0000_0010;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentProcess() -> *mut c_void;
        fn CloseHandle(handle: *mut c_void) -> i32;
    }

    #[link(name = "advapi32")]
    unsafe extern "system" {
        fn OpenProcessToken(process: *mut c_void, access: u32, token: *mut *mut c_void) -> i32;
        fn GetTokenInformation(
            token: *mut c_void,
            class: u32,
            info: *mut c_void,
            len: u32,
            ret: *mut u32,
        ) -> i32;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn MessageBoxW(hwnd: *mut c_void, text: *const u16, caption: *const u16, utype: u32)
        -> i32;
    }

    /// 读取当前进程的完整性级别（Low / Medium / High ...），失败时返回 `unknown`。
    pub fn integrity_level() -> String {
        unsafe {
            let mut token: *mut c_void = std::ptr::null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return "unknown".to_string();
            }
            let mut buffer = vec![0u8; 128];
            let mut ret: u32 = 0;
            let ok = GetTokenInformation(
                token,
                TOKEN_INTEGRITY_LEVEL,
                buffer.as_mut_ptr() as *mut c_void,
                buffer.len() as u32,
                &mut ret,
            );
            let _ = CloseHandle(token);
            if ok == 0 {
                return "unknown".to_string();
            }
            // TOKEN_MANDATORY_LABEL { PSID Sid; DWORD Attributes; }
            let sid = std::ptr::read_unaligned(buffer.as_ptr() as *const *mut u8);
            if sid.is_null() {
                return "unknown".to_string();
            }
            let count = std::ptr::read_unaligned(sid.add(1)) as usize;
            if count == 0 {
                return "unknown".to_string();
            }
            let last = std::ptr::read_unaligned(sid.add(8 + (count - 1) * 4) as *const u32);
            match last {
                0x0000 => "Untrusted",
                0x1000 => "Low",
                0x2000 => "Medium",
                0x2100 => "MediumPlus",
                0x3000 => "High",
                0x4000 => "System",
                _ => "Other",
            }
            .to_string()
        }
    }

    /// 弹出系统消息框（阻塞到用户点击）。
    pub fn message_box(title: &str, text: &str) {
        let wide = |s: &str| -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() };
        let text_w = wide(text);
        let title_w = wide(title);
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                text_w.as_ptr(),
                title_w.as_ptr(),
                MB_ICONERROR,
            );
        }
    }
}

#[cfg(not(windows))]
mod win_diag {
    pub fn integrity_level() -> String {
        "n/a".to_string()
    }

    pub fn message_box(_title: &str, _text: &str) {}
}

/// 记录失败，并在启动阶段（60 秒内）弹窗提示用户。
fn report_startup_failure(summary: &str) {
    startup_log(summary);
    let elapsed = STARTED_AT
        .get()
        .map(|started| started.elapsed())
        .unwrap_or_default();
    if elapsed.as_secs() < 60 {
        win_diag::message_box(
            "CarryPigeon 启动失败",
            &format!("{summary}\n\n诊断日志：{}", startup_log_path().display()),
        );
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = STARTED_AT.set(Instant::now());
    startup_log(&format!(
        "boot pid={} integrity={} exe={}",
        std::process::id(),
        win_diag::integrity_level(),
        std::env::current_exe()
            .map(|path| path.display().to_string())
            .unwrap_or_default()
    ));

    // 保留原 hook（debug 下打印到 stderr），并追加日志与可见错误提示。
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = info
            .payload()
            .downcast_ref::<&str>()
            .copied()
            .map(|text| text.to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "<non-string>".to_string());
        let location = info
            .location()
            .map(|loc| format!("{}:{}:{}", loc.file(), loc.line(), loc.column()))
            .unwrap_or_default();
        report_startup_failure(&format!("panic at {location}: {payload}"));
        default_hook(info);
    }));

    // release 二进制若未启用 custom-protocol 特性，WebView 会去连 devUrl
    // （http://localhost:1420），窗口里只会显示「无法访问此页面 / localhost 拒绝连接」。
    // 与其让用户对着错误页猜构建方式，不如直接把原因和正确构建命令说出来。
    if !cfg!(debug_assertions) && tauri::is_dev() {
        report_startup_failure(concat!(
            "该二进制未启用 custom-protocol 特性，界面会尝试加载开发地址 http://localhost:1420，因此无法正常显示。\n\n",
            "请使用 `pnpm run tauri build` 构建正式包，或 `cargo build --release --features custom-protocol`。",
        ));
        std::process::exit(1);
    }

    // 注意：全局 tracing subscriber 由 `app::run()` 的 setup 阶段统一初始化
    // （stderr 层 + 文件层）。此处不能提前 `init()`，否则文件日志层
    // `try_init()` 会因 subscriber 已存在而失败，导致 release 包日志文件恒为空。
    match carrypigeon_desktop_lib::run() {
        Ok(()) => {
            startup_log("exit ok");
            Ok(())
        }
        Err(err) => {
            report_startup_failure(&format!("startup failed: {err:#}"));
            std::process::exit(1);
        }
    }
}
