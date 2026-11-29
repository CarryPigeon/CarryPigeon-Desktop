import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick, ref, type Component } from "vue";
import type { Context } from "@/features/plugins/sdk";
import { apply } from "../index";

function registerComposer() {
  const locale = ref("zh_cn");
  let composer: Component | undefined;
  const ctx = {
    server: { get lang() { return locale.value; }, serverId: "test" },
    domains: {
      renderer() {},
      composer(_domain: string, component: Component) { composer = component; },
    },
  } as unknown as Context;
  apply(ctx);
  if (!composer) throw Error("Markdown composer did not register");
  return { composer, locale };
}

describe("Markdown 编辑器本地化", () => {
  it("保留编辑和发送行为，语言切换时即时更新正文与辅助名称", async () => {
    const { composer, locale } = registerComposer();
    const submits: unknown[] = [];
    const wrapper = mount(composer, { props: { replyToMid: "m1", onSubmit: (...args: unknown[]) => submits.push(args) } });
    try {
      const input = wrapper.get("textarea");
      expect(input.attributes("aria-label")).toBe("Markdown 编辑器");
      expect(wrapper.text()).toContain("回复消息 m1");
      locale.value = "en-US";
      await nextTick();
      expect(input.attributes("aria-label")).toBe("Markdown editor");
      expect(wrapper.text()).toContain("Replying to message m1");
      await input.setValue("hello");
      await wrapper.get(".cp-md-composer__send").trigger("click");
      expect(submits).toHaveLength(1);
      expect(wrapper.text()).toContain("Sending…");
    } finally {
      wrapper.unmount();
    }
  });
});
