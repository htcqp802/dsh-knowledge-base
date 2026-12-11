# AGENTS.md — 给 AI Agent 的项目指南

> 本文件为 **AI 编程代理**（Claude Code / Cline / Copilot / Cursor / DeepSeek Harness 等）编写，
> 让代理无需完整阅读源码即可正确理解、构建、测试和扩展本项目。

## 项目是什么

`dsh-knowledge-base` 是一个 **DeepSeek Harness（DSH）插件**：把文档（md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）变成
可检索的知识库，供 agent 对话中检索使用；支持**监控整个文件夹自动同步**，附带一个目录浏览器风格的 Web 管理界面。

- 宿主：DeepSeek Harness（`dsh`）——"Everything is a Plugin" 框架
- 语言：TypeScript；运行时 Node ≥ 22.5（依赖内置 `node:sqlite`、`node:zlib`）
- 存储：SQLite（`kb` 表 + FTS5 索引 `kb_fts` + `meta` 表 + 文件同步状态 `kb_file` 表）

## 目录结构

```
src/
├── index.ts          # host 插件：注册工具 + 启动文件夹扫描器（唯一主人）
├── kb.ts             # SQLite 核心：增删改查 + FTS5 同步 + 动态分类 + kb_file 状态
├── parse.ts          # 文件解析入口：按扩展名分发到下列各解析器
├── folders.ts        # 监控目录：配置归一化、遍历、子路径→分类推导
├── scanner.ts        # 扫描器：增量同步、fs.watch 监听、定时兜底、删除差集
├── office.ts         # Office 解析编排：Python 优先 → 内置 JS → 外部转换器
├── ooxml.ts          # docx/xlsx 纯 JS 解析（解 zip 读 XML，还原标题/表格）
├── zipsrc.ts         # 极简 ZIP 读取器（node:zlib inflateRaw）
├── csv.ts            # CSV/TSV：编码自动识别 + RFC 4180
├── cfb.ts            # OLE2 复合文档容器读取器（.doc/.xls 共用）
├── doc.ts            # .doc：Word97 FIB + 分片表（piece table）
├── xls.ts            # .xls：BIFF8 记录（SST/LABELSST/RK/MULRK/FORMULA）
├── web.ts            # Web 端点插件行：/api/kb/*（仅挂载 web 组合；只读状态，不扫描）
└── client/
    ├── index.ts      # 浏览器半部：注册会话视图「知识库」tab
    └── KnowledgePanel.tsx  # 目录浏览器 UI + 监控目录同步状态条
```

## 关键命令

```sh
npm install            # 安装开发依赖（官方 @deepseek-ai 包通过下一步从本机提取）
npm run prepare:types  # 从本机 DSH 安装包提取官方包的类型（含运行时 JS）
npm run build          # 类型检查 + esbuild 打包（host 半部 + client bundle）
npm run typecheck      # 只做类型检查
npm run bundle         # 跳过类型检查，只打包
npm run watch          # 监听模式（仅 host 半部）
```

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
1. 从 6 个根包出发递归收集依赖闭包（实测 44 个包，含 peer 依赖，2.2MB）；
2. 提取 `package.json` / `src/` / `lib/`（源码用于编译类型，`lib/` 用于本地测试加载）；
3. 用宽松 tsconfig 把源码编译成 `.d.ts`，改写 `package.json` 的 `types` 与
   `exports[*].types` 指向生成文件（`moduleResolution: nodenext` 只认 `exports` 里的 types）。

**不再依赖任何外部 checkout**：`tsconfig.json` 已自包含，`tsdown` 已移除，
改用 `scripts/build.mjs`（esbuild）。原 `link-official-deps.mjs` 保留但仅作为
「想链接官方 monorepo 源码调试」的可选路径，路径可通过 `--dir=` 或 `DSH_HARNESS_DIR` 指定。

