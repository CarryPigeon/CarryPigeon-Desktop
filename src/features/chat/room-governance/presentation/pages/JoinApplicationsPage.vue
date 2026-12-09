<script setup lang="ts">
/**
 * @fileoverview JoinApplicationsPage.vue
 * @description chat｜页面：JoinApplicationsPage。
 */

import { useI18n } from "vue-i18n";
import AvatarBadge from "@/shared/ui/AvatarBadge.vue";
import AppIcon from "@/shared/ui/AppIcon.vue";
import GovernancePageShell from "@/features/chat/room-governance/presentation/components/GovernancePageShell.vue";
import { useJoinApplicationsPage } from "@/features/chat/room-governance/presentation/page-models/useJoinApplicationsPage";
import ErrorBoundary from '@/shared/ui/ErrorBoundary.vue';

const { t } = useI18n();
const {
  channelName,
  subtitle,
  activeFilter,
  filterTabs,
  visibleGroups,
  applications,
  isLoading,
  pageError,
  canDecide,
  currentUserRole,
  permissionKnown,
  statusOf,
  statusLabel,
  formatApplyTime,
  formatRelativeApplyTime,
  handleDecide,
  goBack,
} = useJoinApplicationsPage();

/**
 * 把成员角色翻译成展示文案。
 */
function roleLabel(role: string): string {
  if (role === "owner") return t("role_owner");
  if (role === "admin") return t("role_admin");
  return t("role_member");
}
</script>

<template>
  <!-- 页面：JoinApplicationsPage｜职责：入群申请管理 -->
  <ErrorBoundary>
    <GovernancePageShell
      :channel-name="channelName"
      :subtitle="subtitle"
      :is-loading="isLoading"
      :error-message="pageError"
      @back="goBack"
    >
      <template #loading>{{ t("loading") }}</template>
      <template #default>
        <div class="cp-apps">
          <!-- 筛选：下划线标签页，不再使用胶囊 -->
          <nav class="cp-apps__tabs" role="tablist">
            <button
              v-for="tab in filterTabs"
              :key="tab.value"
              class="cp-apps__tab"
              :class="{ 'is-active': activeFilter === tab.value }"
              type="button"
              role="tab"
              :aria-selected="activeFilter === tab.value"
              @click="activeFilter = tab.value"
            >
              <span class="cp-apps__tabLabel">{{ tab.label }}</span>
              <span class="cp-apps__tabCount">{{ tab.count }}</span>
            </button>
          </nav>

          <!-- 只读提示：无审批权限时说明原因，而不是把按钮藏起来 -->
          <div v-if="!canDecide && applications.length > 0" class="cp-apps__notice">
            <AppIcon name="info-circle" size="14" />
            <span v-if="permissionKnown">{{ t("application_readonly_notice", { role: roleLabel(currentUserRole) }) }}</span>
            <span v-else>{{ t("application_readonly_notice_unknown") }}</span>
          </div>

          <!-- 分组平铺：每条申请不再有自己的圆角卡片底座 -->
          <section v-for="group in visibleGroups" :key="group.key" class="cp-apps__group">
            <div class="cp-apps__groupLabel">{{ group.label }} · {{ group.count }}</div>
            <article
              v-for="a in group.items"
              :key="a.applicationId"
              class="cp-appRow"
              :class="{ 'cp-appRow--muted': group.muted }"
            >
              <AvatarBadge :name="a.nickname || a.uid" :avatar-url="a.avatar" :size="40" />
              <div class="cp-appRow__info">
                <div class="cp-appRow__top">
                  <span class="cp-appRow__name">{{ a.nickname || a.uid }}</span>
                  <span v-if="a.nickname" class="cp-appRow__uid">{{ a.uid }}</span>
                  <span class="cp-appRow__status" :data-status="statusOf(a)">{{ statusLabel(a) }}</span>
                </div>
                <p v-if="a.reason" class="cp-appRow__reason">{{ a.reason }}</p>
                <div class="cp-appRow__meta">
                  <span>{{ t("applied_at") }}</span>
                  <span class="cp-appRow__dot">·</span>
                  <span>{{ formatRelativeApplyTime(a.applyTime) }}</span>
                  <span class="cp-appRow__dot">·</span>
                  <span class="cp-appRow__absolute">{{ formatApplyTime(a.applyTime) }}</span>
                </div>
              </div>
              <div class="cp-appRow__actions">
                <template v-if="canDecide && statusOf(a) === 'pending'">
                  <button class="cp-appRow__reject" type="button" @click="handleDecide(a.applicationId, false)">
                    {{ t("reject") }}
                  </button>
                  <button class="cp-appRow__approve" type="button" @click="handleDecide(a.applicationId, true)">
                    <AppIcon name="check" size="13" />
                    {{ t("approve") }}
                  </button>
                </template>
                <span v-else-if="!canDecide" class="cp-appRow__readonly">{{ t("application_readonly") }}</span>
              </div>
            </article>
          </section>

          <!-- 空态：图形 + 一句说明 -->
          <div v-if="visibleGroups.length === 0" class="cp-apps__empty">
            <div class="cp-apps__emptyIcon">
              <AppIcon name="inbox" size="20" />
            </div>
            <div class="cp-apps__emptyTitle">
              {{ applications.length === 0 ? t("no_applications") : t("application_filter_empty") }}
            </div>
            <div class="cp-apps__emptyHint">{{ t("no_applications_hint", { channel: channelName }) }}</div>
          </div>
        </div>
      </template>
    </GovernancePageShell>
  </ErrorBoundary>
