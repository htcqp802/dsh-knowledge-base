/**
 * 把构建产物部署进 DSH profile。
 *
 * 为什么复制而不是 symlink/junction：
 *   Node 会把 junction 解析为真实路径，插件随后从仓库目录向上查找 node_modules，
 *   那里没有官方运行时包（由 profile 提供），插件会在启动时加载失败。
 *   直接复制到 profile 内，依赖解析沿 profile/node_modules 向上查找，才能找到宿主包。
 *
 * 用法：
 *   node scripts/deploy.mjs                 # 部署到 $DSH_HOME/profiles/desktop
 *   node scripts/deploy.mjs --profile=web   # 指定 profile 名
 *   node scripts/deploy.mjs --dry-run       # 只看会做什么
 */

import { cpSync, existsSync, mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const profileArg = args.find((a) => a.startsWith('--profile='))
const profileName = profileArg !== undefined ? profileArg.slice('--profile='.length) : 'desktop'

const home = process.env.DSH_HOME ?? join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.dsh')
let profileDir = join(home, 'profiles', profileName)

if (!existsSync(join(profileDir, 'package.json'))) {
  // 指定的 profile 不存在时，若只有一个 profile 就直接用它（避免记错名字）。
  const profilesRoot = join(home, 'profiles')
  const available = existsSync(profilesRoot) ? readdirSync(profilesRoot) : []
  if (available.length === 0) {
    console.error(`找不到任何 profile：${profilesRoot}`)
    process.exit(1)
  }
  if (available.length === 1) {
    profileDir = join(profilesRoot, available[0])
    console.log(`profile「${profileName}」不存在，改用唯一的 profile「${available[0]}」`)
  } else {
    console.error(`profile「${profileName}」不存在。可用：${available.join(', ')}`)
    process.exit(1)
  }
}

const target = join(profileDir, 'node_modules', 'dsh-knowledge-base')
// 运行时只需要 lib + package.json + cordis.patch.yml；源码不必复制。
const FILES = ['package.json', 'cordis.patch.yml', 'README.md', 'LICENSE']
const DIRS = ['lib']

if (dryRun) {
  console.log(`DRY RUN → ${target}`)
  for (const f of FILES) console.log(`  file ${f}: ${existsSync(join(root, f)) ? 'ok' : 'MISSING'}`)
  for (const d of DIRS) console.log(`  dir  ${d}: ${existsSync(join(root, d)) ? 'ok' : 'MISSING'}`)
  process.exit(0)
}

// 构建产物必须齐全，否则部署了也加载不了。
for (const required of ['index.js', 'web.js', 'client.js']) {
  if (!existsSync(join(root, 'lib', required))) {
    console.error(`构建产物缺失：lib/${required}（请先 npm run build）`)
    process.exit(1)
  }
}

if (existsSync(target)) rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })

for (const f of FILES) {
  const src = join(root, f)
  if (existsSync(src)) cpSync(src, join(target, f))
}
for (const d of DIRS) {
  const src = join(root, d)
  if (existsSync(src)) cpSync(src, join(target, d), { recursive: true })
}

const pkg = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))
const deployed = readdirSync(join(target, 'lib'))
console.log(`已部署 ${pkg.name}@${pkg.version} → ${target}`)
console.log('lib 内容:', deployed.join(', '))
console.log('提示：重启 DSH 后生效。')
