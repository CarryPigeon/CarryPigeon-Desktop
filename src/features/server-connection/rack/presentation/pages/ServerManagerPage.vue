<script setup lang="ts">
/**
 * @fileoverview ServerManagerPage.vue
 * @description server-connection/rack｜页面：ServerManagerPage。
 *
 * PRD 对照：
 * - P0-S1 服务器管理：新增/编辑/删除服务器条目（socket、备注名、TLS 信任策略、通知模式）。
 *
 * 布局（方案 A · 控制台双栏）：
 * - 左栏「服务器目录」：搜索 + 目录列表（当前服务器实心 LED、非默认 TLS 策略徽章、置顶标记）。
 * - 右栏「详情 / 编辑」：常驻表单 + 保存/取消/置顶/设为当前 + 危险操作区；编辑不发生在列表行内，列表永不位移。
 * - 页面底部「高级：本机维护」：默认折叠的调试/本地清理入口。
 *
 * 分层说明（Clean Architecture）：
 * - 本页面仅负责展示层交互，直接编辑展示层 store：`src/features/server-connection/rack/presentation/store/serverList.ts`。
 * - 目录视图模型（过滤 / 选中项 / 徽章语义）位于 `presentation/composables/useServerRackList.ts`。
 */

import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { createLogger } from "@/shared/utils/logger";
import { toast } from "@/shared/utils/toast";
import MonoTag from "@/shared/ui/MonoTag.vue";
import AppIcon from "@/shared/ui/AppIcon.vue";
import ErrorBoundary from "@/shared/ui/ErrorBoundary.vue";
import PageHeader from "@/shared/ui/PageHeader.vue";
import { useCurrentWorkspaceMaintenance } from "@/features/server-connection/scope-lifecycle/presentation/composables/useCurrentWorkspaceMaintenance";
import { useServerLogout } from "../composables/useServerLogout";
import {
  addServer,
  currentServerSocket,
  removeServerById,
  serverRacks,
  setServerSocket,
  togglePinServerById,
  updateServerRack,
  type ServerRack,
} from "../store";
import ServerRackBadge from "../components/ServerRackBadge.vue";
import ServerRackEditor from "../components/ServerRackEditor.vue";
import ServerRackRail from "../components/ServerRackRail.vue";
import {
  createEmptyDraft,
  draftFromRack,
  notifyBadgeTone,
  NOTIFY_BADGE_LABEL_KEYS,
  NOTIFY_BADGE_TITLE_KEYS,
  TLS_BADGE_LABEL_KEYS,
  TLS_BADGE_TITLE_KEYS,
  tlsBadgeTone,
  useServerRackList,
} from "../composables/useServerRackList";

const logger = createLogger("ServerManagerPage");
const { t } = useI18n();
const router = useRouter();

const {
  clearConfirm,
  clearing,
  clearError,
  clearConfirmToken,
  socket: maintenanceSocket,
  knownServerId,
  scopeKey,
  clearCurrentWorkspaceLocalData,
} = useCurrentWorkspaceMaintenance();
const clearConfirmPlaceholder = computed(() => t("clear_confirm_placeholder", { token: clearConfirmToken }));

const { loggingOut, logoutServer } = useServerLogout();

const {
  query,
  selectedId,
  editorMode,
  visibleRacks,
  selectedRack,
  selectRack,
  startCreate,
} = useServerRackList();

/** 表单草稿（右栏编辑对象）。 */
const draft = reactive(createEmptyDraft());
/** 保存失败提示。 */
const editorError = ref("");
/** 指纹校验提示。 */
const fingerprintError = ref("");
/** 高级区（工作区维护）是否展开。 */
const advancedOpen = ref(false);

/** 正在确认退出登录的服务器条目。 */
const logoutTarget = ref<ServerRack | null>(null);
const showLogoutConfirm = ref(false);
const logoutError = ref("");

/** 正在确认移除的服务器条目。 */
const removeTarget = ref<ServerRack | null>(null);
const showRemoveConfirm = ref(false);

