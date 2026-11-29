// 插件自带文案（zh_cn / en_us），不依赖宿主词表。
import { getContext } from "../host/bridge";

type Dict = Record<string, string>;

const zhCn: Dict = {
  group_notice_panel_title: "群通知",
  group_notice_open: "查看群公告",
  group_notice_level_info: "公告",
  group_notice_level_warning: "警告",
  group_notice_level_critical: "紧急",
  group_notice_refresh: "刷新",
  group_notice_mark_all_read: "全部已读",
  group_notice_close: "关闭",
  group_notice_unread: "未读",
  group_notice_read: "已读",
  group_notice_empty: "暂无通知",
  group_notice_load_failed: "公告加载失败，请重试。",
  group_notice_refresh_failed: "刷新失败，以下是上次加载的公告。",
  group_notice_choose_channel: "请先打开一个频道，再查看群公告。",
  group_notice_retry: "重试",
  group_notice_loading: "加载中…",
};

const en: Dict = {
  group_notice_panel_title: "Group Notices",
  group_notice_open: "View group notices",
  group_notice_level_info: "INFO",
  group_notice_level_warning: "WARNING",
  group_notice_level_critical: "CRITICAL",
  group_notice_refresh: "Refresh",
  group_notice_mark_all_read: "Mark all read",
  group_notice_close: "Close",
  group_notice_unread: "Unread",
  group_notice_read: "Read",
  group_notice_empty: "No notices yet",
  group_notice_load_failed: "Couldn't load notices. Try again.",
  group_notice_refresh_failed: "Couldn't refresh. Showing previously loaded notices.",
  group_notice_choose_channel: "Open a channel to view its group notices.",
  group_notice_retry: "Retry",
  group_notice_loading: "Loading…",
};

const messages = { zh_cn: zhCn, en_us: en };

/** 兼容旧宿主传入的 en、en-US 等语言码。 */
export function resolveLocale(lang?: string): keyof typeof messages {
  return /^en(?:[-_]|$)/i.test(lang?.trim() ?? "") ? "en_us" : "zh_cn";
}

export function currentLanguage(): string | undefined {
  try {
    return getContext().server.lang;
  } catch {
    // 尚未绑定插件上下文时使用默认语言。
    return undefined;
  }
}

export function translate(lang: string | undefined, key: string): string {
  return messages[resolveLocale(lang)][key] ?? key;
}

export function t(key: string): string {
  return translate(currentLanguage(), key);
}

/** 按插件所在界面的语言格式化公告时间。 */
export function formatNoticeTime(ms: number): string {
  const date = new Date(ms);
  if (!ms || Number.isNaN(date.getTime())) return "";
  const locale = resolveLocale(currentLanguage()) === "en_us" ? "en-US" : "zh-CN";
  return date.toLocaleString(locale);
}
