/**
 * @fileoverview markdown 插件入口（Cordis v2 契约）。
 * @description
 * 提供 domain "markdown"（version "1"）的 renderer 与 composer：
 * - `ctx.domains.renderer("markdown", ...)` 渲染 { text } 消息（安全 markdown，无 innerHTML）；
 * - `ctx.domains.composer("markdown", ...)` 提供编辑 + 预览，submit 事件携带宿主契约 payload；
 * - `ctx.messageTypes.register("markdown", ...)` 注册为宿主发送类型（注册即显示）：
 *   只有注册后，该 domain 才会出现在聊天输入区的消息类型下拉中。
 */

import { defineComponent, h } from "vue";
import type { Context } from "@/features/plugins/sdk";
import { markdownManifest } from "./manifest";
import MarkdownMessage from "./components/MarkdownMessage.vue";
import MarkdownComposer from "./components/MarkdownComposer.vue";
import { translate } from "./i18n";
import { createLogger } from "./shared/logger";
import "./styles/markdown.css";

const logger = createLogger("plugin");

export const name = "markdown";
export const manifest = markdownManifest;
/** 需要 domain 注册能力、发送类型注册能力与服务器上下文。 */
export const inject = ["domains", "server", "messageTypes"];

export function apply(ctx: Context): void {
  ctx.domains.renderer("markdown", MarkdownMessage);
  const composer = defineComponent({
    name: "LocalizedMarkdownComposer",
    inheritAttrs: false,
    setup(_, { attrs }) {
      const readLanguage = () => ctx.server.lang;
      return () => h(MarkdownComposer, { ...attrs, readLanguage });
    },
  });
  ctx.domains.composer("markdown", composer);
  // 发送类型注册（注册即显示）：只有注册后该 domain 才会出现在宿主输入区的类型下拉。
  ctx.messageTypes?.register({
    domain: "markdown",
    label: () => translate(ctx.server.lang, "typeLabel"),
    component: composer,
  });
  logger.info("markdown_plugin_activated", { pluginId: ctx.server.serverId });
}
