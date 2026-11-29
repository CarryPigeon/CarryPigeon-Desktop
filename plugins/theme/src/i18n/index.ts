const messages = {
  zh_cn: {
    changeAppearance: "切换外观主题",
    appearance: "外观主题",
    light: "浅色",
    dark: "深色",
    system: "跟随系统",
    cancel: "取消",
  },
  en_us: {
    changeAppearance: "Change appearance",
    appearance: "Appearance",
    light: "Light",
    dark: "Dark",
    system: "Follow system",
    cancel: "Cancel",
  },
};

export function translate(lang: string | undefined, key: keyof typeof messages.zh_cn): string {
  const locale = /^en(?:[-_]|$)/i.test(lang?.trim() ?? "") ? "en_us" : "zh_cn";
  return messages[locale][key];
}
