/**
 * 知识库管理面板 — 会话视图「知识库」tab。
 *
 * v0.3：目录浏览器（类操作系统文件管理器）。
 *   - 面包屑导航：根 → 分类 → 文件，可点击任意层级，可返回上一级
 *   - 根视图：分类文件夹（点开进入）
 *   - 分类视图：文件列表（打开 / 重命名 / 移动到其他目录）
 *   - 文件视图：切块条目列表
 *   - 重命名与移动均支持，改动即时持久化
 * 数据交互走同插件的 /api/kb/* 端点。
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client'

interface KbEntry {
  id: number
  category: string
  name: string
  summary: string
  source: string | null
  updatedAt: string
  tags: string[]
}

interface ImportResult {
  imported: number
  source: string
  ids: number[]
  category: string
  suggestedCategory: string | null
  categories: string[]
}

/** AI 分类建议（/api/kb/classify）。 */
interface ClassifySuggestion {
  source: string
  category?: string
  name?: string
  tags?: string[]
  error?: string
}

/** 监控目录同步状态（/api/kb/folders）。 */
interface FolderStatus {
  label: string
  path: string
  categoryDepth: number
  files: number
  ok: number
  error: number
  skipped: number
  chunks: number
}

interface ProblemFile {
  source: string
  status: string
  message: string | null
  updatedAt: string
}

interface FoldersPayload {
  folders: FolderStatus[]
  sync: { watch: boolean; rescanMinutes: number; maxFileMB: number; maxFiles: number }
  office: { pythonAvailable: boolean; pythonPath: string | null }
  problems: ProblemFile[]
  mode?: string
  modeNote?: string
}

/** 目录树节点（/api/kb/tree，后端 buildTree 的镜像）。 */
interface TreeFile {
  type: 'file'
  name: string
  /** 磁盘相对路径（相对监控根，`/` 分隔）。 */
  relPath: string
  /** kb 条目的 source（label/相对路径），点开时按它取切块。 */
  source: string
  chunks: number
  summary: string
}

interface TreeDir {
  type: 'dir'
  name: string
  relPath: string
  children: TreeNode[]
  /** 其下文件总数（含子目录）。 */
  fileCount: number
}

type TreeNode = TreeDir | TreeFile

/** /api/kb/tree 返回体。 */
interface TreePayload {
  mode: string
  folders: Array<{ label: string; path: string }>
  tree: TreeNode[]
}

/** 扫描进度（/api/kb/sync-status）。 */
interface SyncStatusPayload {
  mode: string
  running: boolean
  status: {
    running: boolean
    reason: string
    total: number
    done: number
    added: number
    updated: number
    failed: number
    startedAt: number
    finishedAt: number | null
  } | null
  files: number
  entries: number
}

/** 使用模式（/api/kb/settings）。 */
type KbMode = 'upload' | 'mirror'

/** 删除目录被拒绝时返回的计数（需要二次确认）。 */
interface DeleteConfirmPayload {
  error: string
  needsConfirm?: boolean
  name?: string
  entries?: number
  files?: number
  monitoredFiles?: number
}

interface FolderInfo {
  category: string
  files: FileInfo[]
  count: number
}

interface FileInfo {
  source: string
  updatedAt: string
  chunks: number
}

/** 当前浏览位置（两级：根 → 分类；分类内直接展示文件分组与条目）。 */
type View =
  | { kind: 'root' }
  | { kind: 'category'; category: string }

/** 正在重命名的对象。 */
type Editing = { kind: 'category' | 'file'; value: string } | null

/** 正在执行"移动到"操作的文件。 */
type Moving = { source: string } | null

/** 文件分组折叠状态（默认展开，记录被折叠的文件）。 */
type Collapsed = Set<string> | null

/**
 * 全部颜色 / 圆角 / 阴影走 DSH 主题 token（`--dsw-alias-*`、`--dsw-radius-*`、
 * `--dsw-shadow-*`），随 light / dark 与「跟随系统」自动切换；不再写死色值。
 */

// ── 目录树（映射模式）样式与渲染组件 ──────────────────────────────────

const treeRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 7, padding: '5px 8px',
  borderRadius: 'var(--dsw-radius-sm)', fontSize: 13, cursor: 'pointer',
  userSelect: 'none',
}

const treeChevron: React.CSSProperties = {
  width: 14, flexShrink: 0, fontSize: 10, color: 'var(--dsw-alias-label-tertiary)',
  textAlign: 'center', display: 'inline-block',
}

const treeName: React.CSSProperties = {
  minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
}

const treeCount: React.CSSProperties = {
  fontSize: 11, color: 'var(--dsw-alias-label-tertiary)', flexShrink: 0, marginLeft: 4,
}

/** 缩进：每层 18px。 */
function treeIndent(depth: number): React.CSSProperties {
  return { paddingLeft: 8 + depth * 18 }
}

/** 目录树节点（递归渲染）。点击目录展开/收起，点击文件选中查看切块。 */
function TreeBranch(props: {
  nodes: TreeNode[]
  depth: number
  expanded: Set<string>
  selected: string | null
  onToggle: (relPath: string) => void
  onSelect: (source: string) => void
}): ReactNode {
  const { nodes, depth, expanded, selected, onToggle, onSelect } = props
  return (
    <>
      {nodes.map((node) => (
        node.type === 'dir' ? (
          <div key={`d:${node.relPath}`}>
            <div
              style={{ ...treeRow, ...treeIndent(depth) }}
              onClick={() => onToggle(node.relPath)}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            >
              <span style={treeChevron}>{expanded.has(node.relPath) ? '▾' : '▸'}</span>
              <span style={{ flexShrink: 0, fontSize: 13 }}>📁</span>
              <span style={{ ...treeName, fontWeight: 600 }} title={node.relPath}>{node.name}</span>
              <span style={treeCount}>{node.fileCount}</span>
            </div>
            {expanded.has(node.relPath) && node.children.length > 0 && (
              <TreeBranch
                nodes={node.children}
                depth={depth + 1}
                expanded={expanded}
                selected={selected}
                onToggle={onToggle}
                onSelect={onSelect}
              />
            )}
          </div>
        ) : (
          <div
            key={`f:${node.source}`}
            style={{
              ...treeRow, ...treeIndent(depth),
              background: selected === node.source ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
              borderLeft: selected === node.source
                ? '2px solid var(--dsw-alias-border-selected)'
                : '2px solid transparent',
            }}
            onClick={() => onSelect(node.source)}
            title={node.summary || node.relPath}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)' }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = selected === node.source
                ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent'
            }}
          >
            <span style={treeChevron} />
            <span style={{ flexShrink: 0, fontSize: 13 }}>📄</span>
            <span style={treeName}>{node.name}</span>
            <span style={{ ...meta, flex: 'none' }}>{node.chunks} 块</span>
          </div>
        )
      ))}
    </>
  )
}

