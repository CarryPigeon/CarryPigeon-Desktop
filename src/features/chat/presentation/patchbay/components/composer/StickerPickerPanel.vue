<script setup lang="ts">
/**
 * @fileoverview StickerPickerPanel.vue
 * @description 表情选择面板：收藏 Tab（自定义表情） + Emoji Tab（标准 Unicode Emoji）。
 */

import { ref, reactive, onMounted, onBeforeUnmount, watch } from "vue";
import { invokeTauri } from "@/shared/tauri/invokeClient";
import { TAURI_COMMANDS } from "@/shared/tauri/commands";
import { useI18n } from "vue-i18n";
import { createLogger } from "@/shared/utils/logger";
import { readLocalFileAsBlob } from "@/shared/utils/readLocalFileAsBlob";
import { toast } from "@/shared/utils/toast";
import AppIcon from "@/shared/ui/AppIcon.vue";
import "emoji-picker-element";
import { uploadFile } from "@/features/chat/message-flow/upload/presentation/runtime/fileUploadStore";

const props = defineProps<{
  currentUserId: string;
}>();

const emit = defineEmits<{
  (e: "select", shareKey: string): void;
  (e: "emojiSelect", emoji: string): void;
}>();

const { t } = useI18n();
const logger = createLogger("sticker");

/** 收藏表情条目（与 Rust 侧 EmojiEntry 的 camelCase 序列化字段对应）。 */
type StickerEntry = { id: string; name: string; filePath: string; isAnimated: boolean };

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
 * 取文件扩展名（小写，不含点）。
 *
 * @param filePath - 表情相对路径或文件名。
 * @returns 小写扩展名；缺失时回退 `png`。
 */
function extOf(filePath: string): string {
  return filePath.split(".").pop()?.toLowerCase() ?? "png";
}

/**
 * 推断表情图片的 MIME 类型。
 *
 * @param filePath - 表情相对路径或文件名。
 * @returns MIME 字符串；未知扩展名回退 `image/png`。
 */
function mimeOf(filePath: string): string {
  return MIME_BY_EXT[extOf(filePath)] ?? "image/png";
}

const activeTab = ref<"collection" | "emoji">("collection");
const customEmojis = ref<StickerEntry[]>([]);
const loading = ref(false);
const uploading = ref(false);

// Upload dialog state
const showUploadDialog = ref(false);
const uploadFileName = ref("");
const uploadFilePath = ref("");
const uploadTags = ref("");

async function loadEmojis(): Promise<void> {
  if (!props.currentUserId) return;
  loading.value = true;
  try {
    customEmojis.value = await invokeTauri(TAURI_COMMANDS.listCustomEmojis, { uid: props.currentUserId });
  } catch (e) {
    logger.error("Action: chat_sticker_load_failed", { error: String(e) });
    toast.error(t("emoji_load_failed"));
  } finally {
    loading.value = false;
  }
}

onMounted(loadEmojis);

function onEmojiPickerClick(e: Event): void {
  const detail = (e as CustomEvent).detail;
  const emoji = detail?.unicode ?? "";
  if (emoji) {
    emit("emojiSelect", emoji);
  }
}

/**
 * 读取表情图片字节。
 *
 * 走 `read_file_base64_chunk`（后端白名单已放行 custom-emoji 目录）而不是 asset 协议：
 * asset 协议需要 tauri.conf.json 配 `app.security.assetProtocol.scope`，未配置时一律 403。
 *
 * @param sticker - 表情条目。
 * @returns 图片 Blob。
 */
async function loadStickerBlob(sticker: StickerEntry): Promise<Blob> {
  const absPath = await invokeTauri<string>(TAURI_COMMANDS.getEmojiImagePath, { id: sticker.id });
  return readLocalFileAsBlob(absPath, mimeOf(sticker.filePath));
}

async function handleStickerClick(sticker: StickerEntry): Promise<void> {
  try {
    const blob = await loadStickerBlob(sticker);
    const file = new File([blob], `${sticker.name}.${extOf(sticker.filePath)}`, {
      type: mimeOf(sticker.filePath),
    });

    const result = await uploadFile(file);
    emit("select", result.shareKey);
  } catch (e) {
    logger.error("Action: chat_sticker_select_failed", { error: String(e) });
    toast.error(t("emoji_send_failed"));
  }
}

