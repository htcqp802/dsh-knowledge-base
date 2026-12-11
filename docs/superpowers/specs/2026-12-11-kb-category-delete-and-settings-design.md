# 知识库目录删除与配置面板 — 设计文档

- 日期：2026-12-11（v2，对齐「文件夹扫描 + Office 解析」新架构后修订）
- 状态：待确认
- 涉及仓库：`dsh-knowledge-base`

## 1. 背景与目标

两个需求：

1. **目录删除**：当前只能删除空目录（前端隐藏按钮、后端拒绝），需要支持删除非空目录。
2. **配置面板**：切块参数、存储路径、检索条数等硬编码值无法调整，需要在 DSH 设置面板里开放。

### 1.1 现状核实（已按当前工作区代码核对）

| 项 | 现状 |
|---|---|
| `/api/kb/delete-category` | 只删空目录；`removeCategory` 见 `kb.ts` |
| UI 删除按钮 | 仅 `folder.files.length === 0` 时渲染（`KnowledgePanel.tsx`） |
| 切块参数 | `parse.ts` 硬编码 `CHUNK_MAX = 2000`、`MIN_CHUNK = 600` |
| 存储路径 | `kb.ts` 的 `kbRoot()` / `kbPath()` 固定 `$DSH_HOME/knowledge-base` |
| 检索条数 | `kb.ts` 硬编码 `LIMIT 50`（检索）、`LIMIT 1000`（列表） |
| 兜底分类名 | `kb.ts` 建表默认值、`index.ts`、`web.ts` 三处硬编码 `未分类` |
| 监控目录配置 | `folders` / `sync` **在工具行与 Web 行各声明一份**（重复配置） |

### 1.2 已确认的需求决策

| 决策点 | 结论 |
|---|---|
| 非空目录删除 | 连带删除目录内全部文件与条目，二次确认 |
| 配置面板位置 | DSH 设置面板新增「知识库」一节（`settings.section`） |
| 配置项范围 | 切块参数、存储路径、检索参数、维护开关、兜底分类名 |
| 存储路径语义 | 迁移现有数据到新路径 |
| 配置归属行 | 工具行 `knowledge-base` 为唯一权威 + 共享配置文件 |

## 2. 新架构带来的约束

当前工作区已引入文件夹扫描能力，影响本设计的部分：

1. **扫描器只在工具行实例化**（`index.ts`），Web 行只读 `kb_file` 表。
2. **分类可由目录结构推导**：`folders.ts` 的 `deriveCategory()`，子目录即分类。
3. **重扫保留用户分类**：`scanner.ts` 用 `getFileCategory()` 沿用现有分类。
4. **两行重复声明 `folders` / `sync`**：工具行与 Web 行各有一份，存在跑偏风险。

### 2.1 关键风险：被删分类会被自动同步重建（已实测证实）

若某分类下的文件来自监控目录，删除该分类后：

- 条目被删除 → `getFileCategory()` 返回 `undefined`；
- 下一轮扫描（`fs.watch` 或定时兜底）看到该文件仍在磁盘上；
- 因 `kb_file` 行已被清理，增量判断认为「新文件」→ **重新解析入库**；
- `deriveCategory()` 按目录结构重新推导出同一个分类名 → **分类复活**。

实测结论（本轮验证，`src/kb.ts` + `src/folders.ts` + `src/parse.ts` 真实调用链）：

1. 首轮扫描 → 分类「工作」入库，`kb_file` 有 1 条记录；
2. 模拟级联删除（清空该分类条目 + `kb_file` 行）→ 两者均为 0；
3. 再扫一轮 → **该分类重新出现，复活条目数 = 1**。

因此「删除」对监控目录来源的内容只是**暂时清空**，不是永久排除。这是「监控目录是权威数据源」的必然结果，不是 bug。

三种可选语义：