/**
 * 归一化 TLS 证书指纹字符串为紧凑的 hex 格式。
 *
 * 支持常见输入格式：
 * - `AA:BB:...`
 * - `aa bb ...`
 * - `aabb...`
 *
 * @param raw - 原始指纹输入。
 * @returns 小写 hex 串（去除分隔符；可能为空）。
 */
function normalizeFingerprint(raw: string): string {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "";
  return s.replace(/[^0-9a-f]/g, "");
}

/**
 * 计算当前用于预览/连接的 active server socket。
 *
 * @returns trim 后的 socket 字符串。
 */
function computeActiveSocket(): string {
  return currentServerSocket.value.trim();
}

const activeSocket = computed(computeActiveSocket);

/**
 * 计算当前表单是否有未保存改动。
 *
 * @returns 有改动则为 `true`。
 */
const dirty = computed<boolean>(() => {
  if (editorMode.value === "create") {
    return Boolean(draft.name.trim() || draft.serverSocket.trim() || draft.note.trim());
  }
  const rack = selectedRack.value;
  if (!rack) return false;
  return (
    draft.name !== rack.name ||
    draft.serverSocket.trim() !== rack.serverSocket ||
    draft.note !== rack.note ||
    draft.tlsPolicy !== rack.tlsPolicy ||
    normalizeFingerprint(draft.tlsFingerprint) !== rack.tlsFingerprint ||
    draft.notifyMode !== rack.notifyMode
  );
});

/**
 * 计算右栏标题。
 *
 * @returns 标题文案。
 */
const detailTitle = computed<string>(() => {
  if (editorMode.value === "create") return t("servers_add_title");
  return selectedRack.value?.name ?? t("servers_detail_title");
});

/**
 * 判断当前编辑对象是否为工作区当前服务器。
 *
 * @returns 是当前服务器则为 `true`。
 */
const isCurrentTarget = computed<boolean>(() => {
  const rack = selectedRack.value;
  if (!rack) return false;
  return rack.serverSocket === activeSocket.value;
});

/**
 * 计算右栏 TLS 徽章。
 *
 * @returns 徽章展示信息；无编辑对象时为 `null`。
 */
const tlsBadge = computed(() => {
  const rack = selectedRack.value;
  if (!rack) return null;
  return {
    label: t(TLS_BADGE_LABEL_KEYS[rack.tlsPolicy]),
    title: t(TLS_BADGE_TITLE_KEYS[rack.tlsPolicy]),
    tone: tlsBadgeTone(rack.tlsPolicy),
  };
});

/**
 * 计算右栏通知模式徽章。
 *
 * @returns 徽章展示信息；无编辑对象时为 `null`。
 */
const notifyBadge = computed(() => {
  const rack = selectedRack.value;
  if (!rack) return null;
  return {
    label: t(NOTIFY_BADGE_LABEL_KEYS[rack.notifyMode]),
    title: t(NOTIFY_BADGE_TITLE_KEYS[rack.notifyMode]),
    tone: notifyBadgeTone(rack.notifyMode),
  };
});

/**
 * 计算置顶按钮文案。
 *
 * @returns 置顶/取消置顶文案。
 */
const pinLabel = computed<string>(() => {
  const rack = selectedRack.value;
  return rack?.pinned ? t("servers_unpin") : t("servers_pin");
});

/**
 * 加载草稿：按当前模式从 store 重新填充，避免残留过期编辑缓冲。
 *
 * @returns 无返回值。
 */
function loadDraft(): void {
  editorError.value = "";
  fingerprintError.value = "";
  if (editorMode.value === "create") {
    Object.assign(draft, createEmptyDraft());
    return;
  }
  const rack = selectedRack.value;
  if (!rack) {
    Object.assign(draft, createEmptyDraft());
    return;
  }
  Object.assign(draft, draftFromRack(rack));
}

watch([selectedId, editorMode], loadDraft, { immediate: true });

/**
 * 保存当前表单（新增或更新）。
 *
 * @returns 无返回值。
 */
