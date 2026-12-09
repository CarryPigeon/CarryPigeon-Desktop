/**
 * @fileoverview pluginUiHost.ts
 * @description plugins｜宿主 UI 扩展点注册中心（工具栏动作 + 全局浮层）。
 *
 * 该模块承接插件的两类宿主 UI 扩展点：
 * - **工具栏动作**：全局聚合（不按 server 隔离），每条记录带 pluginId / serverSocket 归属；
 * - **全局浮层**：注册表与宿主挂载函数解耦，宿主页面反复挂载/卸载时按注册顺序重放。
 *
 * 归属说明：工具栏动作为**全局**语义——A 服务器启用的插件其入口会出现在 B 服务器，
 * 这是本轮明确保留的既有行为，不要按缺陷处理；但每条记录都带归属信息，便于诊断与回滚。
 *
 * 下沉背景：plugins feature 不得反向 import 其它 feature（feature 边界约束），
 * 因此「宿主 UI 扩展点的注册中心」由 plugins 自己持有，宿主页面通过公共 API 反向绑定。
 */

import { markRaw, reactive } from "vue";
import type { Component } from "vue";
import type {
  PluginOverlayMountHandle,
  PluginRegisteredToolbarAction,
  PluginToolbarAction,
} from "@/features/plugins/domain/types/pluginRuntimeTypes";
import type { PluginUiBridge } from "@/features/plugins/runtime";
import { createLogger } from "@/shared/utils/logger";

const logger = createLogger("pluginUiHost");

/** 工具栏动作响应式列表：PluginToolbarSlot 渲染它。 */
export const toolbarActions = reactive<PluginRegisteredToolbarAction[]>([]);

/** 工具栏动作注册序号（全局单调递增，用于唯一渲染 key）。 */
let toolbarSeq = 0;

/** 浮层宿主提供的挂载函数（`PluginOverlayHost` 的 expose.mount）。 */
type OverlayMountFn = (
  c: Component,
  opts?: { zIndex?: number; props?: Record<string, unknown> },
) => PluginOverlayMountHandle;

/**
 * 浮层注册请求：插件只注册一次，宿主页面可能反复挂载/卸载。
 *
 * 说明：`handle` 指向“当前宿主实例”的挂载句柄；宿主卸载时置空，
 * 重新挂载时（`bindOverlayMount`）按注册顺序重放到新宿主。
 */
type OverlayRegistration = {
  id: number;
  component: Component;
  opts?: { zIndex?: number; props?: Record<string, unknown> };
  handle: PluginOverlayMountHandle | null;
};

/** 浮层注册表（模块级）：插件作用域在插件激活时注册，与宿主页面生命周期解耦。 */
const overlayRegistrations = new Map<number, OverlayRegistration>();
let overlaySeq = 0;

/** 当前已挂载的浮层宿主（未挂载时为 null）。 */
let overlayMount: OverlayMountFn | null = null;

/**
 * 绑定/解绑浮层宿主，并把既有插件浮层注册重放到新宿主。
 *
 * 背景：插件只在 activate 时调用一次 `host.mountOverlay`，而承载浮层的页面
 * （ChatCenter）会随「聊天 / 插件中心 / 设置」切换反复挂载与卸载。
 * 若把注册结果只留在组件实例里，离开页面即丢失，插件持有的句柄指向已销毁的列表，
 * 返回聊天后工具栏入口静默失效（现象：访问一次插件中心，「AI 总结」「群通知」按钮点不动）。
 * 因此注册表放在模块级，宿主挂载时重放、卸载时置空（句柄的 `instance` getter 实时读取）。
 *
 * @param fn - 浮层挂载函数；传 `null` 表示宿主已卸载。
 * @returns 无返回值。
 */
