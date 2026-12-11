/**
 * @fileoverview serverLoginFlow.ts
 * @description
 * 「服务器登录」流程状态机（纯 TypeScript，不依赖 Vue / 路由 / Tauri）。
 *
 * 设计要点：
 * - 流程只负责「推进状态」，所有 IO 都通过注入的 deps 完成，便于单测；
 * - 登录成功不在流程内部跳转路由，而是把结果交还宿主决定去向。
 */

import type {
  ServerLoginCredential,
  ServerLoginFlow,
  ServerLoginReason,
  ServerLoginRequiredPlugin,
  ServerLoginServerEntry,
  ServerLoginServerInfo,
  ServerLoginSignInResult,
  ServerLoginState,
  ServerLoginStep,
} from "../api-types";

/** 流程状态机依赖的外部能力。 */
export type ServerLoginFlowDeps = {
  /** 读取本地服务器目录。 */
  listServers(): readonly ServerLoginServerEntry[];
  /**
   * 连接服务器并刷新 server info。
   *
   * @param serverSocket - 目标服务器 socket。
   * @returns 连接结果。
   */
  connectServer(serverSocket: string): Promise<{ ok: boolean; error: string }>;
  /**
   * 读取服务器身份信息。
   *
   * @param serverSocket - 目标服务器 socket。
   * @returns server info 摘要；缺失时返回 `null`。
   */
  readServerInfo(serverSocket: string): ServerLoginServerInfo | null;
  /**
   * 刷新必装插件清单与本地安装状态。
   *
   * @param serverSocket - 目标服务器 socket。
   * @returns 必装插件条目列表。
   */
  refreshRequiredPlugins(serverSocket: string): Promise<readonly ServerLoginRequiredPlugin[]>;
  /**
   * 安装 / 启用 / 禁用必装插件。
   *
   * @param serverSocket - 目标服务器 socket。
   * @param pluginId - 插件 id。
   * @param enabled - 目标启用状态。
   * @param version - 安装时使用的版本号。
   */
  setPluginEnabled(
    serverSocket: string,
    pluginId: string,
    enabled: boolean,
    version: string,
  ): Promise<void>;
  /**
   * 发送邮箱验证码。
   *
   * @param serverSocket - 目标服务器 socket。
   * @param email - 目标邮箱。
   * @returns 发码结果。
   */
  sendVerificationCode(
    serverSocket: string,
    email: string,
  ): Promise<{ ok: boolean; cooldownSec: number; error: string }>;
  /**
   * 执行账号登录。
   *
   * @param serverSocket - 目标服务器 socket。
   * @param credential - 登录凭证。
   * @returns 登录结果。
   */
  signIn(
    serverSocket: string,
    credential: ServerLoginCredential,
  ): Promise<ServerLoginSignInResult>;
};

/** 创建初始状态。 */
function createInitialState(): ServerLoginState {
  return {
    step: "server",
    socket: "",
    socketDraft: "",
    servers: [],
    serverInfo: null,
    requiredPlugins: [],
    missingRequiredIds: [],
    pending: false,
    error: "",
    banner: "",
  };
}

/**
 * 创建服务器登录流程控制器。
 *
 * @param deps - 流程依赖的外部能力。
 * @returns 流程控制器。
 */
