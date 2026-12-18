# AGENTS.md — 给 AI Agent 的项目指南

> 本文件为 **AI 编程代理**（Claude Code / Cline / Copilot / Cursor / DeepSeek Harness 等）编写，
> 让代理无需完整阅读源码即可正确理解、构建、测试和扩展本项目。

## 项目是什么

`dsh-knowledge-base` 是一个 **DeepSeek Harness（DSH）插件**：把文档（md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）变成
可检索的知识库，供 agent 对话中检索使用，附带一个目录浏览器风格的 Web 管理界面与 DSH 设置面板。

**两种使用模式**（`config.json` 的 `mode`，默认 `upload`）：

| 模式 | 定位 | 内容可编辑性 | 扫描器 |
|---|---|---|---|
| `upload`（默认） | 用户自行上传与整理 | 完全可编辑 | **不启动** |
| `mirror` | 严格映射磁盘目录 | 只读（界面无编辑入口） | 启动（监听 + 定时兜底） |

- 宿主：DeepSeek Harness（`dsh`）——"Everything is a Plugin" 框架
- 语言：TypeScript；运行时 Node ≥ 22.5（依赖内置 `node:sqlite`、`node:zlib`）
- 存储：SQLite（`kb` 表 + FTS5 索引 `kb_fts` + `meta` 表 + 文件同步状态 `kb_file` 表）

## 目录结构

```
src/
├── index.ts          # host 插件：注册工具 + 按模式决定是否启动扫描器
├── config.ts         # 共享配置层：config.json 读写、校验、模式判定（两行共读）
├── kb.ts             # SQLite 核心：增删改查 + FTS5 同步 + 动态分类 + kb_file + 维护
├── parse.ts          # 文件解析入口 + 可配置切块（chunkMax / minChunk）
├── folders.ts        # 监控目录：配置归一化、遍历、子路径→分类推导
├── scanner.ts        # 扫描器：增量同步、fs.watch 监听、定时兜底、删除差集
├── office.ts         # Office 解析编排：Python 优先 → 内置 JS → 外部转换器
├── ooxml.ts          # docx/xlsx 纯 JS 解析（解 zip 读 XML，还原标题/表格）
├── zipsrc.ts         # 极简 ZIP 读取器（node:zlib inflateRaw）
├── csv.ts            # CSV/TSV：编码自动识别 + RFC 4180
├── cfb.ts            # OLE2 复合文档容器读取器（.doc/.xls 共用）
├── doc.ts            # .doc：Word97 FIB + 分片表（piece table）
├── xls.ts            # .xls：BIFF8 记录（SST/LABELSST/RK/MULRK/FORMULA）
├── web.ts            # Web 端点插件行：/api/kb/*（含 settings / maintenance；模式门控）
└── client/
    ├── index.ts      # 浏览器半部：会话视图「知识库」tab + 设置面板「知识库」一节
    ├── KnowledgePanel.tsx  # 目录浏览器 UI（映射模式下隐藏所有写入口）
    └── SettingsPanel.tsx   # 设置面板（模式/切块/检索/目录/同步/存储/维护）
```

## 关键命令

```sh
npm install            # 安装开发依赖（官方 @deepseek-ai 包通过下一步从本机提取）
npm run prepare:types  # 从本机 DSH 安装包提取官方包的类型（含运行时 JS）
npm run build          # 类型检查 + 生成声明 + esbuild 打包
npm run typecheck      # 只做类型检查（不产出）
npm run bundle         # 跳过类型检查与声明生成，只打包
npm run watch          # 监听模式（仅 host 半部）
npm test               # 跑 test/ 下全部验证脚本
```

`npm run build` 依次产出：

| 产物 | 来源 |
|---|---|
| `lib/index.js` | `src/index.ts`（host 工具行，ESM） |
| `lib/web.js` | `src/web.ts`（Web 端点行，ESM） |
| `lib/client.js` + `.map` | `src/client/index.ts`（包成 `window.__ModuleLoader__.load({ id, factory })`） |
| `lib/types/**/*.d.ts` | `tsc --emitDeclarationOnly`（供 `package.json` 的 `types` / `exports[*].types` 指向） |

`lib/` 随仓库提交（CI 直接 `npm publish`，不构建），所以**改完源码必须重新 build 并提交 `lib/`**。

