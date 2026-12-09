/**
 * @fileoverview legacyAdapter.test.ts
 * @description v1 兼容适配器单测：legacy composer 合成等价的发送类型注册（注册即显示），
 * 仍受 manifest 声明一致性闸门约束。
 */

import { describe, expect, it } from "vitest";
import type { Component } from "vue";
import type { PluginRuntimeEntry } from "@/features/plugins/domain/types/pluginTypes";
import { applyPlugin } from "./applyPlugin";
import { createServerRuntime } from "./createServerContext";
import { legacyToCordis } from "./legacyAdapter";

const COMPOSER = { name: "LegacyComposer" } as unknown as Component;

function runtimeOf(pluginId: string, domains: string[]): PluginRuntimeEntry {
  return {
    serverId: "srv",
    pluginId,
    version: "1.0.0",
    entry: "index.js",
    permissions: ["ui"],
    providesDomains: domains.map((domain) => ({ domain, domainVersion: "1" })),
    minHostVersion: "0.0.0",
    entryApiVersion: 1,
    ipcPrefixes: [],
  };
}

function makeServer() {
  return createServerRuntime({
    serverSocket: "srv",
    serverId: "srv",
    getCid: () => "c1",
    getUid: () => "u1",
    getLang: () => "en_us",
  });
}

describe("legacyToCordis（v1 发送类型合成）", () => {
  it("legacy composer 合成等价的发送类型注册（manifest 已声明时）", async () => {
    const server = makeServer();
    const mod = { renderers: {}, composers: { markdown: COMPOSER }, activate: () => {} };
    const runtime = runtimeOf("legacy-p", ["markdown"]);

    await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtime,
      legacyToCordis(mod, runtime),
    );

    const items = server.messageTypesRegistry.list();
    expect(items.map((item) => item.domain)).toEqual(["markdown"]);
    expect(items[0]).toMatchObject({ pluginId: "legacy-p", label: "markdown" });
    // 输入组件仍由 domains 绑定承载（组件单一来源）。
    expect(server.registry.get("markdown")?.composer).toBe(COMPOSER);
  });

  it("manifest 未声明的 legacy domain 不显示（严格一致）", async () => {
    const server = makeServer();
    const mod = { renderers: {}, composers: { call_record: COMPOSER }, activate: () => {} };
    const runtime = runtimeOf("legacy-p", ["markdown"]);

    await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtime,
      legacyToCordis(mod, runtime),
    );

    expect(server.messageTypesRegistry.list()).toEqual([]);
  });
});
