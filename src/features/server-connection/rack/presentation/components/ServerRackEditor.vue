<script setup lang="ts">
/**
 * @fileoverview ServerRackEditor.vue
 * @description server-connection/rack｜组件：服务器表单（新增/编辑两态共用）。
 *
 * 说明：草稿对象由页面持有并传入，组件只负责字段渲染与行内错误提示。
 */

import { useI18n } from "vue-i18n";
import type { ServerRackDraft, ServerRackEditorMode } from "../composables/useServerRackList";

const props = defineProps<{
  /** 表单草稿（页面持有的响应式对象）。 */
  draft: ServerRackDraft;
  /** 编辑器模式。 */
  mode: ServerRackEditorMode;
  /** 保存失败的错误文案（为空表示无错误）。 */
  error: string;
  /** 指纹校验错误文案（为空表示无错误）。 */
  fingerprintError: string;
}>();

const { t } = useI18n();
</script>

<template>
  <!-- 组件：ServerRackEditor｜职责：服务器字段表单 -->
  <!-- 区块：<div> .cp-rackEditor -->
  <div class="cp-rackEditor">
    <div class="cp-rackEditor__grid">
      <!-- 名称 -->
      <div class="cp-rackEditor__field">
        <div class="cp-rackEditor__label">{{ t("rack_edit_name") }}</div>
        <t-input v-model="props.draft.name" :placeholder="t('server_name_placeholder')" clearable />
      </div>

      <!-- 服务器地址 -->
      <div class="cp-rackEditor__field">
        <div class="cp-rackEditor__label">{{ t("rack_edit_socket") }}</div>
        <t-input
          v-model="props.draft.serverSocket"
          :placeholder="t('server_socket_placeholder')"
          clearable
        />
      </div>

      <!-- TLS 策略 -->
      <div class="cp-rackEditor__field">
        <div class="cp-rackEditor__label">{{ t("rack_edit_tls_policy") }}</div>
        <t-select v-model="props.draft.tlsPolicy">
          <t-option value="strict" :label="t('tls_policy_strict')" />
          <t-option value="trust_fingerprint" :label="t('tls_policy_trust_fingerprint')" />
          <t-option value="insecure" :label="t('tls_policy_insecure')" />
        </t-select>
      </div>

      <!-- 通知模式 -->
      <div class="cp-rackEditor__field">
        <div class="cp-rackEditor__label">{{ t("rack_edit_notify_mode") }}</div>
        <t-select v-model="props.draft.notifyMode">
          <t-option value="notify" :label="t('settings_recv_notify')" />
          <t-option value="silent" :label="t('settings_recv_silent')" />
          <t-option value="none" :label="t('settings_no_recv')" />
        </t-select>
      </div>

      <!-- TLS 指纹（仅信任指纹策略时出现） -->
      <div
        v-if="props.draft.tlsPolicy === 'trust_fingerprint'"
        class="cp-rackEditor__field cp-rackEditor__field--wide"
      >
        <div class="cp-rackEditor__label">{{ t("rack_edit_tls_fingerprint") }}</div>
        <t-input v-model="props.draft.tlsFingerprint" :placeholder="t('fp_placeholder')" clearable />
        <div v-if="props.fingerprintError" class="cp-rackEditor__hint">{{ props.fingerprintError }}</div>
      </div>

      <!-- 备注 -->
      <div class="cp-rackEditor__field cp-rackEditor__field--wide">
        <div class="cp-rackEditor__label">{{ t("rack_edit_note") }}</div>
        <t-input v-model="props.draft.note" :placeholder="t('rack_note_placeholder')" />
      </div>
    </div>

    <!-- 保存失败提示 -->
    <div v-if="props.error" class="cp-rackEditor__error">{{ props.error }}</div>
  </div>
</template>

<style scoped lang="scss">
/* 样式：ServerRackEditor｜布局：两列字段栅格 + 整行字段 + 行内错误 */

/* 选择器：`.cp-rackEditor`｜用途：表单容器 */
.cp-rackEditor {
  min-width: 0;
}

/* 选择器：`.cp-rackEditor__grid`｜用途：字段栅格 */
.cp-rackEditor__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

/* 选择器：`.cp-rackEditor__field`｜用途：单个字段 */
.cp-rackEditor__field {
  min-width: 0;
}

/* 选择器：`.cp-rackEditor__field--wide`｜用途：整行字段 */
.cp-rackEditor__field--wide {
  grid-column: 1 / -1;
}

/* 选择器：`.cp-rackEditor__label`｜用途：字段标签 */
.cp-rackEditor__label {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--cp-text-muted);
}

/* 选择器：`.cp-rackEditor__hint`｜用途：字段级提示（指纹校验） */
.cp-rackEditor__hint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--cp-warn);
}

/* 选择器：`.cp-rackEditor__error`｜用途：保存失败提示 */
.cp-rackEditor__error {
  margin-top: 12px;
  padding: 9px 10px;
  border: 1px solid var(--cp-danger-border);
  border-radius: var(--cp-radius-control);
  background: var(--cp-danger-bg);
  color: var(--cp-danger);
  font-size: 12px;
  line-height: 1.5;
}

/* 响应式：窄窗口字段改单列 */
@media (max-width: 1180px) {
  .cp-rackEditor__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
