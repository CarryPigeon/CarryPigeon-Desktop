/**
 * @fileoverview serverLoginMessages.ts
 * @description 服务器登录流程的内部错误键 → 面向用户的本地化文案映射。
 *
 * 说明：
 * - 流程层只产出稳定的语义键（如 `missing_server_socket`），不产出文案；
 * - 未知键按原文展示（多为服务端返回的可读信息），不做二次包装。
 */

/** 本地化翻译函数。 */
export type ServerLoginTranslate = (key: string) => string;

/** 流程级错误键 → i18n 键。 */
const ERROR_MESSAGE_KEYS: Record<string, string> = {
  missing_server_socket: "server_login_error_missing_socket",
  connect_failed: "server_login_error_connect_failed",
  sign_in_rejected: "server_login_error_sign_in_rejected",
  auth_sign_in_unavailable: "server_login_error_sign_in_rejected",
  verification_code_rejected: "server_login_error_code_rejected",
};

/** 账号步骤提示键 → i18n 键。 */
const BANNER_MESSAGE_KEYS: Record<string, string> = {
  verification_code_sent: "server_login_code_sent",
  missing_server_socket: "server_login_error_missing_socket",
  sign_in_rejected: "server_login_error_sign_in_rejected",
};

function resolveMessage(
  raw: string,
  mapping: Record<string, string>,
  translate: ServerLoginTranslate,
): string {
  const key = String(raw ?? "").trim();
  if (!key) return "";
  const mapped = mapping[key];
  return mapped ? translate(mapped) : key;
}

/**
 * 把流程级错误转换为可展示文案。
 *
 * @param raw - 流程层产出的错误键或原始信息。
 * @param translate - i18n 翻译函数。
 * @returns 面向用户的文案。
 */
export function toServerLoginErrorText(raw: string, translate: ServerLoginTranslate): string {
  return resolveMessage(raw, ERROR_MESSAGE_KEYS, translate);
}

/**
 * 把账号步骤提示转换为可展示文案。
 *
 * @param raw - 流程层产出的提示键或原始信息。
 * @param translate - i18n 翻译函数。
 * @returns 面向用户的文案。
 */
export function toServerLoginBannerText(raw: string, translate: ServerLoginTranslate): string {
  return resolveMessage(raw, BANNER_MESSAGE_KEYS, translate);
}
