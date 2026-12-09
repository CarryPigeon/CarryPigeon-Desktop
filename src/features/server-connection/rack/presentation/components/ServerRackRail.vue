<script setup lang="ts">
/**
 * @fileoverview ServerRackRail.vue
 * @description server-connection/rack｜组件：左栏服务器目录（标题 / 新增 / 搜索 / 列表 / 空状态）。
 */

import { computed } from "vue";
import { useI18n } from "vue-i18n";
import AppIcon from "@/shared/ui/AppIcon.vue";
import EmptyState from "@/shared/ui/EmptyState.vue";
import ServerRackRow from "./ServerRackRow.vue";
import type { ServerRack } from "../store";

const props = defineProps<{
  /** 过滤后的目录列表。 */
  racks: ReadonlyArray<ServerRack>;
  /** 当前工作区服务器的 socket。 */
  currentSocket: string;
  /** 右栏正在查看/编辑的 rack id。 */
  selectedId: string;
  /** 搜索关键字。 */
  query: string;
  /** 目录总数（不受搜索影响）。 */
  totalCount: number;
}>();

const emit = defineEmits<{
  /** 搜索关键字变化。 */
  (e: "update:query", value: string): void;
  /** 选中某个条目。 */
  (e: "select", id: string): void;
  /** 请求进入新增态。 */
  (e: "create"): void;
}>();

const { t } = useI18n();

/**
 * 计算空状态文案：区分「尚未添加任何服务器」与「搜索无匹配」。
 *
 * @returns 空状态标题与描述。
 */
const emptyState = computed(() =>
  props.totalCount === 0
    ? { title: t("servers_empty_title"), description: t("servers_empty_desc") }
    : { title: t("servers_no_match_title"), description: t("servers_no_match_desc") },
);

/**
 * 处理搜索框输入。
 *
 * @param event - 输入事件。
 */
function handleQueryInput(event: Event): void {
  const target = event.target;
  if (target instanceof HTMLInputElement) emit("update:query", target.value);
}
</script>

<template>
  <!-- 组件：ServerRackRail｜职责：左栏服务器目录 -->
  <!-- 区块：<aside> .cp-servers__rail -->
  <aside class="cp-servers__rail">
    <!-- 目录头：标题 + 新增 -->
    <header class="cp-servers__railHead">
      <span class="cp-servers__railTitle">{{ t("servers_rail_title") }}</span>
      <span class="cp-servers__railCount">{{ props.totalCount }}</span>
      <button
        class="cp-servers__iconBtn"
        type="button"
        :title="t('servers_add_title')"
        :aria-label="t('servers_add_title')"
        @click="emit('create')"
      >
        <AppIcon name="plus" :size="15" />
      </button>
    </header>

    <!-- 搜索 -->
    <div class="cp-servers__railSearch">
      <AppIcon class="cp-servers__railSearchIcon" name="search" :size="13" />
      <input
        class="cp-servers__railSearchInput"
        type="text"
        role="searchbox"
        :value="props.query"
        :placeholder="t('servers_search_placeholder')"
        :aria-label="t('servers_search_placeholder')"
        @input="handleQueryInput"
      />
    </div>

    <!-- 目录列表 -->
    <div class="cp-servers__railList">
      <ServerRackRow
        v-for="rack in props.racks"
        :key="rack.id"
        :rack="rack"
        :current="rack.serverSocket === props.currentSocket"
        :selected="rack.id === props.selectedId"
        @select="emit('select', $event)"
      />

      <!-- 空状态 -->
      <EmptyState v-if="props.racks.length === 0" :title="emptyState.title" :description="emptyState.description">
        <template #icon>
          <AppIcon name="plug" :size="20" />
        </template>
        <template #action>
          <button
            v-if="props.totalCount === 0"
            class="cp-servers__btn primary"
            type="button"
            @click="emit('create')"
          >
            {{ t("server_add") }}
          </button>
        </template>
      </EmptyState>
    </div>
  </aside>
</template>

<style scoped lang="scss">
/* 样式：ServerRackRail｜布局：栏头 + 搜索框 + 可滚动目录列表 */

/* 选择器：`.cp-servers__rail`｜用途：左栏容器（一张内容卡） */
.cp-servers__rail {
  @include cp-card;

  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

/* 选择器：`.cp-servers__railHead`｜用途：栏头（标题 + 计数 + 新增） */
.cp-servers__railHead {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 4px;
}

/* 选择器：`.cp-servers__railTitle`｜用途：栏头标题 */
.cp-servers__railTitle {
  @include cp-section-label;

  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 选择器：`.cp-servers__railCount`｜用途：目录计数 */
.cp-servers__railCount {
  margin-left: auto;
  font-family: var(--cp-font-mono);
  font-size: 12px;
  color: var(--cp-text-muted);
  font-variant-numeric: tabular-nums;
}

/* 选择器：`.cp-servers__iconBtn`｜用途：图标按钮（新增） */
.cp-servers__iconBtn {
  @include cp-icon-button;

  width: 26px;
  height: 26px;
  flex: 0 0 auto;
}

/* 选择器：`.cp-servers__railSearch`｜用途：搜索框容器 */
.cp-servers__railSearch {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 8px 8px;
  padding: 0 10px;
  border: 1px solid var(--cp-border);
  border-radius: var(--cp-radius-control);
  background: var(--cp-panel-muted);
}

/* 选择器：`.cp-servers__railSearch:focus-within`｜用途：搜索框聚焦反馈（输入框自身不画描边） */
.cp-servers__railSearch:focus-within {
  border-color: var(--cp-highlight-border-strong);
  box-shadow: var(--cp-focus-ring);
}

/* 选择器：`.cp-servers__railSearchIcon`｜用途：搜索图标 */
.cp-servers__railSearchIcon {
  color: var(--cp-text-light);
}

/* 选择器：`.cp-servers__railSearchInput`｜用途：搜索输入框 */
.cp-servers__railSearchInput {
  width: 100%;
  min-width: 0;
  height: 30px;
  border: 0;
  background: transparent;
  color: var(--cp-text);
  font-family: var(--cp-font-body);
  font-size: 12.5px;
  outline: none;
}

/* 选择器：`.cp-servers__railSearchInput::placeholder`｜用途：占位文案 */
.cp-servers__railSearchInput::placeholder {
  color: var(--cp-text-light);
}

/* 选择器：`.cp-servers__railList`｜用途：目录列表（内部滚动） */
.cp-servers__railList {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 6px 8px;
}

/* 选择器：`.cp-servers__railList :deep(.cp-empty)`｜用途：窄栏内空状态垂直居中，并收紧纵向留白 */
.cp-servers__railList :deep(.cp-empty) {
  margin: auto 0;
  padding: 32px 16px;
}

/* 响应式：窄窗口栏头收紧 */
@media (max-width: 1180px) {
  .cp-servers__railHead {
    padding: 8px 6px 4px;
  }

  .cp-servers__railSearch {
    margin: 4px 6px 8px;
  }
}
</style>
