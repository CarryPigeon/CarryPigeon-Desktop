# 服务器登录流程（复用启动窗口）方案

> 状态：待评审
> 日期：2026-12-11
> 选型：**复用主窗口启动外壳**（`StartupShell` 启动阶段机）+ **完整流程**（连接 → 校验 → 账号登录）
> 涉及模块：`src/app/bootstrap`、`src/app/processes/session`、`src/features/server-connection`、`src/features/account`

---

## 0. 目标与范围

**目标**

新增一条独立的「服务器登录」流程（连接服务器 → 校验 server info → 账号登录），并在**应用启动窗口内**完成：未配置服务器时不再跳 `/login` 进聊天工作台外壳，而是让启动窗口自身切换到「服务器登录」阶段，用户在启动窗口里走完流程，登录成功后无缝进入聊天。

**在范围内**

- 启动阶段机扩展（新增 `server_login` 阶段），启动窗口外壳与阶段文案机制复用
- 新增 `server-login` feature：承载流程状态机、面板 UI、公共面
- 启动会话恢复改为返回 outcome，由 `main.ts` 决定进入哪个启动阶段
- 登录成功后的收尾（会话写入 → 当前用户快照 → 切 `ready` → 进 `/chat`）
- 「切换服务器 / 登出 / 清理工作区」后的再登录入口，统一复用同一面板
- `/login` 路由迁移到新流程，避免两套并存的登录实现
- i18n（中英双语）、单测与组件测试

**明确不在范围内**

- Rust / Tauri 侧改动：不新建窗口、不改窗口创建与 bounds 逻辑（本次是**主窗口内**的流程，不引入多窗口）
- 服务端接口与协议（`docs/api/*`）、TCP 握手与加密
- 必需插件门禁的业务规则本身（沿用现有 `checkRequiredSetup` / `updateMissingRequiredPlugins`）
- 视觉改版：沿用 `LoginPage.vue` 现有「无缝工作台」样式，只换承载位置与代码归属
- 注册流程（`/register`）的完整重写，仅需保证「注册完成后回到服务器登录的账号步」

---

## 1. 现状事实（改动依据）

| 现状 | 代码位置 | 问题 |
| --- | --- | --- |
| 启动序列：挂载 → 起运行时 lease → 选默认服务器 → 恢复会话 → `resolveStartup('ready')` | `src/main.ts:160-193` | 阶段推进全靠**一次性** Promise，无法中途切到可交互阶段 |
| 无服务器时直接 `router.replace("/login")` | `src/app/processes/session/api.ts:170-176` | 服务器登录发生在**聊天工作台外壳**里，启动窗口只显示 Logo + 转圈 |
| `startupPromise` 只能 resolve 一次（`resolve` 置 null） | `src/app/bootstrap/startupState.ts:9-18` | 「启动 → 服务器登录 → 启动完成」需要**可回退的阶段状态** |
| `StartupPhase` 只有 `initializing / ready / failed` | `src/app/bootstrap/startupState.ts:7` | 缺一个「等待用户完成服务器登录」的阶段 |
| 登录向导三步 `server → prepare → account` | `useLoginWizard.ts:13`、`LoginPage.vue` | 向导与 `router` 强耦合（登录成功即 `router.replace`），无法在启动阶段复用 |
| 连接步骤依赖 `useLoginConnection`（含 `onMounted` 自动连接） | `useLoginConnection.ts:100-125` | 启动阶段复用时不能依赖 `onMounted` 自动连接 |
| 登录成功后由 coordinator 写会话并同步用户快照 | `loginSessionCoordinator.ts:19-48` | 能力已具备，**不需要重写**，只需换触发方式 |
| 账号能力已按服务器维度切分 | `account/api.ts:46-77`（`forServer(socket)`） | 可直接用于服务器登录 |
| 会话按 `serverSocket` 隔离存储 | `loginSessionCoordinator.ts:24`（`writeAuthSession(socket, …)`） | 天然支持「一个客户端登录多个服务器」 |
| 登出 / 清工作区 / 删服务器后跳 `/login` | `ServerManagerPage.vue:347,393,407` | 与启动路径各写一套跳转，流程分叉 |
| 启动阶段文案已中英双语 | `src/app/i18n/messages/zh_cn.ts:347-353` | 沿用同一套键机制即可 |

