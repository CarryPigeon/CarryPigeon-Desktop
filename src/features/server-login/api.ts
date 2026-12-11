/**
 * @fileoverview server-login Feature 对外公共 API。
 * @description
 * `server-login` 负责「服务器登录」流程（连接服务器 → 校验 server info → 账号登录）。
 *
 * 公共面分层：
 * - `api.ts`：动作与能力入口；
 * - `api-types.ts`：稳定公共类型；
 * - `routes.ts` / `components.ts`：页面与组件公共入口。
 */

import { createServerLoginFlow } from "./application/serverLoginFlow";
import { createServerLoginDeps } from "./composition/serverLoginDeps";
import type { ServerLoginCapabilities } from "./api-types";

/**
 * 创建 server-login capability 对象。
 *
 * @returns server-login 能力对象。
 */
export function createServerLoginCapabilities(): ServerLoginCapabilities {
  const deps = createServerLoginDeps();
  return {
    createFlow() {
      return createServerLoginFlow(deps);
    },
  };
}

let cachedServerLoginCapabilities: ServerLoginCapabilities | null = null;

/**
 * 获取应用级共享 server-login capability 对象。
 *
 * @returns server-login 能力对象。
 */
export function getServerLoginCapabilities(): ServerLoginCapabilities {
  cachedServerLoginCapabilities ??= createServerLoginCapabilities();
  return cachedServerLoginCapabilities;
}
