/**
 * @fileoverview ServerManagerPage.test.ts
 * @description server-connection/rack｜页面：服务器管理展示层单测。
 *
 * 覆盖（方案 A · 控制台双栏）：
 * - 左栏目录渲染、当前服务器标记、非默认 TLS 策略徽章、置顶标记；
 * - 选中条目只切换右栏编辑对象，不会误切工作区；
 * - 右栏表单保存/撤销、地址冲突与非法指纹的可见报错；
 * - 新增、置顶、设为当前、移除、退出登录；
 * - 底部「高级：本机维护」默认折叠；
 * - 搜索过滤与空状态。
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter, type Router } from "vue-router";
import { zh_cn } from "@/app/i18n/messages/zh_cn";
import ServerManagerPage from "./ServerManagerPage.vue";
import { addServer, currentServerSocket, removeServerById, serverRacks, setServerSocket, updateServerRack } from "../store";

const i18n = createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } });

/** t-input 轻量替身：渲染原生 input 并支持 v-model。 */
const InputStub = defineComponent({
  name: "TInput",
  props: {
    modelValue: { type: [String, Number], default: "" },
    placeholder: { type: String, default: "" },
  },
  emits: ["update:modelValue"],
  template: `<input class="stub-input" :placeholder="placeholder" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
});

/** t-select 轻量替身：渲染原生 select 并支持 v-model。 */
const SelectStub = defineComponent({
  name: "TSelect",
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue"],
  template: `<select class="stub-select" :value="modelValue" @change="$emit('update:modelValue', $event.target.value)">
    <option value="strict">strict</option>
    <option value="trust_fingerprint">trust_fingerprint</option>
    <option value="insecure">insecure</option>
    <option value="notify">notify</option>
    <option value="silent">silent</option>
    <option value="none">none</option>
  </select>`,
});

/** t-dialog 轻量替身：暴露 visible/header，并渲染默认插槽与确认按钮。 */
const DialogStub = defineComponent({
  name: "TDialog",
  props: { visible: { type: Boolean, default: false }, header: { type: String, default: "" } },
  emits: ["confirm", "update:visible"],
  template: `<div class="cp-dialog-stub" :data-visible="String(visible)" :data-header="header"><slot /><button class="cp-dialog-stub__confirm" type="button" @click="$emit('confirm')">confirm</button></div>`,
});

let wrapper: VueWrapper | null = null;

async function mountPage(): Promise<{ wrapper: VueWrapper; router: Router }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/servers", component: { template: "<div />" } },
      { path: "/login", component: { template: "<div />" } },
    ],
  });
  await router.push("/servers");
  await router.isReady();
  wrapper = mount(ServerManagerPage, {
    global: {
      plugins: [i18n, router],
      stubs: { "t-input": InputStub, "t-select": SelectStub, "t-option": true, "t-dialog": DialogStub },
    },
  });
  return { wrapper, router };
}

/** 按可见文案查找按钮。 */
function findButton(root: VueWrapper, label: string) {
  return root.findAll("button").find((btn) => btn.text().trim() === label);
}

/** 按 placeholder 查找输入框。 */
function findInput(root: VueWrapper, placeholder: string) {
  return root.findAll("input.stub-input").find((input) => input.attributes("placeholder") === placeholder);
}

/** 按标题查找弹窗。 */
function findDialog(root: VueWrapper, header: string) {
  return root.findAll(".cp-dialog-stub").find((dialog) => dialog.attributes("data-header") === header);
}

/** 取某个 server socket 对应的 rack。 */
function findRack(socket: string) {
  return serverRacks.value.find((rack) => rack.serverSocket === socket);
}

beforeEach(() => {
  // 清空 rack store，避免用例间相互污染
  for (const rack of [...serverRacks.value]) removeServerById(rack.id);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe("ServerManagerPage 展示层（控制台双栏）", () => {
  it("页头不渲染冗余副标题，并展示当前服务器地址", async () => {
    addServer("http://127.0.0.1:18081", "Server");
    const { wrapper: page } = await mountPage();

    expect(page.find(".cp-page-header__sub").exists()).toBe(false);
    expect(page.text()).toContain("服务器管理");
    expect(page.text()).toContain("http://127.0.0.1:18081");
  });

  it("左栏按服务器渲染目录行，置顶显示图钉，非默认 TLS 策略显示徽章", async () => {
    addServer("http://127.0.0.1:18082", "Server");
    const rack = findRack("http://127.0.0.1:18082");
    expect(rack).toBeTruthy();
    updateServerRack(rack!.id, { tlsPolicy: "insecure", pinned: true });
    const { wrapper: page } = await mountPage();

    const rows = page.findAll(".cp-rackRow");
    expect(rows).toHaveLength(1);
    expect(rows[0].find(".cp-rackRow__socket").text()).toContain("http://127.0.0.1:18082");
    expect(rows[0].find(".cp-rackRow__pin").exists()).toBe(true);
    expect(rows[0].find('.cp-rackBadge[data-tone="warn"]').text()).toContain("不安全");
  });

  it("当前服务器有独立标记，点击其它行不会切换工作区", async () => {
    addServer("http://127.0.0.1:18083", "Alpha");
    addServer("http://127.0.0.1:18084", "Beta");
    setServerSocket("http://127.0.0.1:18083");
    const { wrapper: page } = await mountPage();

    expect(page.find('.cp-rackRow[data-current="true"]').exists()).toBe(true);
    expect(page.find('.cp-rackRow__led[data-on="true"]').exists()).toBe(true);
    expect(page.text()).toContain("当前服务器");

    // 点击另一行：只切换右栏编辑对象，工作区 socket 不变
    const other = page.findAll(".cp-rackRow").find((row) => row.text().includes("Beta"));
    expect(other).toBeTruthy();
    await other!.trigger("click");
    expect(currentServerSocket.value.trim()).toBe("http://127.0.0.1:18083");
    expect(page.find('.cp-rackRow[data-selected="true"]').text()).toContain("Beta");
  });

  it("选中条目后右栏表单加载对应配置，保存写入 store，取消还原", async () => {
    addServer("http://127.0.0.1:18085", "Alpha");
    const rack = findRack("http://127.0.0.1:18085");
    updateServerRack(rack!.id, { note: "初始备注" });
    const { wrapper: page } = await mountPage();

    const nameInput = findInput(page, "服务器名称（可选）");
    expect(nameInput).toBeTruthy();
    expect((nameInput!.element as HTMLInputElement).value).toBe("Alpha");

    // 保存按钮在无改动时禁用
    const saveButton = page.find('[data-testid="servers-save"]');
    expect(saveButton!.attributes("disabled")).toBeDefined();

    await nameInput!.setValue("改名后的服务器");
    await page.vm.$nextTick();
    expect(saveButton!.attributes("disabled")).toBeUndefined();

    await saveButton!.trigger("click");
    await page.vm.$nextTick();
    expect(findRack("http://127.0.0.1:18085")!.name).toBe("改名后的服务器");

    // 再次修改后取消：表单还原为 store 中的值
    await nameInput!.setValue("临时名字");
    await page.vm.$nextTick();
    const cancelButton = findButton(page, "取消");
    await cancelButton!.trigger("click");
    await page.vm.$nextTick();
    expect((nameInput!.element as HTMLInputElement).value).toBe("改名后的服务器");
  });

  it("地址与其它服务器冲突时给出可见错误且不写入 store", async () => {
    addServer("http://127.0.0.1:18086", "Alpha");
    addServer("http://127.0.0.1:18087", "Beta");
    const { wrapper: page } = await mountPage();

    // 选中 Alpha（Beta 为其后加入，位于列表首位）
    const alphaRow = page.findAll(".cp-rackRow").find((row) => row.text().includes("Alpha"));
    await alphaRow!.trigger("click");

    const socketInput = findInput(page, "http://127.0.0.1:8080 · https://host:port · tls://host:port");
    await socketInput!.setValue("http://127.0.0.1:18087");
    await page.vm.$nextTick();

    await findButton(page, "保存")!.trigger("click");
    await page.vm.$nextTick();

    expect(page.text()).toContain("该地址已被其他服务器占用");
    expect(findRack("http://127.0.0.1:18086")!.serverSocket).toBe("http://127.0.0.1:18086");
  });

  it("TLS 指纹不是 64 位十六进制时给出提示且不保存", async () => {
    addServer("http://127.0.0.1:18088", "Alpha");
    const { wrapper: page } = await mountPage();

    const selects = page.findAll("select.stub-select");
    expect(selects.length).toBeGreaterThan(0);
    await selects[0].setValue("trust_fingerprint");
    await page.vm.$nextTick();

    const fpInput = findInput(page, "64 位十六进制（允许冒号/空格）");
    expect(fpInput).toBeTruthy();
    await fpInput!.setValue("not-hex");
    await page.vm.$nextTick();

    await findButton(page, "保存")!.trigger("click");
    await page.vm.$nextTick();

    expect(page.text()).toContain("TLS 指纹应为 64 位十六进制");
    expect(findRack("http://127.0.0.1:18088")!.tlsPolicy).toBe("strict");
  });

  it("新增服务器后进入目录并自动选中", async () => {
    const { wrapper: page } = await mountPage();

    expect(page.findAll(".cp-rackRow")).toHaveLength(0);
    // 空状态提供添加入口
    expect(page.text()).toContain("还没有服务器");

    await page.find(".cp-servers__iconBtn").trigger("click");
    await page.vm.$nextTick();

    const socketInput = findInput(page, "http://127.0.0.1:8080 · https://host:port · tls://host:port");
    await socketInput!.setValue("http://127.0.0.1:18089");
    await page.vm.$nextTick();

    await page.find('[data-testid="servers-save"]').trigger("click");
    await page.vm.$nextTick();

    expect(serverRacks.value).toHaveLength(1);
    expect(page.findAll(".cp-rackRow")).toHaveLength(1);
    expect(page.find('.cp-rackRow[data-selected="true"]').text()).toContain("http://127.0.0.1:18089");
  });

  it("置顶会翻转 store 中的 pinned 标记", async () => {
    addServer("http://127.0.0.1:18090", "Alpha");
    const { wrapper: page } = await mountPage();

    const rack = findRack("http://127.0.0.1:18090")!;
    expect(rack.pinned).toBe(false);

    await findButton(page, "置顶")!.trigger("click");
    await page.vm.$nextTick();

    expect(findRack("http://127.0.0.1:18090")!.pinned).toBe(true);
  });

  it("设为当前只在显式点击时切换工作区，已是当前时按钮禁用", async () => {
    addServer("http://127.0.0.1:18091", "Alpha");
    addServer("http://127.0.0.1:18092", "Beta");
    setServerSocket("http://127.0.0.1:18091");
    const { wrapper: page } = await mountPage();

    // 当前选中的是 Alpha（当前服务器），按钮禁用
    expect(findButton(page, "设为当前")!.attributes("disabled")).toBeDefined();

    const betaRow = page.findAll(".cp-rackRow").find((row) => row.text().includes("Beta"));
    await betaRow!.trigger("click");
    await page.vm.$nextTick();

    const setCurrent = findButton(page, "设为当前");
    expect(setCurrent!.attributes("disabled")).toBeUndefined();
    await setCurrent!.trigger("click");
    await page.vm.$nextTick();

    expect(currentServerSocket.value.trim()).toBe("http://127.0.0.1:18092");
  });

  it("移除服务器需要二次确认，确认后条目消失", async () => {
    addServer("http://127.0.0.1:18093", "Alpha");
    const { wrapper: page } = await mountPage();

    await findButton(page, "移除服务器")!.trigger("click");
    await page.vm.$nextTick();

    const dialog = findDialog(page, "移除服务器");
    expect(dialog).toBeTruthy();
    expect(dialog!.attributes("data-visible")).toBe("true");
    expect(dialog!.text()).toContain("http://127.0.0.1:18093");

    await dialog!.find(".cp-dialog-stub__confirm").trigger("click");
    await page.vm.$nextTick();

    expect(serverRacks.value).toHaveLength(0);
    expect(page.findAll(".cp-rackRow")).toHaveLength(0);
  });

  it("退出登录弹出按服务器维度的确认框", async () => {
    addServer("http://127.0.0.1:18094", "Alpha");
    const { wrapper: page } = await mountPage();

    await findButton(page, "退出登录")!.trigger("click");
    await page.vm.$nextTick();

    const dialog = findDialog(page, "退出登录");
    expect(dialog).toBeTruthy();
    expect(dialog!.attributes("data-visible")).toBe("true");
    expect(dialog!.text()).toContain("确定要退出该服务器的登录吗？");
    expect(dialog!.text()).toContain("http://127.0.0.1:18094");
  });

  it("高级：本机维护默认折叠，点击后展开", async () => {
    addServer("http://127.0.0.1:18095", "Alpha");
    const { wrapper: page } = await mountPage();

    const maintenanceEl = () => page.find(".cp-servers__maintenance").element as HTMLElement;
    // 折叠态：v-show 以行内 display:none 隐藏维护区
    expect(page.find(".cp-servers__maintenance").exists()).toBe(true);
    expect(maintenanceEl().style.display).toBe("none");
    expect(page.find(".cp-servers__advancedToggle").attributes("aria-expanded")).toBe("false");

    await page.find(".cp-servers__advancedToggle").trigger("click");
    await page.vm.$nextTick();

    // 展开后：行内 display 被清除，维护区恢复显示
    // 说明：不使用 isVisible()，因为 jsdom 对「先隐藏后显示」元素的 computed display 解析不稳定。
    expect(maintenanceEl().style.display).toBe("");
    expect(page.find(".cp-servers__advancedToggle").attributes("aria-expanded")).toBe("true");
  });

  it("搜索按名称或地址过滤，无匹配时显示空状态", async () => {
    addServer("http://127.0.0.1:18096", "Alpha");
    addServer("http://127.0.0.1:18097", "Beta");
    const { wrapper: page } = await mountPage();

    expect(page.findAll(".cp-rackRow")).toHaveLength(2);

    const search = page.find(".cp-servers__railSearchInput");
    await search.setValue("Beta");
    await page.vm.$nextTick();

    expect(page.findAll(".cp-rackRow")).toHaveLength(1);
    expect(page.find(".cp-rackRow").text()).toContain("Beta");

    await search.setValue("不存在的服务器");
    await page.vm.$nextTick();

    expect(page.findAll(".cp-rackRow")).toHaveLength(0);
    expect(page.text()).toContain("没有匹配的服务器");
  });
});