**能力盘点（无需新建的部分）**

| 需要的能力 | 现有实现 | 复用方式 |
| --- | --- | --- |
| 连接服务器 + 拉 server info | `server-connection` → `workspace.activate/connect/refreshInfo`（`workspace/api.ts:182-338`） | 直接调用 |
| 服务器目录 / 当前服务器选择 | `workspace.readSocket / listDirectory / selectSocket` | 直接调用 |
| 账号登录（验证码 / 账密） | `account` → `forServer(socket).signInWithEmailCode / signInWithPassword` | 直接调用 |
| 会话持久化 + 用户快照同步 | `loginSessionCoordinator.finalizeSignedInSession` | 直接调用（不重复实现） |
| 必装插件门禁 | `forServer(socket).checkRequiredSetup` + `plugins` 能力 | 直接调用 |

> 结论：本次**不需要新增后端能力**，主要是「启动阶段机 + 流程归属」的重构。

---

## 2. 目标形态

### 2.1 启动阶段机

```
main.ts 启动序列
  └─ restoreStartupSession(router) → StartupSessionOutcome
       ├─ { kind: "restored" }                        → setStartupPhase('ready')
       ├─ { kind: "server_login_required", reason }   → setStartupPhase('server_login')
       │     reason: "no_server" | "session_invalid"
       └─ { kind: "failed" }                          → setStartupPhase('failed')

启动阶段：
  initializing ──▶ server_login ──(登录成功)──▶ ready
       │                │
       │                └──(连接失败/校验失败)──▶ 留在本阶段，面板内联提示
       └──(运行时 lease 获取失败)──▶ failed
```

`StartupShell` 的三态渲染扩展为四态，**外壳（背景、居中、失败重试）完全复用**，只替换内容：

| 阶段 | 渲染内容 |
| --- | --- |
| `initializing` | 现状不变：Logo + 转圈 + 阶段文案 |
| `server_login` | **新增**：`<ServerLoginSurface />`（Logo + 服务器登录面板） |
| `ready` | 现状不变：渲染 `router-view` |
| `failed` | 现状不变：错误 + 重试按钮 |

### 2.2 何时需要服务器登录（判定策略）

| 场景 | 现状 | 目标 |
| --- | --- | --- |
| 本地没有任何服务器配置 | 跳 `/login`（聊天外壳内） | `server_login` 阶段，预填空 socket |
| 有服务器、有有效会话 | 进 `/chat` | **不变**（最常见路径零改动） |
| 有服务器、会话鉴权失效（刷新后仍 401/403） | 清会话后静默进 `/chat`（频道列表空、提示"选择一个频道"） | `server_login` 阶段，预填当前 socket，提示"登录已过期，请重新登录" |
| 有服务器、但连不上（离线） | 进 `/chat`，顶栏显示离线 + 重连 | **保持不变**（离线不等于掉登录，强制登录是倒退） |

> 关键区分：**「没有服务器 / 登录失效」→ 需要登录**；**「服务器暂时不可达」→ 不需要登录**。

---

## 3. 复用点：具体复用了启动窗口的哪套逻辑

