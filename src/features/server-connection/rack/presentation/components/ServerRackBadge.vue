<script setup lang="ts">
/**
 * @fileoverview ServerRackBadge.vue
 * @description server-connection/rack｜组件：服务器状态徽章（TLS 策略 / 通知模式 / 当前服务器）。
 */

import type { ServerRackBadgeTone } from "../composables/useServerRackList";

const props = withDefaults(
  defineProps<{
    /** 徽章文案。 */
    label: string;
    /** 色调：neutral（默认）/ muted / accent / info / warn。 */
    tone?: ServerRackBadgeTone;
    /** 悬浮说明（可选，默认与文案相同）。 */
    title?: string;
  }>(),
  {
    tone: "neutral",
    title: "",
  },
);
</script>

<template>
  <!-- 组件：ServerRackBadge｜职责：服务器状态徽章 -->
  <!-- 区块：<span> .cp-rackBadge -->
  <span class="cp-rackBadge" :data-tone="props.tone" :title="props.title || props.label">
    <span class="cp-rackBadge__text">{{ props.label }}</span>
  </span>
</template>

<style scoped lang="scss">
/* 样式：ServerRackBadge｜规格：11px 胶囊徽章 + 语义色调 */

/* 选择器：`.cp-rackBadge`｜用途：状态徽章容器 */
.cp-rackBadge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 8px;
  border: 1px solid var(--cp-border);
  border-radius: 999px;
  background: var(--cp-panel-muted);
  color: var(--cp-text);
  font-size: 10.5px;
  line-height: 1.4;
  white-space: nowrap;
}

/* 选择器：`.cp-rackBadge[data-tone="muted"]`｜用途：弱化语义（静音 / 不通知） */
.cp-rackBadge[data-tone="muted"] {
  color: var(--cp-text-muted);
}

/* 选择器：`.cp-rackBadge[data-tone="accent"]`｜用途：强调语义（当前服务器） */
.cp-rackBadge[data-tone="accent"] {
  border-color: color-mix(in oklab, var(--cp-accent) 34%, var(--cp-border));
  background: var(--cp-accent-soft);
  color: var(--cp-accent);
}

/* 选择器：`.cp-rackBadge[data-tone="info"]`｜用途：信息语义（信任指纹） */
.cp-rackBadge[data-tone="info"] {
  border-color: var(--cp-info-border);
  background: var(--cp-info-bg);
  color: var(--cp-info);
}

/* 选择器：`.cp-rackBadge[data-tone="warn"]`｜用途：警示语义（不安全 TLS） */
.cp-rackBadge[data-tone="warn"] {
  border-color: var(--cp-warn-border);
  background: var(--cp-warn-bg);
  color: var(--cp-warn);
}

/* 选择器：`.cp-rackBadge__text`｜用途：徽章文字（单行截断） */
.cp-rackBadge__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
