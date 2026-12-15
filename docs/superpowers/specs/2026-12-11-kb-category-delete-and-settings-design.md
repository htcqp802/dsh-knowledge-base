# 知识库目录删除与配置面板 — 设计文档

- 日期：2026-12-11（v4，引入「上传模式 / 映射模式」双模式，对齐 v0.2.0 提交版本）
- 状态：已确认，待实施
- 涉及仓库：`dsh-knowledge-base`
- 基线：`6e866e8 feat: v0.2.0 文件夹监控同步 + 全格式解析 + 构建链自包含 + 面板主题跟随`

## 1. 背景与目标

两个需求：

1. **目录删除**：当前只能删除空目录（前端隐藏按钮、后端拒绝），需要支持删除非空目录。
2. **配置面板**：切块参数、存储路径、检索条数等硬编码值无法调整，需要在 DSH 设置面板里开放。

### 1.1 现状核实（按 v0.2.0 代码核对 + 端点实测）

| 项 | 现状 |
|---|---|
| `/api/kb/delete-category` | 只删空目录；`removeCategory` 见 `kb.ts` |
| UI 删除按钮 | 仅 `folder.files.length === 0` 时渲染（`KnowledgePanel.tsx`） |
| 切块参数 | `parse.ts` 硬编码 `CHUNK_MAX = 2000`（L41）、`MIN_CHUNK = 600`（L43） |
| 存储路径 | `kb.ts` 的 `kbRoot()`（L65）/ `kbPath()`（L71）固定 `$DSH_HOME/knowledge-base` |
| 检索条数 | `kb.ts` 硬编码 `LIMIT 50`（检索，L261/L267/L289）、`LIMIT 1000`（列表，L237） |
| 兜底分类名 | `kb.ts` 建表默认值（L78）、`index.ts`（L377）、`web.ts` 三处硬编码 `未分类` |
| 监控目录配置 | `folders` / `sync` **在工具行与 Web 行各声明一份**（`index.ts` L42-44、`web.ts` L45-47） |
| 构建链路 | 已自包含（v0.2.0），`npm run build` 含类型检查 |

**端点行为实测**（本轮，假 `req`/`res` 直接调 handler）：

| 场景 | 实测结果 |
|---|---|
| 新建空目录后删除 | 200，`{ deleted, categories: [] }` |
| 有 2 条目的目录，无 `force` | 400，`{ error: '目录下有条目，无法删除（请先移动或清空）' }` |
| 有 2 条目的目录，带 `force: true` | **仍 400**（当前实现完全忽略 `force`） |
| 拒绝后数据状态 | 2 条条目仍在，未误删 |

### 1.2 已确认的需求决策

| 决策点 | 结论 |
|---|---|
| 非空目录删除 | 连带删除目录内全部文件与条目，二次确认 |
| 配置面板位置 | DSH 设置面板新增「知识库」一节（`settings.section`） |
| 配置项范围 | 切块参数、存储路径、检索参数、维护开关、兜底分类名、**使用模式** |
| 存储路径语义 | 迁移现有数据到新路径 |
| 配置归属行 | 工具行 `knowledge-base` 为唯一权威 + 共享配置文件 |
| **使用模式** | **两种模式：上传模式（默认）/ 映射模式；模式可配置，决定内容是否可编辑** |

## 2. 核心概念：两种使用模式

这是本次设计的中心决策，从产品层面解决了「删了又回来」的问题。

### 2.1 模式定义

| 模式 | 定位 | 数据来源 | 内容可编辑性 |
|---|---|---|---|
| **上传模式**（`upload`，默认） | 用户自行管理目录与内容 | `kb_import` / Web 上传 | **完全可编辑**：新建/重命名/删除目录、移动/重命名/删除文件、删条目 |
| **映射模式**（`mirror`） | 知识库严格映射磁盘目录 | 监控目录自动扫描 | **只读**：目录与文件结构由磁盘决定，UI 不提供编辑入口 |

`mode` 是 `KbSettings` 的一个字段，默认 `'upload'`。

### 2.2 为什么需要这个区分

