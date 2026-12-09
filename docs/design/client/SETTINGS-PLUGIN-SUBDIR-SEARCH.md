# 设置页插件二级目录与插件设置搜索（设计）

## 1. 背景与目标

设置页「插件设置」分区当前把当前 server 下所有插件注册的设置项**平铺**在右栏（每个插件一个分组卡），左栏只有一级分区导航（通用 / 业务 / 数据 / 插件设置 / 关于）。由此产生两个问题：

1. **插件多时无目录**：插件分组只能靠滚动定位，用户无法快速跳到某个插件的设置；
2. **搜索定位不到插件内部**：搜索索引虽已收录插件设置项的标题 / 说明 / 关键词 / 插件 id，但命中后只能切到「插件设置」分区，无法定位到**具体插件**下的**具体设置项**；结果行也只显示插件 id，可读性差。

目标：

- 左栏「插件设置」下新增**按插件区分的二级目录**，条目标题用插件**显示名**（如「AI 摘要」「主题切换」），缺失时回退 `pluginId`；
- 搜索框可检索**具体的插件设置**：命中插件设置项后自动定位到对应插件的二级目录并高亮该项；插件本身作为可搜索条目（搜插件名 / 插件 id 可命中该插件分组）。

不在本次范围：跨 server 的全局插件搜索；Rust 侧 IPC 变更；右栏「一次只显示一个分区」的 Tab 语义调整。

## 2. 适用范围

| 范围 | 对象 |
| --- | --- |
| 宿主前端 | `src/features/settings/**`（设置页编排、搜索索引、插件设置项读取） |
| 插件体系 | `src/features/plugins/**`（新增「插件展示名解析」跨 feature 能力） |
| 插件 SDK | 不改 `ctx.ui.registerSettingsItem` 契约（插件侧零改动） |
| 后端 | 不涉及（Rust 侧无变更） |

## 3. 核心约定 / 结论

### 3.1 二级目录是「目录跳转」，不是「面板过滤」

- 左栏二级条目点击后：切到「插件设置」分区 → 滚动到对应插件分组卡 → 一次性高亮（复用 `cp-settings__flash`）；
- 右栏**仍平铺展示全部插件分组**，不按二级条目过滤。

理由：右栏分区面板是 `v-show` 常驻挂载的 Tab 语义，插件控件不随切换重新挂载（不重复打 IPC、不重置编辑中的表单）。若改成「一个插件一个子面板」，需要引入嵌套 Tab 语义并改变面板生命周期，收益不抵风险。

### 3.2 二级条目不使用嵌套 tablist

左栏一级导航是 `role="tablist"` / `role="tab"`。二级条目是**页内定位**，语义用普通 `<button>` + `aria-current`，不引入嵌套 `role="tablist"`，避免与「一个 Tab 对应一个面板」的既有语义冲突。

「当前项」标记（`data-active` / `aria-current`）**只在「插件设置」分区处于激活态时显示**——切到其它分区后插件面板并未显示，若仍保留高亮会误导用户；该门控由 `activePluginSubnavId` 计算属性负责（`activeSectionId === "plugins" ? activePluginId : ""`）。

二级目录**可折叠**：「插件设置」导航项右侧放一个折叠开关（chevron-down / chevron-right），`aria-expanded` 表达展开态，默认展开。开关与导航项是兄弟节点（不能塞进 `<button>` 内），因此导航行用透明容器 `.cp-settings__navItem` 包裹——通用容器在无障碍树中透明，`tablist → tab` 的归属关系不受影响。折叠状态与分区切换相互独立。



DOM 结构上，一级导航渲染拆为「前置分区 / 插件设置 Tab / 后续分区」三段，二级目录紧贴「插件设置」Tab 之下，保证视觉嵌套与阅读顺序一致。

### 3.3 插件显示名解析（跨 feature 新能力）

显示名有两个来源，解析优先级：

1. **per-server catalog** 已加载条目 → `catalogById[pluginId].name`（`projectPluginCatalogEntryLocale` 已按当前语言投影）；
2. **自带插件静态 manifest** → `display.locales[locale].name`（`/plugins/<id>/manifest.json`，沿用 `localPluginManifest.ts` 的「另一语言回退」规则）；
3. 都未命中 → **不返回该 key，由调用方回退 `pluginId`**。

