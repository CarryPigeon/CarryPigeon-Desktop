/**
 * @fileoverview serverLoginGuard 单测：登录待办路由守卫。
 */

import { describe, expect, it } from "vitest";
import { resolveServerLoginGuard } from "./serverLoginGuard";

describe("resolveServerLoginGuard", () => {
  it("没有待办：放行", () => {
    expect(resolveServerLoginGuard("/chat", false, false)).toBe(true);
  });

  it("有待办但目标不是聊天页：放行", () => {
    expect(resolveServerLoginGuard("/servers", true, false)).toBe(true);
    expect(resolveServerLoginGuard("/server-login", true, false)).toBe(true);
  });

  it("有待办且没有会话：改道到服务器登录页", () => {
    expect(resolveServerLoginGuard("/chat", true, false)).toEqual({ path: "/server-login" });
  });

  it("有待办但已有会话（如刚完成注册）：放行", () => {
    expect(resolveServerLoginGuard("/chat", true, true)).toBe(true);
  });
});
