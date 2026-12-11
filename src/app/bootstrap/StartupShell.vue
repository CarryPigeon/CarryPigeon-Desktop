<script setup lang="ts">
/**
 * @fileoverview 启动过渡层：控制从初始化到就绪的 UI 过渡。
 * 四态：
 * - initializing: Logo + 进度文案
 * - server_login: 服务器登录面板（启动窗口内完成连接 → 校验 → 账号登录）
 * - ready: 渲染默认 slot（router-view）
 * - failed: 错误信息 + 重试按钮
 */
import { computed } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { startupPhase, startupPhaseLabel, setStartupPhase, type StartupPhase } from "@/app/bootstrap/startupState";
import { clearServerLoginStageRequest, serverLoginStageRequest } from "@/app/bootstrap/serverLoginStage";
import { ServerLoginSurface } from "@/features/server-login/components";
import type { ServerLoginNavigateTarget } from "@/features/server-login/api-types";
import AppLogo from "@/shared/ui/AppLogo.vue";

const { t } = useI18n();
const router = useRouter();

const phase = computed<StartupPhase>(() => startupPhase.value);
const serverLoginReason = computed(() => serverLoginStageRequest.value?.reason);
const serverLoginSocket = computed(() => serverLoginStageRequest.value?.serverSocket ?? "");

const NAVIGATE_ROUTES: Record<ServerLoginNavigateTarget, string> = {
  servers: "/servers",
  plugins: "/plugins",
  register: "/register",
};

function handleRetry(): void {
  window.location.reload();
}

/** 登录成功：结束启动阶段，进入主界面。 */
function handleSignedIn(): void {
  clearServerLoginStageRequest();
  setStartupPhase("ready");
  void router.replace("/chat");
}

/**
 * 启动阶段的跨页跳转。
 *
 * 说明：启动窗口不渲染 router-view，跳转前必须先结束启动阶段，
 * 否则路由变化不会反映到界面上。
 */
function handleNavigate(target: ServerLoginNavigateTarget): void {
  // 保留 serverLoginStageRequest：登录待办尚未完成，路由守卫需要据此把用户导回登录页。
  setStartupPhase("ready");
  void router.push(NAVIGATE_ROUTES[target] ?? "/login");
}
</script>

<template>
  <!-- 就绪：渲染子组件 -->
  <template v-if="phase === 'ready'">
    <slot />
  </template>

  <!-- 服务器登录：在启动窗口内完成登录 -->
  <div v-else-if="phase === 'server_login'" class="startup-shell startup-shell--login">
    <ServerLoginSurface
      mode="startup"
      :reason="serverLoginReason"
      :socket="serverLoginSocket"
      @signed-in="handleSignedIn"
      @navigate="handleNavigate"
    />
  </div>

  <!-- 初始化中 -->
  <div v-else-if="phase === 'initializing'" class="startup-shell">
    <div class="startup-logo"><AppLogo :size="40" /></div>
    <p class="startup-text">CarryPigeon</p>
    <div class="startup-spinner" />
    <p v-if="startupPhaseLabel" class="startup-phase">{{ t(startupPhaseLabel) }}</p>
  </div>

  <!-- 启动失败 -->
  <div v-else class="startup-shell startup-shell--failed">
    <div class="startup-logo"><AppLogo :size="40" /></div>
    <p class="startup-text">{{ t("startup_failed") }}</p>
    <p class="startup-hint">{{ t("startup_failed_hint") }}</p>
    <button class="startup-retry-btn" @click="handleRetry">
      {{ t("startup_retry") }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.startup-shell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100vh;
  background:
    radial-gradient(900px 600px at 50% 20%, rgba(56, 189, 248, 0.08), transparent 60%),
    linear-gradient(180deg, var(--cp-bg), var(--cp-bg-2));
  gap: 16px;
}

/* 服务器登录阶段：铺满启动窗口，不居中收窄 */
.startup-shell--login {
  align-items: stretch;
  justify-content: flex-start;
  padding: 0;
  gap: 0;
}

.startup-text {
  font-family: var(--cp-font-display);
  font-size: 22px;
  color: var(--cp-text);
  margin: 0;
  letter-spacing: 0.04em;
}

.startup-hint {
  font-size: 13px;
  color: var(--cp-text-muted);
  margin: 0;
}

.startup-phase {
  font-size: 13px;
  color: var(--cp-text-muted);
  margin: 0;
  min-height: 20px;
}

/* 品牌标记：自绘信封 + 鸽翼，走主题强调色，与图标同一 stroke 契约 */
.startup-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--cp-accent);
}

.startup-spinner {
  width: 28px;
  height: 28px;
  border: 3px solid var(--cp-border);
  border-top-color: var(--cp-accent);
  border-radius: 50%;
  animation: startup-spin 0.8s linear infinite;
  margin-top: 16px;
}

@keyframes startup-spin {
  to {
    transform: rotate(360deg);
  }
}

.startup-retry-btn {
  @include cp-pill-button(primary);

  width: auto;
  min-height: 36px;
  padding: 0 32px;
  margin-top: 12px;
}
</style>
