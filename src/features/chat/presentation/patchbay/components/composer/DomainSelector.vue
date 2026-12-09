<script setup lang="ts">
/**
 * @fileoverview DomainSelector.vue
 * @description chat｜组件：DomainSelector（domain 下拉列表选择）。
 */

import { computed, nextTick, onBeforeUnmount, ref, watch, type CSSProperties } from "vue";
import AppIcon from "@/shared/ui/AppIcon.vue";

const props = defineProps<{
  modelValue: string;
  options: Array<{ id: string; label: string; colorVar: string }>;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: string): void;
  (e: "openChange", open: boolean): void;
}>();

/** 与窗口边缘的最小安全间距（px）。 */
const VIEWPORT_MARGIN = 8;
/** 列表与触发按钮之间的间距（px）。 */
const TRIGGER_GAP = 4;
/** 列表最小宽度（px），避免选项文案被压缩。 */
const MIN_LIST_WIDTH = 180;
/** 列表最小可用高度（px），极端窄窗口下仍保留滚动空间。 */
const MIN_LIST_HEIGHT = 96;

const open = ref(false);
const triggerEl = ref<HTMLButtonElement | null>(null);
const listEl = ref<HTMLElement | null>(null);
/** 列表内联样式：定位前先隐藏，避免按未钳制坐标闪现一帧。 */
const listStyle = ref<CSSProperties>({ visibility: "hidden" });

const activeOption = computed(() => props.options.find((o) => o.id === props.modelValue));

function optionId(index: number): string {
  return "cp-domain-option-" + index;
}

/**
 * 读取列表内全部选项元素（按渲染顺序）。
 *
 * @returns 选项按钮元素数组。
 */
function optionElements(): HTMLElement[] {
  const el = listEl.value;
  if (!el) return [];
  return Array.from(el.querySelectorAll<HTMLElement>('[role="option"]'));
}

/**
 * 把焦点移到指定下标的选项（越界时循环）。
 *
 * @param index - 目标选项下标。
 * @returns 无返回值。
 */
function focusOption(index: number): void {
  const items = optionElements();
  if (items.length === 0) return;
  const target = items[(index + items.length) % items.length];
  target?.focus();
}

/**
 * 测量触发器与列表，按视口钳制列表位置（下方空间不足且上方更宽裕时向上弹出）。
 *
 * @returns 无返回值。
 */
function applyPlacement(): void {
  const trigger = triggerEl.value;
  const list = listEl.value;
  if (!trigger || !list) return;

  const t = trigger.getBoundingClientRect();
  const rect = list.getBoundingClientRect();
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;

  const spaceBelow = viewportH - t.bottom - TRIGGER_GAP - VIEWPORT_MARGIN;
  const spaceAbove = t.top - TRIGGER_GAP - VIEWPORT_MARGIN;
  const placeUp = rect.height > spaceBelow && spaceAbove > spaceBelow;
  const maxHeight = Math.max(MIN_LIST_HEIGHT, placeUp ? spaceAbove : spaceBelow);
  const height = Math.min(rect.height, maxHeight);
  const top = placeUp ? t.top - TRIGGER_GAP - height : t.bottom + TRIGGER_GAP;
  const minWidth = Math.max(t.width, MIN_LIST_WIDTH);
  const width = Math.max(rect.width, minWidth);
  const left = Math.max(VIEWPORT_MARGIN, Math.min(t.left, viewportW - width - VIEWPORT_MARGIN));

  listStyle.value = {
    visibility: "visible",
    left: left + "px",
    top: Math.max(VIEWPORT_MARGIN, top) + "px",
    minWidth: minWidth + "px",
    maxHeight: maxHeight + "px",
  };
}

/**
 * 打开列表（无可选项时忽略）。
 *
 * @returns 无返回值。
 */
function openList(): void {
  if (open.value) return;
  if (props.options.length === 0) return;
  open.value = true;
  emit("openChange", true);
}

/**
 * 关闭列表。
 *
 * @param restoreFocus - 是否把焦点还给触发按钮。
 * @returns 无返回值。
 */
function closeList(restoreFocus: boolean): void {
  if (!open.value) return;
  open.value = false;
  emit("openChange", false);
  if (restoreFocus) triggerEl.value?.focus();
}

function toggleList(): void {
  if (open.value) closeList(true);
  else openList();
}

/**
 * 选择一个 domain 并更新 v-model，随后收起列表。
 *
 * @param id - domain id。
 * @returns 无返回值。
 */
function handlePick(id: string): void {
  emit("update:modelValue", id);
  closeList(true);
}

/**
 * 点击列表外部时收起列表（点击触发器/列表自身不处理）。
 *
 * @param e - 原生指针事件。
 * @returns 无返回值。
 */
function handleGlobalPointerDown(e: PointerEvent): void {
  if (!open.value) return;
  const target = e.target as Node | null;
  if (!target) return;
  if (triggerEl.value?.contains(target) || listEl.value?.contains(target)) return;
  closeList(false);
}

function handleTriggerKeydown(e: KeyboardEvent): void {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    openList();
    return;
  }
  if (e.key === "Escape") closeList(true);
}

