/**
 * @fileoverview themePreference.ts
 * @description 宿主主题偏好的读写与落地（插件入口与设置项控件共用）。
 *
 * 说明：
 * - 主题偏好由宿主拥有（存宿主 localStorage key），插件只是薄代理；
 * - 入口与设置项控件共用本模块，保证两处读写同一份状态、行为一致；
 * - 设置项控件由宿主无 props 渲染，因此语言也经本模块的读取器获取（随宿主语言切换实时生效）。
 */

import {
  HOST_THEME_STORAGE_KEY,
  parseThemePreference,
  resolveThemeName,
  toThemeAttributes,
  type AppThemeName,
  type ThemePreference,
} from "../domain/themes";
import { createLogger } from "../shared/logger";

const logger = createLogger("theme:preference");

/** 语言读取器（由插件入口注入，实时读取宿主当前界面语言）。 */
let languageReader: (() => string | undefined) | null = null;

/**
 * 注册语言读取器。
 *
 * @param reader - 返回当前界面语言的读取函数。
 * @returns 无返回值。
 */
export function setLanguageReader(reader: () => string | undefined): void {
  languageReader = reader;
}

/**
 * 读取当前界面语言。
 *
 * @returns 语言标识；未注册读取器时返回 `undefined`。
 */
export function readLanguage(): string | undefined {
  return languageReader?.();
}

/**
 * 系统配色媒体查询。
 *
 * @returns 媒体查询对象；环境不支持时返回 `null`。
 */
export function systemDarkMedia(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia("(prefers-color-scheme: dark)");
}

/**
 * 系统当前是否为暗色配色。
 *
 * @returns 暗色时返回 `true`。
 */
export function isSystemDark(): boolean {
  return systemDarkMedia()?.matches === true;
}

/**
 * 将实际主题写入 `documentElement`（以及 body，若存在）的 `data-theme`。
 *
 * @param theme - 实际主题。
 * @returns 无返回值。
 */
export function applyThemeName(theme: AppThemeName): void {
  const attrs = toThemeAttributes(theme);
  document.documentElement.dataset.theme = attrs["data-theme"];
  if (document.body) document.body.dataset.theme = attrs["data-theme"];
}

/**
 * 读取 DOM 上当前生效的主题（用于没有任何存储偏好时推导切换起点）。
 *
 * @returns 当前生效的主题。
 */
export function readAppliedTheme(): AppThemeName {
  const fromRoot = document.documentElement.dataset.theme;
  if (fromRoot === "dark") return "dark";
  if (fromRoot === "light") return "light";
  return document.body?.dataset.theme === "dark" ? "dark" : "light";
}

/**
 * 读取宿主主题偏好；缺失/非法/不可用时返回 `null`。
 *
 * @returns 偏好；不可用时返回 `null`。
 */
export function readHostPreference(): ThemePreference | null {
  try {
    return parseThemePreference(localStorage.getItem(HOST_THEME_STORAGE_KEY));
  } catch (error) {
    logger.warn("theme_host_preference_read_failed", { error: String(error) });
    return null;
  }
}

/**
 * 把偏好写回宿主 key（失败仅告警，不影响已应用的视觉）。
 *
 * @param preference - 目标偏好。
 * @returns 无返回值。
 */
export function writeHostPreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(HOST_THEME_STORAGE_KEY, preference);
  } catch (error) {
    logger.warn("theme_host_preference_write_failed", { error: String(error) });
  }
}

/**
 * 把偏好落地到 DOM（`system` 偏好按当前系统配色解析）。
 *
 * @param preference - 目标偏好。
 * @returns 无返回值。
 */
export function applyThemePreference(preference: ThemePreference): void {
  applyThemeName(resolveThemeName(preference, isSystemDark()));
}
