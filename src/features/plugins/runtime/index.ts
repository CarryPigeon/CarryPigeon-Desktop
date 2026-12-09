/**
 * @fileoverview plugins Cordis 运行时入口。
 */

export { applyPlugin, type AppliedPlugin, type ApplyPluginDeps } from "./applyPlugin";
export { createServerRuntime, type ServerRuntime, type ServerRuntimeOptions } from "./createServerContext";
export { createDomainsRegistry, type DomainsRegistry } from "./domainsRegistry";
export { createRuntimeGuard, isGuardDisposed, type RuntimeGuard } from "./guard";
export {
  createPluginSettingsRegistry,
  PLUGIN_SETTINGS_ITEM_LIMIT_PER_PLUGIN,
  type PluginSettingsRegistry,
} from "./pluginSettingsRegistry";
export { legacyToCordis, type PluginRuntimeModuleV1 } from "./legacyAdapter";
export {
  createPluginMessageTypesRegistry,
  PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN,
  type MessageTypeComponentResolver,
  type PluginMessageTypesRegistry,
} from "./messageTypesRegistry";
export { registerPluginHostProviders, getPluginHostProviders, type PluginHostProviders } from "./hostProviders";
export { loadPluginRuntimeModule, normalizePluginRuntimeModule, type LoadedPluginRuntime } from "./loadPluginModule";
export {
  assertRequiredPermissions,
  CAPABILITY_SERVICE_NAMES,
  isServiceVisible,
  normalizePermissions,
  PERMISSIONS_BY_SERVICE,
  resolveInjectedServices,
} from "./permissions";
export { EXPOSABLE_IPC_NAMESPACES, resolveIpcPrefixes } from "./services/ipc";
export type { PluginUiBridge } from "./services/ui";
export type {
  Context,
  Plugin,
  PluginDomainsService,
  PluginFetchResponse,
  PluginIpcService,
  PluginMessagesService,
  PluginMessageTypesService,
  PluginNetworkService,
  PluginSecretStatus,
  PluginSecretsService,
  PluginServerService,
  PluginStorageService,
  PluginUiService,
} from "./types";
