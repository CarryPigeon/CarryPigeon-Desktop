import { voiceCallMessages } from "./messages";
import { getContext } from "../host/bridge";

type Dict = Record<string, string>;

/** 按指定语言查词，兼容旧宿主语言码与具名插值。 */
export function translate(lang: string | undefined, key: string, params?: Record<string, string | number>): string {
  const messages = voiceCallMessages as Record<string, Dict>;
  const locale = /^en(?:[-_]|$)/i.test(lang?.trim() ?? "") ? "en_us" : "zh_cn";
  let str = messages[locale]?.[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, "g"), () => String(v));
    }
  }
  return str;
}

export function t(key: string, params?: Record<string, string | number>): string {
  let lang: string | undefined;
  try {
    lang = getContext().server.lang;
  } catch {
    // 插件上下文尚未绑定时使用默认语言。
  }
  return translate(lang, key, params);
}
