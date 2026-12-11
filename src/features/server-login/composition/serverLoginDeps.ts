/**
 * @fileoverview serverLoginDeps.ts
 * @description
 * 「服务器登录」流程的 capability 适配层：把 server-connection / account / plugins
 * 的公共能力收敛成流程状态机需要的最小依赖集合。
 *
 * 约束：
 * - 只允许依赖其它 feature 的公共面（api / api-types），不 deep import；
 * - 本文件是 server-login feature 的 composition root。
 */

import { getAccountCapabilities } from "@/features/account/api";
import { getPluginsCapabilities } from "@/features/plugins/api";
import { getServerConnectionCapabilities } from "@/features/server-connection/api";
import type {
  ServerLoginCredential,
  ServerLoginRequiredPlugin,
  ServerLoginServerEntry,
  ServerLoginServerInfo,
  ServerLoginSignInResult,
} from "../api-types";
import type { ServerLoginFlowDeps } from "../application/serverLoginFlow";

const serverConnectionCapabilities = getServerConnectionCapabilities();
const accountCapabilities = getAccountCapabilities();
const pluginsCapabilities = getPluginsCapabilities();

/**
 * 创建流程状态机的默认依赖实现。
 *
 * @returns 流程依赖。
 */
export function createServerLoginDeps(): ServerLoginFlowDeps {
  function readDeclaredRequiredIds(serverSocket: string): readonly string[] {
    const snapshot = serverConnectionCapabilities.workspace.getSnapshot();
    if (snapshot.serverSocket !== serverSocket) return [];
    return snapshot.serverInfo?.requiredPlugins ?? [];
  }

  function readServerInfo(serverSocket: string): ServerLoginServerInfo | null {
    const snapshot = serverConnectionCapabilities.workspace.getSnapshot();
    if (snapshot.serverSocket !== serverSocket) return null;
    const info = snapshot.serverInfo;
    if (!info) return null;
    return {
      serverId: info.serverId,
      name: info.name,
      brief: info.brief ?? "",
      apiVersion: info.apiVersion ?? "",
      requiredPlugins: [...(info.requiredPlugins ?? [])],
    };
  }

  function createPluginsWorkspace(serverSocket: string) {
    return pluginsCapabilities.workspace.createCapabilities({
      getServerSocket: () => serverSocket,
      getRequiredPluginIds: () => readDeclaredRequiredIds(serverSocket),
    });
  }

  async function refreshRequiredPlugins(
    serverSocket: string,
  ): Promise<readonly ServerLoginRequiredPlugin[]> {
    const declared = readDeclaredRequiredIds(serverSocket);
    const workspace = createPluginsWorkspace(serverSocket);
    await workspace.refreshCatalog();
    await workspace.refreshInstalledAndRecheck(declared);
    const snapshot = workspace.getSnapshot();
    const declaredSet = new Set(declared);
    return snapshot.catalog
      .filter((entry) => entry.required || declaredSet.has(entry.pluginId))
      .map((entry) => {
        const state = snapshot.installedById[entry.pluginId];
        return {
          pluginId: entry.pluginId,
          name: entry.name,
          tagline: entry.tagline ?? "",
          version: pluginsCapabilities.catalog.resolveLatestVersion(entry),
          installed: Boolean(state?.currentVersion),
          enabled: Boolean(state?.enabled),
          failed: state?.status === "failed",
        };
      });
  }

  return {
    listServers(): readonly ServerLoginServerEntry[] {
      return serverConnectionCapabilities.workspace.listDirectory().map((rack) => ({
        serverSocket: rack.serverSocket,
        name: rack.name,
      }));
    },

    async connectServer(serverSocket: string): Promise<{ ok: boolean; error: string }> {
      const outcome = await serverConnectionCapabilities.workspace.activate(serverSocket, {
        connect: true,
        refreshInfo: true,
        connectOptions: { maxAttempts: 3 },
      });
      if (outcome.ok) return { ok: true, error: "" };
      return { ok: false, error: outcome.error?.message ?? "connect_failed" };
    },

    readServerInfo,

    refreshRequiredPlugins,

    async setPluginEnabled(
      serverSocket: string,
      pluginId: string,
      enabled: boolean,
      version: string,
    ): Promise<void> {
      const workspace = createPluginsWorkspace(serverSocket);
      await workspace.refreshCatalog();
      await workspace.refreshInstalled();
      const snapshot = workspace.getSnapshot();
      const entry = snapshot.catalog.find((item) => item.pluginId === pluginId);
      if (!entry) throw new Error(`Required plugin not found: ${pluginId}`);
      const state = snapshot.installedById[pluginId];
      if (!state?.currentVersion) {
        const outcome = await workspace.install(entry, version);
        if (!outcome.ok) throw new Error(outcome.error?.message ?? "plugin_install_failed");
        return;
      }
      if (enabled) {
        const outcome = await workspace.enable(pluginId);
        if (!outcome.ok) throw new Error(outcome.error?.message ?? "plugin_enable_failed");
        return;
      }
      const outcome = await workspace.disable(pluginId);
      if (!outcome.ok) throw new Error(outcome.error?.message ?? "plugin_disable_failed");
    },

    async sendVerificationCode(
      serverSocket: string,
      email: string,
    ): Promise<{ ok: boolean; cooldownSec: number; error: string }> {
      const outcome = await accountCapabilities
        .forServer(serverSocket)
        .sendVerificationCode(email, "LOGIN");
      if (outcome.ok) return { ok: true, cooldownSec: outcome.cooldownSec, error: "" };
      return { ok: false, cooldownSec: 0, error: outcome.error?.message ?? "verification_code_rejected" };
    },

    async signIn(
      serverSocket: string,
      credential: ServerLoginCredential,
    ): Promise<ServerLoginSignInResult> {
      const auth = accountCapabilities.forServer(serverSocket);
      const outcome =
        credential.method === "email"
          ? await auth.signInWithEmailCode(credential.email, credential.code)
          : await auth.signInWithPassword(credential.username, credential.password);
      if (outcome.ok && outcome.kind === "signed_in") {
        return { ok: true, kind: "signed_in" };
      }
      if (outcome.ok && outcome.kind === "required_setup") {
        return {
          ok: true,
          kind: "required_setup",
          missingPluginIds: [...outcome.missingPluginIds],
        };
      }
      if (outcome.ok) {
        return { ok: false, kind: "sign_in_rejected", error: "auth_sign_in_unavailable" };
      }
      return { ok: false, kind: "sign_in_rejected", error: outcome.error?.message ?? "sign_in_rejected" };
    },
  };
}
