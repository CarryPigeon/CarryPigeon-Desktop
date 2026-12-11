<script setup lang="ts">
/**
 * @fileoverview ServerLoginStepServer.vue
 * @description server-login｜第 1 步：选择 / 输入服务器地址并建立连接。
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { ServerLoginNavigateTarget, ServerLoginServerEntry } from "../../api-types";
import type { UseServerLoginFlowModel } from "../composables/useServerLoginFlow";

const props = defineProps<{
  /** 流程模型。 */
  model: UseServerLoginFlowModel;
  /** 已本地化的错误文案。 */
  error?: string;
}>();

const emit = defineEmits<{
  (event: "navigate", target: ServerLoginNavigateTarget): void;
}>();

const { t } = useI18n();
const state = computed(() => props.model.state.value);
const servers = computed<readonly ServerLoginServerEntry[]>(() => state.value.servers);
const socketDraft = computed({
  get: () => state.value.socketDraft,
  set: (value: string) => props.model.setSocketDraft(value),
});

function onConnect(): void {
  void props.model.connect();
}
</script>

<template>
  <section class="cp-login__panel">
    <h1 class="cp-login__panelTitle">{{ t("login_server_title") }}</h1>

    <div class="cp-login__form">
      <div class="cp-login__field">
        <div class="cp-login__fieldLabel">{{ t("server_socket") }}</div>
        <t-input v-model="socketDraft" :placeholder="t('server_socket_placeholder')" clearable />
        <div class="cp-login__fieldHint">
          <button class="cp-login__miniBtn" type="button" :disabled="state.pending" @click="onConnect">
            {{ state.pending ? t("login_connecting") : t("login_connect") }}
          </button>
        </div>
      </div>

      <div v-if="servers.length > 0" class="cp-login__serverList">
        <button
          v-for="server in servers"
          :key="server.serverSocket"
          class="cp-login__serverItem"
          type="button"
          :disabled="state.pending"
          @click="props.model.connect(server.serverSocket)"
        >
          <span class="cp-login__serverName">{{ server.name || server.serverSocket }}</span>
          <span class="cp-login__serverSocket">{{ server.serverSocket }}</span>
        </button>
      </div>

      <div v-if="props.error" class="cp-login__banner cp-login__banner--error" role="status">
        {{ props.error }}
      </div>

      <div class="cp-login__footRow">
        <button class="cp-login__ghost" type="button" @click="emit('navigate', 'servers')">
          {{ t("login_open_server_manager") }}
        </button>
        <button class="cp-login__ghost" type="button" @click="emit('navigate', 'plugins')">
          {{ t("login_open_plugin_center") }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use "../styles/server-login" as *;
</style>