export function createServerLoginFlow(deps: ServerLoginFlowDeps): ServerLoginFlow {
  const listeners = new Set<(state: ServerLoginState) => void>();
  let state = createInitialState();

  function emit(patch: Partial<ServerLoginState>): void {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
  }

  function getState(): ServerLoginState {
    return state;
  }

  function subscribe(listener: (state: ServerLoginState) => void): () => void {
    listeners.add(listener);
    listener(state);
    return () => {
      listeners.delete(listener);
    };
  }

  function init(options?: { socket?: string }): void {
    const socket = String(options?.socket ?? "").trim();
    emit({
      socket,
      socketDraft: socket,
      servers: deps.listServers(),
    });
  }

  function setSocketDraft(value: string): void {
    emit({ socketDraft: value, error: "", banner: "" });
  }

  function goto(step: ServerLoginStep): void {
    emit({ step, error: "", banner: "" });
  }

  function readMissingRequiredIds(
    plugins: readonly ServerLoginRequiredPlugin[],
  ): readonly string[] {
    return plugins
      .filter((plugin) => !plugin.installed || !plugin.enabled || plugin.failed)
      .map((plugin) => plugin.pluginId);
  }

  async function connect(rawSocket?: string): Promise<boolean> {
    const socket = String(rawSocket ?? state.socketDraft).trim();
    if (!socket) {
      emit({ error: "missing_server_socket" });
      return false;
    }
    emit({ pending: true, error: "", banner: "" });
    try {
      const result = await deps.connectServer(socket);
      if (!result.ok) {
        emit({ pending: false, error: result.error || "connect_failed" });
        return false;
      }
      emit({
        pending: false,
        socket,
        socketDraft: socket,
        serverInfo: deps.readServerInfo(socket),
        step: "prepare",
        servers: deps.listServers(),
      });
      await refreshPrepare();
      return true;
    } catch (error) {
      emit({ pending: false, error: String(error) });
      return false;
    }
  }

  async function refreshPrepare(): Promise<void> {
    const socket = state.socket;
    if (!socket) return;
    emit({ pending: true });
    try {
      const plugins = await deps.refreshRequiredPlugins(socket);
      emit({
        pending: false,
        requiredPlugins: plugins,
        missingRequiredIds: readMissingRequiredIds(plugins),
      });
    } catch (error) {
      emit({ pending: false, error: String(error) });
    }
  }

  async function setPluginEnabled(
    pluginId: string,
    enabled: boolean,
    version: string,
  ): Promise<void> {
    const socket = state.socket;
    if (!socket) return;
    emit({ pending: true, error: "" });
    try {
      await deps.setPluginEnabled(socket, pluginId, enabled, version);
      const plugins = await deps.refreshRequiredPlugins(socket);
      emit({
        pending: false,
        requiredPlugins: plugins,
        missingRequiredIds: readMissingRequiredIds(plugins),
      });
    } catch (error) {
      emit({ pending: false, error: String(error) });
    }
  }

  async function sendVerificationCode(email: string): Promise<boolean> {
    const socket = state.socket;
    if (!socket) {
      emit({ banner: "missing_server_socket" });
      return false;
    }
    emit({ pending: true, banner: "" });
    try {
      const result = await deps.sendVerificationCode(socket, email);
      emit({
        pending: false,
        banner: result.ok ? "verification_code_sent" : result.error || "verification_code_rejected",
      });
      return result.ok;
    } catch (error) {
      emit({ pending: false, banner: String(error) });
      return false;
    }
  }

  async function signIn(credential: ServerLoginCredential): Promise<ServerLoginSignInResult> {
    const socket = state.socket;
    if (!socket) {
      const result: ServerLoginSignInResult = {
        ok: false,
        kind: "sign_in_rejected",
        error: "missing_server_socket",
      };
      emit({ banner: result.error });
      return result;
    }
    emit({ pending: true, banner: "", error: "" });
    try {
      const result = await deps.signIn(socket, credential);
      if (result.ok && result.kind === "required_setup") {
        emit({ pending: false, step: "prepare" });
      } else if (result.ok) {
        emit({ pending: false });
      } else {
        emit({ pending: false, banner: result.error });
      }
      return result;
    } catch (error) {
      const result: ServerLoginSignInResult = {
        ok: false,
        kind: "sign_in_rejected",
        error: String(error),
      };
      emit({ pending: false, banner: result.error });
      return result;
    }
  }

  return {
    getState,
    subscribe,
    init,
    setSocketDraft,
    goto,
    connect,
    refreshPrepare,
    setPluginEnabled,
    sendVerificationCode,
    signIn,
  };
}

/** 进入服务器登录流程的原因 → 面板提示语气的分类。 */
export type ServerLoginReasonTone = "informational" | "warning";

/**
 * 归类服务器登录原因，决定面板提示的语气。
 *
 * @param reason - 进入原因。
 * @returns 提示语气分类。
 */
export function toServerLoginReasonTone(reason: ServerLoginReason): ServerLoginReasonTone {
  return reason === "no_server" ? "informational" : "warning";
}
