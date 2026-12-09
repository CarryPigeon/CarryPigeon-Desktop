/**
 * @fileoverview plugins runtime application facade。
 * @description
 * 收敛运行时加载、host bridge 与 domain 查询能力，避免根 capability 入口直接依赖展示层 store。
 */

import type { DomainBinding, DomainRegistryHostBridge } from "../contracts/domainRegistry";
import type {
  PluginMessageTypeContribution,
  PluginSettingsContribution,
} from "../domain/types/pluginRuntimeTypes";
import { createPluginsRuntimeStateAccess, createPluginsWorkspaceStateAccess } from "../di/plugins.di";
import { dedupeAsyncByKey } from "@/shared/utils/asyncDedupe";

export type AvailablePluginMessageDomain = {
  id: string;
  label: string;
  colorVar:
    | "--cp-domain-core"
    | "--cp-domain-ext-a"
    | "--cp-domain-ext-b"
    | "--cp-domain-ext-c"
    | "--cp-domain-unknown";
  pluginIdHint?: string;
  version?: string;
};

export type PluginRuntimeCapabilities = {
  getBinding(domain: string): DomainBinding | null;
  getContextForPlugin(pluginId: string): unknown;
  getContextForDomain(domain: string): unknown;
  listSettingsItems(): readonly PluginSettingsContribution[];
};

export async function ensurePluginRuntimeLoaded(serverSocket: string): Promise<void> {
  const socket = String(serverSocket ?? "").trim();
  if (!socket) return;
  // 并发去重：设置页与聊天页可能同时触发同一 server 的运行时加载，重复执行会
  // 走「先 disable 再 enable」造成无谓的插件重载。
  await dedupeAsyncByKey(`plugins:runtime:ensureLoaded:${socket}`, () =>
    createPluginsRuntimeStateAccess(socket).ensureLoaded(),
  );
}

export function getPluginRuntimeCapabilities(serverSocket: string): PluginRuntimeCapabilities {
  const runtime = createPluginsRuntimeStateAccess(serverSocket);
  return {
    getBinding(domain) {
      return runtime.getBinding(domain);
    },
    getContextForPlugin(pluginId) {
      return runtime.getContextForPlugin(pluginId);
    },
    getContextForDomain(domain) {
      return runtime.getContextForDomain(domain);
    },
    listSettingsItems() {
      return runtime.listSettingsItems();
    },
  };
}

/**
 * 列出指定 server 下插件注册的设置项。
 *
 * @param serverSocket - 目标 server socket。
 * @returns 设置项列表（只读视图；无该 server 运行时 → 空列表）。
 */
export function listPluginSettingsItems(serverSocket: string): readonly PluginSettingsContribution[] {
  const socket = String(serverSocket ?? "").trim();
  if (!socket) return [];
  return createPluginsRuntimeStateAccess(socket).listSettingsItems();
}

export function attachPluginHostBridge(serverSocket: string, bridge: DomainRegistryHostBridge): void {
  createPluginsRuntimeStateAccess(serverSocket).setHostBridge(bridge);
}

export function detachPluginHostBridge(serverSocket: string): void {
  createPluginsRuntimeStateAccess(serverSocket).setHostBridge(null);
}

/**
 * 列出指定 server 下插件注册的发送类型。
 *
 * 说明：这是宿主发送类型下拉的**唯一**插件数据源（注册即显示）。
 * 注册时的 manifest 声明一致性校验已在注册阶段完成。
 *
 * @param serverSocket - 目标 server socket。
 * @returns 发送类型列表（无该 server 运行时或未加载插件时为空列表）。
 */
export function listPluginMessageTypes(serverSocket: string): readonly PluginMessageTypeContribution[] {
  const socket = String(serverSocket ?? "").trim();
  if (!socket) return [];
  return createPluginsRuntimeStateAccess(socket).listMessageTypes();
}

/**
 * 列出指定 server 当前可用于 chat composer 的消息 domain。
 *
 * 说明（注册即显示）：
 * - 宿主内置域（Core:Text / Core:Voice）恒定可用，不受插件注册门控影响；
 * - 插件发送类型只来自运行时注册表：插件必须调用 `ctx.messageTypes.register`
 *   且 manifest 声明了对应 domain，该 domain 才会出现在下拉中；
 * - 目录（catalog）中的 `providesDomains` 仅作声明与插件中心展示，不再作为显示依据。
 *
 * @param serverSocket - 目标 server socket。
 * @returns 可用消息 domain 列表。
 */
export function getAvailableMessageDomains(serverSocket: string): AvailablePluginMessageDomain[] {
  const socket = String(serverSocket ?? "").trim();

  const core: AvailablePluginMessageDomain = {
    id: "Core:Text",
    label: "Core:Text",
    colorVar: "--cp-domain-core",
    pluginIdHint: "core.text",
    version: "1.0.0",
  };

  // 内置语音域：与 Core:Text 同级出现在 composer 域选择器（录制 UI 作为该域的编辑器）。
  // 该域由宿主 chat feature 硬编码实现（ComposerHost.vue 的语音面板），与插件注册无关，
  // 因此恒定可用、不受插件门控。
  const coreVoice: AvailablePluginMessageDomain = {
    id: "Core:Voice",
    label: "Core:Voice",
    colorVar: "--cp-domain-core",
    pluginIdHint: "core.voice",
    version: "1.0.0",
  };

  const unique = new Map<string, AvailablePluginMessageDomain>();
  unique.set(core.id, core);
  unique.set(coreVoice.id, coreVoice);

  for (const item of listPluginMessageTypes(socket)) {
    if (unique.has(item.domain)) continue;
    unique.set(item.domain, {
      id: item.domain,
      label: item.label || item.domain,
      colorVar: item.colorVar,
      pluginIdHint: item.pluginId,
      version: item.domainVersion,
    });
  }

  return Array.from(unique.values());
}

export function resolveDomainPluginHint(serverSocket: string, domain: string): string {
  const socket = String(serverSocket ?? "").trim();
  const targetDomain = String(domain ?? "").trim();
  if (!targetDomain) return "";

  // 优先取运行时注册（注册即显示的权威来源）。
  for (const item of listPluginMessageTypes(socket)) {
    if (item.domain === targetDomain) return item.pluginId;
  }
  const runtimeBinding = createPluginsRuntimeStateAccess(socket).getBinding(targetDomain);
  if (runtimeBinding?.pluginId) return runtimeBinding.pluginId;

  // 兜底：目录声明 / domain 目录（仅用于提示文案，不参与显示判定）。
  const workspace = createPluginsWorkspaceStateAccess(socket);
  const catalog = workspace.getCatalogState().catalog;
  for (const plugin of catalog) {
    for (const item of plugin.providesDomains) {
      if (item.label === targetDomain || item.id === targetDomain) return plugin.pluginId;
    }
  }

  const domainItem = workspace.getDomainCatalogItem(targetDomain);
  if (!domainItem) return "";
  for (const provider of domainItem.providers ?? []) {
    if (provider.type === "plugin" && String(provider.pluginId ?? "").trim()) {
      return String(provider.pluginId).trim();
    }
  }
  return "";
}
