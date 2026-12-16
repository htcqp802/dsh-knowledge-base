/**
 * fetch-official-types.mjs — 从本机 DSH 安装包提取官方 @deepseek-ai 包的**类型**。
 *
 * 为什么需要它：
 *   npm 上发布的 @deepseek-ai/* 包**漏发了 .d.ts**（只留了 .d.ts.map），
 *   直接 npm 安装拿不到类型。而本机 DSH 安装包（app.asar）内保留了官方包的
 *   完整 TypeScript 源码（package.json 的 exports 有 "./src/*": "./src/*"）。
 *
 * 做法（三步）：
 *   1. 解析 app.asar，从指定包出发递归收集其 dependencies 依赖链；
 *   2. 只提取类型相关文件（package.json / src / lib/types），跳过 locale、README 等；
 *   3. 用宽松 tsconfig 把源码编译成 .d.ts 放进 node_modules/@deepseek-ai/<pkg>/lib/types/，
 *      并把 package.json 的 types 指过去 —— 这样使用方项目只需 skipLibCheck 即可，不受
 *      官方源码里严格模式告警的干扰。
 *
 * 用法：
 *   node scripts/fetch-official-types.mjs                # 自动探测 DSH 安装目录
 *   node scripts/fetch-official-types.mjs --asar=路径
 *   DSH_ASAR_PATH=路径 node scripts/fetch-official-types.mjs
 *   node scripts/fetch-official-types.mjs --keep-src     # 保留提取的源码（排查用）
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync, cpSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const targetRoot = join(root, 'node_modules', '@deepseek-ai')
/** 提取的原始源码暂存目录（编译 .d.ts 用，成功后清理）。 */
const stagingRoot = join(root, '.official-src')

// ── asar 格式解析 ─────────────────────────────────────────────────────────

/**
 * asar（Electron）布局：
 *   0   : 4 字节 pickle 外层大小
 *   4   : 4 字节 header pickle 大小
 *   8   : 4 字节 json 长度
 *   12  : 4 字节 json 长度（读这个）
 *   16  : JSON 头
 *   JSON 头之后按 4 字节对齐 → 数据区起点
 */
function openAsar(asarPath) {
  const buf = readFileSync(asarPath)
  const jsonSize = buf.readUInt32LE(12)
  const header = JSON.parse(buf.subarray(16, 16 + jsonSize).toString('utf8'))
  const raw = 16 + jsonSize
  const dataStart = raw + ((4 - (raw % 4)) % 4)
  return { buf, header, dataStart }
}

function readAsarFile(asar, node) {
  const start = asar.dataStart + Number(node.offset)
  return asar.buf.subarray(start, start + Number(node.size))
}

function findAsarNode(asar, path) {
  const parts = path.split('/').filter((p) => p !== '')
  let node = asar.header
  for (const part of parts) {
    if (node.files === undefined) return undefined
    node = node.files[part]
    if (node === undefined) return undefined
  }
  return node
}

/** 在 asar 内定位一个包的根目录（两处可能位置）。 */
function locatePackage(asar, pkgName) {
  for (const base of ['dsh/node_modules', 'node_modules']) {
    const candidate = `${base}/${pkgName}`
    const node = findAsarNode(asar, candidate)
    if (node !== undefined && node.files !== undefined) return { base, path: candidate, node }
  }
  return undefined
}

// ── 依赖解析 ──────────────────────────────────────────────────────────────

/** 读取 asar 内某包的 package.json。 */
function readPkgJson(asar, pkgName) {
  const loc = locatePackage(asar, pkgName)
  if (loc === undefined) return undefined
  const node = findAsarNode(asar, `${loc.path}/package.json`)
  if (node === undefined) return undefined
  try {
    return { pkg: JSON.parse(readAsarFile(asar, node).toString('utf8')), loc }
  } catch {
    return undefined
  }
}

/**
 * 从根包出发，递归收集依赖闭包。
 *
 * 同时追 `dependencies` 与 `peerDependencies`：
 *   - dependencies 提供类型与运行时代码；
 *   - peerDependencies 在官方包里是「宿主的其他包」，但提取它们才能让本地
 *     直接运行 src/*.ts 的测试通过（否则 dsh-tools 运行时会 import 不到 dsh-scope 等）。
 *   闭包实测只有 44 个包 / 2.2MB，代价可接受。
 */
