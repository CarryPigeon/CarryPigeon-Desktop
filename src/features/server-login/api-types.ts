/**
 * @fileoverview server-login 稳定公共类型出口。
 * @description
 * 「服务器登录」流程（连接服务器 → 校验 server info → 账号登录）的跨 feature 公共类型。
 *
 * 约定：
 * - 流程状态只以 plain snapshot 形式对外，不透传 Vue 响应式对象；
 * - 步骤、原因与结果均为可判别联合，便于宿主（app 层）按类型分派。
 */

/** 服务器登录流程的三个步骤。 */
export type ServerLoginStep = "server" | "prepare" | "account";

/** 进入服务器登录流程的原因。 */
export type ServerLoginReason =
  /** 本地没有配置任何服务器。 */
  | "no_server"
  /** 服务器可用，但本地没有可用的登录会话。 */
  | "session_missing"
  /** 会话存在但鉴权失效（刷新后仍被拒绝）。 */
  | "session_invalid";

/** 面板形态：启动窗口裸态 / 运行期页面态。 */
export type ServerLoginMode = "startup" | "page";

/** 面板内可跳转的目标（页面态才允许使用跨页快捷入口）。 */
export type ServerLoginNavigateTarget = "servers" | "plugins" | "register";

/** 服务器目录条目。 */
export type ServerLoginServerEntry = {
  /** 服务器 socket 地址。 */
  serverSocket: string;
  /** 展示名称。 */
  name: string;
};

/** 服务器身份信息摘要（来自 server info）。 */
export type ServerLoginServerInfo = {
  /** 服务端稳定标识。 */
  serverId: string;
  /** 服务端名称。 */
  name: string;
  /** 服务端简介。 */
  brief: string;
  /** 服务端 API 版本。 */
  apiVersion: string;
  /** 服务端声明的必装插件 id 列表。 */
  requiredPlugins: readonly string[];
};

/** 必装插件条目（含本地安装/启用状态）。 */
export type ServerLoginRequiredPlugin = {
  /** 插件 id。 */
  pluginId: string;
  /** 插件名称。 */
  name: string;
  /** 插件一句话描述。 */
  tagline: string;
  /** 可安装的最新版本号。 */
  version: string;
  /** 是否已安装。 */
  installed: boolean;
  /** 是否已启用。 */
  enabled: boolean;
  /** 安装状态是否为失败。 */
  failed: boolean;
};

/** 账号登录凭证。 */
export type ServerLoginCredential =
  | { method: "email"; email: string; code: string }
  | { method: "password"; username: string; password: string };

/** 登录结果。 */
export type ServerLoginSignInResult =
  /** 登录成功（会话已写入，当前用户快照已同步）。 */
  | { ok: true; kind: "signed_in" }
  /** 服务端要求先补齐必装插件。 */
  | { ok: true; kind: "required_setup"; missingPluginIds: readonly string[] }
  /** 登录被拒绝。 */
  | { ok: false; kind: "sign_in_rejected"; error: string };

/** 流程状态快照。 */
export type ServerLoginState = {
  /** 当前步骤。 */
  step: ServerLoginStep;
  /** 当前流程绑定的服务器 socket（连接成功后才有值）。 */
  socket: string;
  /** 地址输入框内容。 */
  socketDraft: string;
  /** 本地服务器目录。 */
  servers: readonly ServerLoginServerEntry[];
  /** 当前服务器的 server info 摘要。 */
  serverInfo: ServerLoginServerInfo | null;
  /** 必装插件清单。 */
  requiredPlugins: readonly ServerLoginRequiredPlugin[];
  /** 未就绪的必装插件 id 列表。 */
  missingRequiredIds: readonly string[];
  /** 是否有进行中的动作（连接中 / 加载中 / 登录中）。 */
  pending: boolean;
  /** 流程级错误文案（连接失败等）。 */
  error: string;
  /** 账号步骤的内联提示文案。 */
  banner: string;
};

/** 服务器登录流程控制器。 */
export type ServerLoginFlow = {
  /** 读取当前状态快照。 */
  getState(): ServerLoginState;
  /**
   * 订阅状态变化。
   *
   * @param listener - 状态监听器（订阅时立即收到一次当前状态）。
   * @returns 取消订阅函数。
   */
  subscribe(listener: (state: ServerLoginState) => void): () => void;
  /**
   * 初始化流程上下文。
   *
   * @param options - 初始选项（预填的服务器 socket）。
   */
  init(options?: { socket?: string }): void;
  /** 更新地址输入框内容。 */
  setSocketDraft(value: string): void;
  /** 切换步骤。 */
  goto(step: ServerLoginStep): void;
  /**
   * 连接服务器并拉取 server info。
   *
   * @param socket - 目标服务器 socket；缺省时使用输入框内容。
   * @returns 连接成功返回 `true`。
   */
  connect(socket?: string): Promise<boolean>;
  /** 刷新必装插件清单与安装状态。 */
  refreshPrepare(): Promise<void>;
  /**
   * 安装 / 启用 / 禁用某个必装插件。
   *
   * @param pluginId - 插件 id。
   * @param enabled - 目标启用状态。
   * @param version - 安装时使用的版本号。
   */
  setPluginEnabled(pluginId: string, enabled: boolean, version: string): Promise<void>;
  /** 向当前服务器发送邮箱验证码。 */
  sendVerificationCode(email: string): Promise<boolean>;
  /**
   * 执行账号登录。
   *
   * @param credential - 登录凭证。
   * @returns 登录结果。
   */
  signIn(credential: ServerLoginCredential): Promise<ServerLoginSignInResult>;
};

/** server-login 对外能力契约。 */
export type ServerLoginCapabilities = {
  /**
   * 创建一条独立的服务器登录流程实例。
   *
   * 说明：每次进入流程都应创建新实例，避免启动窗口与页面态共享中间状态。
   */
  createFlow(): ServerLoginFlow;
};
