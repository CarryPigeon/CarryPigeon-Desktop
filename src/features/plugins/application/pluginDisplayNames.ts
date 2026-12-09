/**
 * @fileoverview plugins｜应用层：插件展示名解析。
 * @description
 * 解析插件的本地化展示名（pluginId → 显示名），供设置页「插件设置」二级目录与搜索索引使用。
 *
 * 解析优先级：
 * 1. per-server catalog 已加载条目（`catalogById[pluginId].name`，已按当前语言投影）；
 * 2. 自带插件静态 manifest（`/plugins/<id>/manifest.json` 的 `display.locales`）；
 * 3. 未命中 → 不返回该 key，由调用方回退 pluginId。
 *
 * 约束：本模块不抛错——任何取数失败只告警，调用方始终能拿到「可回退」的结果。
 */

import { createPluginsWorkspaceStateAccess } from "../di/plugins.di";
import { fetchLocalPluginDisplay } from "../data/localPluginManifest";
import { getAppLocale } from "@/shared/utils/locale";
import { createLogger } from "@/shared/utils/logger";

const logger = createLogger("pluginDisplayNames");

/** 解析选项。 */
export type ResolvePluginDisplayNamesOptions = {
  /**
   * 仍有插件未解析到时，是否按需刷新一次 server catalog 再查（默认 `false`）。
   *
   * 说明：刷新走既有 catalog store（按 server 去重、失败只告警），不会阻断调用方。
   */
  refreshCatalog?: boolean;
};

/**
 * 归一化插件 id（trim）。
 *
 * @param value - 原始值。
 * @returns 归一化后的 id。
 */
function normalizeId(value: unknown): string {
  return String(value ?? "").trim();
}

/**
 * 从已加载的 per-server catalog 读取显示名。
 *
 * 说明：本地插件在 catalog 未 enrich 时 `name` 就是 pluginId，此处视为「无显示名」，
 * 交由 manifest 解析兜底。
 *
 * @param serverSocket - 目标 server socket。
 * @param ids - 待解析的插件 id 列表。
 * @returns pluginId → 显示名映射。
 */
function readCatalogNames(serverSocket: string, ids: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (ids.length === 0) return out;
  try {
    const state = createPluginsWorkspaceStateAccess(serverSocket).getCatalogState();
    for (const id of ids) {
      const name = normalizeId(state.catalogById[id]?.name);
      if (name && name !== id) out[id] = name;
    }
  } catch (error) {
    logger.warn("Action: plugins_display_names_catalog_read_failed", {
      serverSocket,
      error: String(error),
    });
  }
  return out;
}

/**
 * 从自带插件静态 manifest 读取显示名（本地静态资源，不依赖 server）。
 *
 * @param ids - 待解析的插件 id 列表。
 * @returns pluginId → 显示名映射。
 */
async function readManifestNames(ids: readonly string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (ids.length === 0) return out;
  const locale = getAppLocale();
  const fallbackLocale = locale === "zh_cn" ? "en_us" : "zh_cn";
  const settled = await Promise.allSettled(
    ids.map(async (id) => {
      const display = await fetchLocalPluginDisplay(id);
      const locales = display?.locales ?? {};
      const name = normalizeId(locales[locale]?.name) || normalizeId(locales[fallbackLocale]?.name);
      return [id, name] as const;
    }),
  );
  for (const item of settled) {
    if (item.status !== "fulfilled") continue;
    const [id, name] = item.value;
    if (name) out[id] = name;
  }
  return out;
}

/**
 * 解析插件展示名。
 *
 * @param serverSocket - 目标 server socket。
 * @param pluginIds - 待解析的插件 id 列表。
 * @param options - 解析选项。
 * @returns pluginId → 本地化显示名；未解析到的插件 id 不出现在结果中（调用方回退 pluginId）。
 */
export async function resolvePluginDisplayNames(
  serverSocket: string,
  pluginIds: readonly string[],
  options: ResolvePluginDisplayNamesOptions = {},
): Promise<Record<string, string>> {
  const ids = Array.from(new Set((pluginIds ?? []).map(normalizeId).filter(Boolean)));
  if (ids.length === 0) return {};

  const names: Record<string, string> = { ...readCatalogNames(serverSocket, ids) };

  const pending = ids.filter((id) => !names[id]);
  if (pending.length > 0) {
    Object.assign(names, await readManifestNames(pending));
  }

  const unresolved = ids.filter((id) => !names[id]);
  if (options.refreshCatalog && unresolved.length > 0) {
    try {
      await createPluginsWorkspaceStateAccess(serverSocket).refreshCatalog();
      Object.assign(names, readCatalogNames(serverSocket, unresolved));
    } catch (error) {
      logger.warn("Action: plugins_display_names_catalog_refresh_failed", {
        serverSocket,
        error: String(error),
      });
    }
  }

  return names;
}