export function bindOverlayMount(fn: OverlayMountFn | null): void {
  overlayMount = fn;
  if (!fn) {
    for (const registration of overlayRegistrations.values()) registration.handle = null;
    return;
  }
  for (const registration of overlayRegistrations.values()) {
    registration.handle = fn(registration.component, registration.opts);
  }
}

/**
 * 宿主 UI 桥实现：工具栏动作注册 + 全局浮层挂载。
 *
 * 说明：这是插件运行时注入 `ctx.ui` 的唯一宿主实现，位于 plugins feature 内部，
 * 避免 plugins 反向依赖 chat feature。
 */
export const pluginUiHostBridge: PluginUiBridge = {
  mountOverlay(component, opts) {
    const id = ++overlaySeq;
    // 宿主页面尚未挂载（例如插件在插件中心启用）：先登记注册，宿主挂载时重放，注册不丢失。
    if (!overlayMount) {
      logger.info("Action: plugins_ui_overlay_deferred_until_host_ready", {
        pending: overlayRegistrations.size + 1,
      });
    }
    const registration: OverlayRegistration = {
      id,
      component: markRaw(component),
      opts,
      handle: overlayMount ? overlayMount(component, opts) : null,
    };
    overlayRegistrations.set(id, registration);
    return {
      // 句柄不直接暴露宿主实例：instance 经注册表实时读取，宿主重挂载后自动指向新实例。
      get instance() {
        return registration.handle?.instance ?? null;
      },
      unmount: () => {
        registration.handle?.unmount();
        registration.handle = null;
        overlayRegistrations.delete(id);
      },
    };
  },
  registerToolbarAction(action: PluginToolbarAction, attribution) {
    const pluginId = String(attribution?.pluginId ?? "").trim();
    const serverSocket = String(attribution?.serverSocket ?? "").trim();
    toolbarSeq += 1;
    const base = { ...action };
    // markRaw：icon 是插件传入的组件定义，push 进 reactive 数组会被深度代理，
    // 渲染 <component :is="a.icon"> 时触发「Component made reactive」告警。
    // 在注册边界统一标记为不可代理，PluginToolbarSlot 无需感知。
    if (base.icon) base.icon = markRaw(base.icon);
    const entry: PluginRegisteredToolbarAction = {
      ...base,
      pluginId,
      serverSocket,
      seq: toolbarSeq,
    };
    toolbarActions.push(entry);
    return () => {
      // 按条目身份删除：工具栏为全局聚合，同一插件可能在多个 server 注册出同 id 的多条记录，
      // 按 id 删除会误删其它 server 的条目。
      const index = toolbarActions.indexOf(entry);
      if (index >= 0) toolbarActions.splice(index, 1);
    };
  },
};

/**
 * 反注册某插件的工具栏动作（插件 apply 失败 / 停用时的兜底清理）。
 *
 * 说明：工具栏为全局聚合，同一插件可在多个 server 各注册一条；
 * 因此兜底清理必须带上 server 维度，否则会误删其它 server 的入口。
 *
 * @param pluginId - 目标插件 id。
 * @param serverSocket - 目标 server key；缺省时清理该插件的全部条目。
 * @returns 无返回值。
 */
export function unregisterToolbarActionsByPlugin(pluginId: string, serverSocket?: string): void {
  const id = String(pluginId ?? "").trim();
  if (!id) return;
  const socket = serverSocket === undefined ? null : String(serverSocket).trim();
  for (let i = toolbarActions.length - 1; i >= 0; i -= 1) {
    const entry = toolbarActions[i];
    if (entry.pluginId !== id) continue;
    if (socket !== null && entry.serverSocket !== socket) continue;
    toolbarActions.splice(i, 1);
  }
}

/**
 * 清空浮层注册表（仅供测试重置模块级单例）。
 *
 * @returns 无返回值。
 */
export function resetOverlayRegistrations(): void {
  for (const registration of overlayRegistrations.values()) registration.handle?.unmount();
  overlayRegistrations.clear();
  overlayMount = null;
  overlaySeq = 0;
}
