/**
 * @fileoverview serverLoginStage.ts
 * @description 启动阶段的「服务器登录」上下文：由 main.ts 写入，StartupShell 读取。
 */
import { ref } from "vue";
import type { ServerLoginReason } from "@/features/server-login/api-types";

/**
 * 启动阶段的服务器登录请求。
 */
export type ServerLoginStageRequest = {
  /** 进入服务器登录流程的原因。 */
  reason: ServerLoginReason;
  /** 预填的服务器 socket（无服务器时为空）。 */
  serverSocket: string;
};

/** 当前待处理的服务器登录请求；为 `null` 表示启动流程未要求登录。 */
export const serverLoginStageRequest = ref<ServerLoginStageRequest | null>(null);

/**
 * 写入服务器登录请求。
 *
 * @param request - 登录请求上下文。
 */
export function setServerLoginStageRequest(request: ServerLoginStageRequest): void {
  serverLoginStageRequest.value = request;
}

/**
 * 清除服务器登录请求。
 */
export function clearServerLoginStageRequest(): void {
  serverLoginStageRequest.value = null;
}
