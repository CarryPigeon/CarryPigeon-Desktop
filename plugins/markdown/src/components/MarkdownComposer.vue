<script setup lang="ts">
// markdown 编辑器：textarea 编辑 + 预览切换，submit 事件携带与宿主契约一致的 payload。
import { computed, nextTick, ref } from "vue";
import { buildMarkdownComposerPayload, type MarkdownComposerPayload } from "../domain/markdownPayload";
import { translate } from "../i18n";
import MarkdownMessage from "./MarkdownMessage.vue";

const draft = ref("");
const previewing = ref(false);
const input = ref<HTMLTextAreaElement | null>(null);
const submitting = ref(false);
const composing = ref(false);
const props = defineProps<{
  readLanguage?: () => string;
  disabled?: boolean;
  replyToMid?: string;
}>();

function t(key: Parameters<typeof translate>[1], id?: string): string {
  return translate(props.readLanguage?.(), key, id);
}

const emit = defineEmits<{
  (
    e: "submit",
    payload: MarkdownComposerPayload,
    onSettled: (ok: boolean) => void,
  ): void;
}>();

const previewText = computed(() => draft.value.trim());
const canSubmit = computed(() => !props.disabled && !submitting.value && !composing.value && previewText.value.length > 0);

async function togglePreview(): Promise<void> {
  previewing.value = !previewing.value;
  if (!previewing.value) {
    await nextTick();
    input.value?.focus();
  }
}

async function insertFormat(before: string, after: string): Promise<void> {
  const field = input.value;
  if (!field || props.disabled || submitting.value || composing.value) return;
  const { selectionStart: start, selectionEnd: end } = field;
  const text = draft.value;
  draft.value = text.slice(0, start) + before + text.slice(start, end) + after + text.slice(end);
  await nextTick();
  field.focus();
  field.setSelectionRange(start + before.length, end + before.length);
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
  if (event.isComposing || composing.value || event.keyCode === 229) return;
  event.preventDefault();
  event.stopPropagation();
  submit();
}

function submit(): void {
  if (!canSubmit.value) return;
  const sentDraft = draft.value;
  const payload = buildMarkdownComposerPayload(sentDraft, props.replyToMid);
  if (!payload) return;
  submitting.value = true;
  emit("submit", payload, (ok) => {
    submitting.value = false;
    if (!ok || draft.value !== sentDraft) return;
    draft.value = "";
    previewing.value = false;
  });
}
</script>

<template>
  <div class="cp-md-composer">
    <div class="cp-md-composer__bar">
      <button
        type="button"
        class="cp-md-composer__toggle"
        :disabled="disabled"
        @click="togglePreview"
      >
        {{ t(previewing ? "edit" : "preview") }}
      </button>
      <template v-if="!previewing">
        <button type="button" class="cp-md-composer__toggle" :disabled="disabled || submitting" @click="insertFormat('**', '**')">{{ t("bold") }}</button>
        <button type="button" class="cp-md-composer__toggle" :disabled="disabled || submitting" @click="insertFormat('*', '*')">{{ t("italic") }}</button>
        <button type="button" class="cp-md-composer__toggle" :disabled="disabled || submitting" @click="insertFormat('`', '`')">{{ t("code") }}</button>
      </template>
      <span v-if="replyToMid" class="cp-md-composer__reply">{{ t("reply", replyToMid) }}</span>
    </div>

    <!-- 编辑态：普通输入；Ctrl/Cmd+Enter 快捷发送，不阻断换行 -->
    <textarea
      v-if="!previewing"
      ref="input"
      v-model="draft"
      class="cp-md-composer__input"
      :disabled="disabled || submitting"
      :aria-label="t('input')"
      rows="4"
      :placeholder="t('placeholder')"
      @compositionstart="composing = true"
      @compositionend="composing = false"
      @keydown="handleKeydown"
    />
    <div v-else class="cp-md-composer__preview">
      <MarkdownMessage v-if="previewText" :data="{ text: previewText }" />
      <p v-else class="cp-md-paragraph cp-md-paragraph--empty">{{ t("empty") }}</p>
    </div>

    <div class="cp-md-composer__actions">
      <button type="button" class="cp-md-composer__send" :disabled="!canSubmit" aria-keyshortcuts="Control+Enter Meta+Enter" @click="submit">
        {{ t(submitting ? "sending" : "send") }}
      </button>
    </div>
  </div>
</template>