function handleSave(): void {
  editorError.value = "";
  fingerprintError.value = "";

  const socket = draft.serverSocket.trim();
  if (!socket) {
    editorError.value = t("servers_error_socket_empty");
    return;
  }

  let fingerprint = "";
  if (draft.tlsPolicy === "trust_fingerprint") {
    fingerprint = normalizeFingerprint(draft.tlsFingerprint);
    if (!fingerprint) {
      fingerprintError.value = t("servers_error_fingerprint_required");
      return;
    }
    if (!/^[0-9a-f]{64}$/.test(fingerprint)) {
      fingerprintError.value = t("servers_error_fingerprint_invalid");
      return;
    }
  }

  if (editorMode.value === "create") {
    addServer(socket, draft.name.trim());
    logger.info("Action: servers_server_added", { socket });
    const created = serverRacks.value.find((rack) => rack.serverSocket === socket);
    if (created) selectRack(created.id);
    toast.success(t("servers_added_done"));
    return;
  }

  const id = selectedId.value;
  if (!id) return;
  const ok = updateServerRack(id, {
    name: draft.name,
    serverSocket: draft.serverSocket,
    note: draft.note,
    tlsPolicy: draft.tlsPolicy,
    tlsFingerprint: fingerprint,
    notifyMode: draft.notifyMode,
  });
  if (!ok) {
    editorError.value = t("servers_error_socket_taken");
    logger.warn("Action: servers_rack_update_rejected", { id, serverSocket: draft.serverSocket });
    return;
  }
  loadDraft();
  toast.success(t("servers_saved"));
}

/**
 * 放弃未保存的改动。
 *
 * @returns 无返回值。
 */
function handleRevert(): void {
  loadDraft();
}

/**
 * 切换当前编辑对象的置顶状态。
 *
 * @returns 无返回值。
 */
function handleTogglePin(): void {
  const rack = selectedRack.value;
  if (!rack) return;
  togglePinServerById(rack.id);
}

/**
 * 把当前编辑对象设为工作区当前服务器。
 *
 * 说明：切换 socket 会清理上一个 server 的本地 scope，因此必须由用户显式触发。
 *
 * @returns 无返回值。
 */
function handleSetCurrent(): void {
  const rack = selectedRack.value;
  if (!rack) return;
  setServerSocket(rack.serverSocket);
  toast.success(t("servers_set_current_done"));
}

/**
 * 打开「移除服务器」确认弹窗。
 *
 * @returns 无返回值。
 */
function requestRemove(): void {
  const rack = selectedRack.value;
  if (!rack) return;
  removeTarget.value = rack;
  showRemoveConfirm.value = true;
}

/**
 * 确认移除服务器条目。
 *
 * @returns 无返回值。
 */
function handleRemove(): void {
  const rack = removeTarget.value;
  if (!rack) return;
  showRemoveConfirm.value = false;
  removeServerById(rack.id);
  logger.info("Action: servers_server_removed", { id: rack.id, socket: rack.serverSocket });
  if (serverRacks.value.length === 0) {
    void router.replace("/server-login");
    return;
  }
  const current = serverRacks.value.find((item) => item.serverSocket === activeSocket.value);
  selectRack((current ?? serverRacks.value[0]).id);
}

/**
 * 打开「退出登录」确认弹窗。
 *
 * @returns 无返回值。
 */
function requestLogout(): void {
  const rack = selectedRack.value;
  if (!rack) return;
  logoutTarget.value = rack;
  logoutError.value = "";
  showLogoutConfirm.value = true;
}

/**
 * 确认退出登录：吊销该服务器 token 并清理其本地会话。
 *
 * 说明：退出的是当前活动服务器时回到登录页；退出其它服务器时仅清空该服务器的登录态，保留条目。
 *
 * @returns 无返回值。
 */
async function handleLogout(): Promise<void> {
  const rack = logoutTarget.value;
  if (!rack) return;
  const socket = rack.serverSocket.trim();
  if (!socket) {
    showLogoutConfirm.value = false;
    return;
  }

  const outcome = await logoutServer(socket);
  if (!outcome.ok) {
    // 保持弹窗打开，让错误可见
    logoutError.value = outcome.error || t("servers_logout_failed");
    toast.error(t("servers_logout_failed"));
    return;
  }

  showLogoutConfirm.value = false;
  if (outcome.activeSessionCleared) {
    void router.replace("/server-login");
    return;
  }
  toast.success(t("servers_logout_done"));
}

