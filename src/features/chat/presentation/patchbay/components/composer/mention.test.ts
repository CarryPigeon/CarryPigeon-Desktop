/**
 * @fileoverview mention.test.ts
 * @description chat｜composer：@ 提及触发、草稿回填与菜单行的纯逻辑验证。
 */

import { describe, expect, it } from "vitest";
import {
  applyMentionToDraft,
  buildMentionMenuItems,
  firstSelectableIndex,
  isMentionAdminRole,
  matchMentionTrigger,
  nextSelectableIndex,
} from "./mention";

const CANDIDATES = [
  { userId: "u1", displayName: "Operator" },
  { userId: "u2", displayName: "Relay" },
];

describe("matchMentionTrigger", () => {
  it("行首 @ 进入触发态", () => {
    expect(matchMentionTrigger("@")).toEqual({ atIndex: 0, query: "" });
  });

  it("空白后的 @ 进入触发态并带查询词", () => {
    expect(matchMentionTrigger("hi @op")).toEqual({ atIndex: 3, query: "op" });
  });

  it("非空白字符后的 @ 不触发", () => {
    expect(matchMentionTrigger("hi@op")).toBeNull();
  });

  it("@ 之后出现空白即离开触发态", () => {
    expect(matchMentionTrigger("@op x")).toBeNull();
  });

  it("无 @ 不触发", () => {
    expect(matchMentionTrigger("hello")).toBeNull();
  });
});

describe("applyMentionToDraft", () => {
  it("把末尾 @查询词 替换为 @名字 + 空格", () => {
    expect(applyMentionToDraft("hi @op", "Operator")).toBe("hi @Operator ");
  });

  it("行首 @ 同样可替换", () => {
    expect(applyMentionToDraft("@", "Operator")).toBe("@Operator ");
  });

  it("替换后不再处于触发态（菜单不会立刻重开）", () => {
    const next = applyMentionToDraft("@op", "Operator");
    expect(next).not.toBeNull();
    expect(matchMentionTrigger(next as string)).toBeNull();
  });

  it("非触发态返回 null", () => {
    expect(applyMentionToDraft("hello", "Operator")).toBeNull();
  });

  it("名字为空白返回 null", () => {
    expect(applyMentionToDraft("@", "   ")).toBeNull();
  });
});

describe("buildMentionMenuItems", () => {
  it("空查询：成员在前、系统提及在后", () => {
    const items = buildMentionMenuItems({ candidates: CANDIDATES, currentUserRole: "member", query: "" });
    expect(items.map((item) => item.label)).toEqual(["Operator", "Relay", "@everyone", "@here"]);
    expect(items.map((item) => item.kind)).toEqual(["member", "member", "system", "system"]);
  });

  it("按查询词过滤成员", () => {
    const items = buildMentionMenuItems({ candidates: CANDIDATES, currentUserRole: "member", query: "op" });
    expect(items.map((item) => item.label)).toEqual(["Operator"]);
  });

  it("查询词只命中系统提及时仍可展示", () => {
    const items = buildMentionMenuItems({ candidates: CANDIDATES, currentUserRole: "owner", query: "every" });
    expect(items.map((item) => item.label)).toEqual(["@everyone"]);
    expect(items[0]?.disabled).toBe(false);
  });

  it("普通成员的系统提及不可选，管理员可选", () => {
    const member = buildMentionMenuItems({ candidates: [], currentUserRole: "member", query: "" });
    const owner = buildMentionMenuItems({ candidates: [], currentUserRole: "owner", query: "" });
    expect(member.every((item) => item.disabled)).toBe(true);
    expect(owner.every((item) => !item.disabled)).toBe(true);
  });

  it("系统提及的插入名不含 @", () => {
    const items = buildMentionMenuItems({ candidates: [], currentUserRole: "owner", query: "" });
    expect(items.map((item) => item.insertName)).toEqual(["everyone", "here"]);
    expect(items[0]?.mention).toEqual({ userId: "everyone", displayName: "everyone", type: "everyone" });
  });
});

describe("菜单键盘导航", () => {
  const items = buildMentionMenuItems({ candidates: CANDIDATES, currentUserRole: "member", query: "" });

  it("首个可选行是第一个成员", () => {
    expect(firstSelectableIndex(items)).toBe(0);
  });

  it("向下移动跳过不可选的系统提及并回绕", () => {
    expect(nextSelectableIndex(items, 0, 1)).toBe(1);
    expect(nextSelectableIndex(items, 1, 1)).toBe(0);
  });

  it("向上移动回绕到最后一个可选行", () => {
    expect(nextSelectableIndex(items, 0, -1)).toBe(1);
  });

  it("全部不可选时返回 -1", () => {
    const disabled = buildMentionMenuItems({ candidates: [], currentUserRole: "member", query: "" });
    expect(firstSelectableIndex(disabled)).toBe(-1);
    expect(nextSelectableIndex(disabled, -1, 1)).toBe(-1);
  });

  it("空列表返回 -1", () => {
    expect(nextSelectableIndex([], 0, 1)).toBe(-1);
  });
});

describe("isMentionAdminRole", () => {
  it("仅 admin / owner 视为管理员", () => {
    expect(isMentionAdminRole("admin")).toBe(true);
    expect(isMentionAdminRole("owner")).toBe(true);
    expect(isMentionAdminRole("member")).toBe(false);
    expect(isMentionAdminRole(undefined)).toBe(false);
  });
});