### 构建链路说明（重要）

npm 上发布的 `@deepseek-ai/*` 包**漏发了 `.d.ts`**（只有 `.d.ts.map`），所以直接
`npm install` 拿不到类型。解决办法是从本机 DSH 安装包（`app.asar`）提取官方源码，
编译成 `.d.ts` 放进 `node_modules/@deepseek-ai/`：

```sh
node scripts/fetch-official-types.mjs          # 自动探测 app.asar
node scripts/fetch-official-types.mjs --asar=路径
DSH_ASAR_PATH=路径 node scripts/fetch-official-types.mjs
```

脚本会做三件事：
1. 从 9 个根包出发递归收集依赖闭包（DSH 0.3.0 实测 49 个包，含 peer 依赖）；
2. 提取 `package.json` / `src/` / `lib/`（源码用于编译类型，`lib/` 用于本地测试加载）；
3. 用宽松 tsconfig 把源码编译成 `.d.ts`，改写 `package.json` 的 `types` 与
   `exports[*].types` 指向生成文件（`moduleResolution: nodenext` 只认 `exports` 里的 types）。
    没有 `src/index.ts` 的「纯客户端」包（如 `dsh-client-ui-slots`）改用 `src/client/index.d.ts`。

**不再依赖任何外部 checkout**：`tsconfig.json` 已自包含，`tsdown` 已移除，
改用 `scripts/build.mjs`（esbuild）。原 `link-official-deps.mjs` 保留但仅作为
「想链接官方 monorepo 源码调试」的可选路径，路径可通过 `--dir=` 或 `DSH_HARNESS_DIR` 指定。

`types-stubs/` 已删除：DSH 0.3.0 起 `dsh-client-ui-slots` / `dsh-client-ui-renderer` /
`dsh-client-ui-settings` 都能从安装包提取真实类型（前者是 `/client` 动态插件包），
客户端上下文直接用 `@deepseek-ai/cordis` 的 `Context`（`dsh-client-runtime` 已不存在）。

### 部署到 profile（`scripts/deploy.mjs`）

```sh
node scripts/deploy.mjs                  # 部署到 $DSH_HOME/profiles/desktop
node scripts/deploy.mjs --profile=web    # 指定 profile
node scripts/deploy.mjs --dry-run        # 只看会复制什么
```

把 `package.json` / `cordis.patch.yml` / `lib/` **复制**进 `profiles/<name>/node_modules/dsh-knowledge-base/`。

**必须复制，不能 symlink/junction**：Node 会把 junction 解析成真实路径，插件随后从仓库目录
向上找 `node_modules`，那里没有官方运行时包（由 profile 提供），插件启动时加载失败。

部署后需**重启 DSH** 才生效。

## 验证方式（重要：别污染真实环境）

所有 dsh 命令必须使用**工作区内的测试 home**，绝不碰真实 `~/.dsh`：

```sh
# headless 工具链路验证（无需浏览器）
DSH_HOME=$PWD/.dsh-home DSH_TELEMETRY_DISABLED=1 \
  dsh --profile headless --patch dev-headless.cordis.yml \
  "用 kb_import 导入 /tmp/测试.md，然后 kb_query 检索 '关键词'"
```

Web UI 验证（端口避开 3080 现有实例）：

```sh
DSH_HOME=$PWD/.dsh-home dsh web --patch dev.cordis.yml --port 3091
```

## 架构要点（改代码前必读）

1. **双插件行**：`src/index.ts`（工具，任意 profile 可用）和 `src/web.ts`（HTTP 端点，仅 web 组合）——headless 验证用 `dev-headless.cordis.yml`（不含 web 行），web 用 `dev.cordis.yml`。
2. **共享配置层（config.ts）**：两行都通过 `getSettings(baseline)` 读同一份 `$DSH_HOME/knowledge-base/config.json`，**不要**各自只用 cordis Config —— 两行会有两份不同步的值。
   - 读取顺序：`config.json` 存在则以它为准（逐字段），否则用 Config 的值并**播撒**一份初始快照。
   - **文件层优先的副作用**：一旦播撒，再改 `cordis.patch.yml` 的 `folders`/`sync` 不再生效。要交回 YAML 管理就删掉 `config.json`。
   - 配置文件损坏时回落 baseline 且**不覆盖**坏文件（留给人排查）。
   - 非法 `mode` 值一律回落 `upload`，不报错（YAML 手改出错不应让插件不可用）。
