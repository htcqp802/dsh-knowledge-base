/**
 * 目录选择弹窗 —— 内置浏览器（选择监控目录的唯一方式）。
 *
 * 后端 /api/kb/browse 逐级列子目录，/api/kb/search-dir 按名称有界搜索。
 * 体验对齐原生选择框：盘符一键切换、手输路径直达、面包屑跳转、目录名搜索。
 *
 * 只列目录、不读文件内容；后端已过滤系统噪音目录并限制单层数量与搜索规模。
 * 样式全部走 DSH 主题 token，light / dark 自适应。
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react'

/** /api/kb/browse 返回体。 */
interface BrowsePayload {
  /** 当前目录绝对路径；根锚点视图（盘符列表）时为 null。 */
  path: string | null
  /** 父目录路径；已在锚点时为 null。 */
  parent: string | null
  /** 子目录列表。 */
  children: Array<{ name: string; path: string }>
  /** 是否还有更多子目录未列出（超出后端上限）。 */
  hasMore: boolean
  /** 出错时的说明。 */
  error?: string
}

/** /api/kb/search-dir 返回体。 */
interface SearchPayload {
  matches: Array<{ name: string; path: string }>
  /** 命中过多 / 遍历超限，结果不完整。 */
  truncated: boolean
  error?: string
}

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 1000,
  background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 35%, transparent)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: 24,
}

const dialog: React.CSSProperties = {
  width: 'min(720px, 100%)', maxHeight: '86vh', display: 'flex', flexDirection: 'column',
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-lg)',
  background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)',
  boxShadow: 'var(--dsw-shadow-lv1)', overflow: 'hidden',
}

const header: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10,
  padding: '12px 16px', borderBottom: '.5px solid var(--dsw-alias-border-l2)',
}

const title: React.CSSProperties = { fontSize: 13.5, fontWeight: 600, flex: 1, minWidth: 0 }

const btn: React.CSSProperties = {
  padding: '5px 12px', fontSize: 12, cursor: 'pointer', flexShrink: 0,
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-sm)',
  background: 'var(--dsw-alias-fill-l1)', color: 'var(--dsw-alias-label-primary)',
}

const primaryBtn: React.CSSProperties = {
  ...btn,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-primary-foreground)',
  border: '.5px solid var(--dsw-alias-button-primary-fill)',
}

const input: React.CSSProperties = {
  flex: 1, minWidth: 0, padding: '6px 10px', fontSize: 12,
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-sm)',
  background: 'var(--dsw-alias-fill-l1)', color: 'var(--dsw-alias-label-primary)',
  outline: 'none', fontFamily: 'var(--dsw-font-mono, monospace)',
}

const toolbar: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px',
  borderBottom: '.5px solid var(--dsw-alias-border-l2)',
}

const crumbBar: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 2, padding: '6px 16px',
  borderBottom: '.5px solid var(--dsw-alias-border-l2)', fontSize: 12,
  overflowX: 'auto', whiteSpace: 'nowrap',
}

const crumb: React.CSSProperties = {
  padding: '2px 7px', fontSize: 12, cursor: 'pointer', flexShrink: 0,
  border: 'none', borderRadius: 'var(--dsw-radius-sm)',
  background: 'transparent', color: 'var(--dsw-alias-label-secondary)',
}

const crumbActive: React.CSSProperties = {
  ...crumb,
  background: 'var(--dsw-alias-fill-l2)', color: 'var(--dsw-alias-label-primary)',
  fontWeight: 600,
}

const list: React.CSSProperties = {
  flex: 1, minHeight: 220, overflowY: 'auto', padding: '6px 8px',
}

const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
  borderRadius: 'var(--dsw-radius-sm)', fontSize: 12.5, cursor: 'pointer',
}

const footer: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
  borderTop: '.5px solid var(--dsw-alias-border-l2)',
}

/** 行悬停高亮（内联样式版本，与既有实现一致的轻量做法）。 */
const hoverOn = (e: React.MouseEvent<HTMLDivElement>): void => {
  e.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)'
}
const hoverOff = (e: React.MouseEvent<HTMLDivElement>): void => {
  e.currentTarget.style.background = 'transparent'
}

/** 把绝对路径拆成可点击的面包屑段（兼容 Windows 盘符与 Unix 根）。 */
function buildCrumbs(p: string): Array<{ label: string; path: string }> {
  const isWin = /^[A-Za-z]:/.test(p)
  const sep = isWin ? '\\' : '/'
  const root = isWin ? `${p.slice(0, 2)}\\` : '/'
  const rest = isWin ? p.slice(3) : p.slice(1)
  const parts = rest.split(/[\\/]+/).filter(Boolean)
  const crumbs: Array<{ label: string; path: string }> = [{ label: isWin ? root : '/', path: root }]
  let acc = root
  for (const part of parts) {
    acc = acc === root ? root + part : acc + sep + part
    crumbs.push({ label: part, path: acc })
  }
  return crumbs
}

