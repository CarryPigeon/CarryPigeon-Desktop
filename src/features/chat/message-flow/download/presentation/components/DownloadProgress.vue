<script setup lang="ts">
/**
 * @fileoverview DownloadProgress.vue
 * @description chat/message-flow/download｜下载进度条组件。
 */

import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { DownloadTask } from "@/shared/file-transfer";

const props = defineProps<{
  task: DownloadTask;
}>();

const emit = defineEmits<{
  (e: "dismiss", taskId: string): void;
  /**
   * 用系统默认程序打开已下载的文件。
   */
  (e: "openFile", taskId: string): void;
  /**
   * 在系统文件管理器中打开文件所在目录。
   */
  (e: "openFolder", taskId: string): void;
}>();

const { t } = useI18n();

const isActive = computed(() => props.task.status === "downloading" || props.task.status === "pending");

const statusText = computed(() => {
  switch (props.task.status) {
    case "pending":
      return t("file_downloading");
    case "downloading":
      return `${props.task.progress}%`;
    case "completed":
      return t("download_success");
    case "error":
      return t("download_failed");
  }
});
</script>

<template>
  <div class="cp-downloadProgress" :data-status="task.status">
    <div class="cp-downloadProgress__info">
      <span class="cp-downloadProgress__name" :title="task.filePath || task.filename">{{ task.filename }}</span>
      <span class="cp-downloadProgress__status">{{ statusText }}</span>
    </div>
    <div v-if="isActive" class="cp-downloadProgress__bar">
      <div class="cp-downloadProgress__fill" :style="{ width: task.progress + '%' }" />
    </div>
    <div v-if="task.status === 'completed' || task.status === 'error'" class="cp-downloadProgress__actions">
      <template v-if="task.status === 'completed'">
        <button
          class="cp-downloadProgress__btn cp-downloadProgress__btn--primary"
          type="button"
          data-testid="download-open-file"
          @click="emit('openFile', task.id)"
        >
          {{ t("open_file") }}
        </button>
        <button
          class="cp-downloadProgress__btn"
          type="button"
          data-testid="download-open-folder"
          @click="emit('openFolder', task.id)"
        >
          {{ t("open_folder") }}
        </button>
      </template>
      <button class="cp-downloadProgress__btn" type="button" @click="emit('dismiss', task.id)">
        {{ t("close") }}
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
/* 样式：DownloadProgress｜规格：内嵌卡片 + 进度条 accent + 状态语义色 */
.cp-downloadProgress {
  border: 1px solid var(--cp-border);
  background: var(--cp-panel);
  border-radius: var(--cp-radius-card);
  padding: 10px;
  margin-top: 8px;
}

.cp-downloadProgress[data-status="completed"] {
  border-color: var(--cp-success-border);
}

.cp-downloadProgress[data-status="error"] {
  border-color: var(--cp-danger-border);
}

.cp-downloadProgress__info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.cp-downloadProgress__name {
  font-size: 12px;
  color: var(--cp-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cp-downloadProgress__status {
  font-size: 11px;
  color: var(--cp-text-muted);
  font-family: var(--cp-font-mono);
}

.cp-downloadProgress__bar {
  margin-top: 6px;
  height: 4px;
  background: var(--cp-panel-muted);
  border-radius: 999px;
  overflow: hidden;
}

.cp-downloadProgress__fill {
  height: 100%;
  background: var(--cp-accent);
  border-radius: 999px;
  transition: width var(--cp-slow) var(--cp-ease);
}

.cp-downloadProgress__actions {
  margin-top: 6px;
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}

/* 动作按钮：胶囊按钮 */
.cp-downloadProgress__btn {
  @include cp-pill-button;

  min-height: 24px;
  padding: 0 10px;
  font-size: 11px;
}

/* 主操作（打开文件）：强调语义 */
.cp-downloadProgress__btn--primary {
  @include cp-pill-button(primary);

  min-height: 24px;
  padding: 0 10px;
  font-size: 11px;
}
</style>
