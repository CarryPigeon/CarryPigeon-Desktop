/**
 * @fileoverview server-login API 编译期契约检查。
 * @description
 * 该文件只用于 TypeScript 编译期检查 server-login 根 capability 入口的稳定契约。
 */

import { createServerLoginCapabilities, getServerLoginCapabilities } from "@/features/server-login/api";
import type { ServerLoginCapabilities, ServerLoginState } from "@/features/server-login/api-types";

export const serverLoginCapabilityContractCheck: ServerLoginCapabilities =
  createServerLoginCapabilities();

export const serverLoginCapabilityAccessorContractCheck: ServerLoginCapabilities =
  getServerLoginCapabilities();

export const serverLoginStateContractCheck: ServerLoginState = serverLoginCapabilityContractCheck
  .createFlow()
  .getState();
