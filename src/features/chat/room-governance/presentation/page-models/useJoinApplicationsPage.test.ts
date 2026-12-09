/**
 * @fileoverview useJoinApplicationsPage.test.ts
 * @description chat/room-governance｜入群申请页模型：权限判定、状态归一化、相对时间与分组投影。
 */

import { describe, expect, it, vi } from "vitest";
import { computed, defineComponent, h } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createI18n } from "vue-i18n";
import { createMemoryHistory, createRouter } from "vue-router";
import { zh_cn } from "@/app/i18n/messages/zh_cn";
import type { ChannelApplication, ChannelMember, RoomGovernanceCapabilities } from "@/features/chat/room-governance/api-types";
import {
  formatRelativeApplyTimeLabel,
  resolveApplicationStatus,
  useJoinApplicationsPage,
} from "./useJoinApplicationsPage";

const i18n = createI18n({ legacy: false, locale: "zh_cn", messages: { zh_cn } });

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

function createMember(overrides: Partial<ChannelMember> = {}): ChannelMember {
  return {
    uid: "u-1",
    nickname: "Operator",
    role: "owner",
    joinTime: 1_700_000_000_000,
    ...overrides,
  };
}

function createGovernance(
  applications: ChannelApplication[],
  members: ChannelMember[],
  decideApplication = vi.fn(async () => ({
    ok: true as const,
    kind: "channel_application_decided" as const,
    channelId: "cid-ann",
    applicationId: "app-1",
    decision: "approve" as const,
  })),
): RoomGovernanceCapabilities {
  const channel = {
    listApplications: vi.fn(async () => applications),
    listMembers: vi.fn(async () => members),
    decideApplication,
  };
  return {
    currentChannel: {
      members: {
        getSnapshot: () => [],
        observeSnapshot: () => () => undefined,
      },
    },
    createChannel: vi.fn(),
    forChannel: () => channel,
  } as unknown as RoomGovernanceCapabilities;
}

/**
 * 挂载一个只调用页面模型的宿主组件。
 *
 * 注意：这里不能在返回前 unmount——vue-router 在 app unmount 时会把 currentRoute 重置为
 * START_LOCATION，之后再按频道执行的动作就拿不到 channel id，会被频道守卫拦下。
 * 因此把 unmount 交给调用方，在断言完成后再执行。
 */
async function mountModel(
  governance: RoomGovernanceCapabilities,
  currentUserId: string,
): Promise<{ model: ReturnType<typeof useJoinApplicationsPage>; unmount: () => void }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:pathMatch(.*)*", component: { render: () => h("div") } }],
  });
  await router.push("/governance/applications?id=cid-ann&name=Announcements");
  await router.isReady();

  let captured: ReturnType<typeof useJoinApplicationsPage> | null = null;
  const Harness = defineComponent({
    setup() {
      captured = useJoinApplicationsPage({ governance, currentUserId: computed(() => currentUserId) });
      return () => h("div");
    },
  });

  const wrapper = mount(Harness, { global: { plugins: [i18n, router] } });
  await flushPromises();
  if (!captured) throw new Error("model not captured");
  return { model: captured, unmount: () => wrapper.unmount() };
}

describe("resolveApplicationStatus", () => {
  it("把服务端 accepted 与领域 approved 归一到同一个状态", () => {
    expect(resolveApplicationStatus("accepted")).toBe("approved");
    expect(resolveApplicationStatus("approved")).toBe("approved");
    expect(resolveApplicationStatus("rejected")).toBe("rejected");
    expect(resolveApplicationStatus("pending")).toBe("pending");
    expect(resolveApplicationStatus("")).toBe("pending");
  });
});

describe("formatRelativeApplyTimeLabel", () => {
  const translate = (key: string, named?: Record<string, unknown>): string =>
    named ? i18n.global.t(key, named) : i18n.global.t(key);

  it("按分钟/小时/天给出相对时间", () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeApplyTimeLabel(now, now, translate)).toBe(zh_cn.time_just_now);
    expect(formatRelativeApplyTimeLabel(now - 30 * 60_000, now, translate)).toBe("30 分钟前");
    expect(formatRelativeApplyTimeLabel(now - 3 * 3_600_000, now, translate)).toBe("3 小时前");
    expect(formatRelativeApplyTimeLabel(now - 2 * 86_400_000, now, translate)).toBe("2 天前");
  });

  it("缺失时间时回落到占位符", () => {
    expect(formatRelativeApplyTimeLabel(0, 1_700_000_000_000, translate)).toBe("—");
  });
});

describe("useJoinApplicationsPage", () => {
  it("当前用户是 owner 时可以审批", async () => {
    const governance = createGovernance([createApplication()], [createMember({ uid: "u-1", role: "owner" })]);
    const { model, unmount } = await mountModel(governance, "u-1");

    expect(model.canDecide.value).toBe(true);
    expect(model.currentUserRole.value).toBe("owner");
    expect(model.permissionKnown.value).toBe(true);
    expect(model.pendingApplications.value).toHaveLength(1);

    unmount();
  });

  it("uid 带前缀或大小写差异时仍能判定为管理员", async () => {
    const governance = createGovernance([createApplication()], [createMember({ uid: "u:1", role: "admin" })]);
    const { model, unmount } = await mountModel(governance, "U:1");

    expect(model.canDecide.value).toBe(true);

    unmount();
  });

  it("当前用户只是普通成员时进入只读态", async () => {
    const governance = createGovernance([createApplication()], [createMember({ uid: "u-9", role: "member" })]);
    const { model, unmount } = await mountModel(governance, "u-1");

    expect(model.canDecide.value).toBe(false);
    expect(model.currentUserRole.value).toBe("member");
    // 当前用户不在成员列表里 → 权限未知（而不是默认“你是成员”）。
    expect(model.permissionKnown.value).toBe(false);

    unmount();
  });

  it("按状态分组：待审批与最近已处理分开呈现", async () => {
    const governance = createGovernance(
      [
        createApplication({ applicationId: "app-1", status: "pending" }),
        createApplication({ applicationId: "app-2", status: "accepted" }),
        createApplication({ applicationId: "app-3", status: "rejected" }),
      ],
      [createMember()],
    );
    const { model, unmount } = await mountModel(governance, "u-1");

    expect(model.filterTabs.value.map((tab) => tab.count)).toEqual([1, 1, 1]);
    expect(model.visibleGroups.value.map((group) => group.key)).toEqual(["pending", "handled"]);
    expect(model.visibleGroups.value[1]?.items).toHaveLength(2);

    model.activeFilter.value = "approved";
    expect(model.filteredApplications.value).toHaveLength(1);
    expect(model.visibleGroups.value).toHaveLength(1);
    expect(model.visibleGroups.value[0]?.key).toBe("approved");

    unmount();
  });

  it("审批动作会调用治理能力并刷新列表", async () => {
    const decideApplication = vi.fn(async () => ({
      ok: true as const,
      kind: "channel_application_decided" as const,
      channelId: "cid-ann",
      applicationId: "app-1",
      decision: "approve" as const,
    }));
    const governance = createGovernance([createApplication()], [createMember()], decideApplication);
    const { model, unmount } = await mountModel(governance, "u-1");

    await model.handleDecide("app-1", true);
    await flushPromises();

    expect(decideApplication).toHaveBeenCalledWith("app-1", true);
    expect(model.pageError.value).toBe("");
    // 审批成功后重新拉取申请列表。
    expect(governance.forChannel("cid-ann").listApplications).toHaveBeenCalledTimes(2);

    unmount();
  });
});