// Upload flow
function handleAddClick(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/gif,image/webp,image/apng,image/avif";
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    uploadFileName.value = f.name.replace(/\.[^.]+$/, "");
    uploadTags.value = "";
    const tauriPath = (f as File & { path?: string }).path;
    if (tauriPath && !tauriPath.endsWith(f.name)) {
      // Tauri-injected absolute path (available from native file dialog)
      uploadFilePath.value = tauriPath;
    } else {
      // Fallback: read file content and write to temp via blob approach
      uploadFilePath.value = "";
      showUploadDialog.value = true;
      uploading.value = true;
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const tempPath = await invokeTauri<string>(TAURI_COMMANDS.writeTempEmojiFile, { name: f.name, data: Array.from(bytes) });
        uploadFilePath.value = tempPath;
      } catch (e) {
        logger.error("Action: chat_sticker_upload_prep_failed", { error: String(e) });
        toast.error(t("emoji_upload_failed"));
        return;
      } finally {
        uploading.value = false;
        if (!uploadFilePath.value) {
          showUploadDialog.value = false;
        }
      }
    }
    showUploadDialog.value = true;
  };
  input.click();
}

async function handleUploadConfirm(): Promise<void> {
  if (uploading.value) return;
  const name = uploadFileName.value.trim();
  if (!name || !uploadFilePath.value) return;

  uploading.value = true;
  try {
    const tags = uploadTags.value.split(",").map((s) => s.trim()).filter(Boolean);
    await invokeTauri(TAURI_COMMANDS.saveEmoji, {
      sourcePath: uploadFilePath.value,
      name,
      tags,
      uid: props.currentUserId,
    });
    showUploadDialog.value = false;
    await loadEmojis();
  } catch (e) {
    logger.error("Action: chat_sticker_upload_failed", { error: String(e) });
    toast.error(t("emoji_upload_failed"));
  } finally {
    uploading.value = false;
  }
}

async function handleDeleteSticker(id: string): Promise<void> {
  try {
    await invokeTauri(TAURI_COMMANDS.deleteEmoji, { id, uid: props.currentUserId });
    revokeImageUrl(id);
    await loadEmojis();
  } catch (e) {
    logger.error("Action: chat_sticker_delete_failed", { error: String(e) });
    toast.error(t("delete_failed"));
  }
}

/** 缩略图 blob URL 缓存：id -> objectURL。 */
const imageUrlCache = reactive<Record<string, string>>({});
/** 正在解析中的缩略图任务，避免同一 id 并发重复读盘。 */
const pendingImageUrls = new Map<string, Promise<string>>();

/**
 * 释放某个表情的缩略图 blob URL。
 *
 * @param id - 表情 id。
 * @returns 无返回值。
 */
function revokeImageUrl(id: string): void {
  const url = imageUrlCache[id];
  if (!url) return;
  URL.revokeObjectURL(url);
  delete imageUrlCache[id];
}

/**
 * 解析表情缩略图的可显示 URL（blob URL）。
 *
 * @param sticker - 表情条目。
 * @returns 可用于 `<img src>` 的 URL；失败返回空字符串。
 */
async function resolveImageUrl(sticker: StickerEntry): Promise<string> {
  const cached = imageUrlCache[sticker.id];
  if (cached) return cached;
  const pending = pendingImageUrls.get(sticker.id);
  if (pending) return pending;

  const task = (async (): Promise<string> => {
    try {
      const blob = await loadStickerBlob(sticker);
      const url = URL.createObjectURL(blob);
      imageUrlCache[sticker.id] = url;
      return url;
    } catch (e) {
      logger.error("Action: chat_sticker_image_resolve_failed", { id: sticker.id, error: String(e) });
      return "";
    } finally {
      pendingImageUrls.delete(sticker.id);
    }
  })();
  pendingImageUrls.set(sticker.id, task);
  return task;
}

// 表情列表变化时解析每个表情的缩略图
watch(customEmojis, (newEmojis) => {
  for (const sticker of newEmojis) {
    void resolveImageUrl(sticker);
  }
}, { immediate: true });

onBeforeUnmount(() => {
  for (const id of Object.keys(imageUrlCache)) {
    revokeImageUrl(id);
  }
});
</script>