约束：解析失败只告警，不影响设置页渲染；首帧可能先显示 `pluginId`、解析完成后原地替换为显示名（子目录按钮宽度不固定，不产生布局跳动）。

### 3.4 搜索命中后的定位链路

搜索结果条目携带 `pluginId`（插件分组条目与插件设置项条目都有；内置项为空）。命中后：

1. `setActiveSection(entry.sectionId)` → 切到目标分区；
2. `activePluginId = entry.pluginId` → 同步左栏二级目录的当前项；
3. `scrollIntoView(block: "center")` + `flashSettingItem` → 滚动到锚点并高亮。

因为右栏平铺展示全部插件分组，目标锚点恒在 DOM 内，只需滚动 + 高亮，无需切换子面板。

### 3.5 插件分组也进入搜索索引

每个插件额外生成一条**分组级条目**：anchor = `plugin-group:<pluginId>`，标题为显示名，关键词含 `pluginId` 与显示名，标注为「插件分组」。这样搜「AI 摘要」或 `ai-summary` 都能命中该插件分组（点击跳到分组卡），同时其下的具体设置项也会因显示名进入匹配文本而一并命中。

排序：分组条目排在该插件各项之前（`order = groupIndex * 1000`），组内项 `order = groupIndex * 1000 + 100 + itemIndex`。

### 3.6 锚点与字符集

插件分组锚点 `plugin-group:<pluginId>` 与既有插件项锚点 `plugin:<pluginId>:<itemId>` 同样写入 `data-settings-item`，并经 `findSettingsAnchor` 以属性选择器命中。沿用既有约定：插件 id 需为安全字符集（`[A-Za-z0-9._:-]`）。字符集清洗加固列为可选后续项（P2），不在本次改动既有锚点格式。

## 4. 落地方式

### 4.1 plugins feature：新增展示名解析能力

契约（`src/features/plugins/api-types.ts`，挂在 `forServer()` 返回值上）：

``@ts
/**
 * 解析插件展示名（当前 server 作用域）。
 * @param pluginIds - 待解析的插件 id 列表。
 * @returns pluginId → 本地化显示名；未解析到的插件 id 不出现在结果中（调用方回退 pluginId）。
 */
resolvePluginDisplayNames(pluginIds: readonly string[]): Promise<Record<string, string>>;
``@

实现：新增 `src/features/plugins/application/pluginDisplayNames.ts`（经 `di/plugins.di` 取状态访问器，与 `workspaceService` 同路径），`src/features/plugins/internal/pluginDisplayNameAccess.ts` 为根入口转发；`src/features/plugins/api.ts` 负责接线。

### 4.2 settings feature：分组显示名 + 二级目录

- `usePluginSettings.ts`：`PluginSettingsGroup` 增加 `displayName`；新增 `displayNames` 与 `refreshDisplayNames()`；`ensureLoaded()` 并行触发运行时加载与展示名解析（均幂等、失败只告警）；语言切换时由页面触发重新解析。
- `settingsCatalog.ts`：新增 `settingsPluginGroupAnchor(pluginId)`。
- `settingsSearch.ts`：`SettingsSearchEntry` 增加 `pluginId` / `pluginLabel` / `kind`；`buildSettingsSearchEntries` 入参增加 `pluginGroups` 与显示名映射；生成插件分组级条目；插件项匹配文本追加显示名。
- `SettingsPage.vue`：
  - 左栏一级导航拆三段渲染 + 插件二级目录（`activePluginId` / `data-active` / `aria-current`；当前项标记由 `activePluginSubnavId` 门控，仅在插件分区激活时显示）；
  - 右栏每个 `PanelGroup` 挂 `data-settings-item="plugin-group:<pluginId>"`，组标题改为显示名，`#headAction` 槽用 `MonoTag` 显示插件 id；
  - `jumpToPluginGroup(pluginId)` 与 `jumpToResult()` 的插件分支按 3.4 链路执行；
  - 搜索结果 meta 行显示「显示名 · pluginId」，分组条目额外标注「插件分组」；
  - ≤900px 断点（左栏转横向换行）二级目录改为**横向 chip 行**而非隐藏——否则折叠开关会变成「可见但点击无反应」的失效控件；chip 行同样受折叠开关控制。

