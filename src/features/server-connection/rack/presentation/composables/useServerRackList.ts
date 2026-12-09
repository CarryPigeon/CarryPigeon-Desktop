/**
 * @fileoverview useServerRackList.ts
 * @description server-connection/rack｜页面编排：服务器目录视图模型。
 *
 * 职责：
 * - 搜索过滤（仅前端，不改变 store 内容与顺序）；
 * - 区分「选中项」（右栏详情/编辑对象）与「当前服务器」（工作区实际 socket）；
 * - 派生 TLS / 通知徽章所需的语义与色调。
 */

import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { currentServerSocket, serverRacks, type ServerRack } from "../store";

/** 编辑器模式：新增 or 编辑。 */
export type ServerRackEditorMode = "create" | "edit";

/** 表单草稿（新增/编辑两态共用）。 */
export type ServerRackDraft = {
  id: string;
  name: string;
  serverSocket: string;
  note: string;
  tlsPolicy: ServerRack["tlsPolicy"];
  tlsFingerprint: string;
  notifyMode: ServerRack["notifyMode"];
};

/** 徽章色调。 */
export type ServerRackBadgeTone = "neutral" | "muted" | "accent" | "info" | "warn";

/** TLS 策略语义。 */
export type ServerRackTlsKind = ServerRack["tlsPolicy"];

/** 通知模式语义。 */
export type ServerRackNotifyKind = ServerRack["notifyMode"];

/** TLS 徽章短文案对应的 i18n key。 */
export const TLS_BADGE_LABEL_KEYS: Record<ServerRackTlsKind, string> = {
  strict: "servers_badge_tls_strict",
  trust_fingerprint: "servers_badge_tls_fingerprint",
  insecure: "servers_badge_tls_insecure",
};

/** TLS 徽章说明对应的 i18n key（复用完整策略文案）。 */
export const TLS_BADGE_TITLE_KEYS: Record<ServerRackTlsKind, string> = {
  strict: "tls_policy_strict",
  trust_fingerprint: "tls_policy_trust_fingerprint",
  insecure: "tls_policy_insecure",
};

/** 通知徽章短文案对应的 i18n key。 */
export const NOTIFY_BADGE_LABEL_KEYS: Record<ServerRackNotifyKind, string> = {
  notify: "servers_badge_notify_notify",
  silent: "servers_badge_notify_silent",
  none: "servers_badge_notify_none",
};

/** 通知徽章说明对应的 i18n key（复用完整模式文案）。 */
export const NOTIFY_BADGE_TITLE_KEYS: Record<ServerRackNotifyKind, string> = {
  notify: "settings_recv_notify",
  silent: "settings_recv_silent",
  none: "settings_no_recv",
};

/**
 * 生成空白草稿。
 *
 * @returns 字段默认值齐全的草稿。
 */
export function createEmptyDraft(): ServerRackDraft {
  return {
    id: "",
    name: "",
    serverSocket: "",
    note: "",
    tlsPolicy: "strict",
    tlsFingerprint: "",
    notifyMode: "notify",
  };
}

/**
 * 由 rack 记录生成草稿（逐字段拷贝，避免直接改到 store 对象）。
 *
 * @param rack - 源 rack 记录。
 * @returns 独立草稿对象。
 */
export function draftFromRack(rack: ServerRack): ServerRackDraft {
  return {
    id: rack.id,
    name: rack.name,
    serverSocket: rack.serverSocket,
    note: rack.note,
    tlsPolicy: rack.tlsPolicy,
    tlsFingerprint: rack.tlsFingerprint,
    notifyMode: rack.notifyMode,
  };
}

/**
 * 计算 TLS 策略徽章色调。
 *
 * @param kind - TLS 策略。
 * @returns 徽章色调。
 */
export function tlsBadgeTone(kind: ServerRackTlsKind): ServerRackBadgeTone {
  if (kind === "insecure") return "warn";
  if (kind === "trust_fingerprint") return "info";
  return "neutral";
}

/**
 * 计算通知模式徽章色调。
 *
 * @param kind - 通知模式。
 * @returns 徽章色调。
 */
export function notifyBadgeTone(kind: ServerRackNotifyKind): ServerRackBadgeTone {
  if (kind === "notify") return "neutral";
  return "muted";
}

export type ServerRackListModel = {
  /** 搜索关键字。 */
  query: Ref<string>;
  /** 右栏当前编辑/查看的 rack id（新增态为空字符串）。 */
  selectedId: Ref<string>;
  /** 编辑器模式。 */
  editorMode: Ref<ServerRackEditorMode>;
  /** 过滤后的目录列表。 */
  visibleRacks: ComputedRef<ReadonlyArray<ServerRack>>;
  /** 右栏对应的 rack 记录。 */
  selectedRack: ComputedRef<ServerRack | null>;
  /** 判断 rack 是否为当前工作区服务器。 */
  isCurrent: (rack: ServerRack) => boolean;
  /** 选中某个 rack（进入编辑态）。 */
  selectRack: (id: string) => void;
  /** 进入新增态。 */
  startCreate: () => void;
};

/**
 * 创建服务器目录视图模型。
 *
 * @returns 视图模型。
 */
export function useServerRackList(): ServerRackListModel {
  const query = ref("");
  const selectedId = ref("");
  const editorMode = ref<ServerRackEditorMode>("edit");

  const visibleRacks = computed<ReadonlyArray<ServerRack>>(() => {
    const keyword = query.value.trim().toLowerCase();
    if (!keyword) return serverRacks.value;
    return serverRacks.value.filter(
      (rack) =>
        rack.name.toLowerCase().includes(keyword) ||
        rack.serverSocket.toLowerCase().includes(keyword),
    );
  });

  const selectedRack = computed<ServerRack | null>(
    () => serverRacks.value.find((rack) => rack.id === selectedId.value) ?? null,
  );

  /**
   * 判断 rack 是否为当前工作区服务器。
   *
   * @param rack - 服务器条目。
   * @returns 是当前服务器则为 `true`。
   */
  function isCurrent(rack: ServerRack): boolean {
    return rack.serverSocket === currentServerSocket.value.trim();
  }

  /**
   * 选中某个 rack（进入编辑态）。
   *
   * @param id - rack id。
   */
  function selectRack(id: string): void {
    selectedId.value = id;
    editorMode.value = "edit";
  }

  /** 进入新增态（右栏切换为空表单）。 */
  function startCreate(): void {
    selectedId.value = "";
    editorMode.value = "create";
  }

  /**
   * 保证选中项始终有效：条目被移除后回落到当前服务器或首项。
   */
  function ensureSelection(): void {
    if (editorMode.value === "create") return;
    if (serverRacks.value.some((rack) => rack.id === selectedId.value)) return;
    const current = serverRacks.value.find((rack) => isCurrent(rack));
    selectedId.value = (current ?? serverRacks.value[0])?.id ?? "";
  }

  watch([serverRacks, currentServerSocket], ensureSelection, { immediate: true });

  return {
    query,
    selectedId,
    editorMode,
    visibleRacks,
    selectedRack,
    isCurrent,
    selectRack,
    startCreate,
  };
}
