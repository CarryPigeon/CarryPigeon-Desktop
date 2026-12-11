/**
 * @fileoverview 启动阶段状态，供 main.ts 和 StartupShell.vue 共享，
 * 避免循环依赖。
 */
import { ref } from "vue";

export type StartupPhase = "initializing" | "server_login" | "ready" | "failed";

/**
 * 当前启动阶段。
 *
 * 说明：使用响应式状态而非一次性 Promise——启动流程需要支持
 * `initializing → server_login → ready` 的多段推进（服务器登录在启动窗口内完成）。
 */
export const startupPhase = ref<StartupPhase>("initializing");

/**
 * 推进启动阶段。
 *
 * @param phase - 目标启动阶段。
 */
export function setStartupPhase(phase: StartupPhase): void {
  startupPhase.value = phase;
}

/**
 * 当前启动阶段文案对应的 i18n 键。
 * 由初始化流程写入，StartupShell 读取并翻译展示。
 */
export const startupPhaseLabel = ref<string>("");

/**
 * 设置启动阶段文案键。
 */
export function setStartupPhaseLabel(label: string): void {
  startupPhaseLabel.value = label;
}
