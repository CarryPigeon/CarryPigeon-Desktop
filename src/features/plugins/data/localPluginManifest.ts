/** 读取自带插件的静态展示资料，不执行插件入口。 */
import type { PluginCatalogEntryLike, PluginDisplayMetadata } from "@/features/plugins/domain/types/pluginTypes";
import type { AppLocale } from "@/shared/utils/locale";

function displayText(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDisplay(value: unknown): PluginDisplayMetadata | undefined {
  if (!isRecord(value)) return undefined;
  const locales: PluginDisplayMetadata["locales"] = {};
  if (isRecord(value.locales)) {
    for (const locale of ["zh_cn", "en_us"] as const) {
      const text = value.locales[locale];
      if (!isRecord(text)) continue;
      locales[locale] = {
        name: displayText(text.name),
        tagline: displayText(text.tagline),
        description: displayText(text.description),
        usage: displayText(text.usage),
      };
    }
  }
  return { locales, showSettings: value.showSettings === true };
}

/** 资源不可用、格式错误或插件 ID 不匹配时，不覆盖现有目录资料。 */
export async function fetchLocalPluginDisplay(pluginId: string): Promise<PluginDisplayMetadata | undefined> {
  try {
    const response = await fetch(`/plugins/${encodeURIComponent(pluginId)}/manifest.json`);
    if (!response.ok) return undefined;
    const manifest: unknown = await response.json();
    if (!isRecord(manifest) || manifest.pluginId !== pluginId) return undefined;
    return parseDisplay(manifest.display);
  } catch {
    return undefined;
  }
}

/** 按当前语言投影展示字段，不触碰版本、权限和下载信息。 */
export function projectPluginCatalogEntryLocale<T extends PluginCatalogEntryLike>(entry: T, locale: AppLocale): T {
  const display = entry.display;
  if (!display) return entry;
  const text = { ...display.locales[locale === "zh_cn" ? "en_us" : "zh_cn"] };
  for (const field of ["name", "tagline", "description", "usage"] as const) {
    text[field] = display.locales[locale]?.[field] ?? text[field];
  }
  return {
    ...entry,
    name: text.name ?? entry.name,
    tagline: text.tagline ?? entry.tagline,
    description: text.description ?? entry.description,
    usage: text.usage,
    showSettings: display.showSettings,
  };
}
