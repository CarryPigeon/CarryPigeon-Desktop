/**
 * @fileoverview messageTypesRegistry.test.ts
 * @description 插件发送类型注册表单测：注册三道闸（形状 / manifest 声明一致性 / 组件齐备）、
 * 幂等反注册、单插件上限与排序。
 */

import { describe, expect, it } from "vitest";
import type { Component } from "vue";
import type { PluginRuntimeEntry } from "@/features/plugins/domain/types/pluginTypes";
import {
  createPluginMessageTypesRegistry,
  PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN,
} from "./messageTypesRegistry";

const COMPOSER = { name: "TestComposer" } as unknown as Component;

function runtimeOf(pluginId: string, domains: string[] = ["markdown"]): PluginRuntimeEntry {
  return {
    serverId: "srv",
    pluginId,
    version: "1.0.0",
    entry: "index.js",
    permissions: ["ui"],
    providesDomains: domains.map((domain) => ({ domain, domainVersion: "1" })),
    minHostVersion: "0.0.0",
    entryApiVersion: 2,
    ipcPrefixes: [],
  };
}

/** 解析回调：解析出输入组件（G3 通过）。 */
const resolveAny = () => COMPOSER;

/** 解析回调：始终解析不出组件（G3 不通过）。 */
const resolveNone = () => undefined;

describe("pluginMessageTypesRegistry", () => {
  it("注册成功后写入元数据（归属由宿主注入）", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: "Markdown", order: 3 }, resolveAny);

    const items = registry.list();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      domain: "markdown",
      label: "Markdown",
      pluginId: "demo",
      pluginVersion: "1.0.0",
      serverSocket: "srv",
      order: 3,
      domainVersion: "1",
    });
  });

  it("G1 形状校验：domain 或 label 为空时拒绝注册", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("demo", runtimeOf("demo"), { domain: "", label: "X" }, resolveAny);
    registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: "   " }, resolveAny);
    expect(registry.list()).toEqual([]);
  });

  it("G2 manifest 一致性：manifest 未声明的 domain 不注册（不显示）", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("demo", runtimeOf("demo", ["markdown"]), { domain: "call_record", label: "通话记录" }, resolveAny);
    expect(registry.list()).toEqual([]);
  });

  it("G3 组件齐备：解析不出组件时拒绝注册", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: "Markdown" }, resolveNone);
    expect(registry.list()).toEqual([]);
  });

  it("反注册幂等，且只移除本次注册写入的条目", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    const first = registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: "Markdown" }, resolveAny);
    registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: "Markdown 2" }, resolveAny);

    first();
    // 旧取消函数不得误删后注册的条目。
    expect(registry.list()).toHaveLength(1);
    expect(registry.list()[0]?.label).toBe("Markdown 2");

    first();
    expect(registry.list()).toHaveLength(1);
  });

  it("unregister 按插件清理全部发送类型", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("a", runtimeOf("a", ["x", "y"]), { domain: "x", label: "X" }, resolveAny);
    registry.register("a", runtimeOf("a", ["x", "y"]), { domain: "y", label: "Y" }, resolveAny);
    registry.register("b", runtimeOf("b", ["z"]), { domain: "z", label: "Z" }, resolveAny);

    registry.unregister("a");
    expect(registry.list().map((item) => item.domain)).toEqual(["z"]);
  });

  it("单插件注册数量上限：超出后拒绝注册", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    const domains = Array.from({ length: PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN + 2 }, (_, i) => `d${i}`);
    for (const domain of domains) {
      registry.register("demo", runtimeOf("demo", domains), { domain, label: domain }, resolveAny);
    }
    expect(registry.list()).toHaveLength(PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN);
  });

  it("排序：order → pluginId → 注册序", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    registry.register("b", runtimeOf("b", ["x", "y"]), { domain: "x", label: "X", order: 1 }, resolveAny);
    registry.register("a", runtimeOf("a", ["x", "y"]), { domain: "y", label: "Y", order: 1 }, resolveAny);
    registry.register("c", runtimeOf("c", ["x", "y", "x2"]), { domain: "x2", label: "X2", order: 0 }, resolveAny);

    expect(registry.list().map((item) => `${item.pluginId}:${item.domain}`)).toEqual([
      "c:x2",
      "a:y",
      "b:x",
    ]);
  });

  it("label 支持回调形式（跟随界面语言）", () => {
    const registry = createPluginMessageTypesRegistry("srv");
    let name = "Markdown";
    registry.register("demo", runtimeOf("demo"), { domain: "markdown", label: () => name }, resolveAny);
    expect(registry.list()[0]?.label).toBe("Markdown");
    name = "Markdown 编辑";
    expect(registry.list()[0]?.label).toBe("Markdown 编辑");
  });
});