v2 设计的困境：监控目录是权威数据源，删掉的内容下一轮扫描会重新导入，于是「删除」在映射场景下没有意义。

分模式后问题自然消失：

- **上传模式下**没有扫描器参与，删除就是真删除，不存在复活 —— 这正是「用户自行管理」的语义。
- **映射模式下**内容只读，UI 根本不给删除按钮 —— 想改内容就去改磁盘文件，符合「严格映射」的语义。

比 v2 的「如实告知」「排除表」都更干净：不需要额外状态，也不会让用户困惑。

### 2.3 模式对功能的门控

| 功能 | 上传模式 | 映射模式 |
|---|---|---|
| 上传文件（Web / `kb_import`） | ✅ | ❌ 拒绝，提示改用磁盘同步 |
| 新建目录 | ✅ | ❌ 隐藏按钮 |
| 重命名目录 | ✅ | ❌ 隐藏按钮 |
| 删除目录（含级联） | ✅ | ❌ 隐藏按钮 |
| 移动文件 | ✅ | ❌ 隐藏按钮 |
| 重命名文件 | ✅ | ❌ 隐藏按钮 |
| 删除文件 | ✅ | ❌ 隐藏按钮 |
| 删除单个条目 | ✅ | ❌ 隐藏按钮 |
| AI 整理（分类/改名） | ✅ | ❌ 隐藏按钮 |
| 检索 / 浏览 | ✅ | ✅ |
| 监控目录同步 | — 不启用 | ✅ |
| 设置面板（切块/检索/存储等） | ✅ | ✅ |

**门控实现位置**：后端强制 + 前端隐藏，两层都要做：

- 后端：每个写操作端点查 `getSettings().mode`，映射模式下返回 `409 { error: '映射模式下内容只读' }`。这是真正的约束 —— 前端隐藏只是体验优化，不能作为安全边界。
- 前端：映射模式下隐藏所有写操作入口，顶部显示模式横幅（「本次为映射模式：内容来自磁盘，只读」）。

### 2.4 模式切换规则

| 场景 | 行为 |
|---|---|
| `upload` → `mirror` | 允许。已有上传内容保留（不自动清理）；扫描器开始接管配置目录。界面提示「已有上传内容不受影响，但新内容只从磁盘同步」 |
| `mirror` → `upload` | 允许。扫描器停止（释放 `fs.watch` 与定时器）；已同步内容保留为普通条目，此后可自由编辑 |
| 切换生效时机 | **需重启**（扫描器在 `apply()` 时构造，无法热插拔） |

模式切换必须重启，与 `folders` / `sync` / `dbPath` 一致。

### 2.5 与「删了又回来」的关系（v2 风险的处理结论）

v2 文档记录的「分类复活」现象，在分模式后**不再是问题**：

- 上传模式：无扫描器 → 删除为永久删除，无复活。
- 映射模式：内容只读 → 用户本就不应删除，UI 不提供入口。

因此 **v2 的方案 A（如实告知）/ 方案 B（排除表）/ 方案 C（拒绝删除）全部不再需要**。扫描器仍会在映射模式下「重新导入磁盘上存在而库中缺失的内容」，但这是映射模式的正确行为（磁盘是真相），不是缺陷。

唯一残留的边界情况：用户在映射模式下**手动删除了某个 source 的条目**（通过 `kb_delete` 工具，绕过 UI）。下一轮扫描会重新导入。这是工具层的语义，文档中说明即可；如需彻底禁止，可在工具层也做模式门控（见 2.3 表格，`kb_delete` 在映射模式下也应拒绝）。

## 3. 架构约束

当前架构（v0.2.0）影响本设计的部分：

1. **扫描器只在工具行实例化**（`index.ts`），Web 行只读 `kb_file` 表。
2. **分类可由目录结构推导**：`folders.ts` 的 `deriveCategory()`，子目录即分类。
3. **重扫保留用户分类**：`scanner.ts` 用 `getFileCategory()` 沿用现有分类。
4. **两行重复声明 `folders` / `sync`**：工具行与 Web 行各有一份，存在跑偏风险 —— 本设计把它并入共享配置文件解决（见第 4 节）。
5. **扫描器启动即扫描**：`scanner.start()` 在 `apply()` 中无条件调用。映射模式才应启动，上传模式应跳过。