function handleOptionKeydown(e: KeyboardEvent, index: number): void {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    focusOption(index + 1);
    return;
  }
  if (e.key === "ArrowUp") {
    e.preventDefault();
    focusOption(index - 1);
    return;
  }
  if (e.key === "Home") {
    e.preventDefault();
    focusOption(0);
    return;
  }
  if (e.key === "End") {
    e.preventDefault();
    focusOption(props.options.length - 1);
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    closeList(true);
    return;
  }
  if (e.key === "Tab") {
    // 让焦点自然离开列表，随后收起（不抢回焦点）
    closeList(false);
  }
}

watch(open, (isOpen) => {
  if (!isOpen) {
    listStyle.value = { visibility: "hidden" };
    return;
  }
  window.addEventListener("pointerdown", handleGlobalPointerDown, true);
  window.addEventListener("resize", applyPlacement);
  window.addEventListener("scroll", applyPlacement, true);
  void nextTick(() => {
    applyPlacement();
    const idx = props.options.findIndex((option) => option.id === props.modelValue);
    focusOption(idx >= 0 ? idx : 0);
  });
});

onBeforeUnmount(() => {
  window.removeEventListener("pointerdown", handleGlobalPointerDown, true);
  window.removeEventListener("resize", applyPlacement);
  window.removeEventListener("scroll", applyPlacement, true);
});
</script>

<template>
  <!-- 组件：DomainSelector｜职责：选择发送 domain（胶囊触发器 + 下拉列表） -->
  <button
    ref="triggerEl"
    class="cp-domain-trigger"
    type="button"
    :data-open="open"
    aria-haspopup="listbox"
    :aria-expanded="open"
    aria-controls="cp-domain-list"
    @click="toggleList"
    @keydown="handleTriggerKeydown"
  >
    <span class="cp-domain__dot" :style="activeOption ? { background: 'var(' + activeOption.colorVar + ')' } : {}" aria-hidden="true"></span>
    <span class="cp-domain-trigger__label">{{ activeOption?.label ?? '' }}</span>
    <span class="cp-domain-trigger__arrow" :data-open="open"><AppIcon name="chevron-down" /></span>
  </button>

  <!-- 区块：下拉列表（Teleport 到 body + fixed 定位，避开输入区 overflow 裁切） -->
  <teleport to="body">
    <div
      v-if="open"
      id="cp-domain-list"
      ref="listEl"
      class="cp-domain-list"
      :style="listStyle"
      role="listbox"
      aria-label="domain"
      aria-orientation="vertical"
    >
      <button
        v-for="(d, idx) in props.options"
        :id="optionId(idx)"
        :key="d.id"
        class="cp-domain-option"
        type="button"
        role="option"
        :data-active="props.modelValue === d.id"
        :aria-selected="props.modelValue === d.id"
        @click="handlePick(d.id)"
        @keydown="handleOptionKeydown($event, idx)"
      >
        <span class="cp-domain__dot" :style="{ background: 'var(' + d.colorVar + ')' }" aria-hidden="true"></span>
        <span class="cp-domain-option__label">{{ d.label }}</span>
        <span v-if="props.modelValue === d.id" class="cp-domain-option__check" aria-hidden="true"><AppIcon name="check" /></span>
      </button>
    </div>
  </teleport>
</template>

<style scoped lang="scss">
/* 样式：DomainSelector｜规格：胶囊触发器（静态描边，hover/打开只变底色/描边）+ 菜单类列表浮层 */

/* 触发器：`.cp-domain-trigger` —— 与工具栏胶囊按钮同高。 */
.cp-domain-trigger {
  min-height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid var(--cp-border);
  background: var(--cp-panel-muted);
  border-radius: 999px;
  cursor: pointer;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--cp-text);
  transition:
    background-color var(--cp-fast) var(--cp-ease),
    border-color var(--cp-fast) var(--cp-ease);
}

.cp-domain-trigger:hover {
  background: var(--cp-hover-bg);
  border-color: var(--cp-highlight-border);
}

.cp-domain-trigger[data-open="true"] {
  background: var(--cp-highlight-bg);
  border-color: var(--cp-highlight-border-strong);
}

.cp-domain-trigger__label {
  white-space: nowrap;
}

.cp-domain-trigger__arrow {
  display: inline-flex;
  align-items: center;
  font-size: 12px;
  color: var(--cp-text-muted);
  margin-left: 2px;
  transition: transform var(--cp-fast) var(--cp-ease);
}

.cp-domain-trigger__arrow[data-open="true"] {
  transform: rotate(180deg);
}

/* 颜色圆点：domain 色。 */
.cp-domain__dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
  box-shadow: 0 0 0 2px color-mix(in oklab, var(--cp-border) 70%, transparent);
}

/* 列表：`.cp-domain-list` —— 不透明面板（菜单类）+ 内部滚动，位置由脚本钳制。 */
.cp-domain-list {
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

/* 选项：`.cp-domain-option` —— 整行可点，hover/激活只变底色。 */
.cp-domain-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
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

.cp-domain-option:hover {
  background: var(--cp-hover-bg);
}

.cp-domain-option[data-active="true"] {
  background: var(--cp-highlight-bg);
}

.cp-domain-option__label {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-domain-option__check {
  display: inline-flex;
  align-items: center;
  font-size: 14px;
  color: var(--cp-highlight);
}
</style>
