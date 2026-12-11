/**
 * link-official-deps.mjs — 把官方 deepseek-harness checkout 的 @deepseek-ai 依赖
 * symlink 进本仓库 node_modules/@deepseek-ai。
 *
 * 何时需要这个脚本：
 *   只有在你想用**官方 monorepo 源码**（而不是 npm 上发布的版本）来编译本插件时才用。
 *   现在的常规路径是 `npm install` —— devDependencies 已锁定官方包版本，
 *   tsconfig.json 也已自包含，不再依赖任何外部 checkout。
 *
 * 原理：官方 checkout 的 apps/cli/node_modules/@deepseek-ai/* 是 pnpm 生成的
 * workspace 链接（每个官方包内部还注入了自己的 node_modules，依赖链完整）。
 * Node 从本插件向上找 node_modules/@deepseek-ai/* 即可解析；跟随 symlink
 * 到官方包真实目录后，其内部依赖从官方包自带的 node_modules 解析。
 *
 * 用法：
 *   node scripts/link-official-deps.mjs                    # 自动探测 checkout
 *   node scripts/link-official-deps.mjs --dir=/path/to/deepseek-harness
 *   DSH_HARNESS_DIR=/path/to/deepseek-harness node scripts/link-official-deps.mjs
 */

import { existsSync, mkdirSync, readdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const suiteRoot = resolve(here, '..')
const targetDir = join(suiteRoot, 'node_modules', '@deepseek-ai')

/** 从命令行参数或环境变量取官方 checkout 根目录。 */
function resolveCheckoutDir() {
  const fromArg = process.argv.find((a) => a.startsWith('--dir='))
  if (fromArg !== undefined) return resolve(fromArg.slice('--dir='.length))
  const fromEnv = process.env.DSH_HARNESS_DIR
  if (fromEnv !== undefined && fromEnv.trim() !== '') return resolve(fromEnv.trim())
  // 常见位置兜底探测（宁可多试几个，也不要让用户去改代码）。
  const candidates = [
    resolve(suiteRoot, '..', 'deepseek-harness'),
    resolve(suiteRoot, '..', '..', 'deepseek-harness'),
    join(process.env.HOME ?? process.env.USERPROFILE ?? '', 'Projects', 'deepseek-harness'),
  ]
  return candidates.find((p) => existsSync(join(p, 'apps', 'cli', 'node_modules', '@deepseek-ai'))) ?? candidates[0]
}

const checkoutDir = resolveCheckoutDir()
const officialScoped = join(checkoutDir, 'apps', 'cli', 'node_modules', '@deepseek-ai')

if (!existsSync(officialScoped)) {
  console.error(`官方依赖目录不存在：${officialScoped}`)
  console.error('')
  console.error('说明：本仓库的常规构建不需要官方 checkout —— 直接 `npm install` 即可，')
  console.error('      devDependencies 已锁定 @deepseek-ai 官方包版本。')
  console.error('')
  console.error('只有想让插件编译时链接官方 monorepo 源码，才需要运行本脚本，请指定路径：')
  console.error('      node scripts/link-official-deps.mjs --dir=/path/to/deepseek-harness')
  console.error('      或设置环境变量 DSH_HARNESS_DIR=/path/to/deepseek-harness')
  process.exit(1)
}

mkdirSync(targetDir, { recursive: true })

const pkgs = readdirSync(officialScoped).filter((name) => !name.startsWith('.'))
let linked = 0
for (const name of pkgs) {
  const linkPath = join(targetDir, name)
  const realPath = join(officialScoped, name)
  // 已存在的链接若指向同一目标则跳过；否则先删后建。
  if (existsSync(linkPath)) {
    let same = false
    try {
      same = readlinkSync(linkPath) === realPath
    } catch {
      // 非链接（普通目录），需要删除重建。
    }
    if (same) continue
    rmSync(linkPath, { recursive: true, force: true })
  }
  try {
    symlinkSync(realPath, linkPath, 'dir')
    linked++
  } catch (error) {
    console.warn(`链接失败（已跳过）${name}：${error instanceof Error ? error.message : error}`)
  }
}

console.log(`已从 ${officialScoped} 链接 ${linked} 个官方包到 ${targetDir}`)
