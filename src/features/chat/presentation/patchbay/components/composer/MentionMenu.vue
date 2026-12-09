<script setup lang="ts">
/**
 * @fileoverview MentionMenu.vue
 * @description chat｜组件：@ 提及候选浮层。
 *              Teleport 到 body + fixed 定位：与 DomainSelector 同范式，避开 composer 的
 *              overflow 裁切与折叠态 inert（菜单留在 composer 内部时会出现「看得见点不动」）。
 */

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from "vue";
import { useI18n } from "vue-i18n";
import AvatarBadge from "@/shared/ui/AvatarBadge.vue";
import type { MentionMenuItem } from "./mention";

const props = defineProps<{
  /** 定位锚点（composer 根元素）。 */
  anchor: HTMLElement | null;
  items: MentionMenuItem[];
  activeIndex: number;
}>();

const emit = defineEmits<{
  (e: "select", item: MentionMenuItem): void;
  (e: "update:activeIndex", index: number): void;
  (e: "close"): void;
}>();

const { t } = useI18n();

/** 与视口边缘的最小安全间距（px）。 */
const VIEWPORT_MARGIN = 8;
/** 列表与锚点之间的间距（px）。 */
const ANCHOR_GAP = 6;
/** 列表宽度区间（px）：窄于 composer 时不跟随塌缩，宽于上限时保持紧凑。 */
const MIN_WIDTH = 240;
const MAX_WIDTH = 320;
/** 列表高度区间（px）。 */
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 280;

const listEl = ref<HTMLElement | null>(null);
/** 列表内联样式：定位前先隐藏，避免按未钳制坐标闪现一帧。 */
const listStyle = ref<CSSProperties>({ visibility: "hidden" });
/** 指针按下已处理过选中：随后的 click 不再重复派发。 */
let pickedByPointer = false;

const memberRows = computed(() => props.items.map((item, index) => ({ item, index })).filter((row) => row.item.kind === "member"));
const systemRows = computed(() => props.items.map((item, index) => ({ item, index })).filter((row) => row.item.kind === "system"));

function itemId(index: number): string {
  return "cp-mention-item-" + index;
}

/**
 * 测量锚点与列表，按视口钳制位置（上方空间不足时改到锚点下方）。
 *
 * @returns 无返回值。
 */
function applyPlacement(): void {
  const anchor = props.anchor;
  const list = listEl.value;
  if (!anchor || !list) return;

  const rect = anchor.getBoundingClientRect();
  const viewportW = window.innerWidth || 1024;
  const viewportH = window.innerHeight || 768;

  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, rect.width), viewportW - VIEWPORT_MARGIN * 2);
  const spaceAbove = rect.top - ANCHOR_GAP - VIEWPORT_MARGIN;
  const spaceBelow = viewportH - rect.bottom - ANCHOR_GAP - VIEWPORT_MARGIN;
  const natural = list.scrollHeight || list.getBoundingClientRect().height;
  const placeUp = spaceAbove >= Math.min(natural, MAX_HEIGHT) || spaceAbove >= spaceBelow;
  const maxHeight = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, placeUp ? spaceAbove : spaceBelow));
  const height = Math.min(natural, maxHeight);
  const top = placeUp ? rect.top - ANCHOR_GAP - height : rect.bottom + ANCHOR_GAP;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, viewportW - width - VIEWPORT_MARGIN));

  listStyle.value = {
    visibility: "visible",
    left: left + "px",
    top: Math.max(VIEWPORT_MARGIN, top) + "px",
    width: width + "px",
    maxHeight: maxHeight + "px",
  };
}

/**
 * 指针按下即选中（阻止默认行为，文本域不失焦）。
 *
 * @param index - 行下标。
 * @returns 无返回值。
 */
function handlePointerPick(index: number): void {
  const item = props.items[index];
  if (!item || item.disabled) return;
  pickedByPointer = true;
  emit("select", item);
}

/**
 * click 兜底：键盘 / 辅助技术激活时没有 mousedown，需要单独处理；
 * 已由 mousedown 处理过的 click 直接跳过，避免重复派发。
 *
 * @param index - 行下标。
 * @returns 无返回值。
 */
function handleClickPick(index: number): void {
  if (pickedByPointer) {
    pickedByPointer = false;
    return;
  }
  const item = props.items[index];
  if (!item || item.disabled) return;
  emit("select", item);
}

/**
 * 点击浮层外部时收起（点击浮层自身不处理）。
 *
 * @param e - 原生指针事件。
 * @returns 无返回值。
 */
