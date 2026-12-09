/**
 * @fileoverview theme 插件入口（Cordis v2 契约）。
 * @description
 * 本插件是**宿主主题体系的薄代理**，不持有主题状态：
 * - apply 时读取宿主主题偏好 key（`carrypigeon:theme`），按宿主规则解析并应用
 *   `data-theme`（`system` 时跟随系统配色，并监听系统配色变化实时同步）；
 * - 首次激活时把旧版插件私有偏好（`theme.preference`）一次性迁移到宿主 key；
 * - 注册工具栏动作（contrast 图标，order 60），直接选择「浅色 / 深色 / 跟随系统」并写回宿主 key；
 * - 注册设置项「外观主题」到宿主设置页「插件设置」分区（注册即显示：注册后详情页才出现
 *   「打开设置」入口）；设置项控件与工具栏入口写同一份宿主 key；
 * - 强调色（`data-accent`）由宿主设置页独占，本插件**永不**读写；
 * - 偏好缺失/无法识别时保持当前 DOM 主题不变，避免用插件的默认值覆盖宿主主题；
 * - dispose 时仅摘除工具栏入口与系统配色监听，不回滚主题（主题归宿主所有）。
 *
 * 例外说明：按设计决策，theme **直接读写宿主 localStorage key**（而非 `ctx.storage`），
 * 因为它代理的是宿主全局主题偏好，需要与宿主设置页共享同一个 key。
 */

import { h, defineComponent } from "vue";
import { Icon } from "tdesign-vue-next";
import type { Component } from "vue";
import type { ToolbarAction } from "@/features/plugins/api-types";
import type { Context } from "@/features/plugins/sdk";
import { themeManifest } from "./manifest";
import {
  LEGACY_THEME_STORAGE_KEY,
  parseThemePreference,
  type ThemePreference,
} from "./domain/themes";
import {
  applyThemePreference,
  readAppliedTheme,
  readHostPreference,
  setLanguageReader,
  systemDarkMedia,
  writeHostPreference,
} from "./host/themePreference";
import { createLogger } from "./shared/logger";
import ThemePicker from "./components/ThemePicker.vue";
import ThemeSettingsControl from "./components/ThemeSettingsControl.vue";
import { translate } from "./i18n";
import "./styles/theme.css";

const logger = createLogger("plugin");

export const name = "theme";
export const manifest = themeManifest;
export const inject = ["ui", "storage", "server"];

// 工具栏图标：复用宿主共享的 TDesign Icon 组件实例。
function makeIcon(name: string): Component {
  return defineComponent({
    name: `ThemeToolbarIcon-${name}`,
    render: () => h(Icon, { name }),
  });
}
// contrast（半明半暗的圆）：语义为「外观 / 亮暗切换」，且不偏向任一具体主题；
// palette 会让人误读为「配色」，而强调色归宿主设置页独占，故不再使用。
const ThemeIcon = makeIcon("contrast");

export function apply(ctx: Context): void {
  let current: ThemePreference | null = null;
  let disposed = false;
  const media = systemDarkMedia();
  let detachSystemListener: () => void = () => {};

  /** 按当前偏好（含系统配色解析）应用到 DOM。 */
  function applyCurrent(): void {
    if (!current) return;
    applyThemePreference(current);
  }

  /** 仅在偏好为 `system` 时监听系统配色变化，其它情况摘除监听。 */
  function syncSystemListener(): void {
    detachSystemListener();
    detachSystemListener = () => {};
    if (current !== "system" || !media) return;
    const onChange = (): void => {
      if ((readHostPreference() ?? current) === "system") {
        applyThemePreference("system");
      }
    };
    media.addEventListener("change", onChange);
    detachSystemListener = () => media.removeEventListener("change", onChange);
  }

  /** 切换/初始化偏好：必要时持久化到宿主 key，并同步系统配色监听。 */
  function setPreference(preference: ThemePreference, persist: boolean): void {
    current = preference;
    if (persist) writeHostPreference(preference);
    applyCurrent();
    syncSystemListener();
  }

  // dispose 时摘除系统配色监听（工具栏入口由 ui 服务随 fiber 自动反注册）。
  ctx.on("dispose", () => {
    disposed = true;
    detachSystemListener();
    detachSystemListener = () => {};
  });

  const hostPreference = readHostPreference();
  if (hostPreference) {
    setPreference(hostPreference, false);
  } else {
    // 宿主 key 缺失：尝试一次性迁移旧插件偏好；无法识别则完全不碰 DOM。
    void ctx.storage
      .get(LEGACY_THEME_STORAGE_KEY)
      .then((raw) => {
        // 仅当仍处于激活状态时迁移，避免 dispose 后的迟到写入。
        if (disposed || readHostPreference()) return;
        const migrated = parseThemePreference(raw);
        if (!migrated) return;
        setPreference(migrated, true);
        // 旧键迁移完成后清空，避免后续版本重复迁移（写入 null 即视为“无偏好”）。
        void ctx.storage.set(LEGACY_THEME_STORAGE_KEY, null).catch((error: unknown) => {
          logger.warn("theme_legacy_preference_clear_failed", { error: String(error) });
        });
        logger.info("theme_preference_migrated", { theme: migrated });
      })
      .catch((error: unknown) => {
        logger.warn("theme_legacy_preference_read_failed", { error: String(error) });
      });
  }

  const readLanguage = () => ctx.server?.lang;
  // 设置项控件由宿主无 props 渲染：语言读取器经共享模块注入，随宿主语言切换实时生效。
  setLanguageReader(readLanguage);
  const overlay = ctx.ui?.mountOverlay(ThemePicker, {
    props: {
      readLanguage,
      readPreference: () => readHostPreference() ?? current ?? readAppliedTheme(),
      selectPreference: (preference: ThemePreference) => {
        if (disposed) return;
        setPreference(preference, true);
        logger.info("theme_switched", { theme: preference });
      },
    },
  });

  const action: ToolbarAction = {
    id: "theme.cycle",
    label: "",
    ariaLabel: () => translate(readLanguage(), "changeAppearance"),
    icon: ThemeIcon,
    order: 60,
    onClick: () => {
      const picker = overlay?.instance as { open?: () => Promise<void> } | null | undefined;
      if (!picker?.open) throw new Error("Theme picker is not ready");
      return picker.open();
    },
  };

  ctx.ui?.registerToolbarAction(action);

  // 设置项：外观主题（注册即显示——注册后宿主设置页「插件设置」分区出现该条目，
  // 插件详情页也才会出现「打开设置」入口）。兼容旧宿主（无该能力）：运行时先做 typeof 守卫。
  if (typeof ctx.ui?.registerSettingsItem === "function") {
    ctx.ui.registerSettingsItem({
      id: "appearance",
      title: () => translate(readLanguage(), "appearance"),
      description: () => translate(readLanguage(), "appearanceDesc"),
      keywords: ["theme", "appearance", "dark", "light", "system", "主题", "外观", "深色", "浅色", "跟随系统"],
      order: 5,
      component: ThemeSettingsControl,
    });
  } else {
    logger.warn("theme_settings_item_unsupported");
  }
}