### 3.1 上传模式下扫描器的处理

现在 `index.ts` 无条件 `new FolderScanner(...)` + `scanner.start()`。改为：

```ts
const settings = getSettings(config)
const scanner = settings.mode === 'mirror'
  ? new FolderScanner({ db, folders, sync: settings.sync, logger })
  : undefined
scanner?.start()
```

- 上传模式：不构造扫描器，不注册 `fs.watch`，不设定时器。
- `kb_folder_sync` / `kb_folder_status` 在上传模式下返回说明性信息（「当前为上传模式，未启用目录同步」），而不是报错。
- `dispose` 时 `scanner?.stop()`。

### 3.2 分类删除还要清理 `kb_file`

删除分类必须同时清理对应 `kb_file` 行，否则会留下「状态 ok、条目 0」的不一致记录（健康检查会报异常）。本文档按「连带清理」设计。

## 4. 配置存储分层

### 4.1 为什么要文件层

DSH 的 `settings` 服务按**插件行 id** 区分命名空间。本插件有两行，若仅用 volatile Config：

- 两行各有一份命名空间，设置面板只能写其中一行；
- 另一行读到的仍是自己的 Config，两行值可能不同；
- `folders` / `sync` 目前就是这种情况，已是实际隐患。

因此引入文件层，两行共读同一份：

```
DSH Config（cordis.patch.yml，两行各自声明）  ← 基础层：管理员入口，升级保留
        ↓ 首启动播撒默认值（config.json 不存在时）
$DSH_HOME/knowledge-base/config.json         ← 用户层：设置面板写，两行共读
```

读取规则：

- `config.json` 存在 → 逐字段以它为准；
- 不存在 → 用 Config 的值，并写入 `config.json` 作为初始快照；
- 写入只动 `config.json`，不直接改 profile patch。

### 4.2 文件层优先带来的副作用（已实测，必须告知用户）

首次启动会把 Config 的 `folders` / `sync` 播撒进 `config.json`。**此后修改 `cordis.patch.yml` 里的 `folders` 不再生效**，因为文件层优先。

实测确认（13 项断言）：

- 首次启动：Config 的 `folders: [{path: 'D:/我的文档'}]` 被写入 `config.json` ✓
- 之后改 YAML 为 `D:/别的目录` → 生效值仍是 `D:/我的文档` ✓（文件层优先）
- 通过设置面板改 `folders` → 立即生效 ✓
- 删除 `config.json` → 回到 Config 的值 ✓

这对用户的影响与应对：

| 用户想做的事 | 正确做法 |
|---|---|
| 首次配置监控目录 | YAML 或设置面板都行 |
| 之后改监控目录 | **走设置面板**（改 YAML 无效，除非删 config.json） |
| 想把配置完全交回 YAML 管理 | 删除 `$DSH_HOME/knowledge-base/config.json`，重启 |

设置面板的「监控目录」区会显示说明；`cordis.patch.yml` 的注释里也标注了「实际生效值以 config.json 为准（若存在）」。

### 3.2 为什么不直接改 profile patch

DSH 提供 `ctx.get('configEditor')` 可改自身配置行，但：

- 它作用于**单行**，无法一次同步两行；
- 该文件属于用户，含注释与 `!!js` 表达式，程序改写风险高；
- `practices.md` 要求「可调值放 Config」，本设计保留 Config 作为默认值与管理入口，符合其意图。

### 3.3 接口

```ts
/** 使用模式：上传模式（用户自管内容）/ 映射模式（严格映射磁盘，只读）。 */
export type KbMode = 'upload' | 'mirror'

export interface KbSettings {
  mode: KbMode                // 默认 'upload'
  chunkMax: number
  minChunk: number
  searchLimit: number
  listLimit: number
  defaultCategory: string
  dbPath: string              // 空字符串 = 默认位置
  folders: RawFolderConfig[]  // 仅映射模式生效
  sync: RawSyncConfig         // 仅映射模式生效
}

export function getSettings(baseline: unknown): KbSettings
export function updateSettings(patch: Partial<KbSettings>): KbSettings
export function settingsFilePath(): string
export const SETTINGS_DEFAULTS: KbSettings
```

