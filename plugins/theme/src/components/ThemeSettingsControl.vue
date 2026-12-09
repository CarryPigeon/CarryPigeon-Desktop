<script setup lang="ts">
/**
 * @fileoverview ThemeSettingsControl.vue
 * @description theme 插件的设置项控件：选择外观主题（浅色 / 深色 / 跟随系统）。
 *
 * 说明：
 * - 由插件入口通过 `ctx.ui.registerSettingsItem` 注册到宿主设置页「插件设置」分区；
 * - 控件由宿主无 props 渲染，因此偏好读写与语言读取都经共享模块（`host/themePreference`），
 *   与插件工具栏入口写同一份宿主 localStorage key，行为一致。
 */

import { onMounted, ref } from "vue";
import type { ThemePreference } from "../domain/themes";
import {
  applyThemePreference,
  readAppliedTheme,
  readHostPreference,
  readLanguage,
  writeHostPreference,
} from "../host/themePreference";
import { translate } from "../i18n";

const modes = ["light", "dark", "system"] as const;
const t = (key: Parameters<typeof translate>[1]) => translate(readLanguage(), key);

/** 当前偏好（初值取宿主 key，缺失时回退到 DOM 上已生效的主题）。 */
const current = ref<ThemePreference>(readHostPreference() ?? readAppliedTheme());

/**
 * 选择指定偏好：写回宿主 key 并立即落地到 DOM。
 *
 * @param mode - 目标偏好。
 * @returns 无返回值。
 */
function select(mode: ThemePreference): void {
  writeHostPreference(mode);
  applyThemePreference(mode);
  current.value = mode;
}

onMounted(() => {
  // 控件挂载时同步一次宿主 key（可能已被宿主通用设置页改动）。
  current.value = readHostPreference() ?? readAppliedTheme();
});
</script>

<template>
  <div class="theme-settings">
    <div class="theme-settings__options" role="radiogroup" :aria-label="t('appearance')">
      <button
        v-for="mode in modes"
        :key="mode"
        type="button"
        class="theme-settings__option"
        role="radio"
        :aria-checked="current === mode"
        :data-active="current === mode"
        :data-testid="`theme-appearance-${mode}`"
        @click="select(mode)"
      >
        {{ t(mode) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 设置项控件：使用宿主全局 --cp-* 变量，与设置页卡片风格保持一致。 */
.theme-settings {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.theme-settings__options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.theme-settings__option {
  border: 1px solid var(--cp-border);
  background: var(--cp-panel-muted);
  color: var(--cp-text-muted);
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
  transition:
    transform var(--cp-fast) var(--cp-ease),
    background-color var(--cp-fast) var(--cp-ease),
    border-color var(--cp-fast) var(--cp-ease),
    color var(--cp-fast) var(--cp-ease);
}

.theme-settings__option:hover {
  transform: translateY(-1px);
  border-color: var(--cp-highlight-border);
  background: var(--cp-hover-bg);
}

.theme-settings__option[data-active="true"] {
  border-color: var(--cp-highlight-border-strong);
  background: var(--cp-highlight-bg);
  color: var(--cp-text);
}
</style>
