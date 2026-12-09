/**
 * @fileoverview ComposerHost.test.ts
 * @description chat｜composer：发送按钮内嵌输入区的结构与禁用态验证。
 */

import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, markRaw, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { zh_cn } from "@/app/i18n/messages/zh_cn";
import ComposerHost from "./ComposerHost.vue";
import { clearAttachments } from "@/features/chat/message-flow/upload/presentation/runtime/fileAttachmentStore";

/** 待发送附件是模块级响应式 Map，用例间需清空，避免串扰。 */
afterEach(() => {
  clearAttachments();
});

/**
 * 挂载 composer。
 *
 * @param props - 覆盖默认 props。
 * @returns 测试用 wrapper。
 */
function mountComposer(props: Record<string, unknown> = {}) {
  return mount(ComposerHost, {
    props: { domainId: "Core:Text", domainOptions: [], draft: "", currentUserId: "u1", ...props },
    global: {
      plugins: [createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } })],
      // vitest 未启用 TDesign 自动导入解析器：桩掉文本域 / 图标 / 弹层组件，仅断言结构与行为。
      stubs: { "t-textarea": true, AppIcon: true, "t-popup": true },
    },
  });
}

describe("ComposerHost 发送按钮内嵌输入区", () => {
  it("Core:Text 且草稿非空：发送按钮位于输入区内且可点击派发 send", async () => {
    const wrapper = mountComposer({ draft: "hello" });

    const send = wrapper.find(".cp-composer__inputArea button.cp-composer__send--overlay");
    expect(send.exists()).toBe(true);
    expect((send.element as HTMLButtonElement).disabled).toBe(false);

    await send.trigger("click");
    expect(wrapper.emitted("send")).toHaveLength(1);
  });

  it("草稿为空：发送按钮仍内嵌于输入区但处于禁用态", () => {
    const wrapper = mountComposer({ draft: "   " });

    const send = wrapper.find(".cp-composer__inputArea button.cp-composer__send--overlay");
    expect(send.exists()).toBe(true);
    expect((send.element as HTMLButtonElement).disabled).toBe(true);
  });

  it("插件 composer 生效：输入区不渲染发送按钮，改为提示文案", () => {
    const wrapper = mountComposer({ domainId: "Plugin:Demo", pluginComposer: markRaw({ template: "<div />" }) });

    expect(wrapper.find(".cp-composer__inputArea button.cp-composer__send--overlay").exists()).toBe(false);
    expect(wrapper.find(".cp-composer__actions").exists()).toBe(true);
  });

  it("Core:Voice 域：不渲染发送按钮，改为语音录制面板", () => {
    const wrapper = mountComposer({ domainId: "Core:Voice" });

    expect(wrapper.find(".cp-composer__inputArea button.cp-composer__send--overlay").exists()).toBe(false);
    expect(wrapper.find(".cp-composer__voice").exists()).toBe(true);
  });

  it("折叠态占位条的发送按钮不带内嵌定位标记", () => {
    const wrapper = mountComposer();

    const collapsed = wrapper.find(".cp-composer__collapsed button.cp-composer__send");
    expect(collapsed.exists()).toBe(true);
    expect(collapsed.classes()).not.toContain("cp-composer__send--overlay");
  });
});

/** 文本域桩：按 TDesign 的 (value, { e }) 约定派发 keydown，并支持输入回填。 */
const TextareaStub = defineComponent({
  name: "t-textarea",
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue", "keydown", "focus", "paste"],
  setup(props, { emit }) {
    return {
      onInput: (e: Event) => emit("update:modelValue", (e.target as HTMLTextAreaElement).value),
      onKeydown: (e: KeyboardEvent) => emit("keydown", props.modelValue, { e }),
    };
  },
  template: '<textarea :value="modelValue" @input="onInput" @keydown="onKeydown"></textarea>',
});

const MENTION_CANDIDATES = [
  { userId: "u1", displayName: "Operator" },
  { userId: "u2", displayName: "Relay" },
];

/**
 * 挂载打开提及菜单的 composer。
 *
 * @param props - 覆盖默认 props。
 * @returns 测试用 wrapper。
 */
