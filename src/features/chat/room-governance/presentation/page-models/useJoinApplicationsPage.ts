/**
 * @fileoverview 入群申请管理页编排。
 * @description chat/room-governance｜presentation composable：收敛申请列表加载、过滤、权限判断与审批动作。
 */

import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { currentChatUserId } from "@/features/chat/composition/chatAccountSession";
import { getRoomGovernanceCapabilities } from "@/features/chat/room-governance/api";
import type { ChannelApplication, ChannelMember, RoomGovernanceCapabilities } from "@/features/chat/room-governance/api-types";
import { isSameUserId } from "@/features/chat/shared-kernel/userId";
import { useChannelScopedRefresh } from "@/features/chat/presentation/shared/useChannelScopedRefresh";
import { useGovernanceChannelPageRoute } from "../page-support/useGovernanceChannelPageRoute";
import { useGovernancePageState } from "../page-support/useGovernancePageState";

type MemberRole = ChannelMember["role"];

/**
 * 申请筛选维度。
 */
export type ApplicationFilter = "pending" | "approved" | "rejected";

/**
 * 申请状态（页面层归一化后的稳定语义）。
 */
export type ApplicationStatus = "pending" | "approved" | "rejected";

/**
 * 筛选标签项。
 */
export type ApplicationFilterTab = {
  value: ApplicationFilter;
  label: string;
  count: number;
};

/**
 * 申请分组（页面按分组平铺渲染，不再给每条申请单独的卡片底座）。
 */
export type ApplicationGroup = {
  key: string;
  label: string;
  count: number;
  items: ChannelApplication[];
  /** 已处理分组使用弱化样式。 */
  muted: boolean;
};

/**
 * 入群申请页模型。
 */
export type JoinApplicationsPageModel = {
  channelName: ComputedRef<string>;
  subtitle: ComputedRef<string>;
  applications: Ref<ChannelApplication[]>;
  activeFilter: Ref<ApplicationFilter>;
  filterTabs: ComputedRef<ApplicationFilterTab[]>;
  pendingApplications: ComputedRef<ChannelApplication[]>;
  handledApplications: ComputedRef<ChannelApplication[]>;
  filteredApplications: ComputedRef<ChannelApplication[]>;
  visibleGroups: ComputedRef<ApplicationGroup[]>;
  isLoading: Ref<boolean>;
  pageError: Ref<string>;
  canDecide: ComputedRef<boolean>;
  currentUserRole: ComputedRef<MemberRole>;
  permissionKnown: ComputedRef<boolean>;
  statusOf(application: ChannelApplication): ApplicationStatus;
  statusLabel(application: ChannelApplication): string;
  formatApplyTime(applyTimeMs: number): string;
  formatRelativeApplyTime(applyTimeMs: number): string;
  handleDecide(applicationId: string, approved: boolean): Promise<void>;
  goBack(): void;
};

/**
 * 入群申请页模型依赖。
 */
export type JoinApplicationsPageDeps = {
  governance: RoomGovernanceCapabilities;
  currentUserId: ComputedRef<string>;
};

/**
 * 最近已处理区最多展示的条数。
 */
const RECENT_HANDLED_LIMIT = 5;

/**
 * 翻译函数签名（只依赖 vue-i18n 的具名参数能力）。
 */
type Translate = (key: string, named?: Record<string, unknown>) => string;

/**
 * 把服务端/领域状态归一化为页面层语义。
 *
 * 说明：服务端审批通过后的状态是 `accepted`，mock 与领域模型里用的是 `approved`，
 * 两种写法都要归到同一个「已批准」状态。
 *
 * @param status - 原始状态字符串。
 * @returns 归一化后的状态。
 */
export function resolveApplicationStatus(status: string): ApplicationStatus {
  const normalized = String(status ?? "").trim().toLowerCase();
  if (normalized === "approved" || normalized === "accepted") return "approved";
  if (normalized === "rejected") return "rejected";
  return "pending";
}

/**
 * 把申请时间格式化为相对时间（超过一周回落到绝对日期）。
 *
 * @param applyTimeMs - 申请时间戳（毫秒）。
 * @param nowMs - 当前时间戳（毫秒）。
 * @param translate - 翻译函数。
 * @returns 相对时间文案。
 */