### 3.4 `folders` / `sync` 并入文件层（已确认）

并入解决两行重复声明的隐患，也让设置面板能直接编辑监控目录。

- 两行重复声明的问题从根上消失；
- 设置面板可编辑监控目录，用户不必手改 YAML；
- 代价：新增「目录列表编辑」UI，且改动需重启扫描器（与 `mode` 一致）。

## 4. 配置项与生效方式

| 字段 | 类型 | 默认 | 生效 |
|---|---|---|---|
| `mode` | `'upload' \| 'mirror'` | `'upload'` | **重启**（扫描器构造时机决定） |
| `chunkMax` | number | 2000 | 立即 |
| `minChunk` | number | 600 | 立即 |
| `searchLimit` | number | 50 | 立即 |
| `listLimit` | number | 1000 | 立即 |
| `defaultCategory` | string | `未分类` | 立即 |
| `dbPath` | string | 空（默认路径） | **重启** |
| `folders` / `sync` | 配置对象 | 空 / 默认 | **重启**（扫描器在 `apply` 时构造） |

### 4.1 为什么 dbPath 必须重启

两行各持一个 `DatabaseSync` 句柄。热切换后工具行仍握旧库，网页导入写新库、agent 检索读旧库。

迁移语义固定四步：

1. 校验目标目录可写，且其中无同名 `kb.sqlite`（有则拒绝，避免覆盖）；
2. 复制当前 `kb.sqlite`（含 `-wal` / `-shm` 若存在）；
3. 写 `config.json` 的 `dbPath`；
4. 返回「需重启生效」，前端显示横幅。

`kbRoot()` 仍用于上传临时目录（`inbox/`），不随 `dbPath` 变化——避免迁移后临时文件与库分离。设计中明确：**`dbPath` 只改数据库位置，不改知识库根目录。**

### 4.2 参数校验

| 字段 | 约束 |
|---|---|
| `mode` | 必须是 `'upload'` 或 `'mirror'`，其他值回落 `'upload'` |
| `chunkMax` | 200–20000 |
| `minChunk` | 0–`chunkMax` |
| `searchLimit` | 1–500 |
| `listLimit` | 1–10000 |
| `defaultCategory` | 非空，≤ 100 字符 |
| `dbPath` | 空，或绝对路径且父目录存在可写 |

越界值返回 400 与具体原因，不落盘。`mode` 非法值不报错而是回落默认（避免配置文件手改出错导致插件不可用）。

### 4.3 与 `mergeSmallChunks` 的联动

现有合并熔断是 `CHUNK_MAX * 2`。改为 `chunkMax * 2`，跟着上限派生，不单独开放。

## 5. 目录级联删除（仅上传模式）

### 5.1 模式门控

映射模式下该端点直接返回 `409 { error: '映射模式下内容只读', mode: 'mirror' }`，不进入删除逻辑。

### 5.2 后端

`kb.ts` 新增：

```ts
export type DeleteCategoryResult =
  | { status: 'deleted'; entries: number; files: number; monitoredFiles: number }
  | { status: 'needs-confirm'; entries: number; files: number; monitoredFiles: number }
  | { status: 'not-found' }

export function deleteCategory(db: DatabaseSync, name: string, force: boolean): DeleteCategoryResult
```

行为：

- 统计该分类下条目数、去重来源文件数，以及其中属于监控目录的文件数（`kb_file.root_label <> ''`）；
- 分类既无条目也不在 `meta.custom_categories` → `not-found`；
- 有条目且 `force === false` → `needs-confirm` + 计数，不删任何东西；
- `force === true` 或本就为空 →
  1. 删除该分类全部条目并逐条同步 `kb_fts`；
  2. 删除这些 source 对应的 `kb_file` 行；
  3. 从 `meta.custom_categories` 移除该分类；
  4. 返回 `deleted`。

用返回值而非抛错表达三种结果，端点映射状态码，调用方无法忽略「需要确认」。