3. **模式门控（两层都要做）**：
   - 后端：`web.ts` 的每个写端点在处理前调 `rejectIfMirror(res)`；`index.ts` 的 `kb_import`/`kb_update`/`kb_delete` 在 mirror 模式返回带 `error` 的 JSON。
   - 前端：`KnowledgePanel` 在 mirror 模式隐藏新建/重命名/删除/移动/上传/AI 整理入口，并显示只读横幅。
   - **后端是真正的约束，前端隐藏只是体验优化**。新增写端点时必须记得加门控。
4. **扫描器唯一主人 + 按模式启动**：扫描/监听**只在 host 工具行**（`index.ts`）实例化，且**仅 mirror 模式构造**（`mode === 'mirror' ? new FolderScanner(...) : undefined`）。`web.ts` 绝不调用 `scanner.start()`，只从 `kb_file` 表读状态。上传模式不构造扫描器，这正是「删了不会又回来」的原因。
5. **client 半部构建**：改 `src/client/*` 后必须 `npm run build`，且 dev.cordis.yml 中 knowledge-base 行用包名 `dsh-knowledge-base`（client-modules 从 package.json 的 `dsh.client` 发现 bundle）；包需链接进 profile 的 `node_modules`。
6. **FTS5 同步**：`kb.ts` 中所有增删改（`upsertEntry`/`updateEntry`/`deleteEntry`/`deleteFile`/`replaceFileEntries`/`deleteCategory`）必须同步维护 `kb_fts`（外部内容表）；`openKb` 自动全量回填（`syncFts`）。注意 `replaceFileEntries` 用事务包住「先删旧条目再插新条目」——文件变短时旧的多余切块必须被删掉。
7. **FTS 健康检查不能用 COUNT**：`kb_fts` 是外部内容表，对它的 `COUNT(*)` 会回落到统计 `kb` 表——即使索引被 `delete-all` 清空，计数依然相等。`checkHealth` 因此额外做 `MATCH` 抽样探测（`probeFts`）。别把探测简化回纯计数。
8. **搜索降级**：`searchKb` 优先 FTS5（trigram，需 ≥3 字符），空结果/短词/异常回退 LIKE。`limit` 来自配置。
9. **动态分类**：分类 = 配置的 categories ∪ `meta.custom_categories`（UI 新建的目录）∪ 条目实际分类；默认不预置任何分类，未指定分类的条目归入配置的 `defaultCategory`（默认「未分类」）；`addCategory` 只改 meta 表（不写配置）。
10. **目录删除是三态返回**：`deleteCategory(db, name, force)` 返回 `deleted` / `needs-confirm` / `not-found`，用返回值而非抛错——调用方无法忽略「需要确认」。非空且无 `force` 时**不改任何数据**，只返回计数。删除时连带清理 `kb_file` 行。
11. **source 命名空间**：
   - 扫描文件 → `label/相对路径`（如 `我的文档/工作/周报.docx`），保证不同子目录下的同名文件不互相覆盖。
   - `kb_import` / Web 上传 → 仅文件名（basename）。
   - 两者互不冲突。**不要**把扫描文件的 source 改成 basename，否则跨子目录同名文件会撞唯一索引 `<source, name>`。
12. **分类保留**：重扫时若该 source 已有条目，沿用现有分类（`getFileCategory`），不覆盖用户手动归的类；只有新文件才用目录推导的分类。
13. **增量判断**：`mtime + size` 都没变且上次 `status = 'ok'` → 连文件都不读。失败文件按 `ERROR_RETRY_MS`（5 分钟）节流重试，避免反复解析损坏文件。
14. **删除差集**：每轮全量扫描后，磁盘上已不存在的 source 连同 `kb` 条目与 `kb_file` 行一起清理。只清理 `rootLabel` 属于当前配置目录的记录，不碰手工导入的条目。
15. **Office 解析降级链**：`office.ts` 中 docx/xlsx 走「Python → 内置 JS(ooxml.ts) → soffice/pandoc」；doc/xls 走「soffice → 内置 JS(cfb+doc/xls) → pandas/xlrd」。任何一层成功即返回。Python 探测结果与模块可用性都有缓存，别改成每次现探。
16. **PDF 解析**：`parse.ts` 用 pdfjs-dist，Node 环境需 `installPdfjsPolyfills()`（DOMMatrix/DOMPoint 最小 polyfill，勿删）。
17. **切块可配置**：`chunkText(text, name, { chunkMax, minChunk })`，默认 2000 / 600，来自配置。
    - 按标题切块 → 行边界硬切 → `splitOversizeChunks` 处理**超长单行**（CSV 长行、单行 JSON）→ `mergeSmallChunks` 合并碎片。
    - 超长单行的硬切原本不存在（只在行边界判断），调小 `chunkMax` 时会出现超大块；`splitOversizeChunks` 就是补这个。切点优先换行 > 句末标点 > 空格；尾块不足 `chunkMax/4` 时并入前一块，避免产生十几字的碎片条目。