/**
 * 清除当前工作区本地数据。
 *
 * @returns 无返回值。
 */
async function handleClearWorkspace(): Promise<void> {
  await clearCurrentWorkspaceLocalData();
  if (!clearError.value) {
    void router.replace("/server-login");
  }
}

// 关闭弹窗时清理上下文与错误提示
watch(showLogoutConfirm, (visible) => {
  if (visible) return;
  logoutTarget.value = null;
  logoutError.value = "";
});

watch(showRemoveConfirm, (visible) => {
  if (visible) return;
  removeTarget.value = null;
});
</script>

<template>
  <!-- 页面：ServerManagerPage｜职责：服务器管理（目录 / 详情编辑 / 维护）｜交互：选中、编辑、保存、设为当前、退出登录、移除 -->
  <!-- 区块：<main> .cp-servers -->
  <main class="cp-servers">
    <ErrorBoundary>
      <!-- Header -->
      <PageHeader
        :title="t('server_manager')"
        back
        :back-label="t('back')"
        data-testid="servers-header"
        @back="router.back()"
      >
        <template #actions>
          <div class="cp-servers__active">
            <div class="cp-servers__activeK">{{ t("servers_active_label") }}</div>
            <MonoTag :value="activeSocket || '—'" :title="t('current_server_socket')" :copyable="true" />
          </div>
        </template>
      </PageHeader>

      <!-- 两栏主体：左目录 / 右详情 -->
      <div class="cp-servers__layout">
        <!-- 左栏：服务器目录 -->
        <ServerRackRail
          :racks="visibleRacks"
          :current-socket="activeSocket"
          :selected-id="selectedId"
          :query="query"
          :total-count="serverRacks.length"
          @update:query="query = $event"
          @select="selectRack"
          @create="startCreate"
        />

        <!-- 右栏：详情 / 编辑 -->
        <section class="cp-servers__detail">
          <header class="cp-servers__detailHead">
            <span class="cp-servers__detailTitle">{{ detailTitle }}</span>
            <div class="cp-servers__detailBadges">
              <ServerRackBadge v-if="tlsBadge" :label="tlsBadge.label" :tone="tlsBadge.tone" :title="tlsBadge.title" />
              <ServerRackBadge v-if="notifyBadge" :label="notifyBadge.label" :tone="notifyBadge.tone" :title="notifyBadge.title" />
              <ServerRackBadge v-if="isCurrentTarget" :label="t('servers_current_badge')" tone="accent" />
            </div>
          </header>

          <!-- 表单 -->
          <ServerRackEditor
            v-if="selectedRack || editorMode === 'create'"
            :draft="draft"
            :mode="editorMode"
            :error="editorError"
            :fingerprint-error="fingerprintError"
          />
          <div v-else class="cp-servers__detailHint">{{ t("servers_no_selection") }}</div>

          <!-- 主操作 -->
          <div class="cp-servers__detailActions">
            <button class="cp-servers__btn primary" type="button" data-testid="servers-save" :disabled="!dirty" @click="handleSave">
              {{ editorMode === 'create' ? t("server_add") : t("rack_edit_save") }}
            </button>
            <button class="cp-servers__btn" type="button" :disabled="!dirty" @click="handleRevert">
              {{ t("rack_edit_cancel") }}
            </button>
            <button class="cp-servers__btn" type="button" :disabled="editorMode === 'create'" @click="handleTogglePin">
              {{ pinLabel }}
            </button>
            <button
              class="cp-servers__btn"
              type="button"
              :disabled="editorMode === 'create' || isCurrentTarget"
              @click="handleSetCurrent"
            >
              {{ t("servers_set_current") }}
            </button>
          </div>

          <div class="cp-servers__rule" />

          <!-- 危险操作 -->
          <div class="cp-servers__danger">
            <div class="cp-servers__dangerTitle">{{ t("servers_danger_title") }}</div>
            <div class="cp-servers__dangerActions">
              <button class="cp-servers__btn" type="button" :disabled="editorMode === 'create'" @click="requestLogout">
                {{ t("logout") }}
              </button>
              <button class="cp-servers__btn danger" type="button" :disabled="editorMode === 'create'" @click="requestRemove">
                {{ t("servers_remove_server") }}
              </button>
            </div>
          </div>
        </section>
      </div>

      <!-- 高级区：工作区维护（默认折叠） -->
      <section class="cp-servers__advanced">
        <button
          class="cp-servers__advancedToggle"
          type="button"
          :aria-expanded="advancedOpen"
          @click="advancedOpen = !advancedOpen"
        >
          <AppIcon class="cp-servers__advancedChevron" name="chevron-down" :size="14" :data-open="String(advancedOpen)" />
          <span>{{ t("servers_advanced_title") }}</span>
        </button>

        <div v-show="advancedOpen" class="cp-servers__maintenance">
          <div class="cp-servers__maintenanceGrid">
            <div class="cp-servers__field">
              <div class="cp-servers__label">{{ t("server_socket_label") }}</div>
              <MonoTag :value="maintenanceSocket || '—'" :title="t('server_socket_label')" :copyable="true" />
            </div>
            <div class="cp-servers__field">
              <div class="cp-servers__label">{{ t("known_server_id") }}</div>
              <MonoTag :value="knownServerId || '—'" :title="t('known_server_id')" :copyable="true" />
            </div>
            <div class="cp-servers__field">
              <div class="cp-servers__label">{{ t("scope_key") }}</div>
              <MonoTag :value="scopeKey || '—'" :title="t('scope_key_title')" :copyable="true" />
            </div>
            <div class="cp-servers__field wide">
              <div class="cp-servers__label">{{ t("local_cleanup") }}</div>
              <div class="cp-servers__maintenanceHint">
                {{ t("local_cleanup_desc") }}
              </div>
            </div>
            <div class="cp-servers__field wide">
              <div class="cp-servers__maintenanceActions">
                <t-input v-model="clearConfirm" :placeholder="clearConfirmPlaceholder" clearable />
                <button class="cp-servers__btn danger" type="button" :disabled="clearing" @click="handleClearWorkspace">
                  {{ clearing ? t("clearing") : t("clear_workspace_data") }}
                </button>
              </div>
              <div v-if="clearError" class="cp-servers__error">{{ clearError }}</div>
            </div>
          </div>
        </div>
      </section>

      <!-- 退出登录确认弹窗：退出登录按服务器维度执行 -->
      <t-dialog
        attach="body"
        v-model:visible="showLogoutConfirm"
        :header="t('logout')"
        :confirm-btn="{
          content: t('logout'),
          loading: loggingOut,
          theme: 'danger',
        }"
        :cancel-btn="t('cancel')"
        @confirm="handleLogout"
      >
        <p>{{ t("servers_logout_confirm") }}</p>
        <div class="cp-servers__logoutHint">{{ t("servers_logout_hint") }}</div>
        <div v-if="logoutTarget" class="cp-servers__logoutTarget">{{ logoutTarget.name }} · {{ logoutTarget.serverSocket }}</div>
        <div v-if="logoutError" class="cp-servers__error">{{ logoutError }}</div>
      </t-dialog>

      <!-- 移除服务器确认弹窗 -->
      <t-dialog
        attach="body"
        v-model:visible="showRemoveConfirm"
        :header="t('servers_remove_confirm_title')"
        :confirm-btn="{
          content: t('remove'),
          theme: 'danger',
        }"
        :cancel-btn="t('cancel')"
        @confirm="handleRemove"
      >
        <p>{{ t("servers_remove_confirm_desc", { name: removeTarget?.name ?? "" }) }}</p>
        <div v-if="removeTarget" class="cp-servers__logoutTarget">{{ removeTarget.name }} · {{ removeTarget.serverSocket }}</div>
      </t-dialog>
    </ErrorBoundary>
  </main>
