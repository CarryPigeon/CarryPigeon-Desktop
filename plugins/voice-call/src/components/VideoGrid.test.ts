import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick, ref } from "vue";
import type { Context } from "@/features/plugins/sdk";
import VideoGrid from "./VideoGrid.vue";
import { bindContext, unbindContext } from "../host/bridge";

describe("VideoGrid 本地化", () => {
  it("视频占位文案响应插件语言变化", async () => {
    const locale = ref("zh_cn");
    bindContext({ server: { get lang() { return locale.value; } } } as unknown as Context);
    const wrapper = mount(VideoGrid);
    try {
      expect(wrapper.text()).toContain("摄像头已关闭");
      expect(wrapper.text()).toContain("正在等待视频…");
      locale.value = "en-US";
      await nextTick();
      expect(wrapper.text()).toContain("Camera off");
      expect(wrapper.text()).toContain("Waiting for video…");
    } finally {
      wrapper.unmount();
      unbindContext();
    }
  });
});
