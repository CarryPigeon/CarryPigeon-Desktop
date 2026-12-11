/**
 * @fileoverview ServerLoginSurface.test.ts
 * @description server-login｜展示层单测：服务器登录面板的三段流程与登录成功出口。
 */

import { describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { zh_cn } from "@/app/i18n/messages/zh_cn";

const mocks = vi.hoisted(() => ({
  activate: vi.fn(
    async (
      _socket: string,
    ): Promise<{
      ok: boolean;
      kind: string;
      error?: { code: string; message: string; retryable: boolean };
    }> => ({ ok: true, kind: "server_workspace_activated" }),
  ),
  signInWithPassword: vi.fn(async () => ({ ok: true, kind: "signed_in" })),
  signInWithEmailCode: vi.fn(async () => ({ ok: true, kind: "signed_in" })),
  sendVerificationCode: vi.fn(async () => ({ ok: true, kind: "verification_code_sent", cooldownSec: 60 })),
  serverSocket: "http://a.example:8080",
}));

vi.mock("@/features/server-connection/api", () => ({
  getServerConnectionCapabilities: () => ({
    workspace: {
      activate: mocks.activate,
      listDirectory: () => [],
      selectSocket: () => {},
      getSnapshot: () => ({
        serverSocket: mocks.serverSocket,
        serverDirectory: [],
        connectionPhase: "connected",
        connectionDetail: "",
        connectionPillState: "connected",
        serverInfo: {
          serverId: "srv-1",
          name: "Server A",
          brief: "brief",
          apiVersion: "1.0",
          requiredPlugins: [],
        },
        serverInfoLoading: false,
        serverInfoError: "",
        serverId: "srv-1",
      }),
    },
  }),
}));

vi.mock("@/features/account/api", () => ({
  getAccountCapabilities: () => ({
    forServer: () => ({
      signInWithPassword: mocks.signInWithPassword,
      signInWithEmailCode: mocks.signInWithEmailCode,
      sendVerificationCode: mocks.sendVerificationCode,
    }),
  }),
}));

vi.mock("@/features/plugins/api", () => ({
  getPluginsCapabilities: () => ({
    workspace: {
      createCapabilities: () => ({
        refreshCatalog: async () => {},
        refreshInstalled: async () => {},
        refreshInstalledAndRecheck: async () => {},
        getSnapshot: () => ({
          catalog: [],
          catalogById: {},
          catalogLoading: false,
          catalogError: "",
          installedById: {},
          progressById: {},
          busyPluginIds: [],
          missingRequiredIds: [],
          requiredIds: [],
        }),
        install: async () => ({ ok: true, kind: "plugin_installed" }),
        enable: async () => ({ ok: true, kind: "plugin_enabled" }),
        disable: async () => ({ ok: true, kind: "plugin_disabled" }),
      }),
    },
    catalog: { resolveLatestVersion: () => "1.0.0" },
  }),
}));

import ServerLoginSurface from "./ServerLoginSurface.vue";

const i18n = createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } });

/** t-input 轻量替身：渲染原生 input 并支持 v-model。 */
const InputStub = defineComponent({
  name: "TInput",
  props: {
    modelValue: { type: [String, Number], default: "" },
    placeholder: { type: String, default: "" },
    type: { type: String, default: "text" },
  },
  emits: ["update:modelValue"],
  template: `<input class="stub-input" :type="type" :placeholder="placeholder" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
});

/** 挂载面板。 */
function mountSurface(props: Record<string, unknown> = {}) {
  return mount(ServerLoginSurface, {
    props,
    global: {
      plugins: [i18n],
      stubs: { "t-input": InputStub },
    },
  });
}

/** 按可见文案查找按钮。 */
function findButton(root: { findAll: (selector: string) => Array<{ text: () => string; trigger: (event: string) => Promise<unknown> }> }, label: string) {
  return root.findAll("button").find((btn) => btn.text().trim() === label);
}

describe("ServerLoginSurface", () => {
  it("启动态展示进入原因，并按三段流程推进", async () => {
    const wrapper = mountSurface({ mode: "startup", reason: "no_server" });

    expect(wrapper.text()).toContain("还没有配置服务器");

    const socketInput = wrapper.findAll("input.stub-input")[0];
    await socketInput.setValue("http://a.example:8080");
    await findButton(wrapper, "连接")!.trigger("click");
    await flushPromises();

    // 连接成功 → 进入「确认服务器并准备插件」
    expect(wrapper.text()).toContain("确认服务器并准备插件");
    expect(wrapper.text()).toContain("srv-1");

    await findButton(wrapper, "下一步：登录")!.trigger("click");
    await flushPromises();

    // 进入账号步骤
    expect(wrapper.text()).toContain("使用邮箱验证码或用户名密码登录");
  });

  it("账号登录成功后向上抛出 signed-in 事件", async () => {
    const wrapper = mountSurface({ mode: "startup", reason: "session_invalid" });

    const socketInput = wrapper.findAll("input.stub-input")[0];
    await socketInput.setValue("http://a.example:8080");
    await findButton(wrapper, "连接")!.trigger("click");
    await flushPromises();
    await findButton(wrapper, "下一步：登录")!.trigger("click");
    await flushPromises();

    // 切换到用户名密码登录
    await findButton(wrapper, "用户名密码")!.trigger("click");
    const inputs = wrapper.findAll("input.stub-input");
    await inputs[0].setValue("carry-user");
    await inputs[1].setValue("secret");

    await findButton(wrapper, "登录")!.trigger("click");
    await flushPromises();

    expect(mocks.signInWithPassword).toHaveBeenCalledWith("carry-user", "secret");
    expect(wrapper.emitted("signed-in")).toBeTruthy();
    expect(wrapper.emitted("signed-in")![0]).toEqual(["http://a.example:8080"]);
  });

  it("连接失败时在面板内联展示可读错误", async () => {
    mocks.activate.mockResolvedValueOnce({
      ok: false,
      kind: "server_workspace_activation_rejected",
      error: { code: "connect_failed", message: "Connect failed.", retryable: true },
    });

    const wrapper = mountSurface({ mode: "page" });
    const socketInput = wrapper.findAll("input.stub-input")[0];
    await socketInput.setValue("http://a.example:8080");
    await findButton(wrapper, "连接")!.trigger("click");
    await flushPromises();

    expect(wrapper.text()).toContain("Connect failed.");
  });
});
