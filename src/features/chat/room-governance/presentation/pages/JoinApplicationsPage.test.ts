/**
 * @fileoverview JoinApplicationsPage.test.ts
 * @description chat/room-governance｜页面：入群申请按分组平铺行渲染，不再给每条申请单独的卡片底座。
 */

import { describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { zh_cn } from "@/app/i18n/messages/zh_cn";
import type { ChannelApplication } from "@/features/chat/room-governance/api-types";

const handleDecide = vi.fn();
const goBack = vi.fn();

type ViewState = {
  canDecide: boolean;
  permissionKnown: boolean;
  currentUserRole: string;
  applications: ChannelApplication[];
  visibleGroups: { key: string; label: string; count: number; items: ChannelApplication[]; muted: boolean }[];
};

const viewState: ViewState = {
  canDecide: true,
  permissionKnown: true,
  currentUserRole: "owner",
  applications: [],
  visibleGroups: [],
};

function createApplication(overrides: Partial<ChannelApplication> = {}): ChannelApplication {
  return {
    applicationId: "app-1",
    cid: "cid-ann",
    uid: "u-new-1",
    nickname: "NewUser",
    reason: "Want to join the discussion",
    applyTime: 1_700_000_000_000,
    status: "pending",
    ...overrides,
  };
}

vi.mock("@/features/chat/room-governance/presentation/page-models/useJoinApplicationsPage", async () => {
  const { computed, ref } = await import("vue");
  return {
    useJoinApplicationsPage: () => ({
      channelName: computed(() => "Announcements"),
      subtitle: computed(() => "入群申请 · 1 待审批"),
      applications: ref(viewState.applications),
      activeFilter: ref("pending"),
      filterTabs: computed(() => [
        { value: "pending", label: zh_cn.application_pending, count: 1 },
        { value: "approved", label: zh_cn.application_approved, count: 0 },
        { value: "rejected", label: zh_cn.application_rejected, count: 0 },
      ]),
      visibleGroups: computed(() => viewState.visibleGroups),
      isLoading: ref(false),
      pageError: ref(""),
      canDecide: computed(() => viewState.canDecide),
      currentUserRole: computed(() => viewState.currentUserRole),
      permissionKnown: computed(() => viewState.permissionKnown),
      statusOf: (application: ChannelApplication) =>
        application.status === "approved" ? "approved" : application.status === "rejected" ? "rejected" : "pending",
      statusLabel: (application: ChannelApplication) =>
        application.status === "approved" ? zh_cn.application_approved : zh_cn.application_pending,
      formatApplyTime: (applyTimeMs: number) => new Date(applyTimeMs).toLocaleString(),
      formatRelativeApplyTime: () => "30 分钟前",
      handleDecide,
      goBack,
    }),
  };
});

const i18n = createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } });

/**
 * 挂载入群申请页。
 */
async function mountPage() {
  const { default: JoinApplicationsPage } = await import("./JoinApplicationsPage.vue");
  return mount(JoinApplicationsPage, { global: { plugins: [i18n] } });
}

describe("JoinApplicationsPage", () => {
  it("管理员视角：平铺行渲染且审批动作常驻可见", async () => {
    const application = createApplication();
    viewState.canDecide = true;
    viewState.applications = [application];
    viewState.visibleGroups = [
      { key: "pending", label: zh_cn.application_pending, count: 1, items: [application], muted: false },
    ];

    const wrapper = await mountPage();

    // 平铺行取代了卡片底座
    expect(wrapper.findAll(".cp-appRow")).toHaveLength(1);
    expect(wrapper.find(".cp-appCard").exists()).toBe(false);

    const approve = wrapper.find(".cp-appRow__approve");
    const reject = wrapper.find(".cp-appRow__reject");
    expect(approve.exists()).toBe(true);
    expect(reject.exists()).toBe(true);
    expect(approve.text()).toContain(zh_cn.approve);

    await approve.trigger("click");
    expect(handleDecide).toHaveBeenCalledWith("app-1", true);

    await reject.trigger("click");
    expect(handleDecide).toHaveBeenCalledWith("app-1", false);

    wrapper.unmount();
  });

  it("无审批权限时给出只读说明而不是隐藏原因", async () => {
    const application = createApplication();
    viewState.canDecide = false;
    viewState.permissionKnown = true;
    viewState.currentUserRole = "member";
    viewState.applications = [application];
    viewState.visibleGroups = [
      { key: "pending", label: zh_cn.application_pending, count: 1, items: [application], muted: false },
    ];

    const wrapper = await mountPage();

    expect(wrapper.find(".cp-apps__notice").exists()).toBe(true);
    expect(wrapper.find(".cp-apps__notice").text()).toContain(zh_cn.role_member);
    expect(wrapper.find(".cp-appRow__approve").exists()).toBe(false);
    expect(wrapper.find(".cp-appRow__readonly").text()).toBe(zh_cn.application_readonly);

    wrapper.unmount();
  });

  it("权限未知时说明无法确认权限，而不是谎称是成员", async () => {
    const application = createApplication();
    viewState.canDecide = false;
    viewState.permissionKnown = false;
    viewState.currentUserRole = "member";
    viewState.applications = [application];
    viewState.visibleGroups = [
      { key: "pending", label: zh_cn.application_pending, count: 1, items: [application], muted: false },
    ];

    const wrapper = await mountPage();

    expect(wrapper.find(".cp-apps__notice").text()).toBe(zh_cn.application_readonly_notice_unknown);
    expect(wrapper.find(".cp-appRow__approve").exists()).toBe(false);

    wrapper.unmount();
  });

  it("没有申请时展示图形空态", async () => {
    viewState.canDecide = true;
    viewState.permissionKnown = true;
    viewState.applications = [];
    viewState.visibleGroups = [];

    const wrapper = await mountPage();

    expect(wrapper.find(".cp-apps__empty").exists()).toBe(true);
    expect(wrapper.find(".cp-apps__emptyTitle").text()).toBe(zh_cn.no_applications);
    expect(wrapper.find(".cp-appRow").exists()).toBe(false);

    wrapper.unmount();
  });
});
