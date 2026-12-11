/**
 * @fileoverview serverLoginFlow 单测：服务器登录流程状态机。
 * @description
 * 覆盖三段流程（连接 → 校验 → 账号）的状态迁移与失败分支。
 */

import { describe, expect, it, vi } from "vitest";
import { createServerLoginFlow, type ServerLoginFlowDeps } from "./serverLoginFlow";

/** 构造流程依赖替身。 */
function createDeps(overrides: Partial<ServerLoginFlowDeps> = {}): ServerLoginFlowDeps {
  return {
    listServers: () => [{ serverSocket: "http://a.example:8080", name: "Server A" }],
    connectServer: async () => ({ ok: true, error: "" }),
    readServerInfo: () => ({
      serverId: "srv-1",
      name: "Server A",
      brief: "brief",
      apiVersion: "1.0",
      requiredPlugins: [],
    }),
    refreshRequiredPlugins: async () => [],
    setPluginEnabled: async () => {},
    sendVerificationCode: async () => ({ ok: true, cooldownSec: 60, error: "" }),
    signIn: async () => ({ ok: true, kind: "signed_in" }),
    ...overrides,
  };
}

describe("createServerLoginFlow", () => {
  it("连接成功：进入准备步骤并刷新必装插件", async () => {
    const refreshRequiredPlugins = vi.fn(async () => []);
    const flow = createServerLoginFlow(createDeps({ refreshRequiredPlugins }));

    const connected = await flow.connect("http://a.example:8080");

    expect(connected).toBe(true);
    expect(flow.getState().step).toBe("prepare");
    expect(flow.getState().socket).toBe("http://a.example:8080");
    expect(flow.getState().serverInfo?.serverId).toBe("srv-1");
    expect(refreshRequiredPlugins).toHaveBeenCalledWith("http://a.example:8080");
  });

  it("连接失败：停留在连接步骤并记录错误", async () => {
    const flow = createServerLoginFlow(
      createDeps({ connectServer: async () => ({ ok: false, error: "connect_failed" }) }),
    );

    const connected = await flow.connect("http://a.example:8080");

    expect(connected).toBe(false);
    expect(flow.getState().step).toBe("server");
    expect(flow.getState().error).toBe("connect_failed");
  });

  it("地址为空：不发起连接并提示缺少服务器地址", async () => {
    const connectServer = vi.fn(async () => ({ ok: true, error: "" }));
    const flow = createServerLoginFlow(createDeps({ connectServer }));

    const connected = await flow.connect("   ");

    expect(connected).toBe(false);
    expect(connectServer).not.toHaveBeenCalled();
    expect(flow.getState().error).toBe("missing_server_socket");
  });

  it("必装插件未就绪：记录缺失插件 id", async () => {
    const flow = createServerLoginFlow(
      createDeps({
        refreshRequiredPlugins: async () => [
          { pluginId: "p1", name: "P1", tagline: "", version: "1.0.0", installed: false, enabled: false, failed: false },
          { pluginId: "p2", name: "P2", tagline: "", version: "1.0.0", installed: true, enabled: true, failed: false },
        ],
      }),
    );

    await flow.connect("http://a.example:8080");

    expect(flow.getState().missingRequiredIds).toEqual(["p1"]);
  });

  it("登录成功：返回 signed_in", async () => {
    const flow = createServerLoginFlow(createDeps());
    await flow.connect("http://a.example:8080");

    const result = await flow.signIn({ method: "password", username: "u", password: "p" });

    expect(result).toEqual({ ok: true, kind: "signed_in" });
  });

  it("服务端要求必装插件：回到准备步骤", async () => {
    const flow = createServerLoginFlow(
      createDeps({
        signIn: async () => ({ ok: true, kind: "required_setup", missingPluginIds: ["p1"] }),
      }),
    );
    await flow.connect("http://a.example:8080");
    await flow.goto("account");

    const result = await flow.signIn({ method: "email", email: "a@b.c", code: "123456" });

    expect(result).toEqual({ ok: true, kind: "required_setup", missingPluginIds: ["p1"] });
    expect(flow.getState().step).toBe("prepare");
  });

  it("登录被拒绝：停留在账号步骤并展示错误", async () => {
    const flow = createServerLoginFlow(
      createDeps({
        signIn: async () => ({ ok: false, kind: "sign_in_rejected", error: "invalid_code" }),
      }),
    );
    await flow.connect("http://a.example:8080");
    await flow.goto("account");

    const result = await flow.signIn({ method: "email", email: "a@b.c", code: "000000" });

    expect(result).toEqual({ ok: false, kind: "sign_in_rejected", error: "invalid_code" });
    expect(flow.getState().step).toBe("account");
    expect(flow.getState().banner).toBe("invalid_code");
  });

  it("未连接服务器时登录：直接拒绝", async () => {
    const signIn = vi.fn(async () => ({ ok: true, kind: "signed_in" }) as const);
    const flow = createServerLoginFlow(createDeps({ signIn }));

    const result = await flow.signIn({ method: "password", username: "u", password: "p" });

    expect(result).toEqual({ ok: false, kind: "sign_in_rejected", error: "missing_server_socket" });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("订阅者能收到状态变化", async () => {
    const flow = createServerLoginFlow(createDeps());
    const seen: string[] = [];
    const stop = flow.subscribe((state) => seen.push(state.step));

    await flow.connect("http://a.example:8080");
    stop();
    await flow.goto("account");

    expect(seen).toContain("prepare");
    expect(seen[seen.length - 1]).toBe("prepare");
  });
});
