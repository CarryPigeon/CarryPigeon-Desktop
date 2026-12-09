/**
 * @fileoverview plugins 运行时：插件发送类型注册表（宿主共享）。
 * @description
 * 每个 server 一份，承载「插件 → 发送类型」的注册。插件通过 `ctx.messageTypes.register`
 * 写入，插件 fiber 销毁时由 `createMessageTypesService` 的 `ctx.effect` 自动反注册
 * （store 停用插件时另有 `unregister` 兜底）。
 *
 * 该注册表是纯数据（Map），只保存**元数据**；输入组件由 domains 绑定统一承载
 * （组件单一来源），因此凡出现在宿主发送类型下拉中的 domain 都必有 composer 组件，
 * 不会落进 `no_composer_available` 降级提示。
 *
 * 注册三道闸：
 * - G1 形状：`domain` 与 `label` 必须非空；
 * - G2 manifest 一致：`runtime.providesDomains[].domain` 必须包含该 domain；
 * - G3 组件齐备：必须能解析出输入组件（显式传入或已绑定到 domains）。
 */

import type { Component } from "vue";
import type {
  PluginMessageTypeContribution,
  PluginMessageTypeInput,
} from "@/features/plugins/domain/types/pluginRuntimeTypes";
import type { PluginRuntimeEntry } from "@/features/plugins/domain/types/pluginTypes";
import { createLogger } from "@/shared/utils/logger";

const logger = createLogger("pluginMessageTypesRegistry");

/** 单插件允许注册的发送类型上限（防止插件塞满宿主类型下拉）。 */
export const PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN = 10;

/** 发送类型缺省色彩变量轮转表（ext-a / ext-b / ext-c）。 */
const DEFAULT_COLOR_VARS = [
  "--cp-domain-ext-a",
  "--cp-domain-ext-b",
  "--cp-domain-ext-c",
] as const;

/**
 * 解析最终生效输入组件的回调。
 *
 * 由 `createMessageTypesService` 注入：查 domains 绑定，必要时把组件回写进去，
 * 使注册表本身不依赖 domains registry 实现。
 *
 * @param domain - 目标消息 domain。
 * @param input - 插件提交的注册声明。
 * @returns 解析出的输入组件；无法解析时返回 `undefined`（G3 不通过）。
 */
export type MessageTypeComponentResolver = (
  domain: string,
  input: PluginMessageTypeInput,
) => Component | undefined;

/**
 * 插件发送类型注册表（宿主共享，每 server 一份）。
 */
export type PluginMessageTypesRegistry = {
  /**
   * 注册/替换一个发送类型。
   *
   * @param pluginId - 注册方插件 id（宿主权威来源）。
   * @param runtime - 插件运行时条目（manifest 声明的权威来源）。
   * @param input - 发送类型声明。
   * @param resolveComponent - 输入组件解析回调。
   * @returns 反注册函数（幂等；重复调用无副作用）。
   */
  register(
    pluginId: string,
    runtime: PluginRuntimeEntry,
    input: PluginMessageTypeInput,
    resolveComponent: MessageTypeComponentResolver,
  ): () => void;
  /** 反注册某插件的全部发送类型（停用插件兜底清理）。 */
  unregister(pluginId: string): void;
  /** 列出全部发送类型（浅拷贝；按 order → pluginId → 注册序排序）。 */
  list(): PluginMessageTypeContribution[];
  /** 清空注册表（仅供测试重置）。 */
  clear(): void;
};

/** 规范化字符串（trim）。 */
function normalize(value: string | undefined): string {
  return String(value ?? "").trim();
}

/** 解析文案（支持回调形式；回调异常时降级为空串）。 */
function resolveText(value: string | (() => string) | undefined): string {
  try {
    const text = typeof value === "function" ? value() : value;
    return typeof text === "string" ? text.trim() : "";
  } catch {
    return "";
  }
}

/** 规范化排序值（非有限数按 0 处理）。 */
function normalizeOrder(value: number | undefined): number {
  const order = Number(value);
  return Number.isFinite(order) ? order : 0;
}

/**
 * 创建插件发送类型注册表。
 *
 * @param serverSocket - 该注册表所属的归一化 server key（写入每条记录，便于诊断与过滤）。
 * @returns 注册表实例。
 */