const card: React.CSSProperties = {
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg)',
  padding: '14px 16px', background: 'var(--dsw-alias-card-fill)',
  color: 'var(--dsw-alias-label-primary)', boxShadow: 'var(--dsw-shadow-lv1)',
}

const heading: React.CSSProperties = {
  margin: '0 0 4px', fontSize: 16, fontWeight: 600, color: 'var(--dsw-alias-label-primary)',
}

const sub: React.CSSProperties = { margin: '0 0 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-secondary)' }

const dropZone: React.CSSProperties = {
  border: '1px dashed var(--dsw-alias-border-l3)', borderRadius: 'var(--dsw-radius-md)',
  padding: '18px', textAlign: 'center', fontSize: 13, color: 'var(--dsw-alias-label-secondary)',
  cursor: 'pointer', background: 'var(--dsw-alias-interactive-bg-hover)',
  transition: 'border-color .15s, background .15s',
}

const breadcrumb: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5,
  padding: '2px 0 10px', color: 'var(--dsw-alias-label-tertiary)', flexWrap: 'wrap',
}

const crumb: React.CSSProperties = { cursor: 'pointer', color: 'var(--dsw-alias-link)', fontWeight: 500 }

const crumbCurrent: React.CSSProperties = { color: 'var(--dsw-alias-label-primary)', fontWeight: 600 }

const backBtn: React.CSSProperties = {
  border: '.5px solid var(--dsw-alias-border-l3)', background: 'transparent',
  borderRadius: 'var(--dsw-radius-sm)', padding: '2px 10px', fontSize: 12,
  cursor: 'pointer', color: 'var(--dsw-alias-label-primary)',
}

const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
  borderRadius: 'var(--dsw-radius-sm)', fontSize: 13, cursor: 'pointer',
}

const rowActions: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }

const smallBtn: React.CSSProperties = {
  border: '.5px solid var(--dsw-alias-border-l3)', background: 'transparent',
  borderRadius: 'var(--dsw-radius-sm)', padding: '2px 8px', fontSize: 11.5,
  cursor: 'pointer', color: 'var(--dsw-alias-label-primary)',
}

const primaryBtn: React.CSSProperties = {
  border: '1px solid transparent', background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-primary-foreground)', borderRadius: 'var(--dsw-radius-sm)',
  padding: '2px 8px', fontSize: 11.5, cursor: 'pointer',
}

const renameInput: React.CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l3)', background: 'var(--dsw-specific-input-major)',
  color: 'var(--dsw-alias-label-primary)', borderRadius: 'var(--dsw-radius-sm)',
  padding: '3px 8px', fontSize: 13, width: 260,
}

const iconSize: React.CSSProperties = { fontSize: 18, flexShrink: 0 }

const meta: React.CSSProperties = { fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

const inputStyle: React.CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l3)', background: 'var(--dsw-specific-input-major)',
  color: 'var(--dsw-alias-label-primary)', borderRadius: 'var(--dsw-radius-md)',
  padding: '8px 12px', fontSize: 13, flex: 1,
}

const button: React.CSSProperties = {
  border: '.5px solid var(--dsw-alias-border-l3)', background: 'transparent',
  borderRadius: 'var(--dsw-radius-md)', padding: '8px 14px', fontSize: 13,
  cursor: 'pointer', color: 'var(--dsw-alias-label-primary)',
}

const primaryButton: React.CSSProperties = {
  ...button, background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-primary-foreground)', borderColor: 'transparent',
}

/**
 * 行内样式表达不了的部分（如 ::placeholder 伪元素）用一段作用域限定的 CSS 补齐。
 * 颜色全部走 token，light / dark 都会自动跟随。
 */
