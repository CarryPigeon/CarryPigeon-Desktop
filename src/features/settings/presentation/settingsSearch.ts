/**
 * @fileoverview settings｜设置搜索纯逻辑（可独立单测）。
 * @description
 * 把「内置设置项索引 + 插件注册的设置项」统一成可搜索条目，并提供查询匹配：
 * - 匹配字段：标题、说明、追加关键词、所属分区名/副标题、锚点 id、（插件项的）插件 id 与插件显示名；
 * - 查询按空白分词，所有 token 都必须命中（AND）；
 * - 匹配为大小写不敏感的子串匹配（不做拼音/模糊匹配）。
 *
 * 插件分组（按插件聚合）也进入索引：条目锚点为 `plugin-group:<pluginId>`，
 * 标题为插件显示名（未解析到时回退插件 id），因此搜插件名 / 插件 id 也能命中该插件分组。
 *
 * 说明：本模块不依赖 Vue/Tauri/浏览器 API，纯函数实现，便于单测与复用。
 */

import type { PluginSettingsContribution } from "@/features/plugins/api-types";
import {
  SETTINGS_PLUGINS_SECTION_ID,
  settingsPluginGroupAnchor,
  type SettingsCatalogEntry,
  type SettingsSectionId,
  type SettingsSectionDefinition,
} from "./settingsCatalog";

/** 搜索条目类别。 */
export type SettingsSearchEntryKind = "builtin" | "plugin-item" | "plugin-group";

/** 统一后的可搜索条目。 */
export type SettingsSearchEntry = {
  /** 锚点值（写入模板 `data-settings-item`）。 */
  anchor: string;
  /** 所属分区 id。 */
  sectionId: SettingsSectionId;
  /** 标题（已本地化）。 */
  title: string;
  /** 说明（已本地化；无说明时为空字符串）。 */
  description: string;
  /** 追加关键词（未本地化，原文）。 */
  keywords: readonly string[];
  /** 分区名（已本地化）。 */
  sectionLabel: string;
  /** 分区副标题（已本地化）。 */
  sectionSubtitle: string;
  /** 来源标签：插件项为插件 id；内置项为空字符串。 */
  sourceLabel: string;
  /** 所属插件 id（内置项为空字符串）。 */
  pluginId: string;
  /** 所属插件显示名（未解析到时为空字符串）。 */
  pluginLabel: string;
  /** 条目类别。 */
  kind: SettingsSearchEntryKind;
  /** 同分区内排序值（越小越靠前）。 */
  order: number;
};

/** 构建可搜索条目的入参。 */
export type BuildSettingsSearchEntriesInput = {
  /** 内置设置项索引。 */
  catalog: readonly SettingsCatalogEntry[];
  /** 插件注册的设置项（宿主投影）。 */
  pluginItems: readonly PluginSettingsContribution[];
  /** 插件显示名映射（pluginId → 显示名；缺省视为未解析，回退插件 id）。 */
  pluginDisplayNames?: Readonly<Record<string, string>>;
  /** 分区定义（顺序即结果顺序）。 */
  sections: readonly SettingsSectionDefinition[];
  /** 文案翻译函数（宿主 i18n）。 */
  translate(key: string): string;
  /** 插件设置分区锚点前缀函数返回值（用于插件项锚点）；缺省使用 `plugin:<pluginId>:<itemId>`。 */
  pluginItemAnchor?(item: PluginSettingsContribution): string;
};

/** 无匹配结果时返回的常量空数组（避免每次调用产生新引用）。 */
const EMPTY: readonly SettingsSearchEntry[] = [];

/** 插件分组的排序步长（分组条目排在该插件各项之前）。 */
const PLUGIN_GROUP_ORDER_STEP = 1000;

/**
 * 归一化查询串（trim + 小写 + 折叠空白）。
 *
 * @param raw - 原始输入。
 * @returns 归一化后的查询串；空查询返回空字符串。
 */
export function normalizeSettingsSearchQuery(raw: string): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * 组装条目的匹配用文本（小写，字段以换行分隔）。
 *
 * @param entry - 可搜索条目。
 * @returns 小写匹配文本。
 */
export function settingsSearchHaystack(entry: SettingsSearchEntry): string {
  return [
    entry.title,
    entry.description,
    entry.keywords.join(" "),
    entry.sectionLabel,
    entry.sectionSubtitle,
    entry.anchor,
    entry.sourceLabel,
    entry.pluginLabel,
  ]
    .join("\n")
    .toLowerCase();
}

/**
 * 归一化插件显示名（空值回退插件 id）。
 *
 * @param displayNames - 插件显示名映射。
 * @param pluginId - 插件 id。
 * @returns 展示名；未解析到时返回插件 id。
 */
function resolvePluginLabel(
  displayNames: Readonly<Record<string, string>>,
  pluginId: string,
): string {
  const label = String(displayNames[pluginId] ?? "").trim();
  return label || pluginId;
}