> 注：`monitoredFiles` 计数在上传模式下通常为 0（该模式没有扫描器）。保留该字段是为了：用户先跑过映射模式、后来切到上传模式时，库里仍有 `kb_file` 遗留行，此时如实反映「这条内容原本来自磁盘」对用户仍有价值。但上传模式下**不因此阻止或额外警告删除** —— 上传模式的语义就是用户说了算。

### 5.2 端点

`POST /api/kb/delete-category` 请求体：

```jsonc
{ "name": "产品手册", "force": true }
```

| 情形 | 状态 | 响应体 |
|---|---|---|
| 空目录 | 200 | `{ deleted, entries: 0, files: 0, monitoredFiles: 0, categories }` |
| 非空、未给 force | 409 | `{ error, needsConfirm: true, entries, files, monitoredFiles }` |
| 非空、force | 200 | `{ deleted, entries, files, monitoredFiles, categories }` |
| 目录不存在 | 404 | `{ error }` |

### 5.3 前端

**仅上传模式**：根视图每个目录都渲染删除按钮（不再限定空目录）。点击流程：

1. 先 `POST` 不带 `force`；
2. 收到 409 → 弹确认框：「删除目录「X」？将同时删除 N 个文件、M 个条目，此操作不可恢复。」
3. 用户确认 → 带 `force: true` 重发。

计数来自后端真实数据，不由前端估算。上传模式下文案不再需要「下次同步会重新导入」的警告 —— 没有扫描器，删了就是删了。

**映射模式**：不渲染删除/重命名/移动/新建按钮，顶部显示模式横幅。

## 6. 设置面板

新建 `src/client/SettingsPanel.tsx`，注册 `settings.section`：

- id：`knowledge-base`
- order：`50`
- label：locale 命名空间 `knowledge.base`，键 `settings.title`

分区：

| 区域 | 控件 | 说明 |
|---|---|---|
| **使用模式** | 单选：上传模式 / 映射模式 + 各自说明 | 切换需重启；差异见第 2 节 |
| 切块 | 单块上限、最小块 | 立即生效 |
| 检索 | 检索结果条数、列表条数 | 立即生效 |
| 归档 | 兜底分类名 | 立即生效 |
| 监控目录 | 目录列表（路径 + 名称 + 分类深度 + 递归开关）、增删行、忽略项 | **仅映射模式可编辑**，上传模式下置灰并说明 |
| 同步行为 | 实时监听开关、兜底重扫间隔、单文件大小上限、单次扫描上限、Python 路径 | 同上，仅映射模式 |
| 存储 | 当前数据库路径（只读）+ 新路径 + 「迁移到新路径」 | 立即生效 |
| 维护 | 「重建 FTS 索引」「库健康检查」（结果文字回显） | 立即生效 |

模式选择建议用带说明的单选卡片而非下拉框，因为这是本插件最关键的语义选择：

- 上传模式：「自己上传文件、自己管理目录与内容，内容可自由编辑」
- 映射模式：「知识库严格映射你指定的文件夹，内容只读，改动请直接改磁盘文件」

交互：

- 输入先存本地草稿，点「保存」一次提交；
- 校验失败在字段下方显示原因，不提交；
- 需重启的字段（`mode`、`folders`、`sync`、`dbPath`）改动后显示**一条合并横幅**，列出「哪些项需重启才生效」；
- 「恢复默认」按字段回填默认值。

### 6.1 UI 规范（v0.2.0 已确立，必须遵守）

v0.2.0 把知识库面板的 52 处硬编码色号全部替换为 `--dsw-alias-*` 主题令牌，实现 light/dark/system 自动跟随。设置面板必须沿用同一规范：

| 项 | 要求 |
|---|---|
| 颜色 | 只用 `var(--dsw-alias-*)` 令牌，禁止硬编码十六进制色号 |
| 圆角 | 用 `var(--dsw-radius-sm)` 等既有令牌 |
| 间距/字号 | 从 `KnowledgePanel.tsx` 现有同类控件复制，保持一致 |
| 字体 | 继承宿主，不指定 font-family |