export function formatRelativeApplyTimeLabel(applyTimeMs: number, nowMs: number, translate: Translate): string {
  if (!applyTimeMs) return "—";
  const diff = nowMs - applyTimeMs;
  if (diff < 60_000) return translate("time_just_now");
  if (diff < 3_600_000) return translate("time_minutes_ago", { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return translate("time_hours_ago", { n: Math.floor(diff / 3_600_000) });
  if (diff < 604_800_000) return translate("time_days_ago", { n: Math.floor(diff / 86_400_000) });
  return new Date(applyTimeMs).toLocaleDateString();
}

function createDefaultJoinApplicationsPageDeps(): JoinApplicationsPageDeps {
  return {
    governance: getRoomGovernanceCapabilities(),
    currentUserId: computed(() => currentChatUserId.value),
  };
}

/**
 * 创建入群申请页视图模型。
 *
 * @returns 入群申请页状态与动作。
 */
export function useJoinApplicationsPage(
  deps: JoinApplicationsPageDeps = createDefaultJoinApplicationsPageDeps(),
): JoinApplicationsPageModel {
  const router = useRouter();
  const { t } = useI18n();
  const { channelId, requestedChannelName } = useGovernanceChannelPageRoute();

  const applications = ref<ChannelApplication[]>([]);
  const members = ref<ChannelMember[]>([]);
  const activeFilter = ref<ApplicationFilter>("pending");
  const { isLoading, pageError, runPageLoad, runChannelAction } = useGovernancePageState({
    channelId,
    onMissingChannel: () => {
      applications.value = [];
      members.value = [];
    },
  });

  const channelName = computed(() => requestedChannelName.value || t("join_applications"));
  const subtitle = computed(
    () => `${t("join_applications")} · ${applications.value.filter((item) => resolveApplicationStatus(item.status) === "pending").length} ${t("application_pending")}`,
  );

  const currentUserId = computed(() => deps.currentUserId.value);
  const currentMember = computed(() => {
    const uid = currentUserId.value;
    if (!uid) return undefined;
    // uid 归一化比较：账号侧与频道成员侧可能带 u: 前缀或大小写差异。
    return members.value.find((item) => isSameUserId(item.uid, uid));
  });
  const currentUserRole = computed<MemberRole>(() => currentMember.value?.role ?? "member");
  /** 是否能确认当前用户在频道里的角色（未登录或不在成员列表时为 false）。 */
  const permissionKnown = computed(() => Boolean(currentMember.value));
  const canDecide = computed(() => currentUserRole.value === "owner" || currentUserRole.value === "admin");

  const pendingApplications = computed(() =>
    applications.value.filter((item) => resolveApplicationStatus(item.status) === "pending"),
  );
  const handledApplications = computed(() =>
    applications.value
      .filter((item) => resolveApplicationStatus(item.status) !== "pending")
      .slice(0, RECENT_HANDLED_LIMIT),
  );
  const filteredApplications = computed(() =>
    applications.value.filter((item) => resolveApplicationStatus(item.status) === activeFilter.value),
  );

  const visibleGroups = computed<ApplicationGroup[]>(() => {
    if (activeFilter.value === "pending") {
      const groups: ApplicationGroup[] = [];
      if (pendingApplications.value.length > 0) {
        groups.push({
          key: "pending",
          label: t("application_pending"),
          count: pendingApplications.value.length,
          items: pendingApplications.value,
          muted: false,
        });
      }
      if (handledApplications.value.length > 0) {
        groups.push({
          key: "handled",
          label: t("application_group_handled"),
          count: handledApplications.value.length,
          items: handledApplications.value,
          muted: true,
        });
      }
      return groups;
    }
    const tab = filterTabs.value.find((item) => item.value === activeFilter.value);
    if (!tab || filteredApplications.value.length === 0) return [];
    return [
      {
        key: tab.value,
        label: tab.label,
        count: filteredApplications.value.length,
        items: filteredApplications.value,
        muted: true,
      },
    ];
  });

  const filterTabs = computed<ApplicationFilterTab[]>(() => {
    const countOf = (status: ApplicationStatus): number =>
      applications.value.filter((item) => resolveApplicationStatus(item.status) === status).length;
    return [
      { value: "pending", label: t("application_pending"), count: countOf("pending") },
      { value: "approved", label: t("application_approved"), count: countOf("approved") },
      { value: "rejected", label: t("application_rejected"), count: countOf("rejected") },
    ];
  });

  function statusOf(application: ChannelApplication): ApplicationStatus {
    return resolveApplicationStatus(application.status);
  }

  function statusLabel(application: ChannelApplication): string {
    const status = statusOf(application);
    if (status === "approved") return t("application_approved");
    if (status === "rejected") return t("application_rejected");
    return t("application_pending");
  }

  function formatApplyTime(applyTimeMs: number): string {
    if (!applyTimeMs) return "—";
    return new Date(applyTimeMs).toLocaleString();
  }

  function formatRelativeApplyTime(applyTimeMs: number): string {
    return formatRelativeApplyTimeLabel(applyTimeMs, Date.now(), t);
  }

  async function loadApplications(): Promise<void> {
    await runPageLoad(
      async (currentChannelId) => {
        const channelGovernance = deps.governance.forChannel(currentChannelId);
        const [applicationList, memberList] = await Promise.all([
          channelGovernance.listApplications(),
          channelGovernance.listMembers(),
        ]);
        return { applicationList, memberList };
      },
      ({ applicationList, memberList }) => {
        applications.value = applicationList;
        members.value = memberList;
      },
    );
  }

  async function handleDecide(applicationId: string, approved: boolean): Promise<void> {
    await runChannelAction(
      (currentChannelId) => deps.governance.forChannel(currentChannelId).decideApplication(applicationId, approved),
      async () => {
        // 审批成功后重新加载申请列表并刷新成员侧栏。
        await loadApplications();
        if (approved && channelId.value) {
          try {
            await deps.governance.forChannel(channelId.value).listMembers();
          } catch { /* 成员刷新失败不影响申请列表 */ }
        }
      },
    );
  }

  function goBack(): void {
    router.back();
  }

  useChannelScopedRefresh({
    channelId,
    projection: "applications",
    refresh: loadApplications,
  });

  return {
    channelName,
    subtitle,
    applications,
    activeFilter,
    filterTabs,
    pendingApplications,
    handledApplications,
    filteredApplications,
    visibleGroups,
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
  };
}