18. **WAL**：`openKb` 开启 `journal_mode = WAL` + `busy_timeout = 5000`，让扫描写入与 Web 读取并发不冲突。旧介质不支持时静默降级。
19. **设置面板样式**：颜色/圆角/阴影一律用 `--dsw-alias-*` / `--dsw-radius-*` / `--dsw-shadow-*` 主题令牌，**不写死色值**（否则 light/dark 切换会破相）。新增 UI 提交前 grep 一遍 `#[0-9a-fA-F]{3,8}`。
20. **Web 路由注册必须幂等**（`web.ts` 的 `RouteLedger`）：宿主热重载 / 原地更新插件时**不保证**「先撤旧实例、再挂新实例」——dsh 0.3.0 实测出现过新实例先激活、旧实例后释放的顺序。若直接 `webServer.register()`，
    同一路径注册两次会抛 `webserver: duplicate exact route "..."`，**整行 activation 失败**，还会把那次插件安装/更新事务一起打断（实测让 `dsh-browser-cdp` 停在「已卸载」）。
    因此路由走「租约栈」：新租约接管同路径的旧注册，旧租约延迟释放时不会拆掉新注册；若被接管方先死则把下层租约重挂回去；路径被第三方插件占用时只告警跳过该端点、不让整行失败。
    租约表挂在 `webServer` 服务对象上（`Symbol.for`），跨模块重新求值也共享。**新增端点必须继续走 `webServer.register()` 包装，不要直接调 `webCtx.webServer.register()`**。回归用例见 `test/test-reload.ts`。

## 依赖说明

- 运行时：`@deepseek-ai/*`（cordis/dsh-tools/schemastery/client-*）由 DSH 宿主提供
  （声明为 peerDependencies，且标 `peerDependenciesMeta.optional` ——否则 npm 7+
  会去 registry 拉那个缺 `.d.ts` 且依赖链断裂的占位版本，导致 ERESOLVE）；
  `pdfjs-dist` 是唯一第三方运行时依赖
- 开发期类型来源：`scripts/fetch-official-types.mjs` 从本机 `app.asar` 提取官方包
  源码 + 编译 `.d.ts`（见「构建链路说明」）。**不要**把 `@deepseek-ai/*` 写进
  devDependencies —— npm 会拉到不完整的历史版本并引发依赖冲突
- 可选：想直接链接官方 monorepo 源码调试，用 `scripts/link-official-deps.mjs --dir=…`

## 提交前检查清单

- [ ] `npm install && npm run prepare:types` 成功
- [ ] `npm run build` 通过（类型检查零错误 + 三份产物 + `lib/types/` 声明）
- [ ] `npm test` 全部通过
- [ ] headless 验证：kb_import 导入 → kb_query 检索命中
- [ ] headless 验证：kb_folder_sync 触发扫描 → kb_folder_status 状态正确
- [ ] 若改了 scanner/folders：验证增量跳过、更新替换（旧内容清除）、删除差集
- [ ] 若改了 web.ts：假 `req`/`res` 或 curl 测对应 `/api/kb/*` 端点
- [ ] 若改了 web.ts 的路由注册：`test/test-reload.ts`（热重载顺序、第三方占用、跨模块实例）
- [ ] 若改了模式逻辑：验证 mirror 模式下 10 个写端点全部 409、只读端点正常、上传模式不启动扫描器
- [ ] 若改了 kb.ts 的删除/索引：`test/test-delete.ts` 覆盖（级联删除三态 + FTS 一致性）
- [ ] 若改了 config.ts：`test/test-settings.ts` 覆盖（默认值/夹取/损坏回退/校验）
- [ ] 若改了 client：确认 client bundle 进入 boot graph（`curl :3091/ | grep knowledge-base`）
- [ ] 若改了 client UI：grep 确认无硬编码色值（`#[0-9a-fA-F]{3,8}`）
- [ ] 改完源码后重新 build，并把 `lib/` 一并提交
- [ ] 不提交 `.dsh-home/`、`.test-workspace/`、`node_modules/`、`.official-src/`、`.acl-repair/`

