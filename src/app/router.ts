import { createRouter, createWebHistory } from 'vue-router';
import { RegisterPage, RequiredSetupPage, UserInfoPage } from '@/features/account/routes';
import { ServerLoginRoute } from '@/features/server-login/routes';
import { ChatMainPage, ChannelInfoPage, ChannelMembersPage, JoinApplicationsPage, ChannelBansPage, ChannelAuditLogsPage } from '@/features/chat/public/routes';
import { PluginCenterPage, DomainCatalogPage, PluginDetailPage } from '@/features/plugins/routes';
import { SettingsPage, EmojiManagePage } from '@/features/settings/routes';
import { ServerManagerPage } from '@/features/server-connection/routes';
import { FileManagerPage } from '@/features/files/routes';
import { aboutRoutes } from '@/features/about/routes';
import { clearServerLoginStageRequest, serverLoginStageRequest } from '@/app/bootstrap/serverLoginStage';
import { resolveServerLoginGuard } from '@/app/bootstrap/serverLoginGuard';
import { getServerConnectionCapabilities } from '@/features/server-connection/api';
import { readAuthSession } from '@/shared/utils/localState';

// 子窗口/低频页面使用动态导入，减少首屏 JS 体积
const SavedMessagesPage = () => import('@/features/chat/message-flow/bookmark/presentation/SavedMessagesPage.vue');
const ChannelInfoPopoverView = () => import('@/features/chat/presentation/channel-info/ChannelInfoPopoverView.vue');
const UserPopoverPage = () => import('@/features/account/current-user/presentation/pages/UserPopoverPage.vue');
const TrayNotificationPopover = () => import('@/features/tray-notification/presentation/pages/TrayNotificationPopover.vue');

// 截图遮罩窗口
import ScreenshotOverlayRoutes from '@/features/screenshot/routes';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/chat' },
    // 核心页面 —— 较快展示
    { path: '/chat', component: ChatMainPage, name: 'chat' },
    { path: '/login', component: ServerLoginRoute, name: 'login' },
    { path: '/server-login', component: ServerLoginRoute, name: 'server-login' },
    { path: '/register', component: RegisterPage, name: 'register' },
    { path: '/required-setup', component: RequiredSetupPage, name: 'required-setup' },
    { path: '/user-info', component: UserInfoPage, name: 'user-info' },
    // 功能页面
    { path: '/servers', component: ServerManagerPage, name: 'servers' },
    { path: '/settings', component: SettingsPage, name: 'settings' },
    { path: '/settings/emoji', component: EmojiManagePage, name: 'settings-emoji' },
    { path: '/plugins', component: PluginCenterPage, name: 'plugins' },
    { path: '/plugins/domain-catalog', component: DomainCatalogPage, name: 'domain-catalog' },
    { path: '/plugins/detail/:pluginId', component: PluginDetailPage, name: 'plugin-detail' },
    { path: '/files', component: FileManagerPage, name: 'files' },
    { path: '/saved-messages', component: SavedMessagesPage, name: 'saved-messages' },
    { path: '/channel-info', component: ChannelInfoPage, name: 'channel-info' },
    { path: '/channel-members', component: ChannelMembersPage, name: 'channel-members' },
    { path: '/channel-applications', component: JoinApplicationsPage, name: 'channel-applications' },
    { path: '/channel-bans', component: ChannelBansPage, name: 'channel-bans' },
    { path: '/channel-audit-logs', component: ChannelAuditLogsPage, name: 'channel-audit-logs' },
    // 子窗口 / 弹窗路由 —— 用户触发时才加载
    { path: '/channel-info-popover', component: ChannelInfoPopoverView, name: 'channel-info-popover' },
    { path: '/user-info-popover', component: UserPopoverPage, name: 'user-info-popover' },
    { path: '/tray-notification-popover', component: TrayNotificationPopover, name: 'tray-notification-popover' },
    // 关于页面
    ...aboutRoutes,
    // 截图遮罩窗口
    ...ScreenshotOverlayRoutes,
    // catch-all 兜底
    { path: '/:pathMatch(.*)*', redirect: '/chat' },
  ],
});

/**
 * 登录待办守卫。
 *
 * 背景：启动阶段跳转到服务器管理 / 插件中心后，用户可能直接回到聊天页，
 * 而此时还没有任何有效会话——会出现「进了应用却无法登录」的死角。
 *
 * 规则：启动阶段的服务器登录尚未完成、且当前服务器没有本地会话时，
 * 进入聊天页一律改道到服务器登录页。
 */
router.beforeEach((to) => {
  const pending = Boolean(serverLoginStageRequest.value);
  const socket = getServerConnectionCapabilities().workspace.readSocket();
  const accessToken = socket ? String(readAuthSession(socket)?.accessToken ?? "").trim() : "";
  const decision = resolveServerLoginGuard(to.path, pending, Boolean(accessToken));
  if (decision === true) {
    // 已经登录（例如刚走完注册流程）：清掉待办标记，放行。
    if (pending && accessToken) clearServerLoginStageRequest();
    return true;
  }
  return decision;
});

export { router };

