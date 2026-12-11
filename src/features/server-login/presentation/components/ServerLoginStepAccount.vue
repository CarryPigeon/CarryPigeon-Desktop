<script setup lang="ts">
/**
 * @fileoverview ServerLoginStepAccount.vue
 * @description server-login｜第 3 步：账号登录（邮箱验证码 / 用户名密码）。
 */
import { computed, onBeforeUnmount, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { ServerLoginCredential, ServerLoginNavigateTarget } from "../../api-types";
import type { UseServerLoginFlowModel } from "../composables/useServerLoginFlow";

const props = defineProps<{
  /** 流程模型。 */
  model: UseServerLoginFlowModel;
  /** 已本地化的提示文案。 */
  banner?: string;
}>();

const emit = defineEmits<{
  (event: "navigate", target: ServerLoginNavigateTarget): void;
  /** 登录成功（会话已写入）。 */
  (event: "signed-in"): void;
}>();

const { t } = useI18n();
const state = computed(() => props.model.state.value);

const authMethod = ref<"email" | "password">("email");
const email = ref("");
const code = ref("");
const username = ref("");
const password = ref("");
const sending = ref(false);
const countdown = ref(0);
let countdownTimer: number | null = null;

function stopCountdown(): void {
  if (countdownTimer === null) return;
  window.clearInterval(countdownTimer);
  countdownTimer = null;
}

function startCountdown(seconds: number): void {
  stopCountdown();
  countdown.value = Math.max(0, Math.trunc(seconds));
  countdownTimer = window.setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0) stopCountdown();
  }, 1000);
}

onBeforeUnmount(() => {
  stopCountdown();
});

async function onSendCode(): Promise<void> {
  const target = email.value.trim();
  if (!target) return;
  sending.value = true;
  try {
    const ok = await props.model.sendVerificationCode(target);
    if (ok) startCountdown(60);
  } finally {
    sending.value = false;
  }
}

async function onSubmit(): Promise<void> {
  const credential: ServerLoginCredential =
    authMethod.value === "email"
      ? { method: "email", email: email.value.trim(), code: code.value.trim() }
      : { method: "password", username: username.value.trim(), password: password.value };
  const result = await props.model.signIn(credential);
  if (result.ok && result.kind === "signed_in") emit("signed-in");
}
</script>

<template>
  <section class="cp-login__panel">
    <h1 class="cp-login__panelTitle">{{ t("login_account_title") }}</h1>
    <p class="cp-login__panelSub">{{ t("login_account_desc") }}</p>

    <div class="cp-login__methodTabs" role="tablist">
      <button
        class="cp-login__methodTab"
        type="button"
        role="tab"
        :aria-selected="authMethod === 'email'"
        :data-active="authMethod === 'email'"
        @click="authMethod = 'email'"
      >
        {{ t("login_method_email") }}
      </button>
      <button
        class="cp-login__methodTab"
        type="button"
        role="tab"
        :aria-selected="authMethod === 'password'"
        :data-active="authMethod === 'password'"
        @click="authMethod = 'password'"
      >
        {{ t("login_method_password") }}
      </button>
    </div>

    <div v-if="props.banner" class="cp-login__banner" role="status">
      {{ props.banner }}
    </div>

    <div v-if="authMethod === 'email'" class="cp-login__form">
      <div class="cp-login__formRow">
        <div class="cp-login__fieldLabel">{{ t("login_field_email") }}</div>
        <t-input v-model="email" :placeholder="t('login_email_placeholder')" clearable />
      </div>

      <div class="cp-login__formRow">
        <div class="cp-login__fieldLabel">{{ t("login_code") }}</div>
        <div class="cp-login__codeRow">
          <t-input v-model="code" :placeholder="t('login_code_placeholder')" clearable />
          <button
            class="cp-login__sendBtn"
            type="button"
            :disabled="sending || countdown > 0"
            @click="onSendCode"
          >
            {{ countdown > 0 ? t("resend_in", { n: countdown }) : sending ? t("sending") : t("send_code") }}
          </button>
        </div>
      </div>

      <button class="cp-login__primary" type="button" :disabled="state.pending" @click="onSubmit">
        {{ state.pending ? t("signing_in") : t("sign_in_register") }}
      </button>

      <div class="cp-login__formRow cp-login__registerRow">
        <span class="cp-login__muted">{{ t("login_no_account") }}</span>
        <button class="cp-login__ghost" type="button" @click="emit('navigate', 'register')">
          {{ t("login_register") }}
        </button>
      </div>

      <button class="cp-login__ghost" type="button" @click="props.model.goto('prepare')">
        {{ t("login_back") }}
      </button>
    </div>

    <div v-else class="cp-login__form">
      <div class="cp-login__formRow">
        <div class="cp-login__fieldLabel">{{ t("login_field_username") }}</div>
        <t-input v-model="username" :placeholder="t('login_username_placeholder')" clearable />
      </div>

      <div class="cp-login__formRow">
        <div class="cp-login__fieldLabel">{{ t("login_field_password") }}</div>
        <t-input v-model="password" type="password" :placeholder="t('login_password_placeholder')" clearable />
      </div>

      <button class="cp-login__primary" type="button" :disabled="state.pending" @click="onSubmit">
        {{ state.pending ? t("signing_in") : t("sign_in") }}
      </button>

      <div class="cp-login__formRow cp-login__registerRow">
        <span class="cp-login__muted">{{ t("login_no_account") }}</span>
        <button class="cp-login__ghost" type="button" @click="emit('navigate', 'register')">
          {{ t("login_register") }}
        </button>
      </div>

      <button class="cp-login__ghost" type="button" @click="props.model.goto('prepare')">
        {{ t("login_back") }}
      </button>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use "../styles/server-login" as *;
</style>