</template>

<style scoped lang="scss">
/* 样式：JoinApplicationsPage｜规格：工作台平铺行（无卡片底座）+ 下划线标签页 + 单一胶囊主操作 */

/* 筛选标签页：下划线形态，取消胶囊描边 */
.cp-apps__tabs {
  display: flex;
  gap: 20px;
  border-bottom: 1px solid var(--cp-border-light);
}

.cp-apps__tab {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 0 0 8px;
  margin-bottom: -1px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--cp-text-muted);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    color var(--cp-fast) var(--cp-ease),
    border-color var(--cp-fast) var(--cp-ease);
}

.cp-apps__tab:hover {
  color: var(--cp-text);
}

.cp-apps__tab.is-active {
  color: var(--cp-accent);
  font-weight: 700;
  border-bottom-color: var(--cp-accent);
}

.cp-apps__tabCount {
  font-size: 11px;
  opacity: 0.7;
}

/* 只读提示条 */
.cp-apps__notice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: 1px solid var(--cp-info-border);
  border-radius: 12px;
  background: var(--cp-info-bg);
  color: var(--cp-info);
  font-size: 12px;
}

/* 分组 */
.cp-apps__group {
  display: flex;
  flex-direction: column;
}

.cp-apps__groupLabel {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 4px 6px;
  font-family: var(--cp-font-display);
  font-weight: 700;
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--cp-text-muted);
}

.cp-apps__groupLabel::after {
  content: "";
  flex: 1 1 auto;
  height: 1px;
  background: var(--cp-border-light);
}

/* 申请行：内容区直接平铺，行间一条细线，无独立卡片底座 */
.cp-appRow {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
  padding: 12px 8px;
  border-bottom: 1px solid var(--cp-border-light);
  transition: background-color var(--cp-fast) var(--cp-ease);
}

.cp-appRow:hover {
  background: var(--cp-hover-bg);
}

.cp-appRow__info {
  min-width: 0;
}

.cp-appRow__top {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.cp-appRow__name {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--cp-text);
}

.cp-appRow__uid {
  font-size: 11px;
  color: var(--cp-text-light);
  font-family: var(--cp-font-mono);
}

/* 状态：小圆点 + 文字，不再使用胶囊标签 */
.cp-appRow__status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--cp-text-muted);
}

.cp-appRow__status::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--cp-text-light);
}

.cp-appRow__status[data-status="pending"]::before {
  background: var(--cp-warn);
}

.cp-appRow__status[data-status="approved"]::before {
  background: var(--cp-success);
}

.cp-appRow__status[data-status="rejected"]::before {
  background: var(--cp-danger);
}

/* 申请理由：引用行，无底色无圆角 */
.cp-appRow__reason {
  margin: 6px 0 0;
  padding-left: 10px;
  border-left: 2px solid var(--cp-highlight-border-strong);
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--cp-text);
}

.cp-appRow__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
  font-size: 11px;
  color: var(--cp-text-muted);
}

/* 元信息子项不逐字折行：窄视口下整段换行，而不是一个字一行 */
.cp-appRow__meta > span {
  white-space: nowrap;
}

.cp-appRow__dot {
  opacity: 0.5;
}

/* 绝对时间：弱化显示，作为相对时间的补充 */
.cp-appRow__absolute {
  color: var(--cp-text-light);
}

.cp-appRow__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* 次操作：文字按钮 */
.cp-appRow__reject {
  min-height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--cp-text-muted);
  font-size: 12.5px;
  cursor: pointer;
  transition:
    background-color var(--cp-fast) var(--cp-ease),
    color var(--cp-fast) var(--cp-ease);
}

.cp-appRow__reject:hover {
  background: var(--cp-danger-bg);
  color: var(--cp-danger);
}

/* 主操作：行内唯一胶囊 */
.cp-appRow__approve {
  min-height: 30px;
  padding: 0 16px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--cp-accent);
  border-radius: 999px;
  background: var(--cp-accent);
  color: var(--cp-on-accent);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color var(--cp-fast) var(--cp-ease);
}

.cp-appRow__approve:hover {
  background: var(--cp-accent-hover);
}

.cp-appRow__readonly {
  font-size: 11.5px;
  color: var(--cp-text-light);
}

/* 已处理行：整体弱化 */
.cp-appRow--muted {
  opacity: 0.78;
}

/* 空态 */
.cp-apps__empty {
  margin: 0 auto;
  max-width: 440px;
  padding: 34px 20px;
  text-align: center;
}

.cp-apps__emptyIcon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: 0 auto 12px;
  border: 1px solid var(--cp-highlight-border);
  border-radius: 14px;
  background: var(--cp-highlight-bg);
  color: var(--cp-accent);
}

.cp-apps__emptyTitle {
  font-family: var(--cp-font-display);
  font-weight: 900;
  font-size: 14px;
  color: var(--cp-text);
}

.cp-apps__emptyHint {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--cp-text-muted);
}
</style>
