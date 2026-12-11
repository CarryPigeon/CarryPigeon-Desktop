/**
 * @fileoverview app session startup process.
 * @description
 * 收敛应用启动时的默认 server 选择、required-gate 检查与用户会话恢复。
 *
 * 启动结果以 outcome 形式返回，由 app 层决定进入哪个启动阶段：
 * - `restored`：会话可用（或服务器不可达但无需重新登录），直接进入主界面；
 * - `server_login_required`：需要在启动窗口内完成服务器登录。
 */

import type { Router } from "vue-router";
import { getServerConnectionCapabilities } from "@/features/server-connection/api";
import { getAccountCapabilities } from "@/features/account/api";
import type { ServerLoginReason } from "@/features/server-login/api-types";
import { isApiRequestError } from "@/shared/net/http/apiErrors";
import { IS_STORE_MOCK, MOCK_DISABLE_REQUIRED_GATE } from "@/shared/config/runtime";
import { MOCK_PLUGIN_CATALOG } from "@/shared/mock/mockPluginCatalog";
import { getMockPluginsState } from "@/shared/mock/mockPluginState";
import { readAuthSession, writeAuthSession, type AuthSession } from "@/shared/utils/localState";
import { ensureSecureChatCacheReady } from "@/shared/utils/chatSecureCache";
import { ensureValidAuthSession, forceRefreshAuthSession } from "@/shared/net/auth/api";
import { createLogger } from "@/shared/utils/logger";
import { setStartupPhaseLabel } from "@/app/bootstrap/startupState";
import { syncCurrentUserWithRefresh, mergeUidIntoSession } from "./currentUserRestore";

const serverConnectionCapabilities = getServerConnectionCapabilities();
const accountCapabilities = getAccountCapabilities();
const logger = createLogger("appSessionProcess");

/**
 * 启动会话恢复结果。
 */
export type StartupSessionOutcome =
  /** 会话可用（或无需重新登录），进入主界面。 */
  | { kind: "restored" }
  /** 需要在启动窗口内完成服务器登录。 */
  | { kind: "server_login_required"; reason: ServerLoginReason; serverSocket: string };

/**
 * 本地会话恢复状态。
 */
export type StartupSessionRestoreStatus =
  /** 会话有效，当前用户已同步。 */
  | "restored"
  /** 本地没有可用会话。 */
  | "session_missing"
  /** 会话存在但鉴权失效（刷新后仍被拒绝）。 */
  | "session_invalid"
  /** 服务端不可达等非鉴权错误：保留本地会话。 */
  | "unreachable";

/**
 * 启动流程依赖（便于单测注入替身）。
 */
export type StartupSessionDeps = {
  /** 读取当前 server socket。 */
  readSocket(): string;
  /** 列出服务器目录。 */
  listServers(): readonly { serverSocket: string; pinned?: boolean }[];
  /** 连接服务器并刷新 server info。 */
  connectServer(serverSocket: string): Promise<boolean>;
  /** 检查必装插件门禁；返回缺失插件 id，`null` 表示无需门禁。 */
  checkRequiredSetup(serverSocket: string): Promise<readonly string[] | null>;
  /** 恢复本地会话与当前用户快照。 */
  restoreSession(serverSocket: string): Promise<StartupSessionRestoreStatus>;
};

function redirectToRequiredSetup(router: Router): void {
  if (router.currentRoute.value.path !== "/required-setup") void router.replace("/required-setup");
}

function collectMockMissingRequiredPluginIds(serverSocket: string): string[] {
  const required = MOCK_PLUGIN_CATALOG.filter((p) => p.required).map((p) => p.pluginId);
  const installedStateById = getMockPluginsState(serverSocket);
  return required.filter((id) => {
    const state = installedStateById[id];
    // 对于 mock catalog 中的 required 插件，如果没有存储状态，默认视为已启用且状态正常
    if (!state) return false;
    // 已有状态的情况下，才检查 enabled 和 status
    return !(state.enabled && state.status === "ok");
  });
}