### 4.3 i18n

| key | zh_cn | en_us |
| --- | --- | --- |
| `settings_plugin_subnav_label` | 插件设置目录 | Plugin settings directory |
| `settings_plugin_group_kind` | 插件分组 | Plugin group |

### 4.4 改动清单

新增：

- `src/features/plugins/application/pluginDisplayNames.ts`（实现）
- `src/features/plugins/application/pluginDisplayNames.test.ts`（单测）
- `src/features/plugins/internal/pluginDisplayNameAccess.ts`（根入口转发）

修改：

- `src/features/plugins/api-types.ts` — 新增 `resolvePluginDisplayNames`
- `src/features/plugins/api.ts` — 能力面接线
- `src/features/settings/presentation/composables/usePluginSettings.ts` — `displayName` / `displayNames` / `refreshDisplayNames()`
- `src/features/settings/presentation/settingsCatalog.ts` — `settingsPluginGroupAnchor()`
- `src/features/settings/presentation/settingsSearch.ts` — 分组条目、显示名匹配、`kind`/`pluginId` 字段
- `src/features/settings/presentation/pages/SettingsPage.vue` — 二级目录、分组锚点与标题、搜索直达、`activePluginId`
- `src/app/i18n/messages/zh_cn.ts` / `en_us.ts` — 2 个新 key

测试：

- `src/features/settings/presentation/settingsSearch.test.ts`
- `src/features/settings/presentation/pages/SettingsPage.search.test.ts`
- `src/features/settings/presentation/composables/usePluginSettings.test.ts`
- `src/features/plugins/application/pluginDisplayNames.test.ts`

### 4.5 实施步骤

1. plugins 展示名能力 + 单测；
2. settings 数据层（分组显示名、搜索分组条目与显示名匹配）+ 单测；
3. 设置页 UI（二级目录、分组锚点与标题、搜索直达）；
4. i18n、文档同步、`pnpm run lint` / `pnpm run build` / `pnpm run test` 全量验证。

### 4.6 验收标准

- 插件设置分区左栏出现二级目录，标题为显示名，无显示名时显示 `pluginId`；
- 点击二级目录 → 切到插件设置分区 + 滚动到该分组卡 + 高亮 + 二级条目高亮；
- 搜索「AI 摘要」→ 结果含该插件分组条目与显示名命中的具体设置项；点击具体项 → 自动切分区 + 二级目录同步高亮 + 锚点高亮；
- 插件停用 / 卸载后，二级目录与搜索结果实时消失；
- 切换语言后显示名随之更新；无当前 server 时不出现插件分区与二级目录；
- `pnpm run lint`、`pnpm run build`、`pnpm run test` 全绿。

## 5. 风险与边界

| 风险 | 处理 |
| --- | --- |
| 插件 id 进入属性选择器值 | 沿用既有约定要求安全字符集；字符集清洗加固列为 P2 |
| 显示名异步解析晚于首帧 | 先显示 id，解析完成原地替换，不阻塞渲染 |
| catalog 未加载时服务器插件无显示名 | 解析时按需触发一次幂等 catalog 刷新（失败只告警），否则回退 id |
| 二级目录与搜索结果共用左栏空间 | 搜索激活时结果列表替换导航（一级 + 二级目录一并隐藏），与既有行为一致 |
| 滚动联动高亮（二级目录跟随滚动） | 依赖 IntersectionObserver，既有实现已移除该机制，本次**不做**，列为 P2 |

## 6. 变更记录

| 日期 | 版本 | 变更 |
| --- | --- | --- |
| 2026-12-09 | v1 | 初稿：二级目录落左栏、显示名解析、搜索定位链路 |

## 7. 相关链接

- `src/features/settings/README.md` — 设置域现状说明（分区切换 / 搜索 / 插件设置项）
- `src/features/plugins/README.md` — 插件设置项注册与投影链路
- `docs/design/client/PLUGIN-UI-EXTENSIONS.md` — 设置项扩展点契约
- `docs/design/plugin/PLUGIN-ENTRY-API.md` — 插件侧 `registerSettingsItem` 契约
- `docs/design/ui/solution-a-patchbay/ascii/10-设置页搜索与插件设置.txt` — 设置页布局与搜索交互基线
