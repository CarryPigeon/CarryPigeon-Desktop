/**
 * @fileoverview plugins｜pluginDisplayNames 单测。
 * @description
 * 覆盖：catalog 命中、manifest 命中、两者皆未命中时不返回（调用方回退 pluginId）、
 * `refreshCatalog` 按需刷新后命中、空入参、catalog 读取异常不抛错。
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

type DisplayMeta = { locales: Record<string, { name?: string }> };

const state = vi.hoisted(() => ({
  catalogEntries: new Map<string, { pluginId: string; name: string }>(),
  manifestDisplays: new Map<string, DisplayMeta>(),
  refreshCatalog: vi.fn(async () => {}),
  catalogReadError: null as Error | null,
}));

vi.mock("../di/plugins.di", () => ({
  createPluginsWorkspaceStateAccess: () => ({
    getCatalogState() {
      if (state.catalogReadError) throw state.catalogReadError;
      const catalogById: Record<string, { pluginId: string; name: string }> = {};
      for (const [id, entry] of state.catalogEntries) catalogById[id] = entry;
      return {
        catalog: Object.values(catalogById),
        catalogById,
        catalogLoading: false,
        catalogError: "",
      };
    },
    refreshCatalog: () => state.refreshCatalog(),
  }),
}));

vi.mock("../data/localPluginManifest", () => ({
  fetchLocalPluginDisplay: async (pluginId: string) => state.manifestDisplays.get(pluginId),
}));

vi.mock("@/shared/utils/locale", () => ({
  getAppLocale: () => "zh_cn",
}));

beforeEach(() => {
  state.catalogEntries.clear();
  state.manifestDisplays.clear();
  state.catalogReadError = null;
  state.refreshCatalog.mockReset();
  state.refreshCatalog.mockImplementation(async () => {});
});

describe("resolvePluginDisplayNames", () => {
  it("catalog 命中时直接返回显示名", async () => {
    state.catalogEntries.set("ai-summary", { pluginId: "ai-summary", name: "AI 摘要" });

    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["ai-summary"]);

    expect(names).toEqual({ "ai-summary": "AI 摘要" });
  });

  it("catalog 未命中时回退自带插件静态 manifest", async () => {
    state.manifestDisplays.set("theme", {
      locales: { zh_cn: { name: "主题切换" }, en_us: { name: "Theme Switcher" } },
    });

    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["theme"]);

    expect(names).toEqual({ theme: "主题切换" });
  });

  it("manifest 缺少当前语言时回退另一语言", async () => {
    state.manifestDisplays.set("theme", { locales: { en_us: { name: "Theme Switcher" } } });

    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["theme"]);

    expect(names).toEqual({ theme: "Theme Switcher" });
  });

  it("两者皆未命中时不返回该 key（调用方回退 pluginId）", async () => {
    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["unknown-plugin"]);

    expect(names).toEqual({});
  });

  it("空入参直接返回空结果", async () => {
    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");

    expect(await resolvePluginDisplayNames("srv-a", [])).toEqual({});
    expect(await resolvePluginDisplayNames("srv-a", ["", "  "])).toEqual({});
  });

  it("refreshCatalog 开启且未命中时刷新目录后命中", async () => {
    state.refreshCatalog.mockImplementation(async () => {
      state.catalogEntries.set("remote-plugin", { pluginId: "remote-plugin", name: "远程插件" });
    });

    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["remote-plugin"], { refreshCatalog: true });

    expect(state.refreshCatalog).toHaveBeenCalledTimes(1);
    expect(names).toEqual({ "remote-plugin": "远程插件" });
  });

  it("refreshCatalog 未开启时不刷新目录", async () => {
    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    await resolvePluginDisplayNames("srv-a", ["remote-plugin"]);

    expect(state.refreshCatalog).not.toHaveBeenCalled();
  });

  it("catalog 读取异常不抛错（仍可回退 manifest）", async () => {
    state.catalogReadError = new Error("boom");
    state.manifestDisplays.set("theme", { locales: { zh_cn: { name: "主题切换" } } });

    const { resolvePluginDisplayNames } = await import("./pluginDisplayNames");
    const names = await resolvePluginDisplayNames("srv-a", ["theme"]);

    expect(names).toEqual({ theme: "主题切换" });
  });
});