/**
 * 判定异常是否为“会话鉴权失败”（HTTP 401/403）。
 *
 * 兼容两类错误来源：统一网络层的 `ApiRequestError`，以及 profile 域包装后的错误对象。
 *
 * @param error - 待判定的异常。
 * @returns 鉴权失败时返回 `true`。
 */
function isSessionAuthFailure(error: unknown): boolean {
  const apiError = isApiRequestError(error)
    ? error
    : error instanceof Error && "cause" in error && isApiRequestError(error.cause) ? error.cause : null;
  if (apiError && (apiError.code === 11001 || apiError.code === 11002 || apiError.code === 11003)) return true;
  if (isApiRequestError(error)) return error.status === 401 || error.status === 403;
  if (!accountCapabilities.profileErrors.isProfileError(error)) return false;
  const status = typeof (error as { status?: unknown }).status === "number" ? (error as { status: number }).status : null;
  return status === 401 || status === 403;
}

async function restoreCurrentUserFromSession(
  router: Router,
  serverSocket: string,
): Promise<StartupSessionRestoreStatus> {
  // 会话存放在加密缓存里：`readAuthSession` 读的是同步内存缓存，而缓存水合是启动时的
  // 异步流程（main.ts fire-and-forget）。这里先等待水合完成，避免“启动早于水合”时
  // 读到空会话而静默丢失登录态（该函数幂等，已就绪时立即返回）。
  try {
    await ensureSecureChatCacheReady();
  } catch (error) {
    // 水合失败（如 Rust 侧命令异常）不阻塞启动：退化为“读不到会话”，后续启动重试。
    logger.warn("Action: auth_session_cache_hydrate_failed", { error: String(error) });
  }

  // access token 可能已过期：`ensureValidAuthSession` 会在临近/超过过期时间时先刷新。
  const session = await ensureValidAuthSession(serverSocket);
  const accessToken = String(session?.accessToken ?? "").trim();
  if (!accessToken) return "session_missing";
  // 归一化当前会话：access token 以刷新结果为准（存储中可能仍是旧值）。
  const currentSession: AuthSession = {
    accessToken,
    refreshToken: String(session?.refreshToken ?? ""),
    uid: session?.uid,
    expiresAtMs: session?.expiresAtMs,
  };

  const outcome = await syncCurrentUserWithRefresh({
    initialAccessToken: accessToken,
    sync: (token) => accountCapabilities.forServer(serverSocket).syncCurrentUserSnapshot(token),
    refresh: async () => {
      const refreshed = await forceRefreshAuthSession(serverSocket);
      return String(refreshed?.accessToken ?? "").trim() || null;
    },
    isAuthFailure: isSessionAuthFailure,
  });

  if (!outcome.ok) {
    // 非鉴权错误（网络不可达等）：保留本地会话，等下次启动/连接成功后再恢复。
    if (!outcome.authFailure) return "unreachable";
    // 刷新后仍鉴权失败：凭证确实失效，清空本地会话避免反复失败。
    try {
      await writeAuthSession(serverSocket, null);
    } catch (error) {
      logger.warn("Action: auth_session_clear_failed", {
        serverSocket,
        error: String(error),
      });
    }
    accountCapabilities.currentUser.clearSnapshot();
    return "session_invalid";
  }

  // 回写 uid：后续启动可据此判断是否需要重新同步用户快照。
  //
  // 必须重新读取存储中的会话，而不是复用进入时的快照——刷新成功后存储里已经是新的
  // access/refresh token，用旧快照回写会把刚刷新的凭证覆盖掉（见 mergeUidIntoSession）。
  const nextCurrentUser = outcome.value;
  const sessionToWrite = mergeUidIntoSession(readAuthSession(serverSocket), currentSession, nextCurrentUser.id);
  if (sessionToWrite) {
    try {
      await writeAuthSession(serverSocket, sessionToWrite);
    } catch (error) {
      logger.warn("Action: auth_session_write_failed", {
        serverSocket,
        error: String(error),
      });
    }
  }

  if (router.currentRoute.value.path === "/") {
    void router.replace("/chat");
  }
  return "restored";
}

