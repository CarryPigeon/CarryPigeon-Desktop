/**
 * @fileoverview plugins Feature 对外公共 API。
 * @description
 * 默认通过 object-capability 公开公共能力。
 *
 * 边界约定：
 * - 跨 feature 运行时能力通过本文件导出；
 * - 跨 feature 类型约束通过 `src/features/plugins/api-types.ts` 导出；
 * - `plugins/presentation/*`、`plugins/di/*`、`plugins/data/*` 等路径均属于 feature 内部实现。
 */

import { startPluginsRuntime as startPluginsRuntimeInternal } from "./application/startPluginsRuntime";
import { stopPluginsRuntime as stopPluginsRuntimeInternal } from "./application/stopPluginsRuntime";
import { resolveLatestPluginCatalogVersion as resolveLatestPluginCatalogVersionInternal } from "./domain/types/pluginTypes";
import { createRuntimeLeaseController } from "@/shared/utils/runtimeLease";
import {
  createPluginsWorkspaceCapabilities as createPluginsWorkspaceCapabilitiesInternal,
  listInstalledPlugins as listInstalledPluginsInternal,
  refreshDomainCatalog as refreshDomainCatalogInternal,
} from "./internal/workspaceAccess";
import {
  resolvePluginDisplayNames as resolvePluginDisplayNamesInternal,
} from "./internal/pluginDisplayNameAccess";
import {
  attachPluginHostBridge as attachPluginHostBridgeInternal,
  detachPluginHostBridge as detachPluginHostBridgeInternal,
  ensurePluginRuntimeLoaded as ensurePluginRuntimeLoadedInternal,
  getAvailableMessageDomains as getAvailableMessageDomainsInternal,
  getPluginRuntimeCapabilities as getPluginRuntimeCapabilitiesInternal,
  listPluginSettingsItems as listPluginSettingsItemsInternal,
  resolveDomainPluginHint as resolveDomainPluginHintInternal,
} from "./internal/runtimeAccess";
import type { PluginsCapabilities } from "./api-types";

const pluginsRuntimeLeaseController = createRuntimeLeaseController({
  start(): Promise<void> {
    return Promise.resolve().then(() => {
      startPluginsRuntimeInternal();
    });
  },
  stop(): Promise<void> {
    return stopPluginsRuntimeInternal();
  },
});

export function createPluginsCapabilities(): PluginsCapabilities {
  return {
    workspace: {
      createCapabilities: createPluginsWorkspaceCapabilitiesInternal,
    },
    catalog: {
      resolveLatestVersion: resolveLatestPluginCatalogVersionInternal,
    },
    runtime: {
      acquireLease() {
        return pluginsRuntimeLeaseController.acquireLease();
      },
    },
    forServer(serverSocket) {
      return {
        listInstalledPlugins() {
          return listInstalledPluginsInternal(serverSocket);
        },
        refreshDomainCatalog() {
          return refreshDomainCatalogInternal(serverSocket);
        },
        ensureRuntimeLoaded() {
          return ensurePluginRuntimeLoadedInternal(serverSocket);
        },
        getRuntimeCapabilities() {
          return getPluginRuntimeCapabilitiesInternal(serverSocket);
        },
        listPluginSettingsItems() {
          return listPluginSettingsItemsInternal(serverSocket);
        },
        resolvePluginDisplayNames(pluginIds, options) {
          return resolvePluginDisplayNamesInternal(serverSocket, pluginIds, options);
        },
        attachHostBridge(bridge) {
          attachPluginHostBridgeInternal(serverSocket, bridge);
        },
        detachHostBridge() {
          detachPluginHostBridgeInternal(serverSocket);
        },
        getAvailableMessageDomains() {
          return getAvailableMessageDomainsInternal(serverSocket);
        },
        resolveDomainPluginHint(domain) {
          return resolveDomainPluginHintInternal(serverSocket, domain);
        },
      };
    },
  };
}

let pluginsCapabilitiesSingleton: PluginsCapabilities | null = null;

export function getPluginsCapabilities(): PluginsCapabilities {
  if (pluginsCapabilitiesSingleton) return pluginsCapabilitiesSingleton;
  pluginsCapabilitiesSingleton = createPluginsCapabilities();
  return pluginsCapabilitiesSingleton;
}

/**
 * 通用插件 UI 挂载点（Task 4）。
 *
 * 说明：
 * - 这两个组件原本位于 `plugins/presentation/*`（feature 内部实现）；
 * - 此处经公共 API 透出，供 chat 等宿主 feature 跨 feature 渲染，
 *   避免宿主直接 deep import 到 `plugins/presentation/*`。
 */
export { default as PluginOverlayHost } from "./presentation/components/PluginOverlayHost.vue";
export { default as PluginToolbarSlot } from "./presentation/components/PluginToolbarSlot.vue";

/**
 * 宿主 UI 扩展点注册中心（工具栏动作 + 浮层绑定）。
 *
 * 说明：这些符号原本位于 chat feature 内部，plugins 反向 import 会违反 feature 边界；
 * 现下沉到 plugins 自己持有，宿主页面经本公共 API 反向绑定。
 */
export {
  bindOverlayMount,
  toolbarActions,
  unregisterToolbarActionsByPlugin,
} from "./presentation/hostBridge/pluginUiHost";

/**
 * 宿主能力 provider 注册槽位。
 *
 * 说明：部分宿主能力是宿主全局的（如读取当前活动聊天频道的消息），由宿主 feature
 * 在应用级装配点注册，插件运行时按需读取——避免 plugins 反向 import 其它 feature。
 */
export {
  getPluginHostProviders,
  registerPluginHostProviders,
  type PluginHostProviders,
} from "./runtime/hostProviders";

// 跨 feature 类型约束（如插件工具栏实时频道上下文）经公共 API 透出。
export type { PluginChatContext } from "./api-types";
