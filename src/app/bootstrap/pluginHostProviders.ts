/**
 * @fileoverview pluginHostProviders.ts
 * @description 应用级装配：把宿主 feature 提供的能力注册给插件运行时。
 *
 * 背景：plugins feature 不得反向 import 其它 feature（feature 边界约束），
 * 因此「读取当前活动聊天频道的消息」这类宿主全局能力改由**提供方主动注册**。
 *
 * 时机约束：必须在任何插件加载之前完成注册——否则「在插件中心启用插件」
 * （聊天页可能未打开）会让插件拿不到该能力。
 */

import { registerChatPluginMessagesProvider } from "@/features/chat/public/api";

/**
 * 注册宿主能力 provider。
 *
 * @returns 反注册函数（整体撤销注册）。
 */
export function registerPluginHostCapabilities(): () => void {
  return registerChatPluginMessagesProvider();
}