| 方案 | 行为 | 代价 |
|---|---|---|
| **A. 如实告知** | 删除时检测来源，确认框写明「其中 N 个来自监控目录，下次同步会重新导入」；照常删 | 最简单，无新增状态；用户需理解监控目录语义 |
| **B. 删除即排除** | 删除时把涉及的监控文件写入 `meta.excluded_sources`，扫描器跳过这些 source | 删除真正生效；需新增排除表、UI 恢复入口 |
| **C. 拒绝删除** | 分类含监控目录文件时拒绝，提示先去配置里移除该目录 | 最安全但最不友好，用户诉求直接被拒 |

本文档以 **方案 A** 为主线；方案 B 作为可选增强，需单独确认。

> 注意：即使采用方案 A，UI 文案必须说清「会重新导入」，否则用户会重复删除同一目录并认为功能失效。

### 2.2 分类删除还要清理 `kb_file`

删除分类必须同时清理对应 `kb_file` 行，否则会留下「状态 ok、条目 0」的不一致记录（健康检查会报异常）。本文档按「连带清理」设计。

## 3. 配置存储分层

### 3.1 为什么要文件层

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

### 3.2 为什么不直接改 profile patch

DSH 提供 `ctx.get('configEditor')` 可改自身配置行，但：

- 它作用于**单行**，无法一次同步两行；
- 该文件属于用户，含注释与 `!!js` 表达式，程序改写风险高；
- `practices.md` 要求「可调值放 Config」，本设计保留 Config 作为默认值与管理入口，符合其意图。

### 3.3 接口

```ts
export interface KbSettings {
  chunkMax: number
  minChunk: number
  searchLimit: number
  listLimit: number
  defaultCategory: string
  dbPath: string            // 空字符串 = 默认位置
  folders: RawFolderConfig[]  // 与扫描器共用（见 3.4）
  sync: RawSyncConfig
}

export function getSettings(baseline: unknown): KbSettings
export function updateSettings(patch: Partial<KbSettings>): KbSettings
export function settingsFilePath(): string
export const SETTINGS_DEFAULTS: KbSettings
```

### 3.4 `folders` / `sync` 是否并入文件层

这是本次修订新增的决策点。

- **并入（推荐）**：两行重复声明的问题从根上消失；设置面板可编辑监控目录，用户不必手改 YAML；代价是新增「目录列表编辑」UI，且改动需重启扫描器。
- **不并入**：本次只把五个调优参数放进文件层，`folders` / `sync` 仍留在 Config（两行各声明一份），重复配置问题留待后续。

本文档默认**并入**，因为它正是「配置面板」最有价值的用法；若用户选择不并入，第 5 节目录编辑 UI 整块删除，其余不变。

## 4. 配置项与生效方式

| 字段 | 类型 | 默认 | 生效 |
|---|---|---|---|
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
| `chunkMax` | 200–20000 |
| `minChunk` | 0–`chunkMax` |
| `searchLimit` | 1–500 |
| `listLimit` | 1–10000 |
| `defaultCategory` | 非空，≤ 100 字符 |
| `dbPath` | 空，或绝对路径且父目录存在可写 |

越界值返回 400 与具体原因，不落盘。

### 4.3 与 `mergeSmallChunks` 的联动

现有合并熔断是 `CHUNK_MAX * 2`。改为 `chunkMax * 2`，跟着上限派生，不单独开放。

## 5. 目录级联删除

### 5.1 后端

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

根视图**每个目录都渲染删除按钮**（不再限定空目录）。点击流程：

1. 先 `POST` 不带 `force`；
2. 收到 409 → 弹确认框，文案分两种：
   - 无监控文件：「删除目录「X」？将同时删除 N 个文件、M 个条目，不可恢复。」
   - 含监控文件：「删除目录「X」？将同时删除 N 个文件、M 个条目，其中 K 个来自监控目录，**下次自动同步会重新导入**。」
3. 用户确认 → 带 `force: true` 重发。

计数来自后端真实数据，不由前端估算。

