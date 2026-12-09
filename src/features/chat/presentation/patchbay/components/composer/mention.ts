/**
 * @fileoverview mention.ts
 * @description chat｜composer：@ 提及触发、草稿回填与候选列表的纯逻辑（不依赖 Vue / DOM，便于单测）。
 */

/** 提及候选（成员）最小结构。 */
export type MentionCandidateLike = {
  userId: string;
  displayName: string;
  avatar?: string;
};

/** 系统级提及类型。 */
export type SystemMentionType = "everyone" | "here";

/** 提及菜单行。 */
export type MentionMenuItem = {
  /** 稳定 key（成员用 userId，系统提及用类型）。 */
  key: string;
  kind: "member" | "system";
  /** 行内展示文案（成员名或 `@everyone`）。 */
  label: string;
  /** 回填草稿时使用的名字（不含 `@`）。 */
  insertName: string;
  avatar?: string;
  /** 不可选（系统提及仅管理员可用）。 */
  disabled: boolean;
  /** 选中后交给宿主的提及载荷。 */
  mention: { userId: string; displayName: string; type?: SystemMentionType };
};

/** 触发态：草稿末尾的 `@查询词`。 */
export type MentionTrigger = {
  /** `@` 字符在草稿中的下标。 */
  atIndex: number;
  /** `@` 之后的查询词（可为空串）。 */
  query: string;
};

/** 仅在行首或空白后、且位于草稿末尾的 `@查询词` 才算触发态。 */
const TRIGGER_RE = /(^|\s)@([^\s@]*)$/;

/**
 * 判断草稿是否处于 @ 提及触发态。
 *
 * @param draft - 当前草稿文本。
 * @returns 触发态信息；不处于触发态时为 `null`。
 */
export function matchMentionTrigger(draft: string): MentionTrigger | null {
  const match = TRIGGER_RE.exec(draft);
  if (!match) return null;
  const query = match[2] ?? "";
  return { atIndex: draft.length - query.length - 1, query };
}

/**
 * 把草稿末尾的 `@查询词` 替换为 `@名字 + 空格`。
 *
 * 尾部空格保证替换后不再处于触发态，菜单不会立刻重开。
 *
 * @param draft - 当前草稿文本。
 * @param insertName - 插入的名字（不含 `@`）。
 * @returns 新的草稿文本；不处于触发态或名字为空时为 `null`。
 */
export function applyMentionToDraft(draft: string, insertName: string): string | null {
  const trigger = matchMentionTrigger(draft);
  if (!trigger) return null;
  const name = insertName.trim();
  if (!name) return null;
  return `${draft.slice(0, trigger.atIndex)}@${name} `;
}

/**
 * 判断角色是否允许发送系统级提及（@everyone / @here）。
 *
 * @param role - 当前用户在频道内的角色。
 * @returns 允许则为 `true`。
 */
export function isMentionAdminRole(role?: string): boolean {
  return role === "admin" || role === "owner";
}

/**
 * 构建提及菜单行：成员在前、系统提及在后，均按查询词过滤。
 *
 * @param input - 候选成员、当前角色与查询词。
 * @returns 菜单行数组。
 */
export function buildMentionMenuItems(input: {
  candidates: readonly MentionCandidateLike[];
  currentUserRole?: string;
  query: string;
}): MentionMenuItem[] {
  const normalized = input.query.trim().toLowerCase();
  const matches = (value: string): boolean => !normalized || value.toLowerCase().includes(normalized);

  const members: MentionMenuItem[] = input.candidates
    .filter((candidate) => matches(candidate.displayName) || matches(candidate.userId))
    .map((candidate) => {
      const displayName = candidate.displayName.trim() || candidate.userId;
      return {
        key: `member:${candidate.userId}`,
        kind: "member" as const,
        label: displayName,
        insertName: displayName,
        avatar: candidate.avatar,
        disabled: false,
        mention: { userId: candidate.userId, displayName },
      };
    });

  const isAdmin = isMentionAdminRole(input.currentUserRole);
  const systemTypes: SystemMentionType[] = ["everyone", "here"];
  const system: MentionMenuItem[] = systemTypes
    .filter((type) => matches(type))
    .map((type) => ({
      key: `system:${type}`,
      kind: "system" as const,
      label: `@${type}`,
      insertName: type,
      disabled: !isAdmin,
      mention: { userId: type, displayName: type, type },
    }));

  return [...members, ...system];
}

/**
 * 第一个可选行的下标。
 *
 * @param items - 菜单行数组。
 * @returns 下标；无可选行时为 `-1`。
 */
export function firstSelectableIndex(items: readonly MentionMenuItem[]): number {
  return items.findIndex((item) => !item.disabled);
}

/**
 * 按方向移动高亮行，跳过不可选行并循环。
 *
 * @param items - 菜单行数组。
 * @param current - 当前高亮下标。
 * @param delta - 方向：`1` 向下，`-1` 向上。
 * @returns 新的高亮下标；无可选行时为 `-1`。
 */
export function nextSelectableIndex(items: readonly MentionMenuItem[], current: number, delta: 1 | -1): number {
  if (items.length === 0) return -1;
  const start = current < 0 ? (delta === 1 ? -1 : 0) : current;
  for (let step = 1; step <= items.length; step += 1) {
    const index = (start + delta * step + items.length * step) % items.length;
    if (!items[index]?.disabled) return index;
  }
  return -1;
}
