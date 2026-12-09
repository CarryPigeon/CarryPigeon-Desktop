/**
 * @fileoverview 浏览器 Vite 预览 API 代理判定测试。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getDevProxiedApiBaseUrl,
  getDevProxiedWsUrl,
  shouldUseDevApiProxy,
} from "./devApiProxy";

const PAGE = "http://127.0.0.1:1420";

describe("shouldUseDevApiProxy", () => {
  beforeEach(() => {
    // 显式固定开发代理目标，避免断言受本机 .env 的 VITE_DEV_API_PROXY_TARGET 影响
    vi.stubEnv("VITE_DEV_API_PROXY_TARGET", "http://127.0.0.1:18080");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rewrites loopback CarryPigeon-Server from the Vite preview origin", () => {
    expect(
      shouldUseDevApiProxy("http://127.0.0.1:18080", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: true,
      }),
    ).toBe(true);
    expect(
      shouldUseDevApiProxy("127.0.0.1:18080", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: true,
      }),
    ).toBe(true);
    expect(
      shouldUseDevApiProxy("localhost:18080", {
        pageOrigin: "http://localhost:1420",
        isTauri: false,
        isDev: true,
      }),
    ).toBe(true);
  });

  it("does not rewrite loopback sockets when the dev proxy targets a remote server", () => {
    // 远端代理目标（RFC 5737 文档地址段）下，本机 socket 不应被改写到页面 origin
    vi.stubEnv("VITE_DEV_API_PROXY_TARGET", "http://203.0.113.10:8080");
    expect(
      shouldUseDevApiProxy("http://127.0.0.1:18080", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: true,
      }),
    ).toBe(false);
  });

  it("does not rewrite Tauri, production, remote hosts, or same-origin sockets", () => {
    expect(
      shouldUseDevApiProxy("http://127.0.0.1:18080", {
        pageOrigin: PAGE,
        isTauri: true,
        isDev: true,
      }),
    ).toBe(false);
    expect(
      shouldUseDevApiProxy("http://127.0.0.1:18080", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: false,
      }),
    ).toBe(false);
    expect(
      shouldUseDevApiProxy("https://chat.example.com", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: true,
      }),
    ).toBe(false);
    expect(
      shouldUseDevApiProxy("http://127.0.0.1:1420", {
        pageOrigin: PAGE,
        isTauri: false,
        isDev: true,
      }),
    ).toBe(false);
  });
});

describe("dev proxied urls", () => {
  it("builds same-origin HTTP and WS entries", () => {
    expect(getDevProxiedApiBaseUrl(PAGE)).toBe("http://127.0.0.1:1420/api");
    expect(getDevProxiedWsUrl(PAGE)).toBe("ws://127.0.0.1:1420/api/ws");
    expect(getDevProxiedWsUrl("https://localhost:1420")).toBe("wss://localhost:1420/api/ws");
  });
});
