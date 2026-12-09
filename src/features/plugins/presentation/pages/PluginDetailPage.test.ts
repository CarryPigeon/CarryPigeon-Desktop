/**
 * @fileoverview PluginDetailPage.test.ts
 * @description 插件详情页「打开设置」入口的注册驱动验证：
 * 入口取决于插件在当前 server 是否**真正注册了设置项**（`<ctx.ui.registerSettingsItem>`），
 * manifest 的 `display.showSettings` 降级为展示元数据，不再作为显示门槛。
 */

import { describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import type { PluginCatalogEntryLike } from "@/features/plugins/domain/types/pluginTypes";

/** 可变夹具：宿主 provider 的注册表内容与目录条目。 */
const state = vi.hoisted(() => ({
  settingsItems: [] as Array<{ pluginId: string }>,
  plugin: null as unknown,
  ensureRuntimeLoadedCalls: 0,
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { pluginId: "demo" } }),
  useRouter: () => ({ back: () => {}, push: () => {} }),
}));

vi.mock("@/features/plugins/integration/serverWorkspace", () => ({
  usePluginsServerWorkspace: () => ({
    socket: { value: "ws://srv" },
    serverInfoStore: { value: { info: { value: { requiredPlugins: [] } } } },
    serverId: { value: "srv" },
    refreshServerInfo: vi.fn(async () => {}),
  }),
}));

vi.mock("@/features/plugins/presentation/composables/usePluginContext", () => ({
  createPluginContext: () => ({
    catalogStore: { value: { byId: { value: { demo: state.plugin } } } },
    installStore: { value: { installedById: {} } },
    refreshCatalog: vi.fn(async () => {}),
    refreshInstalled: vi.fn(async () => {}),
  }),
}));

vi.mock("@/features/plugins/api", () => ({
  getPluginsCapabilities: () => ({
    forServer: () => ({
      listPluginSettingsItems: () => state.settingsItems,
      ensureRuntimeLoaded: async () => {
        state.ensureRuntimeLoadedCalls += 1;
      },
    }),
  }),
}));

import PluginDetailPage from "./PluginDetailPage.vue";

/** 目录条目夹具：`<showSettings>` 刻意为 true，用于验证它不再决定入口显隐。 */
function pluginFixture(showSettings: boolean): PluginCatalogEntryLike {
  return {
    pluginId: "demo",
    name: "Demo",
    tagline: "tagline",
    description: "description",
    usage: "usage",
    showSettings,
    source: "repo",
    sha256: "sha",
    required: false,
    versions: ["1.0.0"],
    versionEntries: [{ version: "1.0.0", source: "repo", sha256: "sha" }],
    providesDomains: [],
    permissions: [],
  } as unknown as PluginCatalogEntryLike;
}

/** 挂载详情页。 */
async function mountPage(): Promise<ReturnType<typeof mount>> {
  const i18n = createI18n({
    legacy: false,
    locale: "zh_cn",
    messages: { zh_cn: {}, en_us: {} },
    missingWarn: false,
    fallbackWarn: false,
  });
  const wrapper = mount(PluginDetailPage, {
    global: {
      plugins: [i18n],
      stubs: { RouterLink: { template: "<a class='router-link-stub'><slot /></a>" } },
    },
  });
  await wrapper.vm.$nextTick();
  return wrapper;
}

describe("PluginDetailPage 的「打开设置」入口", () => {
  it("插件已注册设置项时显示入口", async () => {
    state.plugin = pluginFixture(false);
    state.settingsItems = [{ pluginId: "demo" } as never];
    const wrapper = await mountPage();
    expect(wrapper.find(".router-link-stub").exists()).toBe(true);
    wrapper.unmount();
  });

  it("插件未注册设置项时不显示入口", async () => {
    state.plugin = pluginFixture(false);
    state.settingsItems = [];
    const wrapper = await mountPage();
    expect(wrapper.find(".router-link-stub").exists()).toBe(false);
    wrapper.unmount();
  });

  it("manifest 的 showSettings=true 但未注册设置项：仍不显示入口（注册即显示）", async () => {
    state.plugin = pluginFixture(true);
    state.settingsItems = [];
    const wrapper = await mountPage();
    expect(wrapper.find(".router-link-stub").exists()).toBe(false);
    wrapper.unmount();
  });

  it("入口判定前先确保运行时已加载（注册信息依赖运行时）", async () => {
    state.plugin = pluginFixture(false);
    state.settingsItems = [{ pluginId: "demo" } as never];
    state.ensureRuntimeLoadedCalls = 0;
    const wrapper = await mountPage();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state.ensureRuntimeLoadedCalls).toBeGreaterThan(0);
    wrapper.unmount();
  });
});
