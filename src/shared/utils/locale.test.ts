import { computed } from "vue";
import { describe, expect, it } from "vitest";
import { getAppLocale, getStoredLocale, normalizeAppLocale, setStoredLocale } from "./locale";
import { KEY_APP_LOCALE } from "./storageKeys";

describe("application locale", () => {
  it.each([
    ["zh_cn", "zh_cn"],
    [" zh-CN ", "zh_cn"],
    ["zh", "zh_cn"],
    ["en_us", "en_us"],
    ["en-US", "en_us"],
    ["EN", "en_us"],
    ["", null],
    ["fr-FR", null],
    [null, null],
    [42, null],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizeAppLocale(input)).toBe(expected);
  });

  it("uses the saved language and updates existing reactive consumers", () => {
    const previous = localStorage.getItem(KEY_APP_LOCALE);
    const locale = getAppLocale();
    try {
      localStorage.setItem(KEY_APP_LOCALE, "en-US");
      expect(getStoredLocale()).toBe("en_us");
      expect(getAppLocale()).toBe("en_us");
      const consumer = computed(getAppLocale);
      expect(consumer.value).toBe("en_us");
      setStoredLocale("zh_cn");
      expect(consumer.value).toBe("zh_cn");
      setStoredLocale("en_us");
      expect(consumer.value).toBe("en_us");
      expect(getStoredLocale()).toBe("en_us");
    } finally {
      setStoredLocale(locale);
      if (previous === null) localStorage.removeItem(KEY_APP_LOCALE);
      else localStorage.setItem(KEY_APP_LOCALE, previous);
    }
  });
});