</template>

<style scoped lang="scss">
/* 样式：服务器管理页｜布局：工作台骨架 + PageHeader + 左右两栏 + 底部折叠高级区｜约束：两栏等高各自滚动，窄屏上下堆叠 */

/* 页面骨架：8px 留白 + 单张玻璃面 */
.cp-servers {
  @include cp-workspace;

  gap: 8px;
  overflow: hidden;
}

/* PageHeader 右侧 active socket 区 */
.cp-servers__active {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

.cp-servers__activeK {
  @include cp-section-label;
}

/* 两栏主体：左目录固定宽 + 右详情自适应 */
.cp-servers__layout {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 10px;
}

/* 右栏详情面板 */
.cp-servers__detail {
  @include cp-card;

  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow: auto;
  padding: 14px;
}

/* 右栏头部：标题 + 徽章 */
.cp-servers__detailHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.cp-servers__detailTitle {
  @include cp-section-title;

  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cp-servers__detailBadges {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
}

/* 无选中对象时的占位提示 */
.cp-servers__detailHint {
  padding: 24px 12px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--cp-text-muted);
  text-align: center;
}

/* 主操作区 */
.cp-servers__detailActions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

/* 动作按钮：统一胶囊（primary=highlight / danger=状态 token） */
.cp-servers__btn {
  @include cp-pill-button;
}

.cp-servers__btn.primary {
  @include cp-pill-button(primary);
}

.cp-servers__btn.danger {
  @include cp-pill-button(danger);
}

/* 分隔线：工作台内使用极细一条 */
.cp-servers__rule {
  height: 1px;
  background: var(--cp-border-light);
}

/* 危险操作区 */
.cp-servers__danger {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cp-servers__dangerTitle {
  @include cp-section-label;
}

.cp-servers__dangerActions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

/* 高级区：页面底部，默认折叠 */
.cp-servers__advanced {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cp-servers__advancedToggle {
  @include cp-section-label;

  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--cp-text-muted);
  cursor: pointer;
  transition:
    background-color var(--cp-fast) var(--cp-ease),
    color var(--cp-fast) var(--cp-ease);
}

.cp-servers__advancedToggle:hover {
  background: var(--cp-hover-bg);
  color: var(--cp-text);
}

/* 展开指示：箭头旋转 */
.cp-servers__advancedChevron {
  transition: transform var(--cp-fast) var(--cp-ease);
}

.cp-servers__advancedChevron[data-open="true"] {
  transform: rotate(180deg);
}

/* 维护区内容卡 */
.cp-servers__maintenance {
  @include cp-card;

  padding: 12px;
}

.cp-servers__maintenanceGrid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  align-items: start;
  gap: 12px;
}

.cp-servers__field {
  min-width: 0;
}

.cp-servers__field.wide {
  grid-column: span 2;
}

.cp-servers__label {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--cp-text-muted);
}

