<script setup lang="ts">
/**
 * @fileoverview ServerRackRow.vue
 * @description server-connection/rack｜组件：服务器目录单行（LED / 名称 / 地址 / 徽章 / 置顶标记）。
 */

import { computed } from "vue";
import { useI18n } from "vue-i18n";
import AppIcon from "@/shared/ui/AppIcon.vue";
import ServerRackBadge from "./ServerRackBadge.vue";
import type { ServerRack } from "../store";
import {
  TLS_BADGE_LABEL_KEYS,
  TLS_BADGE_TITLE_KEYS,
  tlsBadgeTone,
} from "../composables/useServerRackList";

const props = defineProps<{
  /** 服务器条目。 */
  rack: ServerRack;
  /** 是否为当前工作区服务器。 */
  current: boolean;
  /** 是否为右栏正在查看/编辑的对象。 */
  selected: boolean;
}>();

const emit = defineEmits<{
  /** 点击行：请求右栏切换到该条目。 */
  select: [id: string];
}>();

const { t } = useI18n();

/**
 * 计算行内 TLS 徽章：仅非默认策略才展示，避免给每一行增加噪音。
 *
 * @returns 徽章展示信息；null 表示不展示。
 */
const tlsBadge = computed(() => {
  const kind = props.rack.tlsPolicy;
  if (kind === "strict") return null;
  return {
    label: t(TLS_BADGE_LABEL_KEYS[kind]),
    title: t(TLS_BADGE_TITLE_KEYS[kind]),
    tone: tlsBadgeTone(kind),
  };
});
</script>

<template>
  <!-- 组件：ServerRackRow｜职责：服务器目录行 -->
  <!-- 区块：<button> .cp-rackRow -->
  <button
    class="cp-rackRow"
    type="button"
    :data-current="String(props.current)"
    :data-selected="String(props.selected)"
    :aria-current="props.current ? 'true' : undefined"
    :aria-selected="props.selected ? 'true' : undefined"
    @click="emit('select', props.rack.id)"
  >
    <!-- 当前工作区服务器指示灯 -->
    <span class="cp-rackRow__led" :data-on="String(props.current)" aria-hidden="true"></span>

    <!-- 名称与地址 -->
    <span class="cp-rackRow__main">
      <span class="cp-rackRow__name">{{ props.rack.name }}</span>
      <span class="cp-rackRow__socket">{{ props.rack.serverSocket }}</span>
    </span>

    <!-- 状态标记 -->
    <span class="cp-rackRow__flags">
      <ServerRackBadge
        v-if="tlsBadge"
        :label="tlsBadge.label"
        :tone="tlsBadge.tone"
        :title="tlsBadge.title"
      />
      <AppIcon
        v-if="props.rack.pinned"
        class="cp-rackRow__pin"
        name="pin-filled"
        :size="13"
        :title="t('rack_pinned')"
      />
    </span>
  </button>
</template>

<style scoped lang="scss">
/* 样式：ServerRackRow｜规格：46px 紧凑行，选中描边 / 当前 accent 底 + 左竖条 */

/* 选择器：`.cp-rackRow`｜用途：目录行容器 */
.cp-rackRow {
  width: 100%;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 46px;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: var(--cp-radius-sm);
  background: transparent;
  color: var(--cp-text);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--cp-fast) var(--cp-ease),
    border-color var(--cp-fast) var(--cp-ease);
}

/* 行 hover 只变底色，不做位移 */
.cp-rackRow:hover {
  background: var(--cp-hover-bg);
}

/* 选择器：`.cp-rackRow:focus-visible`｜用途：键盘焦点环 */
.cp-rackRow:focus-visible {
  outline: 2px solid var(--cp-highlight-border-strong);
  outline-offset: 1px;
}

/* 选择器：`.cp-rackRow[data-selected="true"]`｜用途：右栏正在查看的条目 */
.cp-rackRow[data-selected="true"] {
  border-color: var(--cp-highlight-border);
}

/* 选择器：`.cp-rackRow[data-current="true"]`｜用途：当前工作区服务器 */
.cp-rackRow[data-current="true"] {
  background: var(--cp-accent-soft);
  box-shadow: inset 2px 0 0 var(--cp-accent);
}

/* 选择器：`.cp-rackRow__led`｜用途：当前服务器指示灯 */
.cp-rackRow__led {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--cp-domain-unknown);
  box-shadow: 0 0 0 3px transparent;
  transition: background-color var(--cp-fast) var(--cp-ease);
}

/* 选择器：`.cp-rackRow__led[data-on="true"]`｜用途：当前服务器（实心 accent） */
.cp-rackRow__led[data-on="true"] {
  background: var(--cp-accent);
  box-shadow: 0 0 0 3px var(--cp-accent-soft);
}

/* 选择器：`.cp-rackRow__main`｜用途：名称与地址列 */
.cp-rackRow__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* 选择器：`.cp-rackRow__name`｜用途：服务器名称（单行截断） */
.cp-rackRow__name {
  font-family: var(--cp-font-display);
  font-weight: 700;
  font-size: 13px;
  line-height: 1.3;
  color: var(--cp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 选择器：`.cp-rackRow__socket`｜用途：服务器地址（等宽单行截断） */
.cp-rackRow__socket {
  font-family: var(--cp-font-mono);
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--cp-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 选择器：`.cp-rackRow__flags`｜用途：右侧状态标记 */
.cp-rackRow__flags {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  min-width: 0;
}

/* 选择器：`.cp-rackRow__pin`｜用途：置顶标记（warn 语义） */
.cp-rackRow__pin {
  color: var(--cp-warn);
}
</style>