const panelCss = `
.kb-panel input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1 }
@keyframes kb-spin { to { transform: rotate(360deg) } }
`

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`)
  return (await res.json()) as T
}

/**
 * POST 并返回状态码 + 响应体，**非 2xx 不抛错**。
 *
 * 用于需要读取错误体做分支的场景（如删除目录的 409「需要确认」带计数）。
 * `postJson` 在非 2xx 时直接抛错，拿不到响应体。
 */
async function postJsonExpectAny<T>(url: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  let data: T
  try {
    data = (await res.json()) as T
  } catch {
    // 非 JSON 响应（如网关错误页）也能被调用方处理。
    data = {} as T
  }
  return { status: res.status, data }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const raw = String(reader.result ?? '')
      const idx = raw.indexOf(',')
      resolve(idx === -1 ? raw : raw.slice(idx + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** 从扁平条目派生"分类 → 文件"结构。 */
function buildFolders(entries: KbEntry[]): FolderInfo[] {
  const byCategory = new Map<string, Map<string, number>>()
  const metaOf = new Map<string, { updatedAt: string }>()
  for (const entry of entries) {
    const source = entry.source ?? '(无来源)'
    let files = byCategory.get(entry.category)
    if (files === undefined) {
      files = new Map()
      byCategory.set(entry.category, files)
    }
    files.set(source, (files.get(source) ?? 0) + 1)
    const prev = metaOf.get(`${entry.category}\u0000${source}`)
    if (prev === undefined || entry.updatedAt > prev.updatedAt) {
      metaOf.set(`${entry.category}\u0000${source}`, { updatedAt: entry.updatedAt })
    }
  }
  const folders: FolderInfo[] = []
  for (const [category, files] of byCategory) {
    const fileInfos: FileInfo[] = []
    for (const [source, chunks] of files) {
      fileInfos.push({ source, chunks, updatedAt: metaOf.get(`${category}\u0000${source}`)?.updatedAt ?? '' })
    }
    fileInfos.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    folders.push({
      category,
      files: fileInfos,
      count: fileInfos.reduce((n, f) => n + f.chunks, 0),
    })
  }
  folders.sort((a, b) => (a.category < b.category ? -1 : 1))
  return folders
}

export function KnowledgePanel(_props: ConvViewProps): ReactNode {
  const [entries, setEntries] = useState<KbEntry[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [importing, setImporting] = useState(false)
  const [importingLabel, setImportingLabel] = useState('导入中…')
  const [lastImport, setLastImport] = useState<ImportResult | null>(null)
  const [view, setView] = useState<View>({ kind: 'root' })
  const [editing, setEditing] = useState<Editing>(null)
  const [moving, setMoving] = useState<Moving>(null)
  const [hoveredFolder, setHoveredFolder] = useState<string | null>(null)
  const [collapsedFiles, setCollapsedFiles] = useState<Collapsed>(new Set())
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState<KbEntry[] | null>(null)
  // AI 整理
  const [classifying, setClassifying] = useState(false)
  const [suggestions, setSuggestions] = useState<ClassifySuggestion[] | null>(null)
  const [accepted, setAccepted] = useState<Set<number>>(new Set())
  // 文件夹同步状态
  const [folderStatus, setFolderStatus] = useState<FoldersPayload | null>(null)
  const [rescanning, setRescanning] = useState(false)
  const [showProblems, setShowProblems] = useState(false)
  // 使用模式：upload（默认，内容可编辑）/ mirror（映射磁盘，只读）
  const [mode, setMode] = useState<KbMode>('upload')
  // 映射模式的目录树（/api/kb/tree）与其展开/选中状态。
  const [treeNodes, setTreeNodes] = useState<TreeNode[]>([])
  const [treeLoading, setTreeLoading] = useState(true)
  // 已展开目录的 relPath 集合；null = 未初始化（首次拿到树时自动展开顶层）。
  const [expandedDirs, setExpandedDirs] = useState<Set<string> | null>(null)
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  // 树里点开文件的切块（source → 条目）：按需从 /api/kb/tree?source= 懒加载。
  const [treeChunks, setTreeChunks] = useState<Record<string, KbEntry[]>>({})
  const [treeChunksLoading, setTreeChunksLoading] = useState(false)
  // 扫描进度（用于"切换模式后首次加载"提示）。
  const [syncStatus, setSyncStatus] = useState<SyncStatusPayload | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const editInput = useRef<HTMLInputElement>(null)
  const createInput = useRef<HTMLInputElement>(null)
  // 已懒加载过切块的文件 source（避免重复请求，不触发重渲染）。
  const loadedSources = useRef<Set<string>>(new Set())

  /** 映射模式下所有写操作入口都应隐藏/禁用。 */
  const readOnly = mode === 'mirror'

  const refresh = useCallback(async () => {
    try {
      const data = await getJson<{ rows: KbEntry[]; categories: string[] }>('/api/kb/list')
      setEntries(data.rows)
      setCategories(data.categories)
    } catch (error) {
      console.error('knowledge-base: list failed', error)
    }
  }, [])

  /** 拉取监控目录同步状态（只读，不触发扫描）。 */
  const refreshFolders = useCallback(async () => {
    try {
      const data = await getJson<FoldersPayload>('/api/kb/folders')
      setFolderStatus(data)
      if (data.mode === 'mirror' || data.mode === 'upload') setMode(data.mode)
    } catch (error) {
      // 未配置监控目录或旧版本端点缺失时不打扰用户。
      console.debug('knowledge-base: folders unavailable', error)
    }
  }, [])

  /** 拉取目录树（映射模式）。只读端点，不触发扫描。 */
  const refreshTree = useCallback(async () => {
    try {
      const data = await getJson<TreePayload>('/api/kb/tree')
      setTreeNodes(data.tree)
      // 首次拿到树：默认展开所有监控根（顶层目录），下级保持收起。
      setExpandedDirs((prev) => {
        if (prev !== null) return prev
        return new Set(data.tree.map((n) => n.relPath))
      })
      setTreeLoading(false)
      return data
    } catch (error) {
      console.debug('knowledge-base: tree unavailable', error)
      setTreeLoading(false)
      return null
    }
  }, [])

  /** 拉取扫描进度。 */
  const refreshSyncStatus = useCallback(async () => {
    try {
      const data = await getJson<SyncStatusPayload>('/api/kb/sync-status')
      setSyncStatus(data)
      if (data.mode === 'mirror' || data.mode === 'upload') setMode(data.mode)
      return data
    } catch (error) {
      console.debug('knowledge-base: sync-status unavailable', error)
      return null
    }
  }, [])

  /** 拉取使用模式（/api/kb/settings）。端点缺失时保持默认 upload。 */
  const refreshMode = useCallback(async () => {
    try {
      const data = await getJson<{ settings?: { mode?: string } }>('/api/kb/settings')
      const value = data.settings?.mode
      if (value === 'mirror' || value === 'upload') setMode(value)
    } catch (error) {
      console.debug('knowledge-base: settings unavailable', error)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { void refreshFolders() }, [refreshFolders])
  useEffect(() => { void refreshMode() }, [refreshMode])
  useEffect(() => { void refreshSyncStatus() }, [refreshSyncStatus])

  // 模式确定后再拉目录树（映射模式才用得到）。
  useEffect(() => {
    if (mode === 'mirror') void refreshTree()
  }, [mode, refreshTree])

  // 同步进行中 → 轮询进度并随扫描推进刷新树与列表，直到 running 结束。
  // 这正是"切到映射模式首次加载会卡一下"的解法：不白屏空等，而是显示进度并增量填充。
  const syncRunning = mode === 'mirror' && (syncStatus?.running ?? false)
  useEffect(() => {
    if (!syncRunning) return
    const timer = setInterval(() => {
      void refreshSyncStatus()
      void refreshTree()
      void refresh()
    }, 1200)
    return () => clearInterval(timer)
  }, [syncRunning, refreshSyncStatus, refreshTree, refresh])

  // 同步从"进行中"转为"完成"的瞬间补刷一次，确保最后一批入库文件出现在树里。
  const wasSyncRunning = useRef(false)
  useEffect(() => {
    if (wasSyncRunning.current && !syncRunning && mode === 'mirror') {
      void refreshTree()
      void refresh()
      void refreshFolders()
    }
    wasSyncRunning.current = syncRunning
  }, [syncRunning, mode, refreshTree, refresh, refreshFolders])

  /** 手动触发一次重扫（全量）。 */
  const rescanFolders = useCallback(async () => {
    setRescanning(true)
    try {
      const result = await postJson<{
        scanned: number; added: number; updated: number; removed: number; failed: number; note?: string; error?: string
      }>('/api/kb/folder-rescan', {})
      if (result.error !== undefined) {
        window.alert(`同步失败：${result.error}`)
      } else if (result.note !== undefined) {
        window.alert(result.note)
      } else {
        window.alert(
          `同步完成：扫描 ${result.scanned} 个文件，新增 ${result.added}，更新 ${result.updated}，` +
          `清理 ${result.removed}，失败 ${result.failed}`,
        )
      }
      await refresh()
      await refreshFolders()
      await refreshTree()
      await refreshSyncStatus()
    } catch (error) {
      window.alert(`同步失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setRescanning(false)
    }
  }, [refresh, refreshFolders, refreshTree, refreshSyncStatus])

  // 编辑框自动聚焦。
  useEffect(() => {
    if (editing !== null) editInput.current?.focus()
  }, [editing])

  // 新建目录输入框自动聚焦。
  useEffect(() => {
    if (creatingCategory) createInput.current?.focus()
  }, [creatingCategory])

  /** 新建目录。 */
  const createCategory = useCallback(async (name: string) => {
    setCreatingCategory(false)
    const trimmed = name.trim()
    if (trimmed === '') return
    try {
      await postJson('/api/kb/create-category', { name: trimmed })
      await refresh()
    } catch (error) {
      window.alert(`新建目录失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [refresh])

  /**
   * 删除目录（支持级联）。
   *
   * 两阶段：先不带 force 请求，端点返回 409 + 真实计数；用户确认后带 force 重发。
   * 计数来自后端，不由前端估算——前端估算会与实际删除量不符。
   */
  const deleteCategory = useCallback(async (name: string) => {
    try {
      const first = await postJsonExpectAny<DeleteConfirmPayload>('/api/kb/delete-category', { name })
      if (first.status === 200) {
        // 空目录，直接删掉了。
        await refresh()
        return
      }
      if (first.status === 404) {
        window.alert(`目录「${name}」不存在（可能已被删除）`)
        await refresh()
        return
      }
      if (first.status !== 409 || first.data.needsConfirm !== true) {
        window.alert(`删除失败：${first.data.error ?? `HTTP ${first.status}`}`)
        return
      }
      const entries = first.data.entries ?? 0
      const files = first.data.files ?? 0
      const monitored = first.data.monitoredFiles ?? 0
      const extra = monitored > 0
        ? `\n\n其中 ${monitored} 个文件来自监控目录。`
        : ''
      const ok = window.confirm(
        `删除目录「${name}」？\n\n将同时删除 ${files} 个文件、${entries} 个条目，此操作不可恢复。${extra}`,
      )
      if (!ok) return
      const second = await postJsonExpectAny<{ error?: string }>(
        '/api/kb/delete-category', { name, force: true },
      )
      if (second.status !== 200) {
        window.alert(`删除失败：${second.data.error ?? `HTTP ${second.status}`}`)
        return
      }
      await refresh()
    } catch (error) {
      window.alert(`删除失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [refresh])

  const importFile = useCallback(async (file: File): Promise<ImportResult> => {
    const contentBase64 = await fileToBase64(file)
    const result = await postJson<ImportResult>('/api/kb/import', { name: file.name, contentBase64 })
    return result
  }, [])

  /** 批量导入：逐个上传（顺序执行，避免并发打爆端点），显示进度。 */
  const importFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return
    setImporting(true)
    const total = files.length
    let done = 0
    let failed = 0
    let lastOk: ImportResult | null = null
    for (const file of files) {
      try {
        lastOk = await importFile(file)
      } catch (error) {
        failed++
        console.error(`knowledge-base: import failed: ${file.name}`, error)
      }
      done++
      setImportingLabel(`导入中（${done}/${total}）`)
    }
    setImporting(false)
    if (lastOk !== null) {
      setLastImport(lastOk)
      setView({ kind: 'root' })
    }
    await refresh()
    if (failed > 0) {
      window.alert(`导入完成：成功 ${total - failed}/${total}，失败 ${failed} 个文件`)
    }
  }, [importFile, refresh])

  /** 触发 AI 整理：对未分类文件生成建议。 */
  const runClassify = useCallback(async () => {
    setClassifying(true)
    setSuggestions(null)
    setAccepted(new Set())
    try {
      const data = await postJson<{ suggestions: ClassifySuggestion[] }>('/api/kb/classify', {})
      setSuggestions(data.suggestions)
      // 默认全选无错误的建议
      setAccepted(new Set(
        data.suggestions.map((_, i) => i).filter((i) => data.suggestions[i]?.error === undefined),
      ))
    } catch (error) {
      window.alert(`AI 分析失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setClassifying(false)
    }
  }, [])

  /** 采纳建议：对选中的文件应用分类/改名。 */
  const applySuggestions = useCallback(async () => {
    if (suggestions === null) return
    let ok = 0
    let failed = 0
    for (const i of accepted) {
      const s = suggestions[i]
      if (s === undefined || s.error !== undefined) continue
      try {
        const currentCat = entries.find((e) => e.source === s.source)?.category
        // 分类变化 → 移动
        if (currentCat !== undefined && s.category !== undefined && s.category !== '' && s.category !== currentCat) {
          await postJson('/api/kb/move-file', { source: s.source, category: s.category })
        }
        // 文件名变化 → 重命名（改名后 source 变了，后续引用用新名）
        if (s.name !== undefined && s.name !== '' && !s.source.includes(s.name)) {
          const newName = `${s.name}${s.source.slice(s.source.lastIndexOf('.'))}`
          await postJson('/api/kb/rename-file', { source: s.source, newSource: newName })
        }
        ok++
      } catch (error) {
        failed++
        console.error(`apply suggestion failed: ${s.source}`, error)
      }
    }
    setSuggestions(null)
    await refresh()
    if (failed > 0) window.alert(`整理完成：成功 ${ok} 个，失败 ${failed} 个`)
  }, [accepted, suggestions, entries, refresh])

  /** 提交重命名（分类或文件）。分类改名后回根视图；文件改名留在当前分类视图。 */
  const submitRename = useCallback(async (value: string) => {
    const target = editing
    setEditing(null)
    if (target === null) return
    const name = value.trim()
    if (name === '' || name === target.value) return
    try {
      if (target.kind === 'category') {
        await postJson('/api/kb/rename-category', { oldCategory: target.value, newCategory: name })
        setView({ kind: 'root' })
      } else {
        await postJson('/api/kb/rename-file', { source: target.value, newSource: name })
      }
      await refresh()
    } catch (error) {
      window.alert(`重命名失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [editing, refresh])

  /** 移动文件到目标分类；留在当前分类视图（文件从列表消失）。 */
  const moveTo = useCallback(async (source: string, category: string) => {
    setMoving(null)
    try {
      await postJson('/api/kb/move-file', { source, category })
      await refresh()
    } catch (error) {
      window.alert(`移动失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [refresh])

  /** 折叠/展开文件分组。 */
  const toggleFile = useCallback((source: string) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev ?? [])
      if (next.has(source)) next.delete(source)
      else next.add(source)
      return next
    })
  }, [])

  /** 展开/收起目录树里的某个目录。 */
  const toggleDir = useCallback((relPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev ?? [])
      if (next.has(relPath)) next.delete(relPath)
      else next.add(relPath)
      return next
    })
  }, [])

  /**
   * 点开树里的文件 → 懒加载其切块（不依赖前端已加载的全量 entries）。
   * 已缓存则直接选中，不重复请求。
   */
  const selectTreeFile = useCallback(async (source: string) => {
    setSelectedFile(source)
    if (loadedSources.current.has(source)) return
    setTreeChunksLoading(true)
    try {
      const data = await getJson<{ chunks: KbEntry[] }>(`/api/kb/tree?source=${encodeURIComponent(source)}`)
      loadedSources.current.add(source)
      setTreeChunks((prev) => ({ ...prev, [source]: data.chunks }))
    } catch (error) {
      console.error('knowledge-base: tree chunks failed', error)
      setTreeChunks((prev) => ({ ...prev, [source]: [] }))
    } finally {
      setTreeChunksLoading(false)
    }
  }, [])

  /** 删除整个文件（该文件所有条目）。 */
  const deleteFile = useCallback(async (source: string) => {
    if (!window.confirm(`删除文件「${source}」？其所有条目将一并删除。`)) return
    try {
      await postJson('/api/kb/delete-file', { source })
      await refresh()
    } catch (error) {
      window.alert(`删除失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [refresh])

  /** 删除单个条目。 */
  const deleteEntry = useCallback(async (id: number) => {
    if (!window.confirm('删除这条内容？')) return
    try {
      await postJson('/api/kb/delete-entry', { id })
      await refresh()
    } catch (error) {
      window.alert(`删除失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }, [refresh])

  const runSearch = useCallback(async () => {
    if (query.trim() === '') { setSearchResults(null); return }
    try {
      const data = await getJson<{ rows: KbEntry[] }>(`/api/kb/search?q=${encodeURIComponent(query.trim())}`)
      setSearchResults(data.rows)
    } catch (error) {
      console.error('knowledge-base: search failed', error)
    }
  }, [query])

  const folders = buildFolders(entries)
  // 补齐配置中存在但尚无条目的空分类，并按配置顺序排列；不在配置中的分类（如重命名产生）追加在后。
  const fullFolders: FolderInfo[] = []
  for (const category of categories) {
    const existing = folders.find((f) => f.category === category)
    fullFolders.push(existing ?? { category, files: [], count: 0 })
  }
  for (const f of folders) {
    if (!categories.includes(f.category)) fullFolders.push(f)
  }
  // 面包屑不含根级：根视图（知识库首页）不显示面包屑，从分类级开始。
  const breadcrumbs: Array<{ label: string; onClick: () => void; current: boolean }> = []
  if (view.kind === 'category') {
    breadcrumbs.push({
      label: view.category,
      onClick: () => setView({ kind: 'category', category: view.category }),
      current: true,
    })
  }

  // 当前视图数据
  const currentFiles = view.kind === 'category'
    ? fullFolders.find((f) => f.category === view.category)?.files ?? []
    : []
  // 当前分类下全部条目（按文件分组展示）
  const categoryEntries = view.kind === 'category'
    ? entries.filter((e) => e.category === view.category)
    : []
  const isRoot = view.kind === 'root'

  /** 同步进度条宽度：total 已知按百分比，未知给一个示意性的半程填充。 */
  const syncProgressWidth = (): string => {
    const st = syncStatus?.status
    if (st === null || st === undefined || st.total <= 0) return '35%'
    const pct = Math.min(100, Math.round((st.done / st.total) * 100))
    return `${Math.max(4, pct)}%`
  }

  // 与聊天输入框同宽：复用 DSH 的 --dsh-chat-content-width 变量，居中。
  return (
    <div
      className="kb-panel"
      style={{
        maxWidth: 'var(--dsh-chat-content-width)', width: '100%', margin: '0 auto',
        padding: '20px 24px', color: 'var(--dsw-alias-label-primary)',
      }}
    >
      <style>{panelCss}</style>

      {/* 映射模式横幅：内容只读，说明为什么没有编辑入口 */}
      {readOnly && (
        <div style={{
          ...card, marginBottom: 14,
          background: 'var(--dsw-alias-state-warning-tertiary)',
          border: '.5px solid var(--dsw-alias-state-warning-primary)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <span style={{ fontSize: 16 }}>🔒</span>
            <span style={{ fontWeight: 600, color: 'var(--dsw-alias-state-warning-primary)' }}>
              映射模式 · 只读
            </span>
          </div>
          <p style={{ ...sub, margin: '6px 0 0', color: 'var(--dsw-alias-label-secondary)' }}>
            知识库严格映射你配置的磁盘文件夹，内容由磁盘决定。
            要增删改内容，请直接修改磁盘文件，然后点「立即同步」（或等自动同步）。
            如需自己管理内容，请在设置里切换为「上传模式」。
          </p>
        </div>
      )}

      <div style={{ ...card, marginBottom: 14 }}>
        <h3 style={heading}>知识库</h3>
        <p style={sub}>
          支持 md / txt / json / yml / csv / docx / xlsx / doc / xls / pdf，无大小限制；
          文件按章节切块，同名重导 = 覆盖更新。
          {readOnly ? '当前为映射模式，内容由磁盘目录同步而来。' : '整个文件夹可在设置里接入自动同步。'}
        </p>

        {/* 上传区：映射模式下禁用（不接受上传，内容只来自磁盘） */}
        <div
          style={readOnly ? { ...dropZone, cursor: 'not-allowed', opacity: .55 } : dropZone}
          onClick={() => { if (!readOnly) fileInput.current?.click() }}
          title={readOnly ? '映射模式下内容来自磁盘，不支持上传' : undefined}
        >
          {importing ? importingLabel : (readOnly ? '映射模式：内容来自磁盘，不支持上传' : '点击选择文件（可多选）')}
        </div>
        <input
          ref={fileInput} type="file" multiple style={{ display: 'none' }}
          disabled={readOnly}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            if (files.length > 0) void importFiles(files)
            e.target.value = ''
          }}
        />

        {lastImport !== null && lastImport.imported > 0 && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--dsw-alias-state-success-primary)', background: 'var(--dsw-alias-state-success-tertiary)', borderRadius: 'var(--dsw-radius-sm)', padding: '8px 12px' }}>
            ✓ 已导入《{lastImport.source}》：{lastImport.imported} 个条目，分类「{lastImport.category}」（可在目录中重命名 / 移动）
          </div>
        )}

        {/* AI 整理入口（映射模式下隐藏：建议的前提是内容可改） */}
        {!readOnly && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12, borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 12, alignItems: 'center' }}>
            <button style={primaryButton} onClick={() => void runClassify()} disabled={classifying}>
              {classifying ? 'AI 分析中…' : '🤖 AI 整理'}
            </button>
            <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>对未分类文件自动建议分类 / 文件名 / 标签，确认后应用</span>
          </div>
        )}
      </div>

      {/* 监控目录同步状态（仅在配置了 folders 时出现） */}
      {folderStatus !== null && folderStatus.folders.length > 0 && (
        <div style={{ ...card, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <h3 style={{ ...heading, fontSize: 14, margin: 0 }}>📂 监控目录</h3>
            <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
              {folderStatus.sync.watch ? '实时监听中' : '仅定时扫描'}
              {folderStatus.sync.rescanMinutes > 0 ? ` · 每 ${folderStatus.sync.rescanMinutes} 分钟兜底重扫` : ''}
              {' · '}
              {folderStatus.office.pythonAvailable ? 'Office 走 Python 解析' : 'Office 走内置解析'}
            </span>
            {mode === 'mirror' && (
              <button
                style={{ ...smallBtn, marginLeft: 'auto' }}
                onClick={() => void rescanFolders()}
                disabled={rescanning}
              >
                {rescanning ? '同步中…' : '↻ 立即同步'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {folderStatus.folders.map((folder) => (
              <div
                key={folder.label}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5,
                  padding: '7px 10px', borderRadius: 'var(--dsw-radius-sm)',
                  background: 'var(--dsw-alias-fill-l1)',
                }}
              >
                <span style={{ fontWeight: 600, color: 'var(--dsw-alias-label-primary)', flexShrink: 0 }}>
                  {folder.label}
                </span>
                <span
                  style={{
                    fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', flex: 1, minWidth: 0,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                  title={folder.path}
                >
                  {folder.path}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', flexShrink: 0 }}>
                  {folder.files} 个文件 · {folder.chunks} 个条目
                </span>
                {folder.error > 0 && (
                  <span style={{
                    fontSize: 11, color: 'var(--dsw-alias-state-error-primary)',
                    background: 'var(--dsw-alias-state-error-tertiary)',
                    borderRadius: 999, padding: '1px 8px', flexShrink: 0,
                  }}>
                    {folder.error} 个失败
                  </span>
                )}
                {folder.skipped > 0 && (
                  <span style={{
                    fontSize: 11, color: 'var(--dsw-alias-state-warning-primary)',
                    background: 'var(--dsw-alias-state-warning-tertiary)',
                    borderRadius: 999, padding: '1px 8px', flexShrink: 0,
                  }}>
                    {folder.skipped} 个跳过
                  </span>
                )}
              </div>
            ))}
          </div>
          {folderStatus.problems.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <button style={smallBtn} onClick={() => setShowProblems((v) => !v)}>
                {showProblems ? '收起清单' : `查看失败/跳过清单（${folderStatus.problems.length}）`}
              </button>
              {showProblems && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {folderStatus.problems.map((problem) => (
                    <div
                      key={problem.source}
                      style={{
                        fontSize: 11.5, padding: '6px 10px', borderRadius: 'var(--dsw-radius-sm)',
                        background: problem.status === 'error'
                          ? 'var(--dsw-alias-state-error-tertiary)'
                          : 'var(--dsw-alias-state-warning-tertiary)',
                      }}
                    >
                      <div style={{
                        fontWeight: 600,
                        color: problem.status === 'error'
                          ? 'var(--dsw-alias-state-error-primary)'
                          : 'var(--dsw-alias-state-warning-primary)',
                      }}>
                        {problem.source}
                      </div>
                      <div style={{ color: 'var(--dsw-alias-label-secondary)', marginTop: 2, wordBreak: 'break-all' }}>
                        {problem.message ?? problem.status}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AI 建议面板（映射模式下不渲染：建议的前提是内容可改） */}
      {suggestions !== null && !readOnly && (
        <div style={{ ...card, border: '.5px solid var(--dsw-alias-state-business-primary)', background: 'var(--dsw-alias-state-business-tertiary)', marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
                🤖 AI 建议（只建议，不改动；勾选后点"应用"）
              </div>
              {suggestions.map((s, i) => (
                <div key={s.source} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid var(--dsw-alias-border-l1)', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={accepted.has(i)}
                    disabled={s.error !== undefined}
                    onChange={() => {
                      setAccepted((prev) => {
                        const next = new Set(prev)
                        if (next.has(i)) next.delete(i)
                        else next.add(i)
                        return next
                      })
                    }}
                  />
                  <span style={{ flex: '0 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.source}</span>
                  {s.error !== undefined ? (
                    <span style={{ color: 'var(--dsw-alias-state-error-primary)', flex: 1 }}>⚠️ {s.error}</span>
                  ) : (
                    <>
                      <span style={{ color: 'var(--dsw-alias-label-tertiary)' }}>→</span>
                      <span style={{ color: 'var(--dsw-alias-link)', fontWeight: 500 }}>{s.category}</span>
                      <span style={{ color: 'var(--dsw-alias-label-secondary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.name}
                        {Array.isArray(s.tags) && s.tags.length > 0 ? ` · #${s.tags.join(' #')}` : ''}
                      </span>
                    </>
                  )}
                </div>
              ))}
              <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                <button style={primaryBtn} onClick={() => void applySuggestions()}>应用选中（{accepted.size}）</button>
                <button style={smallBtn} onClick={() => setSuggestions(null)}>取消</button>
              </div>
        </div>
      )}

      {/* 检索 */}
      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={inputStyle} placeholder="检索知识库…（如：ISO9001、参数、安装）"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSearchResults(null) }}
            onKeyDown={(e) => { if (e.key === 'Enter') void runSearch() }}
          />
          <button style={primaryButton} onClick={() => void runSearch()}>检索</button>
          {searchResults !== null && (
            <button style={button} onClick={() => { setQuery(''); setSearchResults(null) }}>返回目录</button>
          )}
        </div>
      </div>

      {/* 目录浏览器 */}
      <div style={card}>
        {searchResults === null ? (
          <>
            {/* ── 映射模式：按磁盘目录结构展示为可折叠树 ── */}
            {readOnly ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>目录结构</span>
                  <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
                    点目录展开/收起，点文件查看切块
                  </span>
                  <button style={{ ...smallBtn, marginLeft: 'auto' }} onClick={() => void refreshTree()}>
                    ↻ 刷新
                  </button>
                </div>

                {/* 同步进行中横幅：切到映射模式后首轮扫描在后台跑，这里给出进度而非白屏空等。 */}
                {syncRunning && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                    padding: '9px 12px', marginBottom: 10, borderRadius: 'var(--dsw-radius-sm)',
                    background: 'var(--dsw-alias-state-warning-tertiary)',
                    border: '.5px solid var(--dsw-alias-state-warning-primary)',
                    fontSize: 12.5, color: 'var(--dsw-alias-state-warning-primary)',
                  }}>
                    <span style={{ animation: 'kb-spin 1s linear infinite', display: 'inline-block' }}>⟳</span>
                    <span style={{ fontWeight: 600 }}>
                      正在同步{syncStatus?.status?.reason ? `（${syncStatus.status.reason}）` : ''}…
                    </span>
                    <span style={{ color: 'var(--dsw-alias-label-secondary)' }}>
                      {(() => {
                        const st = syncStatus?.status
                        if (st === null || st === undefined) return `已入库 ${syncStatus?.files ?? 0} 个文件`
                        if (st.total > 0) return `${st.done}/${st.total} 个文件 · 新增 ${st.added} · 更新 ${st.updated}${st.failed > 0 ? ` · 失败 ${st.failed}` : ''}`
                        return `已入库 ${syncStatus?.files ?? 0} 个文件`
                      })()}
                    </span>
                    {/* 进度条（total 已知时按百分比，未知时不确定动画） */}
                    <span style={{
                      flex: '1 1 120px', minWidth: 80, height: 6, borderRadius: 999,
                      background: 'var(--dsw-alias-border-l2)', overflow: 'hidden', position: 'relative',
                    }}>
                      <span style={{
                        position: 'absolute', inset: 0, width: syncProgressWidth(),
                        background: 'var(--dsw-alias-state-warning-primary)', borderRadius: 999,
                        transition: 'width .3s',
                      }} />
                    </span>
                  </div>
                )}

                {/* 首次加载骨架：切到映射模式后 tree 正在拉取 */}
                {treeLoading && treeNodes.length === 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} style={{ ...treeRow, ...treeIndent(0), background: 'var(--dsw-alias-fill-l1)', opacity: 0.6 }}>
                        <span style={treeChevron}>▸</span>
                        <span style={{ ...treeName, height: 13, background: 'var(--dsw-alias-border-l2)', borderRadius: 4, width: `${120 - i * 18}px` }} />
                      </div>
                    ))}
                    <p style={{ ...sub, margin: '8px 0 0' }}>正在读取目录结构…</p>
                  </div>
                )}

                {/* 已同步出内容：渲染树 */}
                {!treeLoading && treeNodes.length > 0 && (
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <div style={{ flex: '1 1 280px', minWidth: 240, maxHeight: '58vh', overflowY: 'auto' }}>
                      <TreeBranch
                        nodes={treeNodes}
                        depth={0}
                        expanded={expandedDirs ?? new Set()}
                        selected={selectedFile}
                        onToggle={toggleDir}
                        onSelect={(source) => void selectTreeFile(source)}
                      />
                    </div>
                    {/* 右栏：选中文件的切块条目 */}
                    <div style={{ flex: '1 1 320px', minWidth: 260, borderLeft: '.5px solid var(--dsw-alias-border-l1)', paddingLeft: 14 }}>
                      {selectedFile === null ? (
                        <p style={{ ...sub, paddingTop: 6 }}>从左侧选择一个文件查看其内容条目。</p>
                      ) : treeChunksLoading && treeChunks[selectedFile] === undefined ? (
                        <p style={{ ...sub, paddingTop: 6 }}>加载切块中…</p>
                      ) : (
                        <>
                          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, wordBreak: 'break-all' }}>
                            📄 {selectedFile}
                          </div>
                          {(treeChunks[selectedFile] ?? []).length === 0 ? (
                            <p style={{ ...sub }}>该文件没有可显示的条目。</p>
                          ) : (
                            (treeChunks[selectedFile] ?? []).map((entry) => (
                              <div key={entry.id} style={{ ...row, cursor: 'default', padding: '8px 0', borderBottom: '1px solid var(--dsw-alias-border-l1)', borderRadius: 0 }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                    <span style={{ fontWeight: 500, color: 'var(--dsw-alias-label-primary)', flex: '0 1 auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {entry.name}
                                    </span>
                                    {entry.tags.map((tag) => (
                                      <span key={tag} style={{ display: 'inline-block', fontSize: 11, color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-markdown-tag)', borderRadius: 999, padding: '1px 8px', flexShrink: 0 }}>{tag}</span>
                                    ))}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', marginTop: 3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                    {entry.summary}
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* 没有配置目录 / 未同步出文件 */}
                {!treeLoading && treeNodes.length === 0 && (
                  <p style={{ ...sub, padding: '8px 0' }}>
                    知识库为空：请检查监控目录是否已配置并同步。
                    {syncRunning ? '（正在同步中，稍候会自动出现）' : ''}
                  </p>
                )}
              </>
            ) : (
              <>
            {/* 面包屑 + 返回（根视图无面包屑） */}
            <div style={breadcrumb}>
              {!isRoot && <button style={backBtn} onClick={() => setView({ kind: 'root' })}>← 上一级</button>}
              {breadcrumbs.length > 0 && <span style={{ color: 'var(--dsw-alias-label-tertiary)' }}>/</span>}
              {breadcrumbs.map((c, i) => (
                <span key={i} style={c.current ? crumbCurrent : crumb} onClick={c.onClick}>{c.label}</span>
              ))}
              {view.kind === 'category' && !readOnly && (
                <button
                  style={{ ...smallBtn, marginLeft: 'auto' }}
                  onClick={() => setEditing({ kind: 'category', value: view.category })}
                >
                  重命名分类
                </button>
              )}
            </div>

            {/* 编辑框（面包屑下显示，映射模式不可用） */}
            {editing !== null && !readOnly && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0 0 10px' }}>
                <input
                  ref={editInput} style={renameInput}
                  defaultValue={editing.value}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submitRename((e.target as HTMLInputElement).value)
                    if (e.key === 'Escape') setEditing(null)
                  }}
                  onBlur={(e) => void submitRename(e.target.value)}
                />
                <button style={primaryBtn} onClick={(e) => void submitRename((e.target as HTMLButtonElement).previousElementSibling as HTMLInputElement ? ((e.target as HTMLButtonElement).previousElementSibling as HTMLInputElement).value : '')}>确定</button>
                <button style={smallBtn} onClick={() => setEditing(null)}>取消</button>
              </div>
            )}

            {/* 根视图：分类目录（列表样式：图标 + 目录名，含空目录） */}
            {isRoot && (
              <>
                {/* 新建目录：按钮 + 内联输入框（映射模式下分类由目录结构决定，不可新建） */}
                {!readOnly && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0 0 10px' }}>
                    {creatingCategory ? (
                      <>
                        <input
                          ref={createInput}
                          style={renameInput}
                          placeholder="输入新目录名称，回车创建"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void createCategory((e.target as HTMLInputElement).value)
                            if (e.key === 'Escape') setCreatingCategory(false)
                          }}
                          onBlur={(e) => void createCategory(e.target.value)}
                        />
                        <button style={primaryBtn} onClick={(e) => void createCategory((e.target as HTMLButtonElement).previousElementSibling as HTMLInputElement ? ((e.target as HTMLButtonElement).previousElementSibling as HTMLInputElement).value : '')}>创建</button>
                        <button style={smallBtn} onClick={() => setCreatingCategory(false)}>取消</button>
                      </>
                    ) : (
                      <button style={smallBtn} onClick={() => setCreatingCategory(true)}>＋ 新建目录</button>
                    )}
                  </div>
                )}
                {fullFolders.length === 0
                  ? <p style={{ ...sub, padding: '8px 0' }}>
                      {readOnly ? '知识库为空：请检查监控目录是否已配置并同步。' : '知识库为空，先导入一个文件，或新建一个目录。'}
                    </p>
                  : <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {fullFolders.map((folder) => (
                        <div
                          key={folder.category}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 12, padding: '11px 12px',
                            borderRadius: 'var(--dsw-radius-sm)',
                            border: editing !== null && editing.kind === 'category' && editing.value === folder.category
                              ? '1px solid var(--dsw-alias-border-selected)'
                              : hoveredFolder === folder.category ? '.5px solid var(--dsw-alias-border-l3)' : '.5px solid transparent',
                            cursor: 'pointer',
                            background: hoveredFolder === folder.category ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
                            transition: 'border-color .15s, background .15s', position: 'relative',
                          }}
                          onClick={() => setView({ kind: 'category', category: folder.category })}
                          onMouseEnter={() => setHoveredFolder(folder.category)}
                          onMouseLeave={() => setHoveredFolder(null)}
                        >
                          {/* 图标 + 目录名：名称紧跟图标 */}
                          <span style={{ fontSize: 18, flexShrink: 0 }}>📁</span>
                          <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--dsw-alias-label-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {folder.category}
                          </span>
                          <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', marginLeft: 4, flexShrink: 0 }}>
                            {folder.files.length > 0 ? `${folder.files.length} 个文件 · ${folder.count} 个条目` : '空目录'}
                          </span>
                          {/* 写操作入口：映射模式一律不渲染 */}
                          {!readOnly && hoveredFolder === folder.category && (
                            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                              <button
                                style={{ ...smallBtn, padding: '1px 8px', fontSize: 12 }}
                                onClick={() => setEditing({ kind: 'category', value: folder.category })}
                                title="重命名目录"
                              >
                                ✏️ 重命名
                              </button>
                              <button
                                style={{ ...smallBtn, padding: '1px 8px', fontSize: 12, color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' }}
                                onClick={() => void deleteCategory(folder.category)}
                                title={folder.files.length > 0 ? '删除目录（内容会被一并删除）' : '删除空目录'}
                              >
                                🗑 删除
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>}
              </>
            )}

            {/* 分类视图：文件分组 + 直接展示条目（两级结构，不再进第三层） */}
            {view.kind === 'category' && (
              currentFiles.length === 0
                ? <p style={{ ...sub, padding: '8px 0' }}>该分类为空。</p>
                : <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 4 }}>
                    {currentFiles.map((file) => {
                      const fileChunks = categoryEntries.filter((e) => (e.source ?? '(无来源)') === file.source)
                      const collapsed = collapsedFiles?.has(file.source) ?? false
                      return (
                        <div key={file.source} style={{ border: '.5px solid var(--dsw-alias-border-l1)', borderRadius: 'var(--dsw-radius-md)' }}>
                          {/* 文件分组头：可折叠 + 重命名 + 移动到 */}
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', cursor: 'pointer', borderRadius: 'var(--dsw-radius-md)' }}
                            onClick={() => toggleFile(file.source)}
                            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)' }}
                            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                          >
                            <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary)', width: 12, flexShrink: 0 }}>{collapsed ? '▸' : '▾'}</span>
                            <span style={iconSize}>📄</span>
                            <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--dsw-alias-label-primary)' }}>{file.source}</span>
                            <span style={meta}>{fileChunks.length} 块 · {file.updatedAt}</span>
                            <div style={rowActions} onClick={(e) => e.stopPropagation()}>
                              {/* 文件级写操作：映射模式下一律不渲染（文件由磁盘决定） */}
                              {!readOnly && (
                                <>
                                  {moving?.source === file.source && (
                                    <select
                                      autoFocus
                                      style={{ border: '1px solid var(--dsw-alias-border-l3)', background: 'var(--dsw-specific-input-major)', color: 'var(--dsw-alias-label-primary)', borderRadius: 'var(--dsw-radius-sm)', padding: '2px 6px', fontSize: 11.5 }}
                                      value=""
                                      onChange={(e) => { if (e.target.value !== '') void moveTo(file.source, e.target.value) }}
                                      onBlur={() => setMoving(null)}
                                    >
                                      <option value="" disabled>移动到…</option>
                                      {categories.filter((c) => c !== view.category).map((c) => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                  )}
                                  <button style={smallBtn} onClick={() => setMoving({ source: file.source })}>移动到…</button>
                                  <button style={smallBtn} onClick={() => setEditing({ kind: 'file', value: file.source })}>✏️ 重命名</button>
                                  <button style={{ ...smallBtn, color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' }} onClick={() => void deleteFile(file.source)}>🗑 删除</button>
                                </>
                              )}
                            </div>
                          </div>
                          {/* 文件内容：切块条目直接展示 */}
                          {!collapsed && fileChunks.map((entry) => (
                            <div key={entry.id} style={{ ...row, cursor: 'default', paddingLeft: 34, borderTop: '1px solid var(--dsw-alias-border-l1)', borderRadius: 0 }}>
                              <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-dimmed)' }}>·</span>
                              {/* 文本容器：flex 布局保证超长内容省略号截断 */}
                              <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                <span style={{ fontWeight: 500, color: 'var(--dsw-alias-label-primary)', flex: '0 1 auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {entry.name}
                                </span>
                                <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', flex: '1 1 auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {entry.summary}
                                </span>
                                {entry.tags.map((tag) => (
                                  <span key={tag} style={{ display: 'inline-block', fontSize: 11, color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-markdown-tag)', borderRadius: 999, padding: '1px 8px', flexShrink: 0 }}>{tag}</span>
                                ))}
                              </div>
                              {!readOnly && (
                                <button
                                  style={{ ...smallBtn, color: 'var(--dsw-alias-label-tertiary)', borderColor: 'transparent', fontSize: 13, padding: '1px 6px', flexShrink: 0 }}
                                  title="删除这条内容"
                                  onClick={(e) => { e.stopPropagation(); void deleteEntry(entry.id) }}
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </div>
            )}
              </>
            )}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <h3 style={{ ...heading, fontSize: 14 }}>检索结果（{searchResults.length}）</h3>
              <button style={button} onClick={() => { setQuery(''); setSearchResults(null) }}>返回目录</button>
            </div>
            {searchResults.map((entry) => (
              <div key={entry.id} style={{ ...row, cursor: 'default', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                    <span style={{ color: 'var(--dsw-alias-label-primary)', flex: '0 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.name}</span>
                    <span style={{ color: 'var(--dsw-alias-label-tertiary)', fontSize: 11.5, flex: '0 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={`${entry.category} / ${entry.source ?? ''}`}>
                      {entry.category} / {entry.source ?? ''}
                    </span>
                  </div>
                  <div style={{ color: 'var(--dsw-alias-label-secondary)', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.summary}</div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
