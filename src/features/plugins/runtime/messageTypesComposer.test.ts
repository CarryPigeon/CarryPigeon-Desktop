/**
 * @fileoverview messageTypesComposer.test.ts
 * @description 发送类型的「组件单一来源」回归：注册发送类型后，domains 绑定上必有 composer，
 * 宿主渲染侧 `getBinding(domain).composer` 一定能取到组件——否则会复现
 * `no_composer_available` 降级（发送类型进了下拉却无法编辑）。
 */

import { describe, expect, it } from "vitest";
import type { Component } from "vue";
import type { Context } from "@cordisjs/core";
import type { PluginRuntimeEntry } from "@/features/plugins/domain/types/pluginTypes";
import { applyPlugin } from "./applyPlugin";
import { createServerRuntime } from "./createServerContext";

const COMPOSER = { name: "Composer" } as unknown as Component;
const OTHER_COMPOSER = { name: "OtherComposer" } as unknown as Component;

function runtimeOf(pluginId: string): PluginRuntimeEntry {
  return {
    serverId: "srv",
    pluginId,
    version: "1.0.0",
    entry: "index.js",
    permissions: ["ui"],
    providesDomains: [{ domain: "markdown", domainVersion: "1" }],
    minHostVersion: "0.0.0",
    entryApiVersion: 2,
    ipcPrefixes: [],
  };
}

function makeServer() {
  return createServerRuntime({
    serverSocket: "srv",
    serverId: "srv",
    getCid: () => "c1",
    getUid: () => "u1",
    getLang: () => "en_us",
  });
}

describe("发送类型的组件单一来源", () => {
  it("只注册 messageTypes.component（未调用 domains.composer）：绑定上仍有 composer", async () => {
    const server = makeServer();
    const plugin = {
      name: "p",
      inject: ["messageTypes"],
      apply(ctx: Context) {
        ctx.messageTypes?.register({ domain: "markdown", label: "Markdown", component: COMPOSER });
      },
    };

    await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtimeOf("p"),
      plugin,
    );

    // 组件被宿主回写进 domains 绑定：渲染侧不会落到降级提示分支。
    expect(server.registry.get("markdown")?.composer).toBe(COMPOSER);
    expect(server.messageTypesRegistry.list().map((item) => item.domain)).toEqual(["markdown"]);
  });

  it("已注册 domains.composer 后再注册 messageTypes：组件不被覆盖", async () => {
    const server = makeServer();
    const plugin = {
      name: "p",
      inject: ["domains", "messageTypes"],
      apply(ctx: Context) {
        ctx.domains.composer("markdown", COMPOSER);
        ctx.messageTypes?.register({ domain: "markdown", label: "Markdown" });
      },
    };

    await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtimeOf("p"),
      plugin,
    );

    expect(server.registry.get("markdown")?.composer).toBe(COMPOSER);
  });

  it("随后再调用 domains.composer：绑定被覆盖（后注册者生效）", async () => {
    const server = makeServer();
    const plugin = {
      name: "p",
      inject: ["domains", "messageTypes"],
      apply(ctx: Context) {
        ctx.messageTypes?.register({ domain: "markdown", label: "Markdown", component: COMPOSER });
        ctx.domains.composer("markdown", OTHER_COMPOSER);
      },
    };

    await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtimeOf("p"),
      plugin,
    );

    expect(server.registry.get("markdown")?.composer).toBe(OTHER_COMPOSER);
  });

  it("fiber 销毁后发送类型与绑定一并消失", async () => {
    const server = makeServer();
    const plugin = {
      name: "p",
      inject: ["messageTypes"],
      apply(ctx: Context) {
        ctx.messageTypes?.register({ domain: "markdown", label: "Markdown", component: COMPOSER });
      },
    };

    const applied = await applyPlugin(
      server.ctx,
      { serverSocket: "srv", registry: server.registry, messageTypesRegistry: server.messageTypesRegistry },
      runtimeOf("p"),
      plugin,
    );
    expect(server.messageTypesRegistry.list()).toHaveLength(1);

    await applied.dispose();
    expect(server.messageTypesRegistry.list()).toEqual([]);
  });
});
