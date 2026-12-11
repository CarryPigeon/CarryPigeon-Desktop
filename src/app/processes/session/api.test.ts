/**
 * @fileoverview 启动会话恢复单测：启动阶段决策矩阵。
 * @description
 * 覆盖：没有服务器 / 服务器不可达 / 会话缺失 / 会话失效 / 会话有效 五种启动分支。
 */

import { describe, expect, it, vi } from "vitest";
import type { Router } from "vue-router";

const mocks = vi.hoisted(() => ({
  updateMissingRequiredPlugins: vi.fn(),
  clearSnapshot: vi.fn(),
}));

vi.mock("@/features/server-connection/api", () => ({
  getServerConnectionCapabilities: () => ({
    workspace: {
      readSocket: () => "",
      listDirectory: () => [],
      selectSocket: () => {},
      activate: async () => ({ ok: true, kind: "server_workspace_activated" }),
    },
  }),
}));

vi.mock("@/features/account/api", () => ({
  getAccountCapabilities: () => ({
    authFlow: { updateMissingRequiredPlugins: mocks.updateMissingRequiredPlugins },
    currentUser: { clearSnapshot: mocks.clearSnapshot },
    forServer: () => ({
      syncCurrentUserSnapshot: async () => ({ id: "u1" }),
      checkRequiredSetup: async () => ({ ok: true, kind: "required_setup_satisfied", missingPluginIds: [] }),
    }),
  }),
}));

vi.mock("@/shared/utils/localState", () => ({
  readAuthSession: () => null,
  writeAuthSession: async () => {},
}));

vi.mock("@/shared/utils/chatSecureCache", () => ({
  ensureSecureChatCacheReady: async () => {},
}));

vi.mock("@/shared/net/auth/api", () => ({
  ensureValidAuthSession: async () => null,
  forceRefreshAuthSession: async () => null,
}));

vi.mock("@/shared/net/http/apiErrors", () => ({
  isApiRequestError: () => false,
}));

import { restoreStartupSession, type StartupSessionDeps } from "./api";

/** 构造路由替身。 */
function createRouter(): Router {
  return {
    currentRoute: { value: { path: "/" } },
    replace: vi.fn(async () => {}),
  } as unknown as Router;
}

/** 构造启动流程依赖替身。 */
function createDeps(overrides: Partial<StartupSessionDeps> = {}): StartupSessionDeps {
  return {
    readSocket: () => "http://a.example:8080",
    listServers: () => [{ serverSocket: "http://a.example:8080" }],
    connectServer: async () => true,
    checkRequiredSetup: async () => null,
    restoreSession: async () => "restored",
    ...overrides,
  };
}

describe("restoreStartupSession", () => {
  it("没有配置服务器：要求在启动窗口内登录", async () => {
    const outcome = await restoreStartupSession(
      createRouter(),
      createDeps({ readSocket: () => "" }),
    );

    expect(outcome).toEqual({
      kind: "server_login_required",
      reason: "no_server",
      serverSocket: "",
    });
  });

  it("服务器不可达：不是掉登录，放行进入主界面", async () => {
    const outcome = await restoreStartupSession(
      createRouter(),
      createDeps({ connectServer: async () => false }),
    );

    expect(outcome).toEqual({ kind: "restored" });
  });

  it("本地没有会话：要求重新登录", async () => {
    const outcome = await restoreStartupSession(
      createRouter(),
      createDeps({ restoreSession: async () => "session_missing" }),
    );

    expect(outcome).toEqual({
      kind: "server_login_required",
      reason: "session_missing",
      serverSocket: "http://a.example:8080",
    });
  });

  it("会话鉴权失效：要求重新登录并带上当前服务器", async () => {
    const outcome = await restoreStartupSession(
      createRouter(),
      createDeps({ restoreSession: async () => "session_invalid" }),
    );

    expect(outcome).toEqual({
      kind: "server_login_required",
      reason: "session_invalid",
      serverSocket: "http://a.example:8080",
    });
  });

  it("服务端不可达导致会话恢复失败：保留本地会话并放行", async () => {
    const outcome = await restoreStartupSession(
      createRouter(),
      createDeps({ restoreSession: async () => "unreachable" }),
    );

    expect(outcome).toEqual({ kind: "restored" });
  });

  it("会话有效：直接进入主界面", async () => {
    const outcome = await restoreStartupSession(createRouter(), createDeps());

    expect(outcome).toEqual({ kind: "restored" });
  });

  it("必装插件缺失：跳转必装插件页并放行", async () => {
    const router = createRouter();
    const outcome = await restoreStartupSession(
      router,
      createDeps({ checkRequiredSetup: async () => ["p1"] }),
    );

    expect(outcome).toEqual({ kind: "restored" });
    expect(mocks.updateMissingRequiredPlugins).toHaveBeenCalledWith(["p1"]);
    expect(router.replace).toHaveBeenCalledWith("/required-setup");
  });
});