## 6. 设置面板

新建 `src/client/SettingsPanel.tsx`，注册 `settings.section`：

- id：`knowledge-base`
- order：`50`
- label：locale 命名空间 `knowledge.base`，键 `settings.title`

分区：

| 区域 | 控件 |
|---|---|
| 切块 | 单块上限、最小块 |
| 检索 | 检索结果条数、列表条数 |
| 归档 | 兜底分类名 |
| 监控目录 | 目录列表（路径 + 名称 + 分类深度 + 递归开关）、增删行、忽略项 |
| 同步行为 | 实时监听开关、兜底重扫间隔、单文件大小上限、单次扫描上限、Python 路径 |
| 存储 | 当前数据库路径（只读）+ 新路径 + 「迁移到新路径」 |
| 维护 | 「重建 FTS 索引」「库健康检查」（结果文字回显） |

交互：

- 输入先存本地草稿，点「保存」一次提交；
- 校验失败在字段下方显示原因，不提交；
- 需重启的字段改动后显示横幅；
- 「恢复默认」按字段回填默认值。

### 6.1 新增端点

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/kb/settings` | GET | 生效配置 + 默认值 + 数据库实际路径 + 条目/文件计数 |
| `/api/kb/settings` | POST | 保存配置（`migrate: true` 触发路径迁移） |
| `/api/kb/maintenance` | POST | `{ action: 'rebuild-fts' \| 'health-check' }` |

### 6.2 可达性

`/api/kb/*` 由 Web 行注册；设置面板与知识库 tab 同属 Web 组合，端点始终可用。headless 组合不加载 client 半部，不存在「面板能开但端点 404」。

### 6.3 重建 FTS 与健康检查

`kb.ts` 导出 `rebuildFts(db)`：`delete-all` 后按 `kb` 表全量回填。

健康检查返回：条目数、FTS 行数、是否一致、`kb_file` 行数、状态为 ok 但条目为 0 的 source 数、`kb.sqlite` 大小、WAL 模式。

## 7. 构建链路改造

### 7.1 现状

| 检查项 | 结果 |
|---|---|
| `tsconfig.json` | extends `/Users/qinpu/Projects/deepseek-harness/...`（macOS 路径） |
| `tsdown.config.ts` | import 同样 macOS 路径 |
| 项目 `node_modules/` | 不存在 |
| 本机官方 checkout | 不存在 |
| 编译期类型包（`dsh-client-ui-slots`、`dsh-client-runtime`、`ui-primitives`、`client-store`） | 不在 app.asar 内 |

### 7.2 已验证的替代路径

| 环节 | 结果 |
|---|---|
| esbuild 打 host 半部 | 成功，7ms，产物 20.2KB + 14.8KB |
| esbuild 打 client 半部 | 成功，6ms，产物 38.3KB（现有 40KB） |
| 从 app.asar 提取 `@deepseek-ai/*` | 成功，按需提取并递归拉传递依赖 |
| 产物运行时依赖 | 仅 `react` / `react/jsx-runtime` / `@deepseek-ai/*`（不打进 bundle） |

### 7.3 构建脚本

`scripts/build.mjs`：

- host：esbuild 打包 `src/index.ts`、`src/web.ts` → `lib/`，ESM，external `@deepseek-ai/*`、`pdfjs-dist`
- client：esbuild 打成 CJS factory → 包装 `window.__ModuleLoader__.load({ id, factory })` → `lib/client.js`
- `package.json` 的 `build` 改为 `node scripts/build.mjs`

`scripts/fetch-official-deps.mjs`：从 `DSH_INSTALL_DIR` 的 app.asar 提取 `@deepseek-ai/*` 到 `node_modules/@deepseek-ai/`，递归解析依赖，跳过 `node_modules` 与 `.git`，缺失平台包只告警。

`tsconfig.json`：去掉 macOS `extends` 与 `references`，改为自包含（仅供 IDE）。
`tsdown.config.ts`：删除。

### 7.4 类型安全的取舍

esbuild 不做类型检查，`tsc` 在本机不可用。补偿：

- 保留 `tsconfig` 供 IDE；
- 纯逻辑模块（`kb`、`parse`、`folders`、`config`）用 `node --experimental-strip-types` 端到端验证（AGENTS.md 已记录该技巧）；
- 装配逻辑（`index`/`web`/`client`）靠 headless 与浏览器验证。

## 8. 验证计划

### 8.1 设计阶段已完成的可行性验证

本轮已实测（非推断）：

| 项 | 方法 | 结果 |
|---|---|---|
| 新架构可构建 | esbuild 打 host（`index.ts`+`web.ts`，含 scanner/folders/office）与 client | host 产出 5 个文件；client 46.8KB |
| 配置分层逻辑 | `node --experimental-strip-types` 跑 12 项断言（默认值播撒、文件层优先、越界夹取、损坏回退不覆盖） | 12/12 通过 |
| 级联删除逻辑 | 直接调用真实 `kb.ts`，17 项断言（三态返回、计数、拒绝时不改数据、`kb_file` 连带、FTS 无残留） | 17/17 通过 |
| 分类复活风险 | 真实调用链 `folders` + `parse` + `kb`，扫描→删除→再扫描 | 确认复活（1 条） |

### 8.2 实施阶段待验证

| 层 | 方式 | 通过标准 |
|---|---|---|
| 构建 | `node scripts/build.mjs` | 无错误，`lib/` 更新时间戳 |
| 目录删除端点 | curl `POST /api/kb/delete-category` | 空目录 200；非空无 force 409 带计数；force 后 200 且条目与 `kb_file` 消失 |
| 设置端点 | curl GET/POST `/api/kb/settings` | 越界 400；合法落盘且 GET 反映 |
| 路径迁移 | POST `migrate: true` | 目标出现 `kb.sqlite`，返回需重启 |
| 维护端点 | curl 两种 action | rebuild 后条目数与 FTS 行数一致 |
| headless | `kb_import` → `kb_query` | 命中 |
| Web 面板 | 浏览器看知识库 tab + 设置面板 | 删除按钮常显；面板渲染与保存生效 |

验证一律用工作区内测试 home（`.dsh-home/`），不碰真实 `~/.dsh`。

## 9. 文件清单

```
新增  src/config.ts                    共享配置读写、校验、默认值
新增  src/client/SettingsPanel.tsx     设置面板
新增  scripts/build.mjs                esbuild 构建
新增  scripts/fetch-official-deps.mjs  asar 依赖提取
改    src/kb.ts                        deleteCategory、rebuildFts、健康检查、配置化 limit 与 dbPath
改    src/parse.ts                     配置化 chunkMax / minChunk
改    src/web.ts                       /api/kb/settings、/api/kb/maintenance、delete-category force、读共享配置
改    src/index.ts                     读共享配置、兜底分类名、扫描器用文件层配置
改    src/folders.ts                   （若并入 folders 到文件层）归一化入参来自文件层
改    src/client/KnowledgePanel.tsx    删除按钮常显 + 级联确认文案
改    src/client/index.ts              注册 settings.section
改    package.json                     build 脚本、版本号
改    tsconfig.json                    移除 macOS 路径
删    tsdown.config.ts                 改用 esbuild
改    cordis.patch.yml / dev*.cordis.yml  同步配置字段
改    README（中英）+ AGENTS.md         补充配置面板与目录删除说明
```

## 10. 不做的事

- 不开放摘要/标题截断长度、AI 整理取样参数、外部命令超时（异常时难以定位）。
- 不改 FTS5 trigram 的 3 字符门槛（与 tokenizer 绑定）。
- 不合并两个插件行（会改变行结构，升级需迁移）。
- 不实现方案 B（删除即排除），除非确认需要。