| 启动逻辑 | 复用方式 |
| --- | --- |
| `StartupShell.vue` 的窗口外壳（背景渐变、居中布局、失败重试） | 保留组件，新增 `server_login` 分支，只换 slot 内容 |
| `startupState.ts` 的阶段状态与阶段文案机制 | `startupPromise`（一次性）→ `startupPhase`（响应式 ref），新增 `setStartupPhase()` |
| `setStartupPhaseLabel()` 阶段文案 | 复用，新增 `startup_phase_server_login` 等键 |
| `main.ts` 的「阶段驱动」范式（每步写文案 → 推进阶段） | 复用，`restoreStartupSession` 改为返回 outcome，由 `main.ts` 决定进入哪个阶段 |
| 运行时 lease（`server-connection` / `plugins`） | 复用：`server_login` 阶段必须**在** lease 就绪之后才可达（否则连接能力不可用） |
| 主题 / 强调色 / i18n 装配（`main.ts` 首帧前写入 DOM） | 不变，服务器登录面板直接吃全局 token |

---

## 4. 新增 feature：`server-login`

### 4.1 为什么单独建 feature

流程横跨「服务器连接（`server-connection`）」与「账号鉴权（`account`）」。现有依赖方向是 `account → server-connection`（`account/auth-flow/integration/serverWorkspace.ts`），把流程塞进任一侧都会造成 feature 反向依赖或循环。故独立成 feature，只依赖两个 feature 的**公共面**（`api` / `api-types`），符合 `docs/架构设计.md` 的依赖规则，也能通过 `scripts/check-feature-boundaries.sh`。

### 4.2 目录结构

```
src/features/server-login/
  README.md                                  # 定位、公共面、边界说明
  api.ts                                     # 公共面：getServerLoginCapabilities()
  api-types.ts                               # 稳定类型：ServerLoginStep / ServerLoginOutcome / ServerLoginReason
  routes.ts                                  # 公共路由入口：ServerLoginRoute（页面态）
  application/
    serverLoginFlow.ts                       # 流程状态机（纯 TS，无 Vue），便于单测
    serverLoginOutcome.ts                    # outcome 构造 + 错误文案映射
  presentation/
    components/ServerLoginSurface.vue        # 面板外壳（启动窗口裸态 / 页面态共用）
    components/ServerLoginStepServer.vue     # 第 1 段：连接服务器 + server info 校验
    components/ServerLoginStepPrepare.vue    # 第 2 段：必装插件门禁
    components/ServerLoginStepAccount.vue    # 第 3 段：验证码 / 账密登录
    composables/useServerLoginFlow.ts        # 响应式包装（state + actions）
  typechecks/apiContractChecks.ts            # 契约类型守卫
```

### 4.3 依赖方向

```
app/（main.ts、StartupShell、processes/session）
   └─▶ @/features/server-login/routes        （只引公共入口）
server-login
   ├─▶ @/features/server-connection/api       （连接、目录、server info）
   ├─▶ @/features/account/api                 （forServer(socket).signIn*）
   └─▶ @/features/plugins/api                 （必装插件目录与安装状态）
```

### 4.4 公共面

```ts
// api-types.ts
export type ServerLoginStep = "server" | "prepare" | "account";
export type ServerLoginReason = "no_server" | "session_invalid";

export type ServerLoginOutcome =
  | { ok: true; kind: "signed_in"; serverSocket: string }
  | { ok: true; kind: "required_setup"; missingPluginIds: readonly string[] }
  | { ok: false; kind: "connect_failed"; error: string }
  | { ok: false; kind: "sign_in_rejected"; error: string }
  | { ok: false; kind: "missing_server_socket" };

// api.ts
export type ServerLoginCapabilities = {
  start(options?: { reason?: ServerLoginReason; socket?: string }): void;
  getSnapshot(): ServerLoginSnapshot;
  observeSnapshot(observer: (s: ServerLoginSnapshot) => void): () => void;
  connect(socket: string): Promise<ServerLoginOutcome>;
  installOrToggleRequiredPlugin(pluginId: string, version: string): Promise<void>;
  signInWithEmailCode(email: string, code: string): Promise<ServerLoginOutcome>;
  signInWithPassword(username: string, password: string): Promise<ServerLoginOutcome>;
};
```

> 对齐仓库既有约定：跨 feature 只暴露 plain snapshot / observer / command，不透传 Vue `ref`（参见 `server-connection/README.md`）。

