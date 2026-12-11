<script setup lang="ts">
/**
 * @fileoverview ServerLoginSurface.vue
 * @description 「服务器登录」面板：连接服务器 → 校验 → 账号登录。
 *
 * 两种形态：
 * - startup：应用启动窗口内呈现（裸态），上下文与出口由 app 层注入；
 * - page：运行期页面（页面态），自行处理路由跳转。
 */
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import ErrorBoundary from "@/shared/ui/ErrorBoundary.vue";
import ServerLoginStepServer from "./ServerLoginStepServer.vue";
import ServerLoginStepPrepare from "./ServerLoginStepPrepare.vue";
import ServerLoginStepAccount from "./ServerLoginStepAccount.vue";
import { useServerLoginFlow } from "../composables/useServerLoginFlow";
import { toServerLoginBannerText, toServerLoginErrorText } from "../serverLoginMessages";
import type { ServerLoginMode, ServerLoginNavigateTarget, ServerLoginReason } from "../../api-types";

const props = withDefaults(
  defineProps<{
    /** 面板形态。 */
    mode?: ServerLoginMode;
    /** 进入流程的原因（启动态用于提示用户）。 */
    reason?: ServerLoginReason;
    /** 预填的服务器 socket。 */
    socket?: string;
  }>(),
  { mode: "page" },
);

const emit = defineEmits<{
  /** 登录成功（会话已写入）。 */
  (event: "signed-in", serverSocket: string): void;
  /** 请求跳转到其它页面。 */
  (event: "navigate", target: ServerLoginNavigateTarget): void;
}>();

const { t } = useI18n();
const model = useServerLoginFlow({ socket: props.socket });
const state = computed(() => model.state.value);

const errorText = computed(() => toServerLoginErrorText(state.value.error, (key) => t(key)));
const bannerText = computed(() => toServerLoginBannerText(state.value.banner, (key) => t(key)));

/** 账号步骤登录成功：把结果上抛给宿主（启动态切阶段 / 页面态跳路由）。 */
function handleSignedIn(): void {
  emit("signed-in", state.value.socket);
}

/**
 * 进入原因提示文案。
 *
 * 说明：`no_server` 只在「连接服务器」步有意义——连上之后继续挂着
 * "还没有配置服务器"会与当前步骤矛盾；`session_missing` / `session_invalid`
 * 说的是"需要登录"，全流程都适用。
 */
const reasonText = computed(() => {
  switch (props.reason) {
    case "no_server":
      return state.value.step === "server" ? t("server_login_reason_no_server") : "";
    case "session_missing":
      return t("server_login_reason_session_missing");
    case "session_invalid":
      return t("server_login_reason_session_invalid");
    default:
      return "";
  }
});
</script>

<template>
  <!-- 面板：ServerLoginSurface｜职责：服务器登录流程（连接 → 校验 → 账号） -->
  <main class="cp-login" :class="{ 'cp-login--startup': mode === 'startup' }" :data-mode="mode">
    <ErrorBoundary>
      <header v-if="mode === 'page'" class="cp-login__console">
        <div class="cp-login__brand">
          <div class="cp-login__brandMark" aria-hidden="true"></div>
          <div class="cp-login__brandText">
            <div class="cp-login__brandName">CarryPigeon</div>
            <div class="cp-login__brandSub">{{ t("app_tagline") }}</div>
          </div>
        </div>
      </header>

      <div class="cp-login__center">
        <div class="cp-login__shell">
          <div v-if="reasonText" class="cp-login__reason" role="status">{{ reasonText }}</div>

          <ServerLoginStepServer
            v-if="state.step === 'server'"
            :model="model"
            :error="errorText"
            @navigate="emit('navigate', $event)"
          />
          <ServerLoginStepPrepare
            v-else-if="state.step === 'prepare'"
            :model="model"
            @navigate="emit('navigate', $event)"
          />
          <ServerLoginStepAccount
            v-else
            :model="model"
            :banner="bannerText"
            @navigate="emit('navigate', $event)"
            @signed-in="handleSignedIn"
          />
        </div>
      </div>
    </ErrorBoundary>
  </main>
</template>

<style scoped lang="scss">
@use "../styles/server-login" as *;
</style>