## 纯 Node 验证技巧

`src/` 里除 `index.ts` / `web.ts` / `client/*` 之外的模块（`config`、`kb`、`parse`、`folders`、
`scanner`、`office`、`ooxml`、`cfb`、`doc`、`xls`、`csv`、`zipsrc`）只依赖 `node:*` 内置模块，
可以直接用 `node --experimental-strip-types` 加载并端到端验证，无需 DSH 宿主：

```sh
node --experimental-strip-types 你的测试脚本.ts
```

注意：**脚本必须是 `.ts` 后缀**。`--experimental-strip-types` 不对 `.mjs` 剥离类型语法，
写成 `.mjs` 会报 `SyntaxError: Unexpected token ':'`。

验证 `index.ts` / `web.ts` 的装配逻辑（`apply(ctx, config)` → 注册工具/端点）时，
需要 `node_modules/@deepseek-ai/` 下已有真实包 —— 由 `npm run prepare:types` 提供
（它同时复制了运行时 `lib/`，所以不需要另写运行时桩）。
`ctx` 用最小假对象即可：`{ tools: { register }, webServer: { register }, get: () => undefined, effect: (fn) => fn(), inject: (_deps, cb) => cb(自引用) }`。
`web.ts` 不把 `webServer` 放进 `inject`，而是在 `apply` 里 `ctx.inject(['webServer'], …)` —
没有 Web 载体的组合（headless）该行照常激活，只是不注册端点。

### 现有验证脚本

**`test/`（`npm test` 运行，随仓库提交）**

| 脚本 | 覆盖 |
|---|---|
| `test-settings.ts` | 配置层：默认值播撒、文件层优先、越界夹取、损坏回退、校验函数、mode 判定 |
| `test-delete.ts` | 级联删除三态、`kb_file` 连带清理、FTS 一致性探测、模式门控（10 写端点 409）、settings/maintenance 端点 |
| `test-mount.ts` | `apply()` 装配：两种模式下扫描器是否启动、工具级门控、配置化切块生效 |
| `test-reload.ts` | 路由注册幂等性：热重载「先挂新后撤旧」、新实例被丢弃、第三方占用、跨模块实例 |
| `test-deployed.ts` | 直接加载 profile 里已部署的 `lib/*.js`（检测不到 profile 时跳过） |
| `test-yaml-coop.ts` | YAML Config 与 `config.json` 的协作与优先级 |

**`.test-workspace/`（本地临时验证，gitignore，不随仓库提交）**

这些是文件夹同步与各格式解析的端到端脚本，用 `node --experimental-strip-types` 直接跑
（`.mjs` 是因为它们不含类型语法；含类型语法的新脚本请用 `.ts`）：

| 脚本 | 覆盖 |
|---|---|
| `test-folders.mjs` | 分类推导、忽略规则、配置归一化、目录遍历 |
| `test-scanner.mjs` | 增量跳过、内容更新替换、删除差集、分类保留、失败隔离 |
| `test-watch.mjs` | `fs.watch` 实时监听：新增/修改/删除自动跟随 |
| `test-parse.mjs` | 各格式解析结果（docx/xlsx/csv/真实 .xls） |
| `test-office.mjs` | Python 路径与内置 JS 兜底路径的一致性 |
| `test-plugin.mjs` | `apply()` 装配 + 全部工具调用 |
| `test-web.mjs` | Web 端点（假 `req`/`res`）|
| `make-fixtures.mjs` / `make-real-fixtures.py` | 生成测试夹具 |

Windows 上 SQLite 句柄释放有延迟，测试脚本里删临时目录可能报 `EBUSY`——那不影响断言结果，
脚本已用 try/catch 兜住。
