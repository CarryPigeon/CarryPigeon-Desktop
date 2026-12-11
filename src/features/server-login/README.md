# `server-login`

## 定位

`server-login` 负责「服务器登录」流程：连接服务器 → 校验 server info → 账号登录。

它把这条流程从账号登录页里抽出来，成为一条**可复用**的流程：

- **启动态**：应用启动窗口内直接呈现（`StartupShell` 的 `server_login` 阶段）；
- **页面态**：运行期以 `/login`（或 `/server-login`）路由呈现。

流程绑定具体服务器：本地会话（`readAuthSession(socket)`）按 `server_socket` 隔离，
因此同一客户端可以登录多台服务器而互不干扰。

## 公开面

- capability 入口：`createServerLoginCapabilities()` / `getServerLoginCapabilities()`
- 动作与状态入口：`src/features/server-login/api.ts`
- 稳定公共类型：`src/features/server-login/api-types.ts`
- 页面入口：`src/features/server-login/routes.ts`（`ServerLoginRoute`）
- 组件入口：`src/features/server-login/components.ts`（`ServerLoginSurface`）

## 流程状态机

`application/serverLoginFlow.ts` 是纯 TypeScript 实现（不依赖 Vue / 路由 / Tauri），
只负责推进状态，所有 IO 通过注入的 `ServerLoginFlowDeps` 完成。

| 步骤 | 动作 | 成功迁移 | 失败处理 |
| --- | --- | --- | --- |
| `server` | 输入地址 → 连接 | `prepare` | 停留本步，内联展示分层错误 |
| `prepare` | 安装 / 启用必装插件 | 可进入 `account` | 停留本步，列出未就绪插件 |
| `account` | 验证码 / 账密登录 | `signed_in`（由宿主决定去向） | 停留本步，内联提示 |

登录成功**不在流程内部跳转路由**：流程只产出 `signed_in` 结果，
由宿主决定后续动作（启动态切 `ready` 阶段，页面态跳 `/chat`）。

## 子域边界

- `application/`：流程状态机与结果语义（纯逻辑，可单测）
- `composition/`：capability 适配层（server-connection / account / plugins → 流程依赖）
- `presentation/`：面板组件、步骤组件、composable 与共享样式

依赖方向：`server-login` → `server-connection/api` + `account/api` + `plugins/api`，
不反向依赖其它 feature 内部实现（见 `scripts/check-feature-boundaries.sh`）。

## 何时用哪一层

- 宿主要在启动窗口内完成登录 → 渲染 `ServerLoginSurface`（`mode="startup"`）并监听 `signed-in`
- 宿主要在运行期让用户重新登录 → 渲染 `ServerLoginSurface`（`mode="page"`）或直接路由到 `/server-login`
- 需要复用流程能力（如自定义步骤） → `getServerLoginCapabilities().createFlow()`

## 与账号登录的关系

- 账号鉴权能力仍由 `account` feature 提供：`forServer(socket).signInWithEmailCode / signInWithPassword`
- 会话写入与当前用户快照同步由 `account/auth-flow` 的 `loginSessionCoordinator` 完成
- `server-login` 只负责「以哪个服务器登录」与「登录前后要做什么」
