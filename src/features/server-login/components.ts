/**
 * @fileoverview server-login Feature 对外共享 UI 组件（跨 Feature 组件访问边界）。
 * @description
 * 集中管理 server-login feature 公开给其它 feature / app 层使用的 UI 组件。
 *
 * 约束：
 * - 仅 re-export presentation 组件，不包含业务逻辑；
 * - 跨 feature 导入应通过 `@/features/server-login/components`。
 */

export { default as ServerLoginSurface } from "./presentation/components/ServerLoginSurface.vue";