<template>
  <div class="cp-stickerPanel">
    <div class="cp-stickerPanel__tabs">
      <button
        class="cp-stickerPanel__tab"
        :class="{ active: activeTab === 'collection' }"
        @click="activeTab = 'collection'"
      >
        {{ t("favorites") || "收藏" }}
      </button>
      <button
        class="cp-stickerPanel__tab"
        :class="{ active: activeTab === 'emoji' }"
        @click="activeTab = 'emoji'"
      >
        Emoji
      </button>
    </div>

    <!-- 收藏 Tab -->
    <div v-if="activeTab === 'collection'" class="cp-stickerPanel__body">
      <div v-if="loading" class="cp-stickerPanel__loading">{{ t("loading") }}</div>
      <div v-else class="cp-stickerPanel__grid">
        <div
          v-for="sticker in customEmojis"
          :key="sticker.id"
          class="cp-stickerPanel__sticker"
          :title="`:${sticker.name}:`"
          role="button"
          tabindex="0"
          @click="handleStickerClick(sticker)"
          @keydown.enter.prevent="handleStickerClick(sticker)"
          @contextmenu.prevent="handleDeleteSticker(sticker.id)"
        >
          <img
            v-if="imageUrlCache[sticker.id]"
            :src="imageUrlCache[sticker.id]"
            :alt="sticker.name"
            class="cp-stickerPanel__img"
          />
          <!-- 删除入口：hover / 键盘聚焦时显形；右键同样触发删除 -->
          <button
            class="cp-stickerPanel__del"
            type="button"
            :title="t('delete')"
            :aria-label="t('delete')"
            @click.stop="handleDeleteSticker(sticker.id)"
          >
            <AppIcon name="close" />
          </button>
        </div>
        <button class="cp-stickerPanel__addBtn" type="button" @click="handleAddClick">
          <span class="cp-stickerPanel__addIcon">+</span>
          <span class="cp-stickerPanel__addLabel">{{ t("add_emoji") || "添加表情" }}</span>
        </button>
        <div v-if="customEmojis.length === 0" class="cp-stickerPanel__empty">
          {{ t("no_custom_emojis") }}
        </div>
      </div>
    </div>

    <!-- Emoji Tab -->
    <div v-else class="cp-stickerPanel__body">
      <emoji-picker data-source="/emoji-data.json" @emoji-click="onEmojiPickerClick"></emoji-picker>
    </div>

    <!-- Upload Dialog -->
    <teleport to="body">
      <div v-if="showUploadDialog" class="cp-stickerDialog__backdrop" @click.self="showUploadDialog = false">
        <div class="cp-stickerDialog">
          <h3 class="cp-stickerDialog__title">{{ t("add_emoji") || "添加表情" }}</h3>
          <div class="cp-stickerDialog__field">
            <label class="cp-stickerDialog__label">{{ t("emoji_name") || "表情名称" }}</label>
            <input v-model="uploadFileName" class="cp-stickerDialog__input" />
          </div>
          <div class="cp-stickerDialog__field">
            <label class="cp-stickerDialog__label">{{ t("emoji_tags") || "标签（逗号分隔）" }}</label>
            <input v-model="uploadTags" class="cp-stickerDialog__input" />
          </div>
          <div class="cp-stickerDialog__actions">
            <button class="cp-stickerDialog__btn" @click="showUploadDialog = false">{{ t("cancel") || "取消" }}</button>
            <button class="cp-stickerDialog__btn cp-stickerDialog__btn--primary" :disabled="uploading" @click="handleUploadConfirm">
              {{ uploading ? (t("uploading") || "上传中...") : (t("confirm") || "确认") }}
            </button>
          </div>
        </div>
      </div>
    </teleport>
  </div>
</template>

<style scoped lang="scss">
/* 样式：StickerPickerPanel｜规格：不透明浮层面板 + 分段 Tab + 表情网格 + 上传弹窗 */
.cp-stickerPanel {
  width: 360px;
  background: var(--cp-panel-solid);
  border-radius: var(--cp-radius-card);
  border: 1px solid var(--cp-border);
  overflow: hidden;
}

/* Tab 行：设置页分段控件 */
.cp-stickerPanel__tabs {
  @include cp-segmented;

  width: calc(100% - 16px);
  margin: 8px 8px 0;
}

.cp-stickerPanel__tab {
  @include cp-segmented-item;

  flex: 1 1 0;
}

/* 激活态与 mixin 的 data-active 视觉一致（本组件用 .active 类标记） */
.cp-stickerPanel__tab.active {
  background: var(--cp-highlight-bg);
  border-color: var(--cp-highlight-border);
  color: var(--cp-text);
}

