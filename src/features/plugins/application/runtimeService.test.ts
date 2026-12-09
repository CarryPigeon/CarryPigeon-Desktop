/**
 * @fileoverview runtimeService.test.ts
 * @description 宿主发送类型数据源单测：下拉内容只来自运行时注册表（注册即显示），
 * 目录（catalog）中的 providesDomains 不再参与显示判定。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginMessageTypeContribution } from "@/features/plugins/domain/types/pluginRuntimeTypes";

/** 可变的注册表夹具：按测试需要替换内容。 */
let messageTypesFixture: PluginMessageTypeContribution[] = [];
/** 可变的 domain 绑定夹具。 */
let bindingFixture: Record<string, { pluginId: string }> = {};
/** 目录夹具：用于验证 catalog 不再是下拉数据源。 */
let catalogFixture: Array<{ pluginId: string; providesDomains: Array<{ id: string; label: string }> }> = [];

vi.mock("@/features/plugins/di/plugins.di", () => ({
  createPluginsRuntimeStateAccess: () => ({
    listMessageTypes: () => messageTypesFixture,
    getBinding: (domain: string) => bindingFixture[domain] ?? null,
    getContextForPlugin: () => null,
    getContextForDomain: () => null,
    listSettingsItems: () => [],
    ensureLoaded: async () => undefined,
    setHostBridge: () => {},
  }),
  createPluginsWorkspaceStateAccess: () => ({
    getCatalogState: () => ({ catalog: catalogFixture }),
    getInstallState: () => ({ installedById: {} }),
    getDomainCatalogItem: () => null,
  }),
}));

import { getAvailableMessageDomains, resolveDomainPluginHint } from "./runtimeService";

beforeEach(() => {
  messageTypesFixture = [];
  bindingFixture = {};
  catalogFixture = [];
});

describe("getAvailableMessageDomains（注册即显示）", () => {
  it("宿主内置域恒定可用，不依赖任何插件注册", () => {
    const domains = getAvailableMessageDomains("srv");
    expect(domains.map((item) => item.id)).toEqual(["Core:Text", "Core:Voice"]);
    expect(domains[0]?.colorVar).toBe("--cp-domain-core");
    expect(domains[1]?.colorVar).toBe("--cp-domain-core");
  });

  it("已注册的发送类型出现在下拉中", () => {
    messageTypesFixture = [
      {
        domain: "markdown",
        label: "Markdown",
        domainVersion: "1",
        colorVar: "--cp-domain-ext-a",
        order: 0,
        pluginId: "markdown",
        pluginVersion: "0.1.0",
        serverSocket: "srv",
      },
    ];
    const domains = getAvailableMessageDomains("srv");
    expect(domains.map((item) => item.id)).toEqual(["Core:Text", "Core:Voice", "markdown"]);
    expect(domains[2]).toMatchObject({
      id: "markdown",
      label: "Markdown",
      pluginIdHint: "markdown",
      version: "1",
    });
  });

  it("目录声明但未注册：不出现在下拉中", () => {
    catalogFixture = [
      { pluginId: "voice-call", providesDomains: [{ id: "call_record", label: "call_record" }] },
    ];
    const domains = getAvailableMessageDomains("srv");
    expect(domains.map((item) => item.id)).not.toContain("call_record");
  });

  it("已注册但目录未声明：仍以注册表为准（注册闸门已在注册时校验 manifest）", () => {
    messageTypesFixture = [
      {
        domain: "custom",
        label: "Custom",
        domainVersion: "1",
        colorVar: "--cp-domain-ext-b",
        order: 0,
        pluginId: "demo",
        pluginVersion: "1.0.0",
        serverSocket: "srv",
      },
    ];
    const domains = getAvailableMessageDomains("srv");
    expect(domains.map((item) => item.id)).toContain("custom");
  });
});

describe("resolveDomainPluginHint", () => {
  it("优先取运行时注册表中的插件 id", () => {
    messageTypesFixture = [
      {
        domain: "markdown",
        label: "Markdown",
        domainVersion: "1",
        colorVar: "--cp-domain-ext-a",
        order: 0,
        pluginId: "markdown",
        pluginVersion: "0.1.0",
        serverSocket: "srv",
      },
    ];
    expect(resolveDomainPluginHint("srv", "markdown")).toBe("markdown");
  });

  it("注册表无命中时回退到运行时 domain 绑定", () => {
    bindingFixture = { call_record: { pluginId: "voice-call" } };
    expect(resolveDomainPluginHint("srv", "call_record")).toBe("voice-call");
  });

  it("空 domain 返回空串", () => {
    expect(resolveDomainPluginHint("srv", "  ")).toBe("");
  });
});
