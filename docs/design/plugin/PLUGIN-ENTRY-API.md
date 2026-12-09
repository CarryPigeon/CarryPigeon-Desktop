# 插件入口模块 API（Cordis v2 契约）

> 目标：定义客户端加载插件 ESM 所需的最小导出契约。
> 运行时内核与迁移背景见 `docs/design/plugin/CORDIS-MIGRATION.md`。

## 1. 入口模块约束（P0）

- 插件必须提供 ESM 入口（默认 `index.js`，由 `manifest.entry` 指定）。
- 插件安装后必须可直接执行；宿主不做二次编译/转译。
- 资源映射遵循 `app://plugins/<server_id>/<plugin_id>/<version>/...`。
- 入口 API 版本由 `plugin.json` 的 `entry_api_version` 声明：`2` 为本页契约；缺省/`1` 按旧契约加载（见 §4）。

参考：
- `docs/design/client/PLUGIN-PACKAGE-STRUCTURE.md`
- `docs/design/client/APP-URL-SPEC.md`

## 2. 必须导出（P0）

```ts
import type { Context } from "@carrypigeon/plugin-sdk"; // 实际路径见脚手架

export const name = "markdown";
export const manifest = { /* plugin.json 同源元数据，信息参考 */ };
export const inject = ["domains", "server"]; // 需要的能力服务

export function apply(ctx: Context): void {
  ctx.domains.renderer("markdown", MarkdownMessage);
  ctx.domains.composer("markdown", MarkdownComposer);
}
```

- `apply(ctx)`：同步执行插件装配（异步初始化用 `ctx.effect(async () => dispose)` 或 `ctx.on("ready", ...)`）。
- `inject`：声明需要的宿主能力服务；未授权的能力不会被注入（见权限门控）。

## 3. 能力服务（P0）

| 服务 | 触发权限 | 说明 |
| --- | --- | --- |
| `ctx.server` | 始终 | `{ serverSocket, serverId, getCid(), getUid(), lang }` |
| `ctx.storage` | 始终 | `get/set`（按 serverId + pluginId 隔离） |
| `ctx.domains` | 始终 | `renderer/composer/contract` 注册 |
| `ctx.ui` | `ui` | `mountOverlay` / `registerToolbarAction` / `registerSettingsItem` |
| `ctx.messageTypes` | `ui` | `register`：注册宿主发送类型（消息类型下拉项） |
| `ctx.network` | `network`（跨源另需 `network:external`） | 受控 `fetch`（支持 `@secret()` 头引用与 `timeoutMs`） |
| `ctx.secrets` | `secrets` | 密钥保管箱：`set/status/clear`（keyring 代持，只写不读） |
| `ctx.messages` | `messages:read` / `messages:send` | 当前频道读取 + 发送 |
| `ctx.ipc` | `invoke` / `events` | 受前缀白名单约束的 `invoke` / `onEvent` |

生命周期：
- 注册型资源（renderer/composer/overlay/toolbar/settings item/发送类型/事件订阅）随插件 fiber 自动释放；
- 其他清理用 `ctx.on("dispose", fn)` 或 `ctx.effect(() => dispose)`。

**统一「注册即显示」口径**：工具栏、发送类型、设置项三类宿主 UI 扩展点，
都只以「插件在运行时成功调用对应能力服务完成注册」作为显示依据；
manifest / 目录里的声明字段仅作元数据与校验，不决定宿主是否显示。

### 3.1 插件文案与工具栏动作

插件自身的业务文案随插件包发布，不注册到宿主词表。`ctx.server.lang` 实时返回用户选择的界面语言（`zh_cn` 或 `en_us`）；插件在渲染或文案回调中读取它，无需重新启用插件即可跟随切换。

工具栏动作的 `label` 是可见文本。仅显示图标时传 `label: ""`，并提供独立的 `ariaLabel`（字符串或返回字符串的无副作用回调）。宿主将其用于提示和无障碍名称，不根据动作 ID 翻译。

```ts
ctx.ui?.registerToolbarAction({
  id: "my-plugin.open",
  label: "",
  ariaLabel: () => ctx.server.lang === "en_us" ? "Open panel" : "打开面板",
  icon: PanelIcon,
  onClick: openPanel,
});
```

### 3.2 设置项注册（`ctx.ui.registerSettingsItem`）

宿主设置页会为每个**已启用**插件聚合一个「插件设置」分区，并在左栏提供**按插件区分的二级目录**与统一的左侧搜索（可搜到插件设置项的标题/说明/关键词，也能搜到插件本身）。插件只提供「元数据 + 控件组件」，卡片外壳、分组与错误边界由宿主负责。

```ts
import { defineComponent, h, ref } from "vue";

export function apply(ctx: Context) {
  const Mode = defineComponent({
    name: "MyPluginModeSetting",
    setup() {
      const mode = ref("auto");
      return () =>
        h("div", {}, [
          h("button", { onClick: () => (mode.value = "auto") }, "自动"),
          h("button", { onClick: () => (mode.value = "server") }, "仅服务端"),
        ]);
    },
  });

  const cancel = ctx.ui?.registerSettingsItem?.({
    id: "backend",                 // 插件内唯一；^[A-Za-z0-9._:-]{1,64}$
    title: () => ctx.server.lang === "en_us" ? "Backend" : "后端选择",
    description: () => ctx.server.lang === "en_us" ? "Choose where requests go" : "选择请求所走的通道",
    keywords: ["backend", "后端", "server", "服务端"],  // 追加搜索词（建议中英同义词）
    order: 10,                     // 越小越靠前
    component: Mode,
  });
  // cancel() 可提前反注册；不调用则随插件 fiber 销毁自动反注册。
}
```