---

## 5. 流程状态机

### 5.1 步骤与迁移

| 步骤 | 进入条件 | 用户动作 | 成功迁移 | 失败处理 |
| --- | --- | --- | --- | --- |
| `server` | 初始步骤 | 输入 socket → 点「连接」 | 连接成功且拿到 `server info` → `prepare` | 留在 `server`，内联展示分层错误（网络不可达 / 握手失败 / 版本不兼容 / TLS 校验失败） |
| `prepare` | `server` 成功 | 安装 / 启用必装插件 | 必装插件齐备 → 可进 `account` | 留在 `prepare`，列出未就绪插件 |
| `account` | `prepare` 通过 | 验证码或账密登录 | `signed_in` → 通知宿主（切 `ready` + 进 `/chat`） | 留在 `account`，内联 banner；`required_setup` → 回 `prepare` |

### 5.2 与现有 `useLoginWizard` 的差异

| 维度 | 现状 `useLoginWizard` | 目标 `useServerLoginFlow` |
| --- | --- | --- |
| 登录成功行为 | 直接 `router.replace(outcome.redirectTo)` | 返回 `signed_in` outcome，**由宿主决定**（启动阶段 → 切 `ready`；页面态 → 路由跳转） |
| 自动连接 | `onMounted` 里 best-effort 自动连 | 由宿主显式触发（启动阶段要等 lease 就绪后再连） |
| socket 解析 | 读 `authServerSocket` 全局单例 | 由 flow 持有本次流程的 socket（支持多服务器并行登录） |
| 错误文案 | 组件内 `banner` ref | outcome + 语义错误码，UI 层负责本地化 |
| 依赖 | `useLoginConnection` / `useLoginEmailAuth` / `useLoginPasswordAuth`（含 router） | 直接调用 `account.forServer(socket)` 与 `server-connection.workspace` |

### 5.3 流程的纯逻辑部分

`application/serverLoginFlow.ts` 只做状态推进与依赖编排，不含 Vue，便于 Vitest 直接覆盖：

```ts
export type ServerLoginFlowDeps = {
  connect(socket: string): Promise<ServerLoginOutcome>;
  checkRequiredSetup(socket: string): Promise<{ missing: readonly string[] }>;
  signIn(socket: string, credential: Credential): Promise<ServerLoginOutcome>;
};

export type ServerLoginFlowState = {
  step: ServerLoginStep;
  socket: string;
  serverInfo: ServerInfo | null;
  missingPluginIds: readonly string[];
  pending: boolean;
  error: string;
};
```

---

## 6. 关键改动

### 6.1 启动阶段状态：`startupState.ts`

```ts
export type StartupPhase = "initializing" | "server_login" | "ready" | "failed";

/** 当前启动阶段（响应式；启动 → 服务器登录 → 就绪 可双向推进） */
export const startupPhase = ref<StartupPhase>("initializing");

export function setStartupPhase(phase: StartupPhase): void {
  startupPhase.value = phase;
}
```

- 移除一次性 `startupPromise` / `resolveStartup`（仅 `StartupShell.vue` 与 `main.ts` 引用，改动面可控）
- `startupPhaseLabel` / `setStartupPhaseLabel()` 保持不变
- `StartupShell.vue`：`phase` 改为直接绑定 `startupPhase`，新增 `server_login` 分支渲染 `<ServerLoginSurface />`

### 6.2 启动会话恢复：`app/processes/session/api.ts`

```ts
export type StartupSessionOutcome =
  | { kind: "restored" }
  | { kind: "server_login_required"; reason: ServerLoginReason; serverSocket: string };

export async function restoreStartupSession(router: Router): Promise<StartupSessionOutcome>
```

