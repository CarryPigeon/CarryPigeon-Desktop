/**
 * @fileoverview DomainSelector.test.ts
 * @description chat｜composer：domain 下拉列表的展开、选择与空选项行为验证。
 */

import { afterEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import DomainSelector from "./DomainSelector.vue";

const OPTIONS = [
  { id: "Core:Text", label: "Core:Text", colorVar: "--cp-domain-core" },
  { id: "Core:Voice", label: "Core:Voice", colorVar: "--cp-domain-core" },
  { id: "markdown", label: "Markdown", colorVar: "--cp-domain-ext-a" },
];

/**
 * 挂载 DomainSelector。
 *
 * @param modelValue - 当前选中的 domain id。
 * @param options - 可选 domain 列表。
 * @returns 测试用 wrapper。
 */
function mountSelector(modelValue = "Core:Text", options = OPTIONS) {
  return mount(DomainSelector, { props: { modelValue, options } });
}

/**
 * 读取 Teleport 到 body 的列表元素。
 *
 * @returns 列表元素或 null。
 */
function listEl(): HTMLElement | null {
  return document.body.querySelector(".cp-domain-list");
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("DomainSelector 下拉列表", () => {
  it("默认只渲染触发胶囊，不渲染列表", () => {
    const wrapper = mountSelector();

    expect(wrapper.find(".cp-domain-trigger").exists()).toBe(true);
    expect(wrapper.find(".cp-domain-trigger__label").text()).toBe("Core:Text");
    expect(listEl()).toBeNull();
  });

  it("点击触发胶囊展开纵向列表并标记当前项", async () => {
    const wrapper = mountSelector();
    await wrapper.find(".cp-domain-trigger").trigger("click");

    const list = listEl();
    expect(list).not.toBeNull();
    const options = Array.from(list ? list.querySelectorAll('[role="option"]') : []);
    expect(options).toHaveLength(3);
    expect(options[0]?.getAttribute("data-active")).toBe("true");
    expect(options[2]?.getAttribute("data-active")).toBe("false");
    expect(wrapper.emitted("openChange")?.[0]).toEqual([true]);
  });

  it("选择某项后派发 update:modelValue 并收起列表", async () => {
    const wrapper = mountSelector();
    await wrapper.find(".cp-domain-trigger").trigger("click");

    const target = listEl()?.querySelectorAll('[role="option"]')[2] as HTMLElement;
    target.click();
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted("update:modelValue")?.[0]).toEqual(["markdown"]);
    expect(listEl()).toBeNull();
    const openEvents = wrapper.emitted("openChange") ?? [];
    expect(openEvents[openEvents.length - 1]).toEqual([false]);
  });

  it("无选项时不展开列表", async () => {
    const wrapper = mountSelector("Core:Text", []);
    await wrapper.find(".cp-domain-trigger").trigger("click");

    expect(listEl()).toBeNull();
    expect(wrapper.emitted("openChange")).toBeUndefined();
  });
});
