# 客户端插件 UI 扩展点（草案）

目标：在不破坏核心聊天体验的前提下，让插件可以“插入 UI”，实现自定义消息输入与渲染。

## 0. 统一「注册即显示」模型（P0）

三类宿主 UI 扩展点共用同一套判定骨架——**唯一显示依据是插件在运行时成功注册**：

| 扩展点 | 注册入口 | 作用域 | 宿主渲染位置 |
| --- | --- | --- | --- |
| 工具栏动作 | `ctx.ui.registerToolbarAction` | 全局聚合（带 `pluginId` 归属） | 聊天头部 `PluginToolbarSlot` |
| 发送类型 | `ctx.messageTypes.register` | per-server | 输入区消息类型下拉 |
| 设置项 | `ctx.ui.registerSettingsItem` | per-server | 设置页「插件设置」分区（按插件分组的二级目录 + 分组卡）+ 插件详情页入口 |

共同不变量：

1. manifest / 目录里的声明字段只作元数据与校验，**不决定宿主是否显示**；
2. 归属信息（`pluginId` / `serverSocket`）由宿主在注册时注入，插件无法伪造；
3. 注册随插件 fiber 消亡：停用 / 卸载 / 切换 server 后对应 UI 同步消失；
4. apply 失败时该插件的注册必须全部回滚，不留半初始化条目。

## 1. 必备扩展点（P0）

### 1.1 Message Renderer（消息渲染）
- 入口：`renderers[domain] -> VueComponent`
- 输入：统一消息模型（mid/cid/uid/send_time/domain/domain_version/data/reply_to_mid?）
- 输出：渲染内容（可降级）

### 1.2 Message Composer（消息输入）
- 入口：`ctx.domains.composer(domain, VueComponent)`（注册输入组件）
- **出现于类型下拉的条件**：另行调用 `ctx.messageTypes.register({ domain, ... })`，
  且 manifest 声明了同一 domain（严格一致）——注册 composer 本身不构成显示条件
- 目标：提供比“schema 表单”更强的输入体验（例如公式面板、预览、模板）
- 宿主负责统一发送；插件只 emit submit payload（见 `docs/design/plugin/PLUGIN-COMPOSER-UI.md`）

## 2. 推荐扩展点（P1）
- Channel Panel：频道侧边栏 tab（例如 MC 在线列表、诗词索引）
- Settings Page：插件设置页（按服务器隔离）
- Slash Commands：输入框命令（例如 `/latex` 打开 composer）

## 3. 降级策略（必须）
- 未安装对应 renderer：显示 preview 或“需要插件”提示，不阻塞频道。
- composer 不可用：仍可发送 Core:Text。

