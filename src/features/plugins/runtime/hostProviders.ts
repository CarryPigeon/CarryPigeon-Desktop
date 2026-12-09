/**
 * @fileoverview plugins 运行时：宿主能力 provider 注册槽位。
 * @description
 * 某些宿主能力是**宿主全局**的（而非 per-server）：例如「读取当前活动聊天频道的消息」
 * 读的是聊天视图的全局状态，与具体 server 无关。这类能力由宿主 feature 在应用级
 * 装配点注册到本槽位，插件运行时按需读取。
 *
 * 背景：plugins feature 不得反向 import 其它 feature（feature 边界约束），
 * 因此宿主能力的提供方改为「注册」而不是「被 import」。
 *
 * 注册时机要求：必须早于任何插件加载（在插件中心启用插件时聊天页可能未打开），
 * 否则插件会拿到不可用的能力。
 */

import type { PluginMessagesApi } from "@/features/plugins/domain/types/pluginRuntimeTypes";

/**
 * 宿主提供的全局能力集合。
 */
export type PluginHostProviders = {
  /**
   * 当前频道消息读取能力（对应插件的 `messages:read` 权限）。
   */
  messages?: PluginMessagesApi;
};

let providers: PluginHostProviders = {};

/**
 * 注册宿主全局能力。
 *
 * @param next - 待注册的能力集合（与既有能力浅合并）。
 * @returns 反注册函数（恢复为注册前的状态）。
 */
export function registerPluginHostProviders(next: PluginHostProviders): () => void {
  const previous = providers;
  providers = { ...previous, ...next };
  return () => {
    providers = previous;
  };
}

/**
 * 读取当前已注册的宿主全局能力。
 *
 * @returns 能力集合（未注册时为空对象）。
 */
export function getPluginHostProviders(): PluginHostProviders {
  return providers;
}