- 去掉内部的 `router.replace("/login")`（改由 `main.ts` 按 outcome 推进阶段）
- 无服务器 → `{ kind: "server_login_required", reason: "no_server", serverSocket: "" }`
- 连接失败 → 仍按现状放行（进 `ready`，聊天页显示离线）
- 会话鉴权失效（刷新后仍 401/403）→ `{ kind: "server_login_required", reason: "session_invalid", serverSocket }`
  （现状是清空会话后静默进 `/chat`，用户看到"选择一个频道开始聊天"的空态——本方案改为明确要求重新登录）
- 为可测性：把当前模块级 capability 单例改为**可注入依赖**（默认仍用 `getServerConnectionCapabilities()`），便于单测覆盖上述矩阵

### 6.3 启动入口：`main.ts`

```ts
const outcome = await restoreStartupSession(router);
if (outcome.kind === "server_login_required") {
  setStartupPhaseLabel("startup_phase_server_login");
  setStartupPhase("server_login");
  serverLoginCapabilities.start({ reason: outcome.reason, socket: outcome.serverSocket });
} else {
  setStartupPhase("ready");
}
```

- 运行时 lease 获取失败仍是 `setStartupPhase('failed')`
- 无 Tauri runtime（纯前端 dev）分支保持 `setStartupPhase('ready')`

### 6.4 服务器登录面板：`server-login` feature

- 三个 step 子组件承载现有 `LoginPage.vue` 的三段 UI 与样式（`cp-login__*` 系列类名迁移过来）
- 面板对外只暴露一个出口：`onSignedIn(socket)`（由宿主注入）
  - 启动阶段宿主：`setStartupPhase('ready')` + `router.replace('/chat')`
  - 页面态宿主：`router.replace('/chat')`
- 连接错误分层文案沿用 `docs/design/ui/solution-a-patchbay/04-页面规格-登录与连接.md` 第 3 节的分类（网络不可达 / 握手失败 / 版本不兼容 / TLS 校验失败）

### 6.5 `/login` 路由与 `LoginPage.vue`

- `LoginPage.vue` 的三段 UI **迁入** `server-login` feature，`/login` 改为渲染同一 surface 的**页面态**（带 `cp-workspace` 外壳）
- 目标是**消除两套实现**：`LoginPage.vue` 收敛为薄壳（或直接删除并让 `/login` 指向 `ServerLoginRoute`）
- `RegisterPage.vue` 保留；注册成功后回到服务器登录的 `account` 步骤（需携带当前 socket）

### 6.6 切换服务器 / 登出后的再登录

| 触发点 | 现状 | 目标 |
| --- | --- | --- |
| `ServerManagerPage.vue:347`（删除当前服务器） | `router.replace("/login")` | 进入服务器登录面板（页面态） |
| `ServerManagerPage.vue:393`（登出当前服务器） | `router.replace("/login")` | 同上 |
| `ServerManagerPage.vue:407`（清理当前工作区） | `router.replace("/login")` | 同上 |
| 切换到另一台服务器但该服务器无会话 | 无专门处理 | 面板预填目标 socket |

> 这一组改动是「同一套流程、两种入口」的直接收益：启动时用**裸态**（无聊天外壳），运行期用**页面态**。

---

## 7. i18n

新增键（`zh_cn.ts` 与 `en_us.ts` 必须对齐，`src/app/i18n/__tests__/localeKeys.test.ts` 会校验）：

| 键 | 中文 | 英文 |
| --- | --- | --- |
| `startup_phase_server_login` | 正在准备服务器登录... | Preparing server sign-in... |
| `server_login_title` | 连接你的服务器 | Connect to your server |
| `server_login_step_server` | 连接服务器 | Connect server |
| `server_login_step_prepare` | 安装必要组件 | Required components |
| `server_login_step_account` | 登录账号 | Sign in |
| `server_login_reason_no_server` | 还没有配置服务器 | No server configured yet |
| `server_login_reason_session_invalid` | 登录已过期，请重新登录 | Session expired, please sign in again |
| `server_login_connect` | 连接 | Connect |
| `server_login_retry` | 重试 | Retry |
| `server_login_back` | 上一步 | Back |
| `server_login_next_account` | 下一步：登录账号 | Next: sign in |
| `server_login_connect_failed` | 连接失败 | Connection failed |