/**
 * 构建可搜索条目列表（内置 + 插件分组 + 插件项）。
 *
 * 排序：与分区顺序一致（`sections` 顺序）；分区内按 `order`（内置项为 catalog 顺序，
 * 插件分组条目排在该插件各项之前，组内项按注册表顺序）。
 *
 * @param input - 构建入参。
 * @returns 可搜索条目列表。
 */
export function buildSettingsSearchEntries(input: BuildSettingsSearchEntriesInput): SettingsSearchEntry[] {
  const sectionById = new Map<SettingsSectionId, { def: SettingsSectionDefinition; index: number }>();
  input.sections.forEach((def, index) => sectionById.set(def.id, { def, index }));

  const entries: Array<{ sectionIndex: number; entry: SettingsSearchEntry }> = [];

  for (const [index, item] of input.catalog.entries()) {
    const section = sectionById.get(item.sectionId);
    if (!section) continue;
    entries.push({
      sectionIndex: section.index,
      entry: {
        anchor: item.id,
        sectionId: item.sectionId,
        title: input.translate(item.titleKey),
        description: item.descriptionKey ? input.translate(item.descriptionKey) : "",
        keywords: item.keywords,
        sectionLabel: input.translate(section.def.labelKey),
        sectionSubtitle: input.translate(section.def.subtitleKey),
        sourceLabel: "",
        pluginId: "",
        pluginLabel: "",
        kind: "builtin",
        order: index,
      },
    });
  }

  const pluginSection = sectionById.get(SETTINGS_PLUGINS_SECTION_ID);
  if (pluginSection) {
    const displayNames = input.pluginDisplayNames ?? {};
    const sectionLabel = input.translate(pluginSection.def.labelKey);
    const sectionSubtitle = input.translate(pluginSection.def.subtitleKey);

    // 插件分组顺序 = 插件项首次出现顺序（与设置页「插件设置」分区的分组顺序一致）。
    const groupOrder = new Map<string, number>();
    const groupItems = new Map<string, PluginSettingsContribution[]>();
    for (const item of input.pluginItems) {
      const pluginId = String(item.pluginId ?? "").trim();
      if (!pluginId) continue;
      if (!groupOrder.has(pluginId)) {
        groupOrder.set(pluginId, groupOrder.size);
        groupItems.set(pluginId, []);
      }
      groupItems.get(pluginId)?.push(item);
    }

    for (const [pluginId, groupIndex] of groupOrder) {
      const label = resolvePluginLabel(displayNames, pluginId);
      entries.push({
        sectionIndex: pluginSection.index,
        entry: {
          anchor: settingsPluginGroupAnchor(pluginId),
          sectionId: SETTINGS_PLUGINS_SECTION_ID,
          title: label,
          description: "",
          keywords: label === pluginId ? [pluginId] : [pluginId, label],
          sectionLabel,
          sectionSubtitle,
          sourceLabel: pluginId,
          pluginId,
          pluginLabel: label === pluginId ? "" : label,
          kind: "plugin-group",
          order: groupIndex * PLUGIN_GROUP_ORDER_STEP,
        },
      });
    }

    for (const [pluginId, groupIndex] of groupOrder) {
      const label = resolvePluginLabel(displayNames, pluginId);
      const items = groupItems.get(pluginId) ?? [];
      items.forEach((item, itemIndex) => {
        entries.push({
          sectionIndex: pluginSection.index,
          entry: {
            anchor: input.pluginItemAnchor
              ? input.pluginItemAnchor(item)
              : `plugin:${item.pluginId}:${item.id}`,
            sectionId: SETTINGS_PLUGINS_SECTION_ID,
            title: item.title,
            description: item.description ?? "",
            keywords: item.keywords,
            sectionLabel,
            sectionSubtitle,
            sourceLabel: item.pluginId,
            pluginId,
            pluginLabel: label === pluginId ? "" : label,
            kind: "plugin-item",
            order: groupIndex * PLUGIN_GROUP_ORDER_STEP + 100 + itemIndex,
          },
        });
      });
    }
  }

  return entries
    .sort((a, b) => (a.sectionIndex === b.sectionIndex ? a.entry.order - b.entry.order : a.sectionIndex - b.sectionIndex))
    .map((item) => item.entry);
}

/**
 * 按查询串过滤条目。
 *
 * @param entries - 可搜索条目。
 * @param rawQuery - 原始查询串。
 * @returns 命中条目（保持传入顺序）；空查询返回空列表。
 */
export function filterSettingsSearchEntries(
  entries: readonly SettingsSearchEntry[],
  rawQuery: string,
): readonly SettingsSearchEntry[] {
  const tokens = normalizeSettingsSearchQuery(rawQuery).split(" ").filter(Boolean);
  if (tokens.length === 0) return EMPTY;
  return entries.filter((entry) => {
    const haystack = settingsSearchHaystack(entry);
    return tokens.every((token) => haystack.includes(token));
  });
}