.cp-stickerPanel__body {
  padding: 8px;
  max-height: 300px;
  overflow-y: auto;
}

.cp-stickerPanel__loading {
  text-align: center;
  color: var(--cp-text-muted);
  font-size: 13px;
  padding: 20px;
}

.cp-stickerPanel__grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.cp-stickerPanel__sticker {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--cp-radius-sm);
  background: transparent;
  cursor: pointer;
  padding: 4px;
  transition: background-color var(--cp-fast) var(--cp-ease);
}

.cp-stickerPanel__sticker:hover {
  background: var(--cp-hover-bg);
}

.cp-stickerPanel__sticker:focus-visible {
  outline: 1px solid var(--cp-highlight-border-strong);
}

/* 删除按钮：默认隐藏，hover 或键盘聚焦时显形 */
.cp-stickerPanel__del {
  @include cp-icon-button;

  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  opacity: 0;
  transition: opacity var(--cp-fast) var(--cp-ease);

  &:hover:not(:disabled) {
    color: var(--cp-danger);
    background: var(--cp-danger-bg);
    border-color: var(--cp-danger-border);
  }
}

.cp-stickerPanel__sticker:hover .cp-stickerPanel__del,
.cp-stickerPanel__del:focus-visible {
  opacity: 1;
}

.cp-stickerPanel__empty {
  grid-column: 1 / -1;
  padding: 16px 8px;
  text-align: center;
  font-size: 12px;
  color: var(--cp-text-muted);
}

.cp-stickerPanel__img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.cp-stickerPanel__addBtn {
  aspect-ratio: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 1px dashed var(--cp-border);
  border-radius: var(--cp-radius-sm);
  background: transparent;
  cursor: pointer;
  color: var(--cp-text-muted);
  font-size: 11px;
  transition:
    border-color var(--cp-fast) var(--cp-ease),
    color var(--cp-fast) var(--cp-ease);
}

.cp-stickerPanel__addBtn:hover {
  border-color: var(--cp-highlight-border-strong);
  color: var(--cp-highlight);
}

.cp-stickerPanel__addIcon {
  font-size: 20px;
  line-height: 1;
}

.cp-stickerPanel__addLabel {
  font-size: 11px;
}

/* 上传弹窗：一级浮层（不透明底 + 16px 圆角 + 浮层阴影） */
.cp-stickerDialog__backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: color-mix(in oklab, var(--cp-text) 38%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cp-stickerDialog {
  background: var(--cp-panel-solid);
  border: 1px solid var(--cp-border);
  border-radius: var(--cp-radius-card);
  padding: 20px 24px;
  min-width: 320px;
  box-shadow: var(--cp-shadow-float);
}

.cp-stickerDialog__title {
  font-family: var(--cp-font-display);
  font-weight: 700;
  font-size: 16px;
  line-height: 1.3;
  color: var(--cp-text);
  margin: 0 0 16px;
}

.cp-stickerDialog__field {
  margin-bottom: 12px;
}

.cp-stickerDialog__label {
  display: block;
  font-size: 12px;
  line-height: 1.4;
  color: var(--cp-text-muted);
  margin-bottom: 4px;
}

.cp-stickerDialog__input {
  width: 100%;
  height: var(--cp-field-height);
  padding: 0 var(--cp-field-pad-x);
  border: 1px solid var(--cp-field-border);
  border-radius: var(--cp-radius-control);
  background: var(--cp-field-bg);
  color: var(--cp-text);
  font-size: 13px;
  box-sizing: border-box;
}

.cp-stickerDialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

/* 弹窗按钮：设置页胶囊按钮 */
.cp-stickerDialog__btn {
  min-height: 32px;
  padding: 0 14px;
  border: 1px solid var(--cp-border);
  border-radius: 999px;
  background: var(--cp-panel-muted);
  color: var(--cp-text);
  font-size: 12.5px;
  line-height: 1.4;
  cursor: pointer;
  transition:
    background-color var(--cp-fast) var(--cp-ease),
    border-color var(--cp-fast) var(--cp-ease);
}

.cp-stickerDialog__btn--primary {
  border-color: var(--cp-highlight-border-strong);
  background: var(--cp-highlight-bg);
}

.cp-stickerDialog__btn--primary:hover:not(:disabled) {
  background: var(--cp-highlight-bg-strong);
}

.cp-stickerDialog__btn--primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
