# 插件 Manifest 规范（精简版）

> 目标：定义插件最小元数据，用于目录展示、安装校验、权限提示与契约发现。

## 1. 基本字段（P0）

- `plugin_id: string`（全局唯一）
- `name: string`
- `version: string`（SemVer）
- `min_host_version: string`（SemVer）
- `entry: string`（例如 `dist/index.js`）
- `permissions: string[]`
- `provides_domains: Array<{ domain: string; domain_version: string }>`：插件声明的 domain。
  该字段是**声明**而非显示开关——宿主按「manifest 声明 + 运行时注册」严格一致判定：
  声明了但插件未在运行时注册（如未调用 `ctx.messageTypes.register`）则不显示；
  运行时注册了但 manifest 未声明同样不显示。
- `description?: string`
- `author?: string`
- `entry_api_version?: number`：入口 API 版本。`2` = Cordis 契约（`apply(ctx)`）；缺省/`1` = 传统契约
  （`activate/deactivate` + 静态 `renderers/composers`）。
- `ipc_prefixes?: string[]`：`invoke` / `onEvent` 允许的命令/事件前缀（如 `voice_call:`）。
  缺省为空表示不授予 IPC 能力。**该字段以已校验的 `plugin.json` 为权威来源**；插件 JS 模块中的
  同名声明不会被采用。前端还会与宿主「可暴露命名空间」白名单求交，拒绝 `*` 等过宽前缀。

## 2. 权限口径（P0）

- `storage` 不需要声明：宿主默认提供按 `server_id` 隔离的存储能力。
- `network/clipboard/notifications` 等能力需显式声明。
- `network`：经 `ctx.network.fetch` 访问**当前 server origin**（Rust 侧强制同源）。
- `network:external`：允许 `ctx.network.fetch` 访问任意外部 http/https 目标
  （例如 OpenAI 兼容 provider、本地 Ollama）。属高危权限，安装/更新时需用户显式确认；
  外源请求使用系统证书校验（不继承聊天服务器自签 TLS 策略），重定向一律不跟随。
- `secrets`：插件密钥保管箱（`ctx.secrets`）。密钥写入系统凭据管理器
  （按 `server_id + plugin_id + name` 三段隔离），只写不读——插件无法回读明文；
  网络请求头值中的 `@secret(<name>)` 引用由宿主 Rust 侧解析替换，明文不进入 WebView。
  属高危权限，安装/更新时需用户显式确认。
- `invoke` / `events`：分别门控 `ctx.ipc.invoke` / `ctx.ipc.onEvent`；命令与事件均受
  `ipc_prefixes`（清单）+ 宿主可暴露命名空间白名单双重约束。
- `messages:read`：读取**当前频道**已载入的消息（供 AI 总结等面板型插件使用）。属高危权限，
  安装/更新时需用户显式确认；宿主只提供 `host.messages.readCurrentChannel()` 与
  `host.messages.loadMoreHistory()`，不接受任意 channelId，单次最多 500 条，
  且插件不得持久化消息正文。详见 `docs/design/client/PLUGIN-RUNTIME.md` §5.3。

## 3. Contract 交付（P0）

二选一：
- 内置：`contracts[]`
- 引用：`contract_refs[]`（包含 `schema_url` + `schema_sha256`）

## 4. 目录侧下载信息

由目录接口提供：
- `download.url`
- `download.sha256`

## 5. 随客户端分发的插件展示资料

自带插件可在其 `manifest.json` 中提供可选的 `display`。宿主读取分发的 `/plugins/<id>/manifest.json`，不需要执行插件入口，也不要求插件处于启用状态。

```json
{
  "display": {
    "locales": {
      "zh_cn": { "name": "示例插件", "tagline": "功能摘要", "description": "详细说明", "usage": "从聊天工具栏打开。" },
      "en_us": { "name": "Example plugin", "tagline": "Short summary", "description": "Full description", "usage": "Open it from the chat toolbar." }
    },
    "showSettings": true
  }
}
```

`usage` 缺失时不显示使用说明。`showSettings` 仅作**展示元数据**：宿主详情页的「打开设置」入口
以运行时注册为准——只有该插件在当前 server 真正注册了设置项（`ctx.ui.registerSettingsItem`）才显示入口，
manifest 声明不再决定入口显隐。这些字段不参与安装、权限或插件入口校验；不要求旧版第三方安装包修改 `plugin.json`。

## 6. 关联文档

- 入口导出：`docs/design/plugin/PLUGIN-ENTRY-API.md`
- 运行时：`docs/design/client/PLUGIN-RUNTIME.md`
- 包结构：`docs/design/client/PLUGIN-PACKAGE-STRUCTURE.md`
- Cordis 迁移方案：`docs/design/plugin/CORDIS-MIGRATION.md`