约定与边界：
- **权限**：需要 manifest 声明 `ui` 权限（未授权时 `ctx.ui` 为 `undefined`）。
- **作用域**：设置项归属「当前 server」——只在注册它的 server 运行时内可见；停用/卸载插件或切换 server 后立即从设置页与搜索结果中消失。
- **id**：`^[A-Za-z0-9._:-]{1,64}$`；同插件内重复注册视为替换（旧的反注册函数不会误删新项）；单插件最多 **20** 项，超出忽略并记日志。
- **文案**：`title` / `description` 接受字符串或返回字符串的无副作用回调。插件应在回调中读取 `ctx.server.lang` 以跟随语言切换；宿主不翻译插件文本，仅用于展示与搜索。`keywords` 仍可同时提供中英文同义词。
- **展示名**：二级目录与分组卡标题用插件**显示名**（取自 manifest `display.locales` / 服务端 catalog），未声明时回退 `pluginId`——插件无需为设置项额外声明展示名。
- **搜索**：搜索索引同时收录插件设置项与插件分组条目（标题为显示名），因此搜插件名也能定位到该插件的设置分组。
- **持久化**：设置项自身的取值请用 `ctx.storage`（按 serverId + pluginId 隔离），宿主不保存插件设置值；敏感值（如 API Key）应经 `ctx.secrets` 写入系统凭据管理器，绝不落 KV 存储。
- **兼容性**：旧宿主可能没有 `registerSettingsItem`，即使存在也可能只支持字符串文案。面向旧宿主发布的插件应保留字符串输入并检查方法是否存在；使用文案回调的独立发布包应声明相应的 `min_host_version`。
- **样例**：内置 `ai-summary` 插件用该能力提供「AI 摘要后端」与「AI 服务提供方」两组设置项。

### 3.3 发送类型注册（`ctx.messageTypes.register`）

聊天输入区的「消息类型」下拉只显示**插件在运行时注册过的** domain。插件需要同时满足两点才会出现：

1. 在 `apply` 内调用 `ctx.messageTypes.register({ domain, label, ... })` 完成注册；
2. manifest 的 `provides_domains` 声明了同一个 `domain`（严格一致：任一不满足则不显示）。

`ctx.domains.composer` 只负责「该 domain 的输入组件」，**不构成显示条件**。

```ts
const composer = defineComponent({ ... });

ctx.domains.composer("markdown", composer);

// 发送类型注册（注册即显示）：注册后才会出现在输入区的类型下拉中。
ctx.messageTypes?.register({
  domain: "markdown",                        // 必须是 manifest provides_domains 中声明的 domain
  label: () => ctx.server.lang === "en_us" ? "Markdown" : "Markdown",
  domainVersion: "1",                        // 缺省取 manifest 声明值
  order: 10,                                 // 越小越靠前
  component: composer,                       // 缺省时回退到 ctx.domains.composer 已绑定的组件
});
```

约定与边界：

- **权限**：需要 manifest 声明 `ui` 权限（与工具栏、设置项同一档宿主 UI 扩展点权限）。
- **组件单一来源**：最终生效的输入组件由宿主统一写入 domain 绑定，因此凡在下拉中的 domain，
  宿主渲染侧一定能取到组件，不会落进「无可用输入组件」的降级提示。
- **作用域**：发送类型归属「当前 server」，停用/卸载插件或切换 server 后立即从下拉消失。
- **上限**：单插件最多 **10** 个发送类型，超出忽略并记日志。
- **兼容性**：v1 契约插件没有该能力；宿主会为其静态 `composers` 合成等价注册，
  但仍受 manifest 声明一致性约束。面向旧宿主发布的插件应检查方法是否存在。

## 4. 兼容性边界

- 网络能力仅能通过 `ctx.network` 获取：默认仅同源；跨源需 manifest 声明 `network:external`。
- 请求头值中的 `@secret(<name>)` 引用由宿主 Rust 侧从该插件的密钥保管箱解析替换；密钥明文不进入 WebView。
- 存储命名空间按 `server_id` 隔离，不允许跨服务器读写；密钥保管箱同样按 `server_id + plugin_id` 隔离。
- 插件资源引用应使用相对路径或 `new URL(rel, import.meta.url)`。
- 旧契约（`activate/deactivate` + 静态 `renderers/composers/contracts`）由宿主 legacy adapter 兼容，无需改写即可继续运行。

## 5. 关联文档

- Manifest：`docs/design/plugin/PLUGIN-MANIFEST.md`
- Composer 契约：`docs/design/plugin/PLUGIN-COMPOSER-UI.md`
- Cordis 迁移方案：`docs/design/plugin/CORDIS-MIGRATION.md`