function mountMentionComposer(props: Record<string, unknown> = {}) {
  return mount(ComposerHost, {
    props: {
      domainId: "Core:Text",
      domainOptions: [],
      draft: "@",
      currentUserId: "u1",
      currentUserRole: "member",
      mentionMenuOpen: true,
      mentionCandidates: MENTION_CANDIDATES,
      ...props,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } })],
      stubs: { "t-textarea": TextareaStub, AppIcon: true, "t-popup": true },
    },
  });
}

/** 浮层行（Teleport 到 body，需从 document 上取）。 */
function menuRows(): HTMLElement[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>(".cp-mentionMenu__item"));
}

/** 浮层行文案。 */
function menuNames(): string[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>(".cp-mentionMenu__name")).map((el) => el.textContent?.trim() ?? "");
}

describe("ComposerHost 提及菜单", () => {
  it("菜单渲染在 body 下，不留在 composer 的裁切 / inert 容器里", () => {
    const wrapper = mountMentionComposer();

    expect(wrapper.find(".cp-mentionMenu").exists()).toBe(false);
    expect(document.body.querySelector(".cp-mentionMenu")).not.toBeNull();
    expect(menuNames()).toEqual(["Operator", "Relay", "@everyone", "@here"]);

    wrapper.unmount();
  });

  it("按下候选行即回填草稿并登记提及，随后的 click 不重复派发", async () => {
    const wrapper = mountMentionComposer();
    const row = menuRows()[0] as HTMLElement;

    row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    row.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await nextTick();

    expect(wrapper.emitted("update:draft")).toEqual([["@Operator "]]);
    expect(wrapper.emitted("selectMention")).toEqual([[{ userId: "u1", displayName: "Operator" }]]);

    wrapper.unmount();
  });

  it("管理员可选系统提及，回填为 @everyone", async () => {
    const wrapper = mountMentionComposer({ currentUserRole: "owner" });
    const row = menuRows()[2] as HTMLButtonElement;

    expect(row.disabled).toBe(false);
    row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    await nextTick();

    expect(wrapper.emitted("update:draft")).toEqual([["@everyone "]]);
    expect(wrapper.emitted("selectMention")).toEqual([[{ userId: "everyone", displayName: "everyone", type: "everyone" }]]);

    wrapper.unmount();
  });

  it("普通成员的系统提及为禁用态且不派发选中", async () => {
    const wrapper = mountMentionComposer();
    const row = menuRows()[2] as HTMLButtonElement;

    expect(row.disabled).toBe(true);
    row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    row.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await nextTick();

    expect(wrapper.emitted("selectMention")).toBeUndefined();

    wrapper.unmount();
  });

  it("键盘：方向键移动高亮，Enter 选中高亮行而不发送消息", async () => {
    const wrapper = mountMentionComposer();
    const textarea = wrapper.find("textarea");

    await textarea.trigger("keydown", { key: "ArrowDown" });
    await textarea.trigger("keydown", { key: "Enter" });

    expect(wrapper.emitted("update:draft")).toEqual([["@Relay "]]);
    expect(wrapper.emitted("send")).toBeUndefined();

    wrapper.unmount();
  });

  it("Escape 收起菜单", async () => {
    const wrapper = mountMentionComposer();

    await wrapper.find("textarea").trigger("keydown", { key: "Escape" });

    expect(wrapper.emitted("closeMentionMenu")).toHaveLength(1);

    wrapper.unmount();
  });

  it("草稿离开触发态时通知宿主收起菜单", async () => {
    const wrapper = mountMentionComposer();
    const textarea = wrapper.find("textarea");

    textarea.element.value = "hello";
    await textarea.trigger("input");

    expect(wrapper.emitted("closeMentionMenu")).toHaveLength(1);
    expect(wrapper.emitted("mentionQuery")).toBeUndefined();

    wrapper.unmount();
  });

  it("查询词无任何匹配时通知宿主收起，避免空浮层吞掉 Enter", async () => {
    const wrapper = mountMentionComposer();
    const textarea = wrapper.find("textarea");

    textarea.element.value = "@zzz";
    await textarea.trigger("input");
    await nextTick();

    expect(wrapper.emitted("mentionQuery")).toEqual([["zzz"]]);
    expect(wrapper.emitted("closeMentionMenu")).toHaveLength(1);

    wrapper.unmount();
  });

  it("点击浮层外部收起菜单", async () => {
    const wrapper = mountMentionComposer();

    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    await nextTick();

    expect(wrapper.emitted("closeMentionMenu")).toHaveLength(1);

    wrapper.unmount();
  });
});