---

## 8. 测试计划

| 层级 | 用例 |
| --- | --- |
| 单测 · 启动状态 | `startupState.test.ts`：`initializing → server_login → ready` 可推进；重复设置幂等 |
| 单测 · 会话恢复 | `processes/session/api.test.ts`（新增，依赖注入）：无服务器 → `server_login_required/no_server`；连接失败 → `restored`（放行）；会话 401 → `server_login_required/session_invalid`；正常 → `restored` |
| 单测 · 流程状态机 | `serverLoginFlow.test.ts`：`server → prepare → account` 迁移；连接失败停留；`required_setup` 回退；`signed_in` 出口 |
| 单测 · 能力契约 | `typechecks/apiContractChecks.ts`：outcome 判别联合类型完备性 |
| 组件测试 | `ServerLoginSurface.test.ts`：三段渲染切换、连接失败内联提示、登录成功回调、必装插件未就绪时禁行 |
| 既有测试 | `settingsSearch.test.ts` 等无关用例不受影响；`pnpm run test` 全绿 |
| i18n | `localeKeys.test.ts` 双语对齐通过 |

**手工验收**

- [ ] 全新配置（清空服务器目录）启动 → 启动窗口直接出现服务器登录面板，无聊天外壳
- [ ] 连接失败 → 面板内联提示，可重试 / 换地址
- [ ] 连接成功 → 进入必装插件步 → 账号步 → 登录成功 → 无缝进入 `/chat`
- [ ] 已有有效会话启动 → 行为与现状完全一致（无回归）
- [ ] 服务器离线启动 → 进入聊天页显示离线态（不被强制登录）
- [ ] 会话过期启动 → 启动窗口提示"登录已过期"，预填当前服务器
- [ ] 服务器管理页登出当前服务器 → 回到同一面板（页面态）
- [ ] 中英双语切换后，服务器登录面板文案完整

---

## 9. 改动文件清单

| 文件 | 改动 |
| --- | --- |
| `src/app/bootstrap/startupState.ts` | 一次性 Promise → 响应式 `startupPhase`；新增 `setStartupPhase` |
| `src/app/bootstrap/StartupShell.vue` | 新增 `server_login` 分支渲染登录面板；阶段改为响应式绑定 |
| `src/app/processes/session/api.ts` | `restoreStartupSession` 返回 outcome；移除 `router.replace("/login")`；依赖可注入 |
| `src/main.ts` | 按 outcome 推进启动阶段；启动 `server-login` flow |
| `src/app/router.ts` | `/login` 指向新 surface（页面态）；可选新增 `/server-login` |
| `src/features/server-login/**`（新增） | feature 全量：公共面、流程状态机、三段面板组件、composable、README、契约守卫 |
| `src/features/account/auth-flow/presentation/pages/LoginPage.vue` | 三段 UI 迁出，收敛为薄壳（或删除） |
| `src/features/server-connection/rack/presentation/pages/ServerManagerPage.vue` | 三处 `router.replace("/login")` → 进入服务器登录面板 |
| `src/features/account/auth-flow/presentation/pages/RegisterPage.vue` | 注册完成回到服务器登录 `account` 步（携带 socket） |
| `src/app/i18n/messages/zh_cn.ts` / `en_us.ts` | 新增 12 组键 |
| `docs/design/ui/solution-a-patchbay/04-页面规格-登录与连接.md` | 补「服务器登录流程」小节，与实现对齐 |

---

## 10. 实施步骤