`types-stubs/client.d.ts` 存放 `dsh-client-ui-slots` / `dsh-client-runtime` 等
**纯编译期类型包**的最小声明——它们在 `app.asar` 内不存在，运行时也不需要。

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
2. **扫描器唯一主人**：文件夹扫描/监听**只在 host 工具行**（`index.ts`）实例化。`web.ts` 绝不调用 `scanner.start()`，只从 `kb_file` 表读状态；手动重扫端点临时构造一个不 `start()` 的扫描器。这样避免两行并发写同一个 SQLite。
3. **client 半部构建**：改 `src/client/*` 后必须 `npm run build`，且 dev.cordis.yml 中 knowledge-base 行用包名 `dsh-knowledge-base`（client-modules 从 package.json 的 `dsh.client` 发现 bundle）；包需链接进 profile 的 `node_modules`。
4. **FTS5 同步**：`kb.ts` 中所有增删改（`upsertEntry`/`updateEntry`/`deleteEntry`/`deleteFile`/`replaceFileEntries`）必须同步维护 `kb_fts`（外部内容表）；`openKb` 自动全量回填（`syncFts`）。注意 `replaceFileEntries` 用事务包住「先删旧条目再插新条目」——文件变短时旧的多余切块必须被删掉。
5. **搜索降级**：`searchKb` 优先 FTS5（trigram，需 ≥3 字符），空结果/短词/异常回退 LIKE。
6. **动态分类**：分类 = 配置的 categories ∪ `meta.custom_categories`（UI 新建的目录）∪ 条目实际分类；默认不预置任何分类，未指定分类的条目归入「未分类」；`addCategory`/`removeCategory` 只改 meta 表（不写配置）。
7. **source 命名空间**：
   - 扫描文件 → `label/相对路径`（如 `我的文档/工作/周报.docx`），保证不同子目录下的同名文件不互相覆盖。
   - `kb_import` / Web 上传 → 仅文件名（basename）。
   - 两者互不冲突。**不要**把扫描文件的 source 改成 basename，否则跨子目录同名文件会撞唯一索引 `<source, name>`。
8. **分类保留**：重扫时若该 source 已有条目，沿用现有分类（`getFileCategory`），不覆盖用户手动归的类；只有新文件才用目录推导的分类。
9. **增量判断**：`mtime + size` 都没变且上次 `status = 'ok'` → 连文件都不读。失败文件按 `ERROR_RETRY_MS`（5 分钟）节流重试，避免反复解析损坏文件。
10. **删除差集**：每轮全量扫描后，磁盘上已不存在的 source 连同 `kb` 条目与 `kb_file` 行一起清理。只清理 `rootLabel` 属于当前配置目录的记录，不碰手工导入的条目。
11. **Office 解析降级链**：`office.ts` 中 docx/xlsx 走「Python → 内置 JS(ooxml.ts) → soffice/pandoc」；doc/xls 走「soffice → 内置 JS(cfb+doc/xls) → pandas/xlrd」。任何一层成功即返回。Python 探测结果与模块可用性都有缓存，别改成每次现探。
12. **PDF 解析**：`parse.ts` 用 pdfjs-dist，Node 环境需 `installPdfjsPolyfills()`（DOMMatrix/DOMPoint 最小 polyfill，勿删）。
13. **切块**：`chunkText` 按标题切块 + 超长硬切（2000 字符）+ `mergeSmallChunks` 合并 <600 字符碎片。
14. **WAL**：`openKb` 开启 `journal_mode = WAL` + `busy_timeout = 5000`，让扫描写入与 Web 读取并发不冲突。旧介质不支持时静默降级。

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
- [ ] `npm run build` 通过（类型检查零错误 + 三份产物生成）
- [ ] headless 验证：kb_import 导入 → kb_query 检索命中
- [ ] headless 验证：kb_folder_sync 触发扫描 → kb_folder_status 状态正确
- [ ] 若改了 scanner/folders：验证增量跳过、更新替换（旧内容清除）、删除差集
- [ ] 若改了 web.ts：curl 测对应 `/api/kb/*` 端点
- [ ] 若改了 client：确认 client bundle 进入 boot graph（`curl :3091/ | grep knowledge-base`）
- [ ] 不提交 `.dsh-home/`、`.test-workspace/`、`node_modules/`、`.official-src/`

## 纯 Node 验证技巧

`src/` 里除 `index.ts` / `web.ts` / `client/*` 之外的模块（`kb`、`parse`、`folders`、
`scanner`、`office`、`ooxml`、`cfb`、`doc`、`xls`、`csv`、`zipsrc`）只依赖 `node:*` 内置模块，
可以直接用 `node --experimental-strip-types` 加载并端到端验证，无需 DSH 宿主：

```sh
node --experimental-strip-types 你的测试脚本.mjs
```

验证 `index.ts` / `web.ts` 的装配逻辑（`apply(ctx, config)` → 注册工具/端点）时，
需要 `node_modules/@deepseek-ai/` 下已有真实包 —— 由 `npm run prepare:types` 提供
（它同时复制了运行时 `lib/`，所以不需要另写运行时桩）。
`ctx` 用最小假对象即可：`{ tools: { register }, webServer: { register }, get: () => undefined }`。
