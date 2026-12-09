<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "@/shared/utils/toast";
import type { PluginChatContext, PluginRegisteredToolbarAction } from "@/features/plugins/api-types";

const props = defineProps<{ actions: PluginRegisteredToolbarAction[]; chatContext?: PluginChatContext }>();
const { t } = useI18n();
function actionName(action: PluginRegisteredToolbarAction): string {
  let accessibleName: string | undefined;
  try {
    accessibleName = typeof action.ariaLabel === "function" ? action.ariaLabel() : action.ariaLabel;
  } catch {
    // 插件翻译回调失败时，其他工具栏入口仍可渲染。
  }
  return (typeof accessibleName === "string" ? accessibleName.trim() : "") || labelOf(action) || t("plugin_default_title");
}

async function invokeAction(action: PluginRegisteredToolbarAction): Promise<void> {
  try {
    await action.onClick(props.chatContext ?? { channelId: "" });
  } catch {
    toast.warning(t("plugin_action_unavailable", { action: actionName(action) }));
  }
}
const buttons = computed(() =>
  [...props.actions]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((action) => ({ action, label: labelOf(action), name: actionName(action) })),
);

/**
 * 渲染 key：工具栏动作为全局聚合，同一插件可在多个 server 各注册一条（id 相同），
 * 因此 key 必须由「插件 + 动作 id + 宿主注册序号」唯一化，否则会触发 Vue key 冲突。
 *
 * @param action - 工具栏动作记录。
 * @returns 唯一渲染 key。
 */
function keyOf(action: PluginRegisteredToolbarAction): string {
  return `${action.pluginId}:${action.id}:${action.seq}`;
}

/** 入口标签：插件通常只注册图标，空白/缺失标签都按"无标签"处理。 */
function labelOf(action: PluginRegisteredToolbarAction): string {
  return String(action.label ?? "").trim();
}
</script>

<template>
  <span class="plugin-toolbar-slot">
    <t-button
      v-for="{ action, label, name } in buttons"
      :key="keyOf(action)"
      class="plugin-toolbar-slot__btn"
      :class="{ 'plugin-toolbar-slot__btn--iconOnly': label.length === 0 }"
      size="small"
      variant="text"
      :title="name"
      :aria-label="name"
      @click="invokeAction(action)"
    >
      <template v-if="action.icon" #icon><component :is="action.icon" /></template>
      <!-- 无标签时不输出默认插槽：模板里的空白/空插值会变成只含空格的文本节点，
          被 TDesign 当成"有文本"，导致图标入口多出 8px 文本槽、按钮变宽且图标不居中。 -->
      <template v-if="label">{{ label }}</template>
    </t-button>
  </span>
</template>

<style scoped>
.plugin-toolbar-slot {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

/* 工具栏入口：无外框图标按钮。
   TDesign 的 outline 变体自带可见边框+底色（顶栏里显得每个图标都套了个框），
   故改用 text 变体，并把内边距/圆角/悬停反馈对齐宿主顶栏的图标按钮（32×32、10px 圆角、6px 间距）。 */
.plugin-toolbar-slot .plugin-toolbar-slot__btn {
  height: auto;
  min-width: auto;
  padding: 8px;
  line-height: 1;
  border-radius: var(--cp-radius-sm);
}

/* 图标入口（插件只注册图标时）：固定 32×32 且内边距归零，
   让悬停/聚焦底色以图标为中心，与相邻的固定/搜索/设置/@提醒图标按钮完全一致。 */
.plugin-toolbar-slot .plugin-toolbar-slot__btn--iconOnly {
  width: 32px;
  height: 32px;
  padding: 0;
}

.plugin-toolbar-slot .plugin-toolbar-slot__btn:hover,
.plugin-toolbar-slot .plugin-toolbar-slot__btn:focus-visible {
  background-color: var(--cp-hover-bg);
  border-color: var(--cp-border);
  color: var(--cp-text);
  transform: none;
}
</style>
