import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLocalPluginDisplay, projectPluginCatalogEntryLocale } from "./localPluginManifest";

const baseEntry = {
  pluginId: "demo",
  name: "demo",
  tagline: "",
  description: "",
  source: "repo" as const,
  sha256: "",
  required: false,
  versions: ["1.0.0"],
  versionEntries: [{ version: "1.0.0", source: "repo" as const, sha256: "" }],
  providesDomains: [],
  permissions: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("localPluginManifest", () => {
  it("reads only valid localized display fields and does not change installation metadata", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        pluginId: "demo",
        version: "9.9.9",
        permissions: ["ui"],
        display: {
          locales: {
            zh_cn: { name: " 演示 ", usage: "用途", description: [] },
            en_us: { name: "Demo", usage: "Usage", description: "Description" },
          },
          showSettings: true,
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);
    const entry = { ...baseEntry, display: await fetchLocalPluginDisplay("demo") };
    expect(mockFetch).toHaveBeenCalledWith("/plugins/demo/manifest.json");
    expect(projectPluginCatalogEntryLocale(entry, "zh_cn")).toMatchObject({
      name: "演示",
      description: "Description",
      usage: "用途",
      showSettings: true,
      versions: ["1.0.0"],
      permissions: [],
    });
    expect(projectPluginCatalogEntryLocale(entry, "en_us")).toMatchObject({ name: "Demo", usage: "Usage" });
  });

  it("falls back when the manifest is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(fetchLocalPluginDisplay("demo")).resolves.toBeUndefined();
    expect(projectPluginCatalogEntryLocale(baseEntry, "zh_cn")).toBe(baseEntry);
  });

  it("ignores display metadata with a mismatched plugin ID", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ pluginId: "other", display: { showSettings: true } }),
    }));
    await expect(fetchLocalPluginDisplay("demo")).resolves.toBeUndefined();
  });
});
