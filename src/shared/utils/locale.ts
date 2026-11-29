/**
 * @fileoverview 应用语言持久化辅助。
 * @description 管理 settings 页使用的语言 key 与合法值，避免语言常量散落。
 */

import { ref } from "vue";
import { KEY_APP_LOCALE } from "./storageKeys";
import { readString, writeString } from "./localStore";

export type AppLocale = "zh_cn" | "en_us";

export const DEFAULT_APP_LOCALE: AppLocale = "zh_cn";

export function isAppLocale(raw: string): raw is AppLocale {
  return raw === "zh_cn" || raw === "en_us";
}

const sessionLocale = ref<AppLocale | null>(null);

export function normalizeAppLocale(raw: unknown): AppLocale | null {
  if (typeof raw !== "string") return null;
  const locale = raw.trim().toLowerCase().replace(/-/g, "_");
  if (isAppLocale(locale)) return locale;
  if (locale === "zh") return "zh_cn";
  if (locale === "en") return "en_us";
  return null;
}

export function getStoredLocale(): AppLocale | null {
  return normalizeAppLocale(readString(KEY_APP_LOCALE));
}

/** 读取本窗口当前应用语言；在 Vue 渲染中读取可跟随语言切换。 */
export function getAppLocale(): AppLocale {
  return sessionLocale.value ?? getStoredLocale() ?? DEFAULT_APP_LOCALE;
}

export function setStoredLocale(locale: AppLocale): void {
  writeString(KEY_APP_LOCALE, locale);
  sessionLocale.value = locale;
}