function handleGlobalPointerDown(e: PointerEvent): void {
  const target = e.target as Node | null;
  if (!target) return;
  if (listEl.value?.contains(target)) return;
  emit("close");
}

function scrollActiveIntoView(): void {
  const el = listEl.value?.querySelector<HTMLElement>('[data-active="true"]');
  if (typeof el?.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
}

onMounted(() => {
  window.addEventListener("pointerdown", handleGlobalPointerDown, true);
  window.addEventListener("resize", applyPlacement);
  window.addEventListener("scroll", applyPlacement, true);
  void nextTick(applyPlacement);
});

onBeforeUnmount(() => {
  window.removeEventListener("pointerdown", handleGlobalPointerDown, true);
  window.removeEventListener("resize", applyPlacement);
  window.removeEventListener("scroll", applyPlacement, true);
});

watch(
  () => props.items.length,
  () => {
    void nextTick(applyPlacement);
  },
);

watch(
  () => props.activeIndex,
  () => {
    void nextTick(scrollActiveIntoView);
  },
);
</script>

<template>
  <!-- 组件：MentionMenu｜职责：@ 提及候选浮层（成员 + 系统提及） -->
  <teleport to="body">
    <div ref="listEl" class="cp-mentionMenu" :style="listStyle" role="listbox" :aria-label="t('mention_menu_label')">
      <div v-if="memberRows.length" class="cp-mentionMenu__group">{{ t("mention_menu_members") }}</div>
      <button
        v-for="row in memberRows"
        :id="itemId(row.index)"
        :key="row.item.key"
        class="cp-mentionMenu__item"
        type="button"
        role="option"
        :data-active="row.index === props.activeIndex"
        :aria-selected="row.index === props.activeIndex"
        @mousedown.prevent="handlePointerPick(row.index)"
        @click="handleClickPick(row.index)"
        @mouseenter="emit('update:activeIndex', row.index)"
      >
        <AvatarBadge :name="row.item.label" :avatar-url="row.item.avatar" :size="22" />
        <span class="cp-mentionMenu__name">{{ row.item.label }}</span>
      </button>

      <div v-if="systemRows.length" class="cp-mentionMenu__group" :data-divided="memberRows.length > 0">
        {{ t("mention_menu_system") }}
      </div>
      <button
        v-for="row in systemRows"
        :id="itemId(row.index)"
        :key="row.item.key"
        class="cp-mentionMenu__item"
        :class="{ 'cp-mentionMenu__item--disabled': row.item.disabled }"
        type="button"
        role="option"
        :disabled="row.item.disabled"
        :title="row.item.disabled ? t('admin_only') : undefined"
        :data-active="row.index === props.activeIndex"
        :aria-selected="row.index === props.activeIndex"
        @mousedown.prevent="handlePointerPick(row.index)"
        @click="handleClickPick(row.index)"
        @mouseenter="emit('update:activeIndex', row.index)"
      >
        <span class="cp-mentionMenu__name">{{ row.item.label }}</span>
        <span v-if="row.item.disabled" class="cp-mentionMenu__hint">{{ t("admin_only") }}</span>
      </button>
    </div>
  </teleport>
</template>

<style scoped lang="scss">
/* 样式：MentionMenu｜规格：菜单类浮层（不透明底 + 投影）+ 行 hover/高亮只变底色 */
.cp-mentionMenu {
  position: fixed;
  z-index: 10050;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--cp-panel-solid);
  border: 1px solid var(--cp-border);
  border-radius: 14px;
  box-shadow: var(--cp-shadow-float);
}

.cp-mentionMenu__group {
  @include cp-section-label;

  padding: 4px 10px 2px;
}

/* 分组标题带分隔：与成员列表同屏出现时用上边距拉开，不画线。 */
.cp-mentionMenu__group[data-divided="true"] {
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--cp-border-light);
}

.cp-mentionMenu__item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: var(--cp-text);
  border-radius: var(--cp-radius-sm);
  font-size: 12.5px;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--cp-fast) var(--cp-ease);
}

.cp-mentionMenu__item:hover,
.cp-mentionMenu__item[data-active="true"] {
  background: var(--cp-hover-bg);
}

.cp-mentionMenu__item[data-active="true"] {
  background: var(--cp-highlight-bg);
}

.cp-mentionMenu__item--disabled,
.cp-mentionMenu__item:disabled {
  color: var(--cp-text-light);
  cursor: not-allowed;
}

.cp-mentionMenu__item--disabled:hover,
.cp-mentionMenu__item:disabled:hover {
  background: transparent;
}

.cp-mentionMenu__name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-mentionMenu__hint {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--cp-text-light);
}
</style>