function collectDependencies(asar, roots) {
  const seen = new Set()
  const queue = [...roots]
  const missing = new Set()
  while (queue.length > 0) {
    const name = queue.shift()
    if (seen.has(name)) continue
    const info = readPkgJson(asar, name)
    if (info === undefined) {
      missing.add(name)
      continue
    }
    seen.add(name)
    const next = [
      ...Object.keys(info.pkg.dependencies ?? {}),
      ...Object.keys(info.pkg.peerDependencies ?? {}),
    ]
    for (const dep of next) {
      if (!seen.has(dep)) queue.push(dep)
    }
  }
  return { resolved: seen, missing }
}

// ── 提取 ──────────────────────────────────────────────────────────────────

/** 只提取类型与运行时相关文件，减少体积（跳过 locale / README 等）。 */
function extractPackage(asar, pkgName, destDir) {
  const loc = locatePackage(asar, pkgName)
  if (loc === undefined) return 0
  let count = 0

  const walk = (current, dest) => {
    for (const [name, entry] of Object.entries(current.files ?? {})) {
      const childDest = join(dest, name)
      if (entry.files !== undefined) {
        walk(entry, childDest)
        continue
      }
      if (entry.unpacked === true) continue
      if (entry.link !== undefined) continue
      const rel = childDest.slice(destDir.length).replaceAll('\\', '/')
      // 保留：package.json、src/（编译 .d.ts 用）、lib/（运行时 JS，让包可实际加载）。
      const keep = rel === '/package.json' || rel.startsWith('/src/') || rel.startsWith('/lib/')
      if (!keep) continue
      mkdirSync(dirname(childDest), { recursive: true })
      writeFileSync(childDest, readAsarFile(asar, entry))
      count++
    }
  }
  walk(loc.node, destDir)
  return count
}

// ── 编译为 .d.ts ──────────────────────────────────────────────────────────

/**
 * 用一个宽松的临时 tsconfig，把暂存目录里所有官方源码编译成 .d.ts。
 *
 * 为什么要编译而不是直接引用 .ts：
 *   官方源码按它们自己的宽松 tsconfig 编写，在 strict 模式下会报大量告警。
 *   直接引用 .ts 会让 `skipLibCheck` 失效（它只对 .d.ts 生效）。
 *   编译成 .d.ts 后，使用方项目按库文件处理，告警被正确隔离。
 */
function emitDeclarations() {
  const tscBin = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
  if (!existsSync(tscBin)) throw new Error('找不到本地 typescript，请先 npm install')

  const tempConfigPath = join(stagingRoot, 'tsconfig.emit.json')
  writeFileSync(tempConfigPath, JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      lib: ['ES2022', 'DOM'],
      module: 'nodenext',
      moduleResolution: 'nodenext',
      // 宽松：官方源码本身不是 strict 写法，这里只求导出可用的类型。
      strict: false,
      noImplicitAny: false,
      strictNullChecks: false,
      skipLibCheck: true,
      declaration: true,
      emitDeclarationOnly: true,
      allowJs: false,
      esModuleInterop: true,
      resolveJsonModule: true,
      // 忽略官方源码里的各种告警（类型不完美不影响我们使用）。
      noEmitOnError: false,
      noUnusedLocals: false,
      noUnusedParameters: false,
    },
    include: ['*/src/**/*.ts', '*/src/**/*.tsx', '@*/*/src/**/*.ts', '@*/*/src/**/*.tsx'],
  }, null, 2), 'utf8')

  try {
    execFileSync(process.execPath, [tscBin, '--project', tempConfigPath], {
      cwd: stagingRoot, stdio: 'pipe', timeout: 600000,
    })
  } catch (error) {
    // tsc 在有类型告警时也会以非 0 退出，但 .d.ts 通常已经产出了，继续走。
    const stderr = String(error.stderr ?? '')
    const realFailure = /error TS5\d\d\d/.test(stderr) && !/error TS\d{4}: Cannot find module/.test(stderr)
    if (realFailure && existsSync(stagingRoot)) {
      console.log('[types] tsc 有告警，继续检查产出…')
    }
  }
}

// ── 主流程 ────────────────────────────────────────────────────────────────

