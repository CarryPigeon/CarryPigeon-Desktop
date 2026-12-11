/**
 * @fileoverview startupState 单测：启动阶段机的多段推进。
 * @description
 * 回归背景：启动阶段原先是一次性 Promise，无法表达
 * `initializing → server_login → ready`（服务器登录在启动窗口内完成）。
 */

import { describe, expect, it } from "vitest";
import { setStartupPhase, setStartupPhaseLabel, startupPhase, startupPhaseLabel } from "./startupState";

describe("启动阶段状态", () => {
  it("支持 initializing → server_login → ready 的多段推进", () => {
    setStartupPhase("initializing");
    expect(startupPhase.value).toBe("initializing");

    setStartupPhase("server_login");
    expect(startupPhase.value).toBe("server_login");

    setStartupPhase("ready");
    expect(startupPhase.value).toBe("ready");
  });

  it("阶段文案键可读写", () => {
    setStartupPhaseLabel("startup_phase_server_login");
    expect(startupPhaseLabel.value).toBe("startup_phase_server_login");
    setStartupPhaseLabel("");
    expect(startupPhaseLabel.value).toBe("");
  });
});