- [x] **Step 1**：`startupState.ts` 改为响应式阶段（`initializing / server_login / ready / failed`）+ `setStartupPhase`；`StartupShell.vue` 改为响应式绑定
- [x] **Step 2**：新建 `src/features/server-login` 骨架：`api.ts` / `api-types.ts` / `routes.ts` / `README.md` / `typechecks`
- [x] **Step 3**：实现 `application/serverLoginFlow.ts` 纯流程状态机 + 单测
- [x] **Step 4**：实现 `presentation/composables/useServerLoginFlow.ts` + 三个 step 组件 + `ServerLoginSurface.vue`（样式自 `LoginPage.vue` 迁移）
- [x] **Step 5**：`processes/session/api.ts` 改为返回 outcome（依赖可注入）+ 单测
- [x] **Step 6**：`main.ts` 接入：outcome → 阶段；启动阶段注入 `onSignedIn` 回调（切 `ready` + 进 `/chat`）
- [x] **Step 7**：迁移 `LoginPage.vue` → 同一 surface 的页面态；`/login` 路由切换；`RegisterPage` 回跳对齐
- [x] **Step 8**：`ServerManagerPage` 三处跳转改为进入服务器登录面板
- [x] **Step 9**：i18n 新增键（中英）；跑 `pnpm run typecheck && pnpm run test && pnpm run lint`
- [ ] **Step 10**：`pnpm run tauri dev` 实机走查（首次启动 / 会话过期 / 离线 / 登出再登录）
- [x] **Step 11**：更新 `04-页面规格-登录与连接.md` 与 `server-login/README.md`

---

## 11. 风险与回退

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| `startupPromise` 改造影响面超出预期 | 启动窗口空白 | 改造点仅 2 处（`main.ts`、`StartupShell.vue`），其余引用已在 Step 1 前用 grep 确认 |
| 启动阶段出现「登录面板 + 聊天页同时可见」 | 视觉割裂 | `server_login` 阶段**不渲染** `router-view`（StartupShell 只渲染面板），并在 Step 6 手工验收 |
| 会话失效判定过严 → 频繁要求重新登录 | 体验倒退 | 仅在**刷新后仍 401/403** 才判定失效；网络错误、服务端不可达一律保留本地会话 |
| 登录流程与 `LoginPage` 双实现并存 | 行为漂移 | Step 7 强制收敛为单一 surface；删除旧实现前先让 `/login` 指向新实现 |
| feature 循环依赖（`server-connection ↔ account`） | 边界检查失败 | 独立 `server-login` feature，只依赖两个 feature 的 `api` 公共入口；`pnpm run lint:feature:boundaries` 验收 |
| 启动耗时增加（多一次阶段切换） | 首屏变慢 | 阶段切换无网络往返；已登录用户路径**完全不变** |

**回退**：改动集中在新 feature + 启动编排，关闭 `server_login` 阶段（即 `restoreStartupSession` 一律返回 `restored`）即可退回现状。

---

## 12. 评审决议（2026-12-11 已确认）

1. **会话失效强制重新登录**：是（`reason: "session_invalid"`）；实现中另补 `session_missing`（服务器可连但无本地会话，同样要求登录）。
2. **`/login` 路由保留**：保留为新 surface 的页面态，并另加语义更明确的 `/server-login`（同一组件）。
3. **注册流程同批处理**：注册页沿用既有实现（注册成功直接进 `/chat`），只需保证服务器登录面板能跳到注册页。

---

## 13. 实现结果（2026-12-11 已落地）

**已完成**：Step 1 ~ 9、11；Step 10（`pnpm run tauri dev` 实机走查）待人工执行。

### 13.1 落地清单

