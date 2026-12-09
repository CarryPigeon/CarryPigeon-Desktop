/**
 * @fileoverview plugins 运行时能力服务：messageTypes。
 * @description
 * 把「发送类型注册」暴露为插件可用的能力服务：插件注册成功后（且 manifest 同时声明了
 * 对应 domain），宿主的发送类型下拉才会出现该 domain。
 *
 * 组件单一来源：最终生效的输入组件由本服务解析——显式 `input.component` 优先，
 * 否则回退到 domains 绑定已有组件——并统一回写进 domains 绑定，
 * 保证宿主渲染侧 `getBinding(domain).composer` 一定能取到组件。
 */

import type { Context } from "@cordisjs/core";
import type { PluginRuntimeEntry } from "@/features/plugins/domain/types/pluginTypes";
import { isGuardDisposed, type RuntimeGuard } from "../guard";
import type { DomainsRegistry } from "../domainsRegistry";
import type { PluginMessageTypesRegistry } from "../messageTypesRegistry";
import type { PluginMessageTypesService } from "../types";

/**
 * 创建发送类型注册能力服务。
 *
 * @param registry 当前 server 的发送类型注册表。
 * @param domainsRegistry 共享 domain 注册表（承载输入组件）。
 * @param runtime 插件运行时条目（用于填充 pluginId / 版本与 manifest 声明）。
 * @param pluginCtx 插件 fiber 上下文（用于绑定自动清理）。
 * @param guard 运行时守卫。
 * @returns 发送类型注册服务。
 */
export function createMessageTypesService(
  registry: PluginMessageTypesRegistry,
  domainsRegistry: DomainsRegistry,
  runtime: PluginRuntimeEntry,
  pluginCtx: Context,
  guard: RuntimeGuard,
): PluginMessageTypesService {
  const pluginId = runtime.pluginId;
  return {
    register(input) {
      if (isGuardDisposed(guard, "messageTypes.register", pluginId)) {
        return () => {};
      }
      const cancel = registry.register(pluginId, runtime, input, (domain, raw) => {
        const bound = domainsRegistry.get(domain)?.composer;
        const explicit = raw?.component;
        const component = explicit ?? bound;
        if (!component) return undefined;
        // 组件单一来源：显式组件与已绑定组件不一致时，回写 domains 绑定。
        if (component !== bound) {
          domainsRegistry.setComposer(runtime, domain, component);
        }
        return component;
      });
      // 绑定到插件 fiber：fiber 销毁（停用/卸载/切服务器）时发送类型即刻消失。
      pluginCtx.effect(() => cancel);
      return cancel;
    },
  };
}
