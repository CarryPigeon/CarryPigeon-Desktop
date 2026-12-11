/**
 * @fileoverview serverLoginGuard.ts
 * @description 启动阶段「服务器登录待办」未完成时的路由守卫判定。
 *
 * 背景：启动阶段可跳转到服务器管理 / 插件中心；用户若直接回到聊天页，
 * 而此时还没有任何有效会话，会出现「进了应用却无法登录」的死角。
 */

/** 守卫判定结果：放行返回 `true`，否则返回改道目标。 */
export type ServerLoginGuardDecision = true | { path: string };

/**
 * 判定一次路由跳转是否放行。
 *
 * @param toPath - 目标路径。
 * @param pending - 是否存在未完成的服务器登录待办。
 * @param hasSession - 当前服务器是否已有本地会话。
 * @returns 放行返回 `true`；否则返回改道目标。
 */
export function resolveServerLoginGuard(
  toPath: string,
  pending: boolean,
  hasSession: boolean,
): ServerLoginGuardDecision {
  if (!pending) return true;
  if (toPath !== "/chat") return true;
  if (hasSession) return true;
  return { path: "/server-login" };
}