| 区域 | 落地内容 |
| --- | --- |
| 新 feature | `src/features/server-login/`：`api-types.ts` / `api.ts` / `routes.ts` / `components.ts` / `README.md` / `application/serverLoginFlow.ts` / `composition/serverLoginDeps.ts` / `presentation/`（面板 + 三步骤组件 + composable + 共享样式 + 文案映射）/ `typechecks/apiContractChecks.ts` |
| app 层 | `bootstrap/startupState.ts`（一次性 Promise → 响应式阶段）、`bootstrap/serverLoginStage.ts`（新增）、`bootstrap/StartupShell.vue`（新增 `server_login` 阶段）、`processes/session/api.ts`（返回 outcome + 依赖可注入）、`main.ts`（按 outcome 推进阶段）、`router.ts`（`/login`、`/server-login`） |
| account 公共面 | `api-types.ts` / `api.ts`：`forServer(socket)` 新增 `signInWithEmailCode` / `signInWithPassword` |
| 迁移与清理 | 删除 `account/.../pages/LoginPage.vue` 与 `account/.../composables/useLoginWizard.ts`；`ServerManagerPage` 三处 `/login` 跳转改为 `/server-login` |
| i18n | 新增 `startup_phase_server_login`、`server_login_reason_*`、`server_login_error_*`、`server_login_code_sent`（中英） |
| 测试 | `serverLoginFlow.test.ts`（流程状态机）、`startupState.test.ts`（阶段推进）、`processes/session/api.test.ts`（启动决策矩阵）、`serverLoginGuard.test.ts`（登录待办守卫）、`ServerLoginSurface.test.ts`（三段流程 + `signed-in` 出口 + 连接失败内联提示） |

### 13.2 与原方案的差异

| # | 差异 | 原因 |
| --- | --- | --- |
| 1 | 新增 `session_missing` 原因 | 「服务器可连但本地无会话」同样需要登录；只按 `session_invalid` 判定会漏掉「加过服务器但从未登录」的用户 |
| 2 | `LoginPage.vue` 直接删除（未收敛为薄壳） | `/login` 直接指向新 surface，避免留下两套 UI 实现 |
| 3 | 共享样式抽到 `presentation/styles/_server-login.scss` | Vue scoped 样式不作用于子组件内部元素，三段 UI 的 `cp-login__*` 规则必须放进 partial 由各组件 `@use` |
| 4 | account 公共面新增两个登录方法 | 原 `forServer(socket)` 未暴露登录能力，`server-login` 无法 deep import `auth-flow/api` |
| 5 | 启动态跨页跳转前先结束启动阶段 | 启动态不渲染 `router-view`，直接 `router.push` 不会有任何界面变化 |
| 6 | 流程层只产出语义键，文案本地化放在展示层 | 流程状态机保持纯逻辑可单测；文案映射集中在 `presentation/serverLoginMessages.ts` |
| 7 | 流程注入依赖（`StartupSessionDeps`） | 让「启动决策矩阵」可在 Vitest 里覆盖真实分支，而不是只能靠手工点 |
| 8 | `no_server` 原因条只在「连接服务器」步显示 | 连上服务器后仍挂着"还没有配置服务器"与当前步骤矛盾；`session_missing` / `session_invalid` 说的是"需要登录"，全流程适用 |
| 9 | 补应用层路由守卫（`serverLoginGuard`） | 启动阶段跳去服务器管理 / 插件中心后，用户可能直接回聊天页；若此时没有会话会形成「进了应用却无法登录」的死角。守卫在无会话时把 `/chat` 改道到 `/server-login` |

### 13.3 验收结果

- `pnpm run typecheck` ✅
- `pnpm run test` ✅（157 个测试文件 / 1128 条用例全绿）
- `pnpm run lint` ✅（typecheck + docs + color literals + tokens）
- `scripts/check-feature-boundaries.sh` ✅（Git Bash；`server-login` 已被纳入公共入口检查）
- `scripts/check-log-standards.sh` ✅、`scripts/check-rust-standards.sh` ✅
- **视觉验证** ✅（浏览器 1280×720，`pnpm run dev`）：页面态（`/login`）与启动态三步均已渲染确认——玻璃面/居中列/胶囊按钮/分段控件/服务器信息卡/必装插件空态全部正常，无控制台报错。启动态经临时 dev 钩子触发，验完已撤销（`main.ts` diff 只剩方案内改动）
- `pnpm run tauri dev` 实机走查 ⏳（待人工：首次启动 / 会话过期 / 离线 / 登出再登录）
