/**
 * @fileoverview plugins 运行时能力服务：ui。
 * @description
 * 把宿主 UI 桥封装为插件可用的 overlay / 工具栏注册能力，并把「设置项注册」写入
 * 当前 server 的插件设置项注册表（纯数据，由 store 投影为设置页可消费的响应式状态）。
 * 注册产生的资源通过 `ctx.effect` 绑定到插件 fiber，fiber 销毁时自动释放。
 */

import type { Context } from "@cordisjs/core";
import type { Component } from "vue";
import type {
  PluginOverlayMountHandle,
  PluginToolbarAction,
} from "@/features/plugins/domain/types/pluginRuntimeTypes";
import { isGuardDisposed, type RuntimeGuard } from "../guard";
import { createLogger } from "@/shared/utils/logger";
import type { PluginSettingsRegistry } from "../pluginSettingsRegistry";
import type { PluginUiService } from "../types";

const logger = createLogger("pluginUiService");

/**
 * 工具栏动作的归属信息（由宿主运行时服务注入，插件无法伪造）。
 */
export type PluginToolbarAttribution = {
  /** 注册方插件 id。 */
  pluginId?: string;
  /** 注册方所属 server key。 */
  serverSocket?: string;
};

/** 宿主提供的 UI 桥（由 plugins feature 内部的宿主 UI 注册中心实现）。 */
export type PluginUiBridge = {
  mountOverlay(
    component: Component,
    opts?: { zIndex?: number; props?: Record<string, unknown> },
  ): PluginOverlayMountHandle;
  registerToolbarAction(action: PluginToolbarAction, attribution?: PluginToolbarAttribution): () => void;
};

/**
 * 创建 UI 能力服务。
 *
 * @param ui 宿主 UI 桥（plugins feature 内部的宿主 UI 注册中心）。
 * @param settingsRegistry 当前 server 的插件设置项注册表；缺省时设置项注册为 no-op。
 * @param pluginCtx 插件 fiber 上下文（用于绑定自动清理）。
 * @param pluginId 插件标识（日志定位 + 设置项来源）。
 * @param serverSocket 当前 server key（工具栏动作的归属来源）。
 * @param guard 运行时守卫。
 */
export function createUiService(
  ui: PluginUiBridge,
  settingsRegistry: PluginSettingsRegistry | undefined,
  pluginCtx: Context,
  pluginId: string,
  serverSocket: string,
  guard: RuntimeGuard,
): PluginUiService {
  return {
    mountOverlay(component: Component, opts?: { zIndex?: number; props?: Record<string, unknown> }) {
      if (isGuardDisposed(guard, "ui.mountOverlay", pluginId)) {
        return { unmount: () => {}, instance: null };
      }
      const handle = ui.mountOverlay(component, opts);
      // 绑定到插件 fiber：fiber 销毁时自动卸载浮层（effect 返回值即清理函数）。
      pluginCtx.effect(() => () => handle.unmount());
      return handle;
    },
    registerToolbarAction(action: Parameters<PluginUiBridge["registerToolbarAction"]>[0]) {
      if (isGuardDisposed(guard, "ui.registerToolbarAction", pluginId)) {
        return () => {};
      }
      // 归属由宿主注入：插件无法伪造来源，宿主才能可靠地诊断与回滚。
      const cancel = ui.registerToolbarAction(action, { pluginId, serverSocket });
      pluginCtx.effect(() => cancel);
      return cancel;
    },
    registerSettingsItem(input) {
      if (isGuardDisposed(guard, "ui.registerSettingsItem", pluginId)) {
        return () => {};
      }
      if (!settingsRegistry) {
        logger.warn("Action: plugins_settings_registry_missing", { pluginId });
        return () => {};
      }
      const cancel = settingsRegistry.register(pluginId, input);
      // 绑定到插件 fiber：fiber 销毁（停用/卸载/切服务器）时设置项即刻消失。
      pluginCtx.effect(() => cancel);
      return cancel;
    },
  };
}
