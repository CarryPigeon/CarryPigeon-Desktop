<script setup lang="ts">
/**
 * @fileoverview EmojiManagePage.vue
 * @description 自定义表情管理页面：添加 / 删除 / 展示。
 */

import { ref, reactive, watch, onBeforeUnmount } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useEmojiManageModel, type EmojiEntry } from "../composables/useEmojiManageModel";
import { createLogger } from "@/shared/utils/logger";
import { readLocalFileAsBlob } from "@/shared/utils/readLocalFileAsBlob";
import { toast } from "@/shared/utils/toast";
import { getAccountCapabilities } from "@/features/account/api";
import ErrorBoundary from '@/shared/ui/ErrorBoundary.vue';
import PageHeader from '@/shared/ui/PageHeader.vue';
import AppIcon from "@/shared/ui/AppIcon.vue";

const logger = createLogger("emoji");

const accountCapabilities = getAccountCapabilities();
function getCurrentChatUserId(): string {
  return accountCapabilities.currentUser.getSnapshot().id;
}

const { t } = useI18n();
const router = useRouter();
const { emojis, loading, loadEmojis, addEmoji, deleteEmoji, getImagePath } = useEmojiManageModel();

const nameInput = ref("");
const tagsInput = ref("");
const adding = ref(false);

// 监听用户 ID 变化，自动加载表情
watch(() => getCurrentChatUserId(), (newUid) => {
  if (newUid) {
    loadEmojis(newUid);
  }
}, { immediate: true });

/** 扩展名 -> MIME 映射（与上传控件 accept 列表一致）。 */
const MIME_BY_EXT: Record<string, string> = {
  gif: "image/gif",
  png: "image/png",
  apng: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
};

/**
 * 推断表情图片的 MIME 类型。
 *
 * @param filePath - 表情相对路径或文件名。
 * @returns MIME 字符串；未知扩展名回退 `image/png`。
 */
function mimeOf(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "png";
  return MIME_BY_EXT[ext] ?? "image/png";
}

/**
 * 图片缓存：id -> 可显示的 blob URL
 * 使用 reactive 对象而非 ref<Map> 以确保模板中读取时触发响应式追踪。
 */
const imagePaths = reactive<Record<string, string>>({});

/**
 * 释放某个表情的缩略图 blob URL。
 *
 * @param id - 表情 id。
 * @returns 无返回值。
 */
function revokeImagePath(id: string): void {
  const url = imagePaths[id];
  if (!url) return;
  URL.revokeObjectURL(url);
  delete imagePaths[id];
}

/**
 * 读取表情图片并转换为 blob URL，供 <img> 使用。
 *
 * 走 `read_file_base64_chunk`（后端白名单已放行 custom-emoji 目录）而不是 asset 协议：
 * asset 协议需要 tauri.conf.json 配 `app.security.assetProtocol.scope`，未配置时一律 403。
 *
 * @param emoji - 表情条目。
 * @returns 可用于 `<img src>` 的 URL；失败返回空字符串。
 */
async function resolveImagePath(emoji: EmojiEntry): Promise<string> {
  if (imagePaths[emoji.id]) return imagePaths[emoji.id];
  try {
    const path = await getImagePath(emoji.id);
    const blob = await readLocalFileAsBlob(path, mimeOf(emoji.filePath));
    const url = URL.createObjectURL(blob);
    // 并发重复解析时覆盖旧 URL，先释放避免 blob 泄漏
    const previous = imagePaths[emoji.id];
    imagePaths[emoji.id] = url;
    if (previous && previous !== url) URL.revokeObjectURL(previous);
    return url;
  } catch (e) {
    logger.error("Action: chat_emoji_resolve_image_failed", { id: emoji.id, error: String(e) });
    return "";
  }
}

// 当表情列表加载完成后，解析每个表情的图片
watch(emojis, (newEmojis) => {
  for (const emoji of newEmojis) {
    void resolveImagePath(emoji);
  }
}, { immediate: true });

onBeforeUnmount(() => {
  for (const id of Object.keys(imagePaths)) {
    revokeImagePath(id);
  }
});

/**
 * 文件选择处理。
 * 优先尝试 Tauri 的 dialog 插件；不可用时回退到 <input type="file">。
 * 注意：<input type="file"> 只能拿到文件名和 File 对象，无法提供完整文件系统路径；
 * 因此优先使用 dialog 插件以获得本地路径。
 */
async function handleFileSelect(): Promise<void> {
  const filePath = await fallbackFileSelect();

  if (!filePath) return;

  adding.value = true;
  try {
    const name = nameInput.value.trim() || extractNameFromPath(filePath);
    const tags = tagsInput.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await addEmoji(filePath, name, tags, getCurrentChatUserId());
    nameInput.value = "";
    tagsInput.value = "";
  } catch (e) {
    logger.error("Action: chat_emoji_add_failed", { error: String(e) });
  } finally {
    adding.value = false;
  }
}

