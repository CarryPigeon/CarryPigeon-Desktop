<script setup lang="ts">
/**
 * @fileoverview ServerLoginStepPrepare.vue
 * @description server-login｜第 2 步：核对服务器身份并补齐必装插件。
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import MonoTag from "@/shared/ui/MonoTag.vue";
import LabelBadge from "@/shared/ui/LabelBadge.vue";
import type { ServerLoginNavigateTarget, ServerLoginRequiredPlugin } from "../../api-types";
import type { UseServerLoginFlowModel } from "../composables/useServerLoginFlow";

const props = defineProps<{
  /** 流程模型。 */
  model: UseServerLoginFlowModel;
}>();

const emit = defineEmits<{
  (event: "navigate", target: ServerLoginNavigateTarget): void;
}>();

const { t } = useI18n();
const state = computed(() => props.model.state.value);
const serverInfo = computed(() => state.value.serverInfo);
const requiredPlugins = computed<readonly ServerLoginRequiredPlugin[]>(() => state.value.requiredPlugins);
const missingIds = computed(() => new Set(state.value.missingRequiredIds));
const declaredPluginIds = computed<readonly string[]>(() => serverInfo.value?.requiredPlugins ?? []);
/** server_id 缺失时按既有约定禁用插件操作（仅插件中心可用）。 */
const serverIdMissing = computed(() => !Boolean(serverInfo.value?.serverId));

function isReady(plugin: ServerLoginRequiredPlugin): boolean {
  return plugin.installed && plugin.enabled && !plugin.failed;
}

function onInstall(plugin: ServerLoginRequiredPlugin): void {
  void props.model.setPluginEnabled(plugin.pluginId, true, plugin.version);
}

function onToggle(plugin: ServerLoginRequiredPlugin): void {
  void props.model.setPluginEnabled(plugin.pluginId, !plugin.enabled, plugin.version);
}
</script>

<template>
  <section class="cp-login__panel">
    <h1 class="cp-login__panelTitle">{{ t("login_prepare_title") }}</h1>
    <p class="cp-login__panelSub">{{ t("login_prepare_desc") }}</p>

    <div class="cp-login__serverInfo">
      <div class="cp-login__serverInfoHead">
        <div class="cp-login__serverInfoName">{{ serverInfo?.name }}</div>
        <div class="cp-login__serverInfoId">
          <MonoTag :value="serverInfo?.serverId || '-'" :title="t('server_id_label')" :copyable="true" />
          <span v-if="serverInfo?.apiVersion" class="cp-login__serverInfoApi">{{ serverInfo.apiVersion }}</span>
        </div>
      </div>
      <div class="cp-login__serverInfoBrief">{{ serverInfo?.brief }}</div>
      <div v-if="declaredPluginIds.length > 0" class="cp-login__serverInfoPlugins">
        <span class="cp-login__monoTitle">{{ t("login_server_id_hint") }}</span>
        <div class="cp-login__serverInfoTags">
          <MonoTag v-for="pid in declaredPluginIds" :key="pid" :value="pid" :copyable="true" />
        </div>
      </div>
      <div class="cp-login__confirmLine">{{ t("login_confirm_server") }}</div>
    </div>

    <h2 class="cp-login__sectionTitle">{{ t("login_required_plugins_title") }}</h2>

    <div v-if="requiredPlugins.length === 0" class="cp-login__empty">
      {{ t("login_prepare_no_required") }}
    </div>

    <div v-else class="cp-required__list">
      <article
        v-for="p in requiredPlugins"
        :key="p.pluginId"
        class="cp-required__item"
        :data-ok="isReady(p)"
      >
        <header class="cp-required__itemHead">
          <div class="cp-required__itemLeft">
            <div class="cp-required__itemName">{{ p.name }}</div>
            <div class="cp-required__itemMeta">
              <MonoTag :value="p.pluginId" :title="t('server_id_label')" :copyable="true" />
              <span class="cp-required__mini">{{ p.version || "—" }}</span>
            </div>
          </div>
          <div class="cp-required__itemBadges">
            <LabelBadge variant="required" :label="t('badge_required')" />
            <LabelBadge v-if="p.failed" variant="failed" :label="t('badge_failed')" />
            <LabelBadge v-else-if="p.enabled" variant="info" :label="t('badge_enabled')" />
            <LabelBadge v-else-if="p.installed" variant="info" :label="t('badge_installed')" />
            <LabelBadge v-else variant="info" :label="t('badge_missing')" />
          </div>
        </header>

        <div class="cp-required__itemDesc">{{ p.tagline }}</div>

        <footer class="cp-required__itemActions">
          <button
            v-if="!p.installed"
            class="cp-required__btn primary"
            type="button"
            :disabled="state.pending || serverIdMissing"
            @click="onInstall(p)"
          >
            {{ t("install") }}
          </button>
          <button
            v-else-if="!p.enabled"
            class="cp-required__btn primary"
            type="button"
            :disabled="state.pending || serverIdMissing"
            @click="onToggle(p)"
          >
            {{ t("enable") }}
          </button>
          <button
            v-else
            class="cp-required__btn"
            type="button"
            :disabled="state.pending || serverIdMissing"
            @click="onToggle(p)"
          >
            {{ t("disable") }}
          </button>

          <button class="cp-required__btn" type="button" @click="emit('navigate', 'plugins')">
            {{ t("plugin_center") }}
          </button>
        </footer>
      </article>
    </div>

    <div v-if="missingIds.size > 0" class="cp-login__hint">
      {{ t("login_prepare_blocked") }}
    </div>

    <div class="cp-login__footRow">
      <button class="cp-login__ghost" type="button" @click="props.model.goto('server')">
        {{ t("login_back") }}
      </button>
      <button
        class="cp-login__primary"
        type="button"
        :disabled="missingIds.size > 0"
        @click="props.model.goto('account')"
      >
        {{ t("login_next_account") }}
      </button>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use "../styles/server-login" as *;
</style>