export function createPluginMessageTypesRegistry(serverSocket = ""): PluginMessageTypesRegistry {
  const ownerSocket = normalize(serverSocket);

  /** 存储项：含注册序号，用于稳定排序。 */
  type Entry = {
    readonly domain: string;
    readonly readLabel: string | (() => string);
    readonly domainVersion: string;
    readonly colorVar: PluginMessageTypeContribution["colorVar"];
    readonly order: number;
    readonly pluginId: string;
    readonly pluginVersion: string;
    readonly serverSocket: string;
    readonly seq: number;
  };

  const entries = new Map<string, Entry>();
  let seq = 0;

  /** 统计某插件当前已注册的发送类型数量。 */
  function countOf(pluginId: string): number {
    let count = 0;
    for (const entry of entries.values()) {
      if (entry.pluginId === pluginId) count += 1;
    }
    return count;
  }

  /**
   * 读取 manifest 声明的 domain 集合（G2 比对基准）。
   *
   * 说明：基准必须是 runtime entry 的 `providesDomains[].domain`（Rust 权威、
   * 与 `domainsRegistry.seed` 同源），不能用 catalog 的 `providesDomains[].id`。
   */
  function declaredDomains(runtime: PluginRuntimeEntry): Set<string> {
    const out = new Set<string>();
    for (const item of runtime.providesDomains ?? []) {
      const domain = normalize(item?.domain);
      if (domain) out.add(domain);
    }
    return out;
  }

  /** 读取 manifest 声明的 domain 版本（缺省兜底 "1.0.0"）。 */
  function declaredDomainVersion(runtime: PluginRuntimeEntry, domain: string): string {
    for (const item of runtime.providesDomains ?? []) {
      if (normalize(item?.domain) !== domain) continue;
      return normalize(item?.domainVersion) || "1.0.0";
    }
    return "1.0.0";
  }

  return {
    register(pluginId: string, runtime: PluginRuntimeEntry, input: PluginMessageTypeInput, resolveComponent: MessageTypeComponentResolver) {
      const id = normalize(pluginId);
      const domain = normalize(input?.domain);
      const label = resolveText(input?.label);

      // G1 形状校验
      if (!id || !domain || !label) {
        logger.warn("Action: plugins_message_type_invalid", {
          pluginId: id,
          domain,
          hasLabel: Boolean(label),
        });
        return () => {};
      }

      // G2 manifest 声明一致性校验：未声明则不注册（该发送类型不显示）。
      if (!declaredDomains(runtime).has(domain)) {
        logger.warn("Action: plugins_message_type_not_declared", {
          pluginId: id,
          domain,
        });
        return () => {};
      }

      // G3 组件齐备校验：解析最终输入组件（解析失败则不注册）。
      const component = resolveComponent(domain, input);
      if (!component) {
        logger.warn("Action: plugins_message_type_component_missing", {
          pluginId: id,
          domain,
        });
        return () => {};
      }

      const existing = entries.get(domain);
      if (!existing && countOf(id) >= PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN) {
        logger.warn("Action: plugins_message_type_limit_exceeded", {
          pluginId: id,
          domain,
          limit: PLUGIN_MESSAGE_TYPE_LIMIT_PER_PLUGIN,
        });
        return () => {};
      }

      seq += 1;
      const entry: Entry = {
        domain,
        readLabel: input.label,
        domainVersion: normalize(input.domainVersion) || declaredDomainVersion(runtime, domain),
        colorVar: input.colorVar ?? DEFAULT_COLOR_VARS[(seq - 1) % DEFAULT_COLOR_VARS.length],
        order: normalizeOrder(input.order),
        pluginId: id,
        pluginVersion: runtime.version,
        serverSocket: ownerSocket,
        seq,
      };
      entries.set(domain, entry);

      return () => {
        // 仅移除本次注册写入的项：同 domain 被后续注册替换后，旧取消函数不应误删新项。
        if (entries.get(domain) === entry) entries.delete(domain);
      };
    },

    unregister(pluginId: string): void {
      const id = normalize(pluginId);
      if (!id) return;
      for (const [domain, entry] of entries) {
        if (entry.pluginId === id) entries.delete(domain);
      }
    },

    list(): PluginMessageTypeContribution[] {
      const ordered = Array.from(entries.values()).sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        const byPlugin = a.pluginId.localeCompare(b.pluginId);
        if (byPlugin !== 0) return byPlugin;
        return a.seq - b.seq;
      });
      return ordered.map((entry) => ({
        domain: entry.domain,
        label: resolveText(entry.readLabel),
        domainVersion: entry.domainVersion,
        colorVar: entry.colorVar,
        order: entry.order,
        pluginId: entry.pluginId,
        pluginVersion: entry.pluginVersion,
        serverSocket: entry.serverSocket,
      }));
    },

    clear(): void {
      entries.clear();
      seq = 0;
    },
  };
}