async function handleDelete(id: string): Promise<void> {
  try {
    await deleteEmoji(id, getCurrentChatUserId());
    revokeImagePath(id);
  } catch (e) {
    logger.error("Action: chat_emoji_delete_failed", { error: String(e) });
    toast.error(t("delete_failed"));
  }
}

/**
 * 回退方案：使用隐藏的 <input type="file"> 选择文件。
 * 注意：此方案在 Tauri WebView 中可能无法返回真实路径。
 */
function fallbackFileSelect(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/gif,image/webp,image/jpeg,image/apng,image/avif";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) {
        // Tauri 环境下，File 对象可能带有 path 属性（由 Tauri 注入）
        const path = (file as File & { path?: string }).path || file.name;
        resolve(path);
      } else {
        resolve(null);
      }
    };
    input.click();
  });
}

/**
 * 从文件路径中提取不带扩展名的文件名作为表情名称。
 */
function extractNameFromPath(filePath: string): string {
  const segments = filePath.replace(/\\/g, "/").split("/");
  const fileName = segments[segments.length - 1] || "emoji";
  return fileName.replace(/\.[^.]+$/, "");
}
</script>

<template>
  <ErrorBoundary>
    <div class="cp-emojiManage">
      <PageHeader
        :title="t('custom_emoji')"
        back
        data-testid="emoji-manage-header"
        @back="router.back()"
      />

      <section class="cp-emojiManage__panel">
        <div class="cp-emojiManage__body">
          <div class="cp-emojiManage__add">
        <input
          v-model="nameInput"
          :placeholder="t('emoji_name')"
          class="cp-emojiManage__input cp-field"
        />
        <input
          v-model="tagsInput"
          :placeholder="t('emoji_tags')"
          class="cp-emojiManage__input cp-field"
        />
        <button
          class="cp-emojiManage__btn"
          :disabled="adding"
          @click="handleFileSelect"
        >
          {{ adding ? t("loading") : t("add_emoji") }}
        </button>
      </div>

      <div v-if="loading" class="cp-emojiManage__loading">
        {{ t("loading") }}
      </div>

      <div v-else class="cp-emojiManage__grid">
        <div
          v-for="emoji in emojis"
          :key="emoji.id"
          class="cp-emojiManage__item"
        >
          <img
            v-if="imagePaths[emoji.id]"
            :src="imagePaths[emoji.id]"
            :alt="emoji.name"
            class="cp-emojiManage__img"
          />
          <div
            v-else
            class="cp-emojiManage__imgPlaceholder"
          >
            {{ emoji.name.charAt(0) }}
          </div>
          <div class="cp-emojiManage__name">{{ emoji.name }}</div>
          <button
            class="cp-emojiManage__del"
            :title="t('delete')"
            @click="handleDelete(emoji.id)"
          >
            <AppIcon name="close" />
          </button>
        </div>

        <div
          v-if="emojis.length === 0"
          class="cp-emojiManage__empty"
        >
          {{ t("no_custom_emojis") }}
        </div>
      </div>
        </div>
      </section>
    </div>
  </ErrorBoundary>
</template>

<style scoped lang="scss">
/* 样式：EmojiManagePage｜布局：工作台骨架 + 紧凑 PageHeader + 透明内容区 */
.cp-emojiManage {
  @include cp-workspace;

  overflow: hidden;
}

.cp-emojiManage__panel {
  @include cp-region;

  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.cp-emojiManage__body {
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cp-emojiManage__add {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.cp-emojiManage__input {
  flex: 1 1 160px;
  min-width: 160px;
  width: auto;
}

.cp-emojiManage__btn {
  @include cp-pill-button;

  min-height: 38px;
  white-space: nowrap;
}

.cp-emojiManage__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cp-emojiManage__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 12px;
}

.cp-emojiManage__item {
  @include cp-card;

  position: relative;
  text-align: center;
  padding: 10px;
}

.cp-emojiManage__img {
  width: 48px;
  height: 48px;
  object-fit: contain;
}

.cp-emojiManage__imgPlaceholder {
  width: 48px;
  height: 48px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--cp-border-light);
  border-radius: var(--cp-radius-sm);
  background: var(--cp-panel-muted);
  font-size: 20px;
  color: var(--cp-text-muted);
}

.cp-emojiManage__name {
  margin-top: 6px;
  font-size: 11px;
  color: var(--cp-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-emojiManage__del {
  @include cp-icon-button;

  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  border-radius: 999px;

  &:hover:not(:disabled) {
    color: var(--cp-danger);
    background: var(--cp-danger-bg);
    border-color: var(--cp-danger-border);
  }
}

.cp-emojiManage__empty {
  grid-column: 1 / -1;
  padding: 28px;
  text-align: center;
  font-size: 13px;
  color: var(--cp-text-muted);
}

.cp-emojiManage__loading {
  padding: 28px;
  text-align: center;
  font-size: 13px;
  color: var(--cp-text-muted);
}

@media (max-width: 640px) {
  .cp-emojiManage__body {
    padding: 12px 12px 16px;
  }
}
</style>