/** 内置目录浏览器：逐级进入 + 盘符切换 + 手输直达 + 名称搜索。 */
export function FolderPicker(props: {
  /** 打开时的初始路径（可为空 → 从锚点开始）。 */
  initialPath: string
  /** 选定目录后回调（父组件负责关窗并回填）。 */
  onPick: (path: string) => void
  /** 取消 / 关闭。 */
  onClose: () => void
}): ReactNode {
  const { initialPath, onPick, onClose } = props
  const [data, setData] = useState<BrowsePayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 盘符列表（Windows 锚点视图拿到的），用于顶部快捷切换条。 */
  const [drives, setDrives] = useState<Array<{ name: string; path: string }>>([])
  /** 路径输入框（与当前浏览目录同步，允许手改后回车直达）。 */
  const [pathInput, setPathInput] = useState('')
  /** 搜索：关键词 / 结果 / 进行中标志。 */
  const [keyword, setKeyword] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchResults, setSearchResults] = useState<SearchPayload | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)

  const inSearch = searchResults !== null || searching

  /** 拉取某目录的子项（成功即退出搜索视图；失败保留旧列表只提示错误）。 */
  const load = useCallback(async (dir: string) => {
    setLoading(true)
    setError(null)
    setSearchResults(null)
    try {
      const res = await fetch(`/api/kb/browse?path=${encodeURIComponent(dir)}`)
      const payload = (await res.json()) as BrowsePayload
      if (!res.ok || payload.error !== undefined) {
        setError(payload.error ?? `HTTP ${res.status}`)
        return
      }
      setData(payload)
      setPathInput(payload.path ?? '')
      // 锚点视图（path:null）返回的就是盘符列表，顺便缓存给快捷条。
      if (payload.path === null) setDrives(payload.children)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  // 打开时定位到初始路径（无效则提示，可手动去别处）。
  useEffect(() => {
    void load(initialPath.trim())
  }, [initialPath, load])

  // 单独抓一次锚点，确保初始路径是子目录时盘符快捷条也可用（Unix 返回非 null，自然跳过）。
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch('/api/kb/browse?path=')
        const payload = (await res.json()) as BrowsePayload
        if (!cancelled && payload.path === null) setDrives(payload.children)
      } catch {
        // 拿不到盘符不影响浏览。
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Esc：搜索中先退出搜索，否则关闭弹窗。
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      if (searchResults !== null) setSearchResults(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchResults, onClose])

  /** 在当前浏览目录下按名称搜索子目录（有界 BFS）。 */
  const runSearch = useCallback(async () => {
    const q = keyword.trim()
    const root = data?.path
    if (q === '' || root == null || root === '' || searching) return
    setSearching(true)
    setSearchError(null)
    try {
      const res = await fetch(`/api/kb/search-dir?q=${encodeURIComponent(q)}&root=${encodeURIComponent(root)}`)
      const payload = (await res.json()) as SearchPayload
      if (!res.ok || payload.error !== undefined) {
        setSearchError(payload.error ?? `HTTP ${res.status}`)
        setSearchResults(null)
      } else {
        setSearchResults(payload)
      }
    } catch (e) {
      setSearchError(e instanceof Error ? e.message : String(e))
      setSearchResults(null)
    } finally {
      setSearching(false)
    }
  }, [keyword, data?.path, searching])

  const atRoot = data?.parent === null || data?.parent === undefined
  const canPick = data?.path != null && data.path !== ''
  const currentDrive = data?.path != null && /^[A-Za-z]:/.test(data.path) ? data.path.slice(0, 2).toUpperCase() : null

  return (
    <div style={overlay} onClick={onClose}>
      {/* 点击对话框内部不冒泡到遮罩，避免误关。 */}
      <div style={dialog} onClick={(e) => e.stopPropagation()}>
        <div style={header}>
          <span style={title}>选择监控目录</span>
          <button style={btn} onClick={onClose}>取消</button>
        </div>

        {drives.length > 0 && (
          <div style={{ ...toolbar, gap: 6, padding: '6px 16px' }}>
            <span style={{ fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', flexShrink: 0 }}>磁盘</span>
            {drives.map((d) => {
              const letter = d.path.slice(0, 1).toUpperCase()
              const active = letter === currentDrive
              return (
                <button
                  key={d.path}
                  style={active ? crumbActive : crumb}
                  onClick={() => { void load(d.path) }}
                  disabled={loading || searching}
                >
                  {letter}:
                </button>
              )
            })}
          </div>
        )}

        <div style={toolbar}>
          <input
            style={input}
            value={pathInput}
            placeholder="输入目录路径，回车直达（如 E:\doc\网络安全）"
            spellCheck={false}
            onChange={(e) => setPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                const t = pathInput.trim()
                if (t !== '') void load(t)
              }
            }}
          />
          <button
            style={btn}
            disabled={loading || pathInput.trim() === ''}
            onClick={() => { void load(pathInput.trim()) }}
          >
            前往
          </button>
        </div>

        <div style={crumbBar}>
          {inSearch ? (
            <>
              <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                在 {data?.path ?? ''} 中搜索「{keyword.trim()}」
              </span>
              <button style={crumb} onClick={() => setSearchResults(null)}>← 退出搜索</button>
            </>
          ) : data?.path != null ? (
            <>
              <button style={crumb} onClick={() => { void load('') }} disabled={loading}>计算机</button>
              {buildCrumbs(data.path).map((c, i, arr) => (
                <span key={c.path} style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
                  <span style={{ color: 'var(--dsw-alias-label-tertiary)', flexShrink: 0 }}>›</span>
                  <button
                    style={i === arr.length - 1 ? crumbActive : crumb}
                    title={c.path}
                    onClick={() => { void load(c.path) }}
                    disabled={loading}
                  >
                    {c.label}
                  </button>
                </span>
              ))}
            </>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }}>选择磁盘</span>
          )}
        </div>

        <div style={toolbar}>
          <input
            style={input}
            value={keyword}
            placeholder="搜索当前目录下的子目录名称…"
            spellCheck={false}
            disabled={!canPick || loading}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void runSearch()
              }
            }}
          />
          <button
            style={btn}
            onClick={() => void runSearch()}
            disabled={!canPick || searching || keyword.trim() === ''}
          >
            {searching ? '搜索中…' : '搜索'}
          </button>
        </div>

        <div style={list}>
          {(loading || searching) && (
            <div style={{ padding: '24px 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', textAlign: 'center' }}>
              {searching ? '搜索目录…' : '读取目录…'}
            </div>
          )}

          {!loading && error !== null && !inSearch && (
            <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--dsw-alias-state-error-primary)' }}>
              无法读取：{error}
            </div>
          )}

          {searchError !== null && (
            <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--dsw-alias-state-error-primary)' }}>
              搜索失败：{searchError}
            </div>
          )}

          {/* 搜索视图：命中列表，点击直接进入该目录。 */}
          {!searching && searchResults !== null && (
            <>
              {searchResults.matches.length === 0 && (
                <div style={{ padding: '24px 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', textAlign: 'center' }}>
                  没有名称包含「{keyword.trim()}」的子目录{searchResults.truncated ? '（搜索范围已达上限）' : ''}。
                </div>
              )}
              {searchResults.matches.map((m) => (
                <div
                  key={m.path}
                  style={row}
                  onClick={() => { void load(m.path) }}
                  onMouseEnter={hoverOn}
                  onMouseLeave={hoverOff}
                >
                  <span style={{ flexShrink: 0 }}>📁</span>
                  <span style={{ flexShrink: 0, fontWeight: 600 }}>{m.name}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }} title={m.path}>
                    {m.path.slice(0, m.path.length - m.name.length - 1)}
                  </span>
                </div>
              ))}
              {searchResults.truncated && searchResults.matches.length > 0 && (
                <div style={{ padding: '8px 12px', fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
                  结果过多或目录过深，仅列出前 {searchResults.matches.length} 条。
                </div>
              )}
            </>
          )}

          {/* 浏览视图：子目录列表。 */}
          {!loading && !inSearch && error === null && data !== null && (
            <>
              {data.children.length === 0 && (
                <div style={{ padding: '24px 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', textAlign: 'center' }}>
                  {data.path === null ? '没有可用的磁盘。' : '没有子目录 —— 当前就是可选择的目录，点右下角「选择此目录」。'}
                </div>
              )}
              {data.children.map((child) => (
                <div
                  key={child.path}
                  style={row}
                  onClick={() => { void load(child.path) }}
                  onMouseEnter={hoverOn}
                  onMouseLeave={hoverOff}
                >
                  <span style={{ flexShrink: 0 }}>{data.path === null ? '💽' : '📁'}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={child.path}>
                    {child.name}
                  </span>
                </div>
              ))}
              {data.hasMore && (
                <div style={{ padding: '8px 12px', fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
                  子目录过多，仅列出前一部分。可用上方搜索缩小范围。
                </div>
              )}
            </>
          )}
        </div>

        <div style={footer}>
          <span style={{ flex: 1, fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={data?.path ?? ''}>
            {canPick ? `将监控：${data?.path}` : '请先进入或停留在一个目录'}
          </span>
          <button
            style={{ ...primaryBtn, opacity: canPick ? 1 : 0.5 }}
            disabled={!canPick}
            onClick={() => { if (data?.path != null) onPick(data.path) }}
          >
            选择此目录
          </button>
        </div>
      </div>
    </div>
  )
}