已知可用的令牌（实测自 `KnowledgePanel.tsx`，v0.2.0 后硬编码色值残留 = 0）：

- 文本：`--dsw-alias-label-primary`、`--dsw-alias-label-secondary`、`--dsw-alias-label-tertiary`、`--dsw-alias-label-dimmed`、`--dsw-alias-label-primary-foreground`
- 边框：`--dsw-alias-border-l1`、`--dsw-alias-border-l2`、`--dsw-alias-border-l3`、`--dsw-alias-border-selected`
- 背景：`--dsw-alias-card-fill`、`--dsw-alias-fill-l1`、`--dsw-alias-interactive-bg-hover`、`--dsw-alias-button-primary-fill`、`--dsw-specific-input-major`
- 状态：`--dsw-alias-state-success-primary/tertiary`、`--dsw-alias-state-warning-primary/tertiary`、`--dsw-alias-state-error-primary/tertiary`、`--dsw-alias-state-business-primary/tertiary`
- 其他：`--dsw-alias-link`、`--dsw-radius-sm/md/lg`、`--dsw-shadow-lv1`

自检：实施完成后 grep 新增文件，确认无 `#[0-9a-fA-F]{3,6}` 形式的硬编码色值。

### 6.2 新增端点

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/kb/settings` | GET | 生效配置 + 默认值 + 数据库实际路径 + 条目/文件计数 |
| `/api/kb/settings` | POST | 保存配置（`migrate: true` 触发路径迁移） |
| `/api/kb/maintenance` | POST | `{ action: 'rebuild-fts' \| 'health-check' }` |

### 6.3 可达性（v0.2.0 复核）

`/api/kb/*` 由 Web 行注册；设置面板与知识库 tab 同属 Web 组合，端点始终可用。headless 组合不加载 client 半部，不存在「面板能开但端点 404」。

### 6.4 重建 FTS 与健康检查

`kb.ts` 导出 `rebuildFts(db)`：`delete-all` 后按 `kb` 表全量回填。

健康检查返回：条目数、FTS 行数、是否一致、`kb_file` 行数、状态为 ok 但条目为 0 的 source 数、`kb.sqlite` 大小、WAL 模式。

## 7. 构建链路（v0.2.0 已完成，本设计与它协作而非改造）

### 7.1 现状：阻塞已消除

v0.2.0 已把构建链改成自包含，**本设计不再需要改造构建**。原 v2 文档中「改造 tsdown/tsconfig、绕过 macOS 路径、esbuild 裸打包无类型检查」的整节内容作废。

现在的能力：

| 项 | 状态 |
|---|---|
| `tsconfig.json` | 自包含，无 macOS 路径，`include: ["src", "types-stubs"]` |
| `tsdown.config.ts` | 已删除 |
| `scripts/build.mjs` | esbuild 打 host + client，**并且跑 `tsc` 类型检查 + 生成 `.d.ts`** |
| `scripts/fetch-official-types.mjs` | 从本机 `app.asar` 提取官方包源码并编译 `.d.ts` |
| `types-stubs/client.d.ts` | 纯编译期类型包的最小声明 |
| `npm run build` | 实测通过：类型检查零错误，产出 `lib/index.js`、`lib/web.js`、`lib/client.js`、`lib/types/` |

关键差别：v2 假设「本机无法类型检查」，实际 `npm run build` 会先跑 `tsc --noEmit`，类型错误会直接阻断构建。这提高了质量门槛，也意味着**新增代码必须类型正确**。

### 7.2 对本设计的具体约束

1. **新增 `src/config.ts` 只依赖 `node:*`**，可直接用 `node --experimental-strip-types` 验证，也会被 `tsc` 覆盖。
2. **新增 `src/client/SettingsPanel.tsx` 需要 `settings.section` 的类型声明**。当前 `types-stubs/client.d.ts` 只声明了 `ClientContext.slots.inject/register` 的宽松签名（`Record<string, unknown>`），注册 `settings.section` 不需要额外类型改动即可通过编译。
3. **不要引入新的运行时依赖**。`@deepseek-ai/*` 是 peer（宿主提供），包体只允许 `pdfjs-dist`。
4. **`lib/` 随仓库提交**。每次改源码后必须 `npm run build` 并提交产物，否则发布包是旧的。
5. **`lib/types/` 只出 `.d.ts`**（v0.2.0 的 `emitDeclarations`），旧的 `lib/types/*.js` 已删除。不要手工放回。

### 7.3 部署与验证的可用手段

| 手段 | 状态 | 用途 |
|---|---|---|
| `npm run build` | 可用 | 类型检查 + 三份产物 |
| `node scripts/deploy.mjs` | 可用 | 复制产物进 profile（复制而非软链，见脚本注释） |
| `node --experimental-strip-types 脚本.ts` | 可用 | 纯逻辑模块端到端验证 |
| 假 ctx 装配验证（`.test-workspace/test-plugin.mjs` 范式） | 可用 | `apply(ctx, config)` 注册工具/端点的完整链路 |
| `dsh` CLI（headless / web） | **本机不可用** | 已在 PATH 与 asar 中确认不存在 |

因为 `dsh` CLI 不存在，v2 文档里「headless 跑 `dsh --profile headless`」的验证方式在本机**无法执行**。验证改用：

- 纯逻辑：`node --experimental-strip-types`
- 装配：假 ctx（收集 `tools.register` / `webServer.register`）
- 端点：假 `req`/`res` 直接调 handler（`.test-workspace/test-web.mjs` 范式）
- 浏览器：需要用户在 DSH 里手动确认（我无法启动 dsh web）

## 8. 验证计划

### 8.1 设计阶段已完成的可行性验证

本轮已实测（非推断）：

| 项 | 方法 | 结果 |
|---|---|---|
| 构建链路可用 | `npm run build` | 类型检查零错误；产出 `lib/index.js` 110KB、`lib/web.js` 118KB、`lib/client.js` 47KB、`lib/types/` 30 个 `.d.ts` |
| 配置分层逻辑 | `node --experimental-strip-types` 跑 12 项断言（默认值播撒、文件层优先、越界夹取、损坏回退不覆盖） | 12/12 通过 |
| 级联删除逻辑 | 直接调用真实 `kb.ts`，17 项断言（三态返回、计数、拒绝时不改数据、`kb_file` 连带、FTS 无残留） | 17/17 通过 |
| 分类复活风险 | 真实调用链 `folders` + `parse` + `kb`，扫描→删除→再扫描 | 确认复活（1 条）→ 已由双模式设计解决 |
| 假 ctx 装配范式 | 假 `webServer.register` 收集端点 + 假 `req`/`res` 调 handler | 可用；**15 个端点**正常注册 |
| 端点现状行为 | 同上，测 delete-category 四种场景 | 见 1.1 实测表；`force` 当前被忽略 |
| **mode 判定** | `node --experimental-strip-types`，4 项 | 默认 `upload`、非法值回落、读 `mirror`、配置损坏回落，全通过 |
| **门控改造位置** | 同上，清点端点 | 10 个写端点 + 4 个只读端点齐全，改造位置无遗漏 |
| **扫描器条件构造** | 同上，按 mode 三元表达式实测 | 上传模式不构造（`undefined`）、映射模式构造，符合设计 |

### 8.2 实施阶段验证方式（按本机可用手段调整）

本机**没有 `dsh` CLI**（PATH 与 asar 内均确认不存在），因此验证不依赖 headless / web 启动：

| 层 | 方式 | 通过标准 |
|---|---|---|
| 类型 | `npm run build` | 类型检查零错误 |
| 构建产物 | 同上 | `lib/index.js`、`lib/web.js`、`lib/client.js` 均更新 |
| 配置逻辑 | `node --experimental-strip-types` 断言脚本 | 全部通过 |
| **模式判定** | 同上 | `mode` 缺省为 `upload`；非法值回落 `upload`；两种模式返回值正确 |
| **模式门控** | 假 `req`/`res` 调 handler | 映射模式下 10 个写端点全部 409；只读端点正常 |
| **扫描器生命周期** | 假 ctx 调 `apply()` | 上传模式不构造扫描器（无 `fs.watch`、无定时器）；映射模式构造并启动 |
| 级联删除 | 直接调 `kb.ts` | 三态正确、`kb_file` 连带、FTS 无残留 |
| 端点 | 假 `req`/`res` 调 handler | 200/409/404 与设计一致；`force` 生效 |
| 装配 | 假 ctx 调 `apply()` | 新端点注册成功，`dispose` 干净 |
| 浏览器面板 | **需你在 DSH 里手动确认** | 上传模式删除按钮常显；映射模式写入口隐藏 + 横幅；设置面板渲染与保存 |

`.test-workspace/` 里已有的脚本（`test-plugin.mjs`、`test-web.mjs` 等）是该仓库的既有范式，实施时沿用其风格，新增验证脚本放同一目录。

验证一律用工作区内测试 home，不碰真实 `~/.dsh`。

## 9. 文件清单

```
新增  src/config.ts                    共享配置读写、校验、默认值、模式判定
新增  src/client/SettingsPanel.tsx     设置面板（含模式选择）
改    src/kb.ts                        deleteCategory、rebuildFts、健康检查、配置化 limit 与 dbPath
改    src/parse.ts                     配置化 chunkMax / minChunk
改    src/web.ts                       /api/kb/settings、/api/kb/maintenance、delete-category force、模式门控、读共享配置
改    src/index.ts                     读共享配置、兜底分类名、按模式决定是否启动扫描器
改    src/folders.ts                   归一化入参来自文件层
改    src/client/KnowledgePanel.tsx    删除按钮常显（上传模式）+ 映射模式隐藏写入口 + 模式横幅
改    src/client/index.ts              注册 settings.section
改    package.json                     版本号
改    cordis.patch.yml / dev*.cordis.yml  同步配置字段（含 mode）
改    README（中英）+ AGENTS.md         补充两种模式、配置面板、目录删除说明
改    lib/                             随源码重建并提交（v0.2.0 约定）
新增  .test-workspace/test-settings.mjs  配置读写 + 模式门控验证
新增  .test-workspace/test-delete.mjs    级联删除验证
```

**不再需要改动**（v0.2.0 已完成）：`tsconfig.json`、`scripts/build.mjs`、`scripts/fetch-official-types.mjs`、`types-stubs/`。

## 10. 模式门控清单（实施时逐项落实）

后端必须拒绝、前端必须隐藏的写操作（映射模式下）：

| 端点 | 工具 | 映射模式行为 |
|---|---|---|
| `POST /api/kb/import` | `kb_import` | 409 拒绝 |
| `POST /api/kb/update` | `kb_update` | 409 拒绝 |
| `POST /api/kb/delete-entry` | `kb_delete` | 409 拒绝 |
| `POST /api/kb/delete-file` | — | 409 拒绝 |
| `POST /api/kb/delete-category` | — | 409 拒绝 |
| `POST /api/kb/create-category` | — | 409 拒绝 |
| `POST /api/kb/rename-category` | — | 409 拒绝 |
| `POST /api/kb/rename-file` | — | 409 拒绝 |
| `POST /api/kb/move-file` | — | 409 拒绝 |
| `POST /api/kb/classify` | — | 409 拒绝（只建议不改动，但建议的前提是可改） |

保持可用的只读端点：`/api/kb/list`、`/api/kb/search`、`/api/kb/files`、`/api/kb/folders`、`/api/kb/settings`(GET)、`/api/kb/maintenance`。

统一错误体：`409 { error: '映射模式下内容只读', mode: 'mirror' }`。

## 11. 不做的事

- 不开放摘要/标题截断长度、AI 整理取样参数、外部命令超时（异常时难以定位）。
- 不改 FTS5 trigram 的 3 字符门槛（与 tokenizer 绑定）。
- 不合并两个插件行（会改变行结构，升级需迁移）。
- **不再需要「排除表」方案**（v2 的方案 B）：模式区分已从产品层解决。
- 不做模式的热切换（需重启，与扫描器生命周期一致）。
- 不再改造构建链（v0.2.0 已自包含且含类型检查）。