/** 自动探测 DSH 安装包位置。 */
function resolveAsarPath() {
  const fromArg = process.argv.find((a) => a.startsWith('--asar='))
  if (fromArg !== undefined) return resolve(fromArg.slice('--asar='.length))
  const fromEnv = process.env.DSH_ASAR_PATH
  if (fromEnv !== undefined && fromEnv.trim() !== '') return resolve(fromEnv.trim())
  const candidates = [
    'D:/Programs/DeepSeek Harness/resources/app.asar',
    'C:/Programs/DeepSeek Harness/resources/app.asar',
    join(process.env.LOCALAPPDATA ?? '', 'Programs', 'DeepSeek Harness', 'resources', 'app.asar'),
    join(process.env.PROGRAMFILES ?? '', 'DeepSeek Harness', 'resources', 'app.asar'),
    '/Applications/DeepSeek Harness.app/Contents/Resources/app.asar',
  ]
  return candidates.find((p) => existsSync(p))
}

/** 我们直接引用的包（依赖链会自动补齐）。 */
const ROOT_PACKAGES = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/schemastery',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-host-webserver',
  '@deepseek-ai/dsh-client-locale',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-settings',
  '@deepseek-ai/dsh-client-ui-renderer',
]

/** 把 types 条件放到 exports 条目的最前面（tsc 按条件顺序匹配，types 必须先命中）。 */
function prependTypes(entry, typesPath) {
  const rest = {}
  for (const [k, v] of Object.entries(entry)) {
    if (k === 'types') continue
    rest[k] = v
  }
  entry.types = typesPath
  // 保持 types 在对象第一位，便于阅读与调试。
  for (const key of Object.keys(entry)) {
    if (key === 'types') continue
    delete entry[key]
  }
  entry.types = typesPath
  Object.assign(entry, rest)
}