/**
 * 启动时的默认服务器选择：优先置顶服务器，否则取目录首个。
 */
export function ensureInitialServerSelection(): void {
  if (serverConnectionCapabilities.workspace.readSocket()) return;
  const racks = serverConnectionCapabilities.workspace.listDirectory();
  if (!Array.isArray(racks) || racks.length === 0) return;
  const pinned = racks.find((rack) => Boolean(rack.pinned)) ?? null;
  const socket = String(pinned?.serverSocket ?? racks[0]?.serverSocket ?? "").trim();
  if (socket) serverConnectionCapabilities.workspace.selectSocket(socket);
}

/**
 * 创建启动流程的默认依赖实现（基于各 feature 的公共能力）。
 *
 * @returns 启动流程依赖。
 */
export function createStartupSessionDeps(router: Router): StartupSessionDeps {
  return {
    readSocket: () => serverConnectionCapabilities.workspace.readSocket(),
    listServers: () => serverConnectionCapabilities.workspace.listDirectory(),
    async connectServer(serverSocket: string): Promise<boolean> {
      const outcome = await serverConnectionCapabilities.workspace.activate(serverSocket, {
        connect: true,
        refreshInfo: true,
        connectOptions: { maxAttempts: 3 },
      });
      return outcome.ok;
    },
    async checkRequiredSetup(serverSocket: string): Promise<readonly string[] | null> {
      if (MOCK_DISABLE_REQUIRED_GATE) return null;
      try {
        const missing = IS_STORE_MOCK ? collectMockMissingRequiredPluginIds(serverSocket) : null;
        if (missing) return missing;
        const outcome = await accountCapabilities.forServer(serverSocket).checkRequiredSetup();
        if (!outcome.ok) return null;
        if (outcome.kind !== "required_setup_required") return null;
        return outcome.missingPluginIds;
      } catch {
        return null;
      }
    },
    restoreSession: (serverSocket: string) => restoreCurrentUserFromSession(router, serverSocket),
  };
}

/**
 * 恢复启动会话，并返回启动阶段决策。
 *
 * @param router - 应用路由实例。
 * @param deps - 可选的依赖替身（测试用）。
 * @returns 启动结果。
 */
export async function restoreStartupSession(
  router: Router,
  deps: StartupSessionDeps = createStartupSessionDeps(router),
): Promise<StartupSessionOutcome> {
  const socket = deps.readSocket();
  if (!socket) {
    // 初次启动且未配置任何服务器：启动窗口内进入服务器登录。
    return { kind: "server_login_required", reason: "no_server", serverSocket: "" };
  }

  setStartupPhaseLabel("startup_phase_connect");
  if (!(await deps.connectServer(socket))) {
    // 服务器暂时不可达 ≠ 掉登录：放行，让主界面显示离线态并提供重连入口。
    logger.warn("Action: servers_startup_connect_failed", { serverSocket: socket });
    return { kind: "restored" };
  }

  setStartupPhaseLabel("startup_phase_required_setup");
  const missing = await deps.checkRequiredSetup(socket);
  if (missing && missing.length > 0) {
    accountCapabilities.authFlow.updateMissingRequiredPlugins([...missing]);
    redirectToRequiredSetup(router);
    return { kind: "restored" };
  }

  setStartupPhaseLabel("startup_phase_restore");
  const status = await deps.restoreSession(socket);
  if (status === "session_missing") {
    return { kind: "server_login_required", reason: "session_missing", serverSocket: socket };
  }
  if (status === "session_invalid") {
    return { kind: "server_login_required", reason: "session_invalid", serverSocket: socket };
  }
  return { kind: "restored" };
}
