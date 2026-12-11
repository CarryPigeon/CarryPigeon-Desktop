/**
 * @fileoverview useServerLoginFlow.ts
 * @description server-login｜展示层：把流程控制器包装成 Vue 响应式模型。
 */

import { onScopeDispose, shallowRef, type ShallowRef } from "vue";
import { getServerLoginCapabilities } from "../../api";
import type {
  ServerLoginCredential,
  ServerLoginFlow,
  ServerLoginReason,
  ServerLoginSignInResult,
  ServerLoginState,
  ServerLoginStep,
} from "../../api-types";

/** 展示层模型的创建选项。 */
export type UseServerLoginFlowOptions = {
  /** 预填的服务器 socket。 */
  socket?: string;
  /** 进入流程的原因（用于面板提示）。 */
  reason?: ServerLoginReason;
};

/** 展示层可直接绑定的流程模型。 */
export type UseServerLoginFlowModel = {
  /** 当前流程状态。 */
  state: ShallowRef<ServerLoginState>;
  /** 底层流程控制器。 */
  flow: ServerLoginFlow;
  /** 更新地址输入框内容。 */
  setSocketDraft(value: string): void;
  /** 切换步骤。 */
  goto(step: ServerLoginStep): void;
  /** 连接服务器。 */
  connect(socket?: string): Promise<boolean>;
  /** 刷新必装插件状态。 */
  refreshPrepare(): Promise<void>;
  /** 安装 / 启用 / 禁用必装插件。 */
  setPluginEnabled(pluginId: string, enabled: boolean, version: string): Promise<void>;
  /** 发送邮箱验证码。 */
  sendVerificationCode(email: string): Promise<boolean>;
  /** 执行账号登录。 */
  signIn(credential: ServerLoginCredential): Promise<ServerLoginSignInResult>;
};

/**
 * 创建服务器登录流程的展示层模型。
 *
 * 说明：每次调用都会创建独立的流程实例，避免启动窗口与页面态共享中间状态。
 *
 * @param options - 创建选项。
 * @returns 展示层模型。
 */
export function useServerLoginFlow(options: UseServerLoginFlowOptions = {}): UseServerLoginFlowModel {
  const capabilities = getServerLoginCapabilities();
  const flow = capabilities.createFlow();
  const state = shallowRef<ServerLoginState>(flow.getState());

  const stop = flow.subscribe((next) => {
    state.value = next;
  });
  onScopeDispose(() => {
    stop();
  });

  flow.init({ socket: options.socket });

  return {
    state,
    flow,
    setSocketDraft: (value) => flow.setSocketDraft(value),
    goto: (step) => flow.goto(step),
    connect: (socket) => flow.connect(socket),
    refreshPrepare: () => flow.refreshPrepare(),
    setPluginEnabled: (pluginId, enabled, version) =>
      flow.setPluginEnabled(pluginId, enabled, version),
    sendVerificationCode: (email) => flow.sendVerificationCode(email),
    signIn: (credential) => flow.signIn(credential),
  };
}