function main() {
  const asarPath = resolveAsarPath()
  if (asarPath === undefined || !existsSync(asarPath)) {
    console.error('找不到 DSH 安装包（app.asar）。')
    console.error('请用 --asar=路径 指定，或设置 DSH_ASAR_PATH 环境变量。')
    process.exit(1)
  }
  const keepSrc = process.argv.includes('--keep-src')

  console.log(`[types] 读取 asar：${asarPath}`)
  const asar = openAsar(asarPath)

  console.log('[types] 解析依赖链…')
  const { resolved, missing } = collectDependencies(asar, ROOT_PACKAGES)
  console.log(`[types] 需要 ${resolved.size} 个包${missing.size > 0 ? `（asar 内缺少 ${missing.size} 个：${[...missing].slice(0, 5).join(', ')}…）` : ''}`)

  // 提取到暂存目录
  rmSync(stagingRoot, { recursive: true, force: true })
  mkdirSync(stagingRoot, { recursive: true })
  let fileCount = 0
  for (const name of resolved) {
    const short = name.replace('@deepseek-ai/', '')
    const dest = join(stagingRoot, short)
    fileCount += extractPackage(asar, name, dest)
  }
  console.log(`[types] 已提取 ${fileCount} 个源文件到 ${stagingRoot}`)

  // 编译为 .d.ts
  console.log('[types] 编译类型声明…')
  emitDeclarations()

  // 把产物搬到 node_modules/@deepseek-ai/<pkg>/
  mkdirSync(targetRoot, { recursive: true })
  let installed = 0
  const failed = []
  for (const name of resolved) {
    const short = name.replace('@deepseek-ai/', '')
    const srcDir = join(stagingRoot, short)
    const destDir = join(targetRoot, short)
    // tsc 的 rootDir 推断会把输出放在 src/ 旁边（src/index.ts → src/index.d.ts）。
    const entryDts = join(srcDir, 'src', 'index.d.ts')
    // 少数「浏览器半部为唯一入口」的包（如 dsh-client-ui-slots）没有 src/index.ts，
    // 入口类型在 src/client/index.d.ts —— 这里一并认。
    const clientEntryDts = join(srcDir, 'src', 'client', 'index.d.ts')
    if (!existsSync(entryDts) && !existsSync(clientEntryDts)) {
      failed.push(short)
      continue
    }
    rmSync(destDir, { recursive: true, force: true })
    mkdirSync(destDir, { recursive: true })

    // 先把生成的 .d.ts 拷到位——后面写 package.json 时要按实际存在的文件做映射判断。
    const copyDts = (from, to) => {
      for (const entry of readdirSync(from, { withFileTypes: true })) {
        const f = join(from, entry.name)
        const t = join(to, entry.name)
        if (entry.isDirectory()) {
          mkdirSync(t, { recursive: true })
          copyDts(f, t)
          continue
        }
        if (entry.name.endsWith('.d.ts')) {
          mkdirSync(dirname(t), { recursive: true })
          writeFileSync(t, readFileSync(f))
        }
      }
    }
    mkdirSync(join(destDir, 'src'), { recursive: true })
    copyDts(join(srcDir, 'src'), join(destDir, 'src'))

    // 同时复制运行时 JS（lib/），让提取出来的包**既能提供类型、也能被 Node 实际加载**。
    // 这样本地测试（node --experimental-strip-types 直接跑 src/*.ts）无需额外的运行时桩。
    const libSrc = join(srcDir, 'lib')
    if (existsSync(libSrc)) {
      cpSync(libSrc, join(destDir, 'lib'), { recursive: true })
    }

    // 再写 package.json（此时 .d.ts 已存在，existsSync 判断才有意义）。
    const pkgJsonSrc = join(srcDir, 'package.json')
    if (existsSync(pkgJsonSrc)) {
      const pkg = JSON.parse(readFileSync(pkgJsonSrc, 'utf8'))
      // types 指向我们生成的文件；main 保持不变（运行时由宿主提供）。
      pkg.types = existsSync(join(destDir, 'src', 'index.d.ts')) ? 'src/index.d.ts' : 'src/client/index.d.ts'

      // 关键：moduleResolution=nodenext 会**只看 exports** 里的 types 条件。
      // 官方 package.json 声明的 types 指向未发布的 .d.ts，必须改指我们生成的文件，
      // 否则 tsc 报 TS2307「Cannot find module」。
      /**
       * 为一个 exports 子路径寻找对应的生成类型文件。
       * 官方声明形如 "./lib/types/client/index.d.ts" / "./lib/types/index.d.ts"，
       * 我们生成的产物在 "src/client/index.d.ts" / "src/index.d.ts"，
       * 按去掉 "lib/types/" 前缀的规则映射。
       */
      const mapTypesPath = (original) => {
        const rel = String(original)
          .replace(/^\.\/lib\/types\//, '')
          .replace(/^\.\/types\//, '')
          .replace(/\.d\.ts$/, '')
        for (const candidate of [`./src/${rel}.d.ts`, `./src/${rel}/index.d.ts`]) {
          if (existsSync(join(destDir, candidate.replace(/^\.\//, '')))) return candidate
        }
        return undefined
      }

      /**
       * 为一个 exports 子路径 key 推导生成类型文件。
       * 官方对 "./client" 这类子路径常常**不声明 types**（只有 default 指向 .js），
       * 所以必须自己按目录结构找："./client" → src/client/index.d.ts。
       */
      const typesForSubpath = (key) => {
        if (key === '.') return mapTypesPath('./lib/types/index.d.ts') ?? './src/index.d.ts'
        // "./client" → client；"./src/x" 之类不做映射。
        const clean = key.replace(/^\.\//, '')
        if (clean.startsWith('src/') || clean.includes('*')) return undefined
        for (const candidate of [`./src/${clean}.d.ts`, `./src/${clean}/index.d.ts`]) {
          if (existsSync(join(destDir, candidate.replace(/^\.\//, '')))) return candidate
        }
        return undefined
      }

      if (pkg.exports !== undefined && typeof pkg.exports === 'object') {
        for (const [key, entry] of Object.entries(pkg.exports)) {
          if (entry === null || typeof entry !== 'object') continue
          if (key === './package.json') continue

          // 官方已声明 types 且能映射 → 用它；否则按 key 推导目录结构。
          const declared = entry.types === undefined ? undefined : String(entry.types)
          const mapped = (declared === undefined ? undefined : mapTypesPath(declared)) ?? typesForSubpath(key)
          if (mapped !== undefined) prependTypes(entry, mapped)
          else delete entry.types
        }
      }
      writeFileSync(join(destDir, 'package.json'), JSON.stringify(pkg, null, 2), 'utf8')
    }

    installed++
  }

  console.log(`[types] 已安装 ${installed} 个包的类型到 ${targetRoot}`)
  if (failed.length > 0) {
    console.log(`[types] 未生成声明（依赖传递缺失，不影响使用）：${failed.join(', ')}`)
  }

  if (!keepSrc) {
    rmSync(stagingRoot, { recursive: true, force: true })
    console.log('[types] 已清理暂存源码')
  } else {
    console.log(`[types] 保留暂存源码：${stagingRoot}`)
  }
}

main()
