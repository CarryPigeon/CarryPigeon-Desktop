/**
 * @fileoverview chat Feature 对外公共 API。
 * @description
 * 聚合 room-session、message-flow、room-governance 三个子域能力。
 *
 * 边界约定：
 * - 跨 feature 仅通过本文件访问 chat 能力；
 * - `chat/presentation/*`、`chat/application/*`、`chat/domain/*`、`chat/data/*` 与各子域内部目录都属于 feature 内部边界，不作为跨 feature 稳定入口。
 */

import { registerPluginHostProviders } from "@/features/plugins/api";
import { chatPluginMessagesBridge } from "@/features/chat/presentation/plugins/chatPluginMessagesBridge";
import { createMessageFlowCapabilities } from "../message-flow/api";
import { createRoomGovernanceCapabilities } from "../room-governance/api";
import { createRoomSessionCapabilities } from "../room-session/api";
import { getActiveChatServerSocket } from "../composition/serverWorkspaceAdapter";
import type { ChatCapabilities, UnreadMessagePreview } from "./api-types";

export { decideNotification } from "../message-flow/domain/usecases/notificationDecider";
export { sendDesktopNotification } from "../message-flow/domain/usecases/notificationSender";

let cachedChatCapabilities: ChatCapabilities | null = null;

/**
 * 组装 chat feature 的公共 capability 对象（不缓存）。
 *
 * 说明：
 * - 返回值只公开跨 feature 真正需要的稳定能力面；
 * - 子域内部 store/runtime 细节保持封装在 feature 内部。
 *
 * 分组原因：
 * - `session` 负责会话与当前频道切换语义；
 * - `messageFlow` 负责时间线与 composer；
 * - `governance` 负责成员/申请/封禁/频道治理。
 */
export function createChatCapabilities(): ChatCapabilities {
  const roomSessionCapabilities = createRoomSessionCapabilities();
  const messageFlowCapabilities = createMessageFlowCapabilities();
  const roomGovernanceCapabilities = createRoomGovernanceCapabilities();

  return {
    session: {
      directory: roomSessionCapabilities.directory,
      currentChannel: roomSessionCapabilities.currentChannel,
    },
    messageFlow: {
      currentChannel: messageFlowCapabilities.currentChannel,
      composer: messageFlowCapabilities.composer,
      forChannel: messageFlowCapabilities.forChannel,
    },
    governance: {
      currentChannel: roomGovernanceCapabilities.currentChannel,
      createChannel: roomGovernanceCapabilities.createChannel,
      forChannel: roomGovernanceCapabilities.forChannel,
    },

    getUnreadMessagePreviews(maxCount: number) {
      const snapshot = roomSessionCapabilities.directory.getSnapshot();
      const channels = snapshot.allChannels;
      const items: UnreadMessagePreview[] = [];
      for (const ch of channels) {
        if (ch.unread <= 0) continue;
        items.push({
          messageId: "",
          senderName: ch.name,
          textPreview: ch.brief || `${ch.unread} 条未读消息`,
          channelName: ch.name,
          channelId: ch.id,
          timeMs: Date.now(),
          mentionedMe: false,
        });
      }
      return items.sort((a, b) => b.timeMs - a.timeMs).slice(0, maxCount);
    },

    getServerSocket() {
      return getActiveChatServerSocket();
    },
  };
}

/**
 * 获取 chat feature 的应用级 capability 单例访问器。
 *
 * 适用场景：
 * - app composition root
 * - 需要跨 feature 复用 chat 能力的上层模块
 *
 * 不适用场景：
 * - chat feature 内部子模块之间相互调用
 *   这些场景应继续走内部 runtime / application 边界，而不是回绕公共 API。
 */
export function getChatCapabilities(): ChatCapabilities {
  if (!cachedChatCapabilities) {
    cachedChatCapabilities = createChatCapabilities();
  }
  return cachedChatCapabilities;
}

/**
 * 注册 chat 提供的插件宿主能力（当前频道消息读取）。
 *
 * 说明：
 * - 插件的宿主 UI 扩展点（工具栏动作 / 浮层）已下沉到 plugins feature 自持，
 *   chat 不再是这些符号的出口；
 * - 「读取当前频道消息」依赖 chat 视图状态，无法下沉，故由 chat 在**应用级装配点**
 *   主动注册给插件运行时（避免 plugins 反向 import chat）。
 *
 * @returns 反注册函数。
 */
export function registerChatPluginMessagesProvider(): () => void {
  return registerPluginHostProviders({ messages: chatPluginMessagesBridge });
}

/**
 * 插件频道消息读取桥（`host.messages`，"messages:read" 权限门控）。
 *
 * 说明：插件只能读取**当前频道**已载入的消息；`loadMoreHistory` 由插件在用户显式动作下调用。
 * 这些符号经 chat 公共 API 透出，供 plugins 运行时注入，避免 plugins 直接接触 chat 内部 store。
 */
export { chatPluginMessagesBridge };