.cp-servers__maintenanceHint {
  font-size: 12px;
  line-height: 1.5;
  color: var(--cp-text-muted);
}

.cp-servers__maintenanceActions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
}

.cp-servers__error {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--cp-danger);
}

/* 退出登录确认弹窗补充说明 */
.cp-servers__logoutHint {
  margin-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--cp-text-muted);
}

.cp-servers__logoutTarget {
  margin-top: 8px;
  font-family: var(--cp-font-mono);
  font-size: 12px;
  color: var(--cp-text);
  overflow-wrap: anywhere;
}

/* 响应式：中等宽度收窄左栏 */
@media (max-width: 1180px) {
  .cp-servers__layout {
    grid-template-columns: 240px minmax(0, 1fr);
  }
}

/* 响应式：窄窗口两栏改上下堆叠，整页滚动 */
@media (max-width: 900px) {
  .cp-servers {
    overflow: auto;
  }

  .cp-servers__layout {
    /* 堆叠时不再压缩到剩余高度：两行各自按内容排布，滚动交给整页 */
    flex: 0 0 auto;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: auto;
    align-content: start;
  }

  /* 堆叠时目录不再被压扁：保证列表有可用高度，多余条目在目录内滚动 */
  .cp-servers__rail {
    min-height: 240px;
  }

  /* 堆叠时详情面板不再内部滚动，改为随整页滚动 */
  .cp-servers__detail {
    overflow: visible;
  }

  .cp-servers__field.wide {
    grid-column: auto;
  }
}

/* 响应式：≤640px 只压缩内容内边距，页面留白保持 8px */
@media (max-width: 640px) {
  .cp-servers__maintenance {
    padding: 10px;
  }
}
</style>
