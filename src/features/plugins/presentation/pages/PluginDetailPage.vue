<script setup lang="ts">
/**
 * @fileoverview PluginDetailPage.vue
 * @description plugins｜页面：PluginDetailPage。
 */

import { computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import LabelBadge from "@/shared/ui/LabelBadge.vue";
import BackButton from "@/shared/ui/BackButton.vue";
import MonoTag from "@/shared/ui/MonoTag.vue";
import type { PluginCatalogEntryLike } from "@/features/plugins/domain/types/pluginTypes";
import { resolveLatestPluginCatalogVersion } from "@/features/plugins/domain/types/pluginTypes";
import { usePluginsServerWorkspace } from "@/features/plugins/integration/serverWorkspace";
import { getPluginsCapabilities } from "@/features/plugins/api";
import { isNoServerKey, normalizeServerKey } from "@/shared/serverKey";
import { createLogger } from "@/shared/utils/logger";
import { createPluginContext } from "@/features/plugins/presentation/composables/usePluginContext";
import { runPluginTask } from "@/features/plugins/presentation/composables/usePluginTaskRunner";
import ErrorBoundary from '@/shared/ui/ErrorBoundary.vue';
type PluginCatalogViewEntry = PluginCatalogEntryLike;

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const logger = createLogger("PluginDetailPage");

/**
 * 从路由参数中读取插件 id。
 *
 * @returns 插件 id。
 */
function computePluginId(): string {
  return String(route.params.pluginId ?? "").trim();
}

const pluginId = computed(computePluginId);

const { socket: serverSocket, serverInfoStore, serverId, refreshServerInfo } = usePluginsServerWorkspace();
const requiredPluginsDeclared = computed(() => serverInfoStore.value.info.value?.requiredPlugins ?? null);
const { catalogStore, installStore, refreshCatalog, refreshInstalled } = createPluginContext({ socket: serverSocket, requiredPluginsDeclared });

/**
 * 获取当前页面对应的插件目录条目。
 *
 * @returns 目录条目；未找到时返回 `null`。
 */
function computePlugin(): PluginCatalogViewEntry | null {
  return catalogStore.value.byId.value[pluginId.value] ?? null;
}

const plugin = computed(computePlugin);
const usageText = computed(() => String(plugin.value?.usage ?? "").trim());

/**
 * 插件详情页是否提供「打开设置」入口。
 *
 * 说明（注册即显示）：入口以**运行时注册**为准——只有该插件在当前 server 真正注册了
 * 设置项（`ctx.ui.registerSettingsItem`）才显示入口；manifest 的 `display.showSettings`
 * 仅是展示元数据，不再作为显示门槛。
 *
 * @returns 存在注册设置项时为 `true`。
 */
const showSettings = computed(() => {
  const key = normalizeServerKey(String(serverSocket.value ?? "").trim());
  if (isNoServerKey(key)) return false;
  return getPluginsCapabilities()
    .forServer(key)
    .listPluginSettingsItems()
    .some((item) => item.pluginId === pluginId.value);
});

/**
 * 获取当前插件的已安装状态。
 *
 * @returns 已安装状态；未安装时返回 `null`。
 */
function computeInstalled() {
  return installStore.value.installedById[pluginId.value] ?? null;
}

const installed = computed(computeInstalled);

/**
 * 判断是否存在可用更新（目录最新版与当前已启用版本不同）。
 *
 * @returns 存在更新则为 `true`。
 */
function computeHasUpdate(): boolean {
  const latest = plugin.value ? resolveLatestPluginCatalogVersion(plugin.value) : "";
  const current = installed.value?.currentVersion ?? "";
  return Boolean(latest && current && latest !== current);
}

/**
 * 计算“安装最新版本”动作使用的版本号。
 *
 * @returns 最新版本号；缺失时返回空字符串。
 */
function computeInstallLatestVersion(): string {
  return plugin.value ? resolveLatestPluginCatalogVersion(plugin.value) : "";
}

const installLatestVersion = computed(computeInstallLatestVersion);

const hasUpdate = computed(computeHasUpdate);

/**
 * 格式化插件提供的 domains 标签，供展示使用。
 *
 * @returns 拼接后的标签文本；插件缺失时返回空字符串。
 */
function computeDomainLabelsText(): string {
  const p = plugin.value;
  if (!p) return "";
  const labels: string[] = [];
  for (const d of p.providesDomains) labels.push(d.label);
  return labels.join(" · ");
}

const domainLabelsText = computed(computeDomainLabelsText);

function handleInstallLatest(): void {
  const p = plugin.value;
  const latest = installLatestVersion.value;
  if (!p || !latest) return;
  runPluginTask(installStore.value.install(p, latest));
}

function handleEnablePlugin(): void {
  const p = plugin.value;
  if (!p) return;
  runPluginTask(installStore.value.enable(p.pluginId));
}

function handleDisablePlugin(): void {
  const p = plugin.value;
  if (!p) return;
  runPluginTask(installStore.value.disable(p.pluginId));
}

/**
 * 确保详情页所需数据已就绪（server info + catalog + installed）。
 *
 * @returns 无返回值。
 */
async function ensureData(): Promise<void> {
  if (!serverSocket.value) return;
  await Promise.all([refreshServerInfo(), refreshCatalog(), refreshInstalled()]);
  // 运行时注册信息（设置项）依赖插件运行时已加载：入口判定是「注册即显示」。
  const key = normalizeServerKey(String(serverSocket.value ?? "").trim());
  if (isNoServerKey(key)) return;
  try {
    await getPluginsCapabilities().forServer(key).ensureRuntimeLoaded();
  } catch (error) {
    logger.warn("Action: plugins_detail_runtime_load_failed", { key, error: String(error) });
  }
}

/**
 * 组件挂载：预拉取数据。
 *
 * @returns 无返回值。
 */
function handleMounted(): void {
  void ensureData();
}

onMounted(handleMounted);
</script>

<template>
  <!-- 页面：PluginDetailPage｜职责：插件详情页 -->
  <!-- 区块：<main> .cp-plugin-detail -->
  <main class="cp-plugin-detail">
    <ErrorBoundary>
      <header class="cp-plugin-detail__head">
        <BackButton test-id="plugin-detail-back" @click="router.back()" />
        <div class="cp-plugin-detail__title">
          <div class="cp-plugin-detail__name">{{ plugin?.name || pluginId }}</div>
          <div class="cp-plugin-detail__meta">
            <span class="cp-plugin-detail__mono">{{ serverSocket || "no-server" }}</span>
            <span class="cp-plugin-detail__dot"></span>
            <span class="cp-plugin-detail__mono">{{ serverId || "missing-server_id" }}</span>
            <span class="cp-plugin-detail__dot"></span>
            <span class="cp-plugin-detail__mono">{{ pluginId || "—" }}</span>
          </div>
        </div>
        <div class="cp-plugin-detail__badges">
          <LabelBadge v-if="plugin?.required" variant="required" :label="t('badge_required')" />
          <LabelBadge v-if="hasUpdate" variant="update" :label="t('badge_update')" />
          <LabelBadge v-if="installed?.status === 'failed'" variant="failed" :label="t('badge_failed')" />
        </div>
      </header>

      <section v-if="plugin" class="cp-plugin-detail__body">
        <div v-if="serverSocket && !serverId" class="cp-plugin-detail__card danger">
          <div class="cp-plugin-detail__k">{{ t("module_detail_locked") }}</div>
          <div class="cp-plugin-detail__v">{{ t("module_detail_locked_desc") }}</div>
        </div>
        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_tagline") }}</div>
          <div class="cp-plugin-detail__v">{{ plugin.tagline }}</div>
        </div>
        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_description") }}</div>
          <div class="cp-plugin-detail__v">{{ plugin.description }}</div>
        </div>

        <div v-if="usageText" class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_usage_heading") }}</div>
          <div class="cp-plugin-detail__v">{{ usageText }}</div>
          <RouterLink v-if="showSettings" :to="{ name: 'settings' }">
            {{ t("module_usage_open_settings") }}
          </RouterLink>
        </div>

        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_source") }}</div>
          <div class="cp-plugin-detail__vRow">
            <span class="cp-plugin-detail__pill">{{ plugin.source }}</span>
            <MonoTag :value="plugin.sha256" title="sha256" :copyable="true" />
          </div>
        </div>

        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_domains") }}</div>
          <div class="cp-plugin-detail__ports">
            <span v-for="d in plugin.providesDomains" :key="d.id" class="cp-plugin-detail__port" :style="{ background: `var(${d.colorVar})` }"></span>
            <span class="cp-plugin-detail__portsText">{{ domainLabelsText }}</span>
          </div>
        </div>

        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_permissions") }}</div>
          <div class="cp-plugin-detail__perms">
            <div v-for="p in plugin.permissions" :key="p.key" class="cp-plugin-detail__perm" :data-risk="p.risk">
              <span class="cp-plugin-detail__permKey">{{ p.key }}</span>
              <span class="cp-plugin-detail__permLabel">{{ p.label }}</span>
              <span class="cp-plugin-detail__permRisk">{{ p.risk }}</span>
            </div>
          </div>
        </div>

        <div v-if="installed?.lastError" class="cp-plugin-detail__card danger">
          <div class="cp-plugin-detail__k">{{ t("module_detail_last_error") }}</div>
          <div class="cp-plugin-detail__v">{{ installed.lastError }}</div>
        </div>

        <div class="cp-plugin-detail__card">
          <div class="cp-plugin-detail__k">{{ t("module_detail_installed_heading") }}</div>
          <div class="cp-plugin-detail__kv">
            <div class="cp-plugin-detail__kvItem">
              <div class="cp-plugin-detail__kvK">{{ t("module_detail_installed_current") }}</div>
              <div class="cp-plugin-detail__kvV">{{ installed?.currentVersion || "—" }}</div>
            </div>
            <div class="cp-plugin-detail__kvItem">
              <div class="cp-plugin-detail__kvK">{{ t("module_detail_installed_enabled") }}</div>
              <div class="cp-plugin-detail__kvV">{{ installed?.enabled ? "true" : "false" }}</div>
            </div>
            <div class="cp-plugin-detail__kvItem">
              <div class="cp-plugin-detail__kvK">{{ t("module_detail_installed_status") }}</div>
              <div class="cp-plugin-detail__kvV">{{ installed?.status || "—" }}</div>
            </div>
          </div>
        </div>

        <div class="cp-plugin-detail__actions">
          <button
            v-if="!installed?.currentVersion"
            class="cp-plugin-detail__btn primary"
            type="button"
            :disabled="Boolean(serverSocket) && !Boolean(serverId)"
            @click="handleInstallLatest"
          >
            {{ t("install_latest") }}
          </button>
          <button
            v-else-if="!installed.enabled"
            class="cp-plugin-detail__btn primary"
            type="button"
            :disabled="Boolean(serverSocket) && !Boolean(serverId)"
            @click="handleEnablePlugin"
          >
            Enable
          </button>
          <button v-else class="cp-plugin-detail__btn" type="button" :disabled="Boolean(serverSocket) && !Boolean(serverId)" @click="handleDisablePlugin">
            Disable
          </button>

          <button class="cp-plugin-detail__btn" type="button" @click="$router.push('/plugins')">{{ t("open_center") }}</button>
        </div>
      </section>

      <section v-else class="cp-plugin-detail__empty">
        <div class="cp-plugin-detail__emptyText">{{ t("module_not_found") }}</div>
        <button class="cp-plugin-detail__btn" type="button" @click="$router.push('/plugins')">{{ t("back_to_center") }}</button>
      </section>
    </ErrorBoundary>
  </main>
</template>

<style scoped lang="scss">
/* 样式：插件详情页｜布局：工作台骨架 + 紧凑控制台头部 + 透明内容区 + 内嵌分组卡 */
.cp-plugin-detail {
  @include cp-workspace;

  overflow: hidden;
}

/* 头部：工作台控制台（无独立玻璃面） */
.cp-plugin-detail__head {
  @include cp-console;

  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
}

.cp-plugin-detail__name {
  @include cp-console-title;
}

.cp-plugin-detail__meta {
  margin-top: 4px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.cp-plugin-detail__mono {
  min-width: 0;
  font-family: var(--cp-font-mono);
  font-size: 11px;
  line-height: 1.5;
  color: var(--cp-text-muted);
  overflow-wrap: anywhere;
}

.cp-plugin-detail__dot {
  flex: 0 0 auto;
  width: 3px;
  height: 3px;
  border-radius: 999px;
  background: var(--cp-text-light);
}

.cp-plugin-detail__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

/* 内容区域：共享玻璃面上的透明网格，内部滚动 */
.cp-plugin-detail__body {
  @include cp-region;

  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: 10px;
  padding: 10px;
}

/* 内嵌分组卡：无阴影 */
.cp-plugin-detail__card {
  @include cp-card;

  padding: 14px;
}

.cp-plugin-detail__card.danger {
  border-color: var(--cp-danger-border);
  background: var(--cp-danger-bg);
}

.cp-plugin-detail__k {
  @include cp-section-label;
}

.cp-plugin-detail__v {
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--cp-text);
  overflow-wrap: anywhere;
}

.cp-plugin-detail__vRow {
  margin-top: 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.cp-plugin-detail__pill {
  padding: 6px 10px;
  border: 1px solid var(--cp-border);
  border-radius: 999px;
  background: var(--cp-panel-muted);
  font-family: var(--cp-font-mono);
  font-size: 11.5px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.cp-plugin-detail__ports {
  margin-top: 10px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.cp-plugin-detail__port {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  box-shadow: 0 0 0 3px var(--cp-border-light);
}

.cp-plugin-detail__portsText {
  font-size: 12px;
  color: var(--cp-text-muted);
}

.cp-plugin-detail__perms {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 权限行：内嵌分组卡 + high/medium 状态 token */
.cp-plugin-detail__perm {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--cp-border-light);
  border-radius: var(--cp-radius-control);
  background: var(--cp-panel-muted);
}

.cp-plugin-detail__permKey {
  font-family: var(--cp-font-mono);
  font-size: 11.5px;
  color: var(--cp-text-muted);
}

.cp-plugin-detail__permLabel {
  font-size: 12px;
  color: var(--cp-text);
}

.cp-plugin-detail__permRisk {
  @include cp-section-label;

  font-size: 11px;
}

.cp-plugin-detail__perm[data-risk="high"] {
  border-color: var(--cp-danger-border);
  background: var(--cp-danger-bg);
}

.cp-plugin-detail__perm[data-risk="medium"] {
  border-color: var(--cp-warn-border);
  background: var(--cp-warn-bg);
}

/* installed 三列键值 */
.cp-plugin-detail__kv {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.cp-plugin-detail__kvItem {
  padding: 10px;
  border: 1px solid var(--cp-border-light);
  border-radius: var(--cp-radius-control);
  background: var(--cp-panel-muted);
}

.cp-plugin-detail__kvK {
  @include cp-section-label;

  font-size: 10.5px;
}

.cp-plugin-detail__kvV {
  margin-top: 6px;
  font-family: var(--cp-font-mono);
  font-size: 12px;
  color: var(--cp-text);
  overflow-wrap: anywhere;
}

.cp-plugin-detail__actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* 动作按钮：主操作 highlight、危险默认 */
.cp-plugin-detail__btn {
  @include cp-pill-button;
}

.cp-plugin-detail__btn.primary {
  @include cp-pill-button(primary);
}

/* 空态面板：内容卡 + 居中 */
.cp-plugin-detail__empty {
  @include cp-card;

  flex: 1 1 auto;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 12px;
  padding: 24px;
}

.cp-plugin-detail__emptyText {
  font-size: 13px;
  color: var(--cp-text-muted);
}

/* 响应式：窄窗口内容单列 */
@media (max-width: 900px) {
  .cp-plugin-detail__body {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .cp-plugin-detail__body {
    padding: 8px;
    gap: 8px;
  }
}
</style>
