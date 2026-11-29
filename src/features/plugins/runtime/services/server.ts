/**
 * @fileoverview plugins 运行时能力服务：server 上下文。
 */

import type { PluginServerService } from "../types";

export type ServerServiceOptions = {
  serverSocket: string;
  serverId: string;
  /** 实时读取当前频道 id（由宿主 bridge 提供）。 */
  getCid(): string;
  /** 实时读取当前用户 id。 */
  getUid(): string;
  /** 实时读取当前界面语言。 */
  getLang(): string;
};

/**
 * 创建服务器上下文服务；频道、用户与界面语言均实时读取。
 */
export function createServerService(options: ServerServiceOptions): PluginServerService {
  return {
    serverSocket: options.serverSocket,
    serverId: options.serverId,
    getCid: () => options.getCid(),
    getUid: () => options.getUid(),
    get lang() {
      return options.getLang();
    },
  };
}
