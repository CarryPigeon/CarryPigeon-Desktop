import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import ThemePicker from "./ThemePicker.vue";

describe("ThemePicker 本地化", () => {
  it("主题选项与对话框名称使用同一种实时界面语言", async () => {
    const lang = ref("zh_cn");
    const wrapper = mount(ThemePicker, {
      props: { readLanguage: () => lang.value, readPreference: () => "light", selectPreference() {} },
    });
    try {
      expect(wrapper.get("dialog").attributes("aria-label")).toBe("外观主题");
      expect(wrapper.text()).toContain("跟随系统");
      lang.value = "en";
      await nextTick();
      expect(wrapper.get("dialog").attributes("aria-label")).toBe("Appearance");
      expect(wrapper.text()).toContain("Follow system");
      expect(wrapper.text()).toContain("Cancel");
    } finally {
      wrapper.unmount();
    }
  });
});
