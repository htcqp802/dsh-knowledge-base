/**
 * 目录选择弹窗 —— 给设置面板的「监控目录」用（内置浏览器的回落方案）。
 *
 * 首选路径是后端 /api/kb/pick-folder 弹宿主原生对话框（Electron 下可切盘符、
 * 输入路径、搜索）；仅当宿主不是 Electron（native:false）时才打开本组件，
 * 走 /api/kb/browse 端点逐级浏览磁盘目录树，选中后回填路径输入框。
 *
 * 只列目录、不读文件内容；后端已过滤系统噪音目录并限制单层数量。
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

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 1000,
  background: 'color-mix(in srgb, var(--dsw-alias-label-primary) 35%, transparent)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: 24,
}

const dialog: React.CSSProperties = {
  width: 'min(680px, 100%)', maxHeight: '82vh', display: 'flex', flexDirection: 'column',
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

const pathBar: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px',
  borderBottom: '.5px solid var(--dsw-alias-border-l2)', fontSize: 12,
}

const pathText: React.CSSProperties = {
  flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  color: 'var(--dsw-alias-label-secondary)', fontFamily: 'var(--dsw-font-mono, monospace)',
}

const list: React.CSSProperties = {
  flex: 1, minHeight: 200, overflowY: 'auto', padding: '6px 8px',
}

const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
  borderRadius: 'var(--dsw-radius-sm)', fontSize: 12.5, cursor: 'pointer',
}

const footer: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
  borderTop: '.5px solid var(--dsw-alias-border-l2)',
}

/** 手风琴式逐级浏览：进入子目录记录历史栈，支持「上一级」返回。 */
export function FolderPicker(props: {
  /** 打开时的初始路径（可为空 → 从锚点开始）。 */
  initialPath: string
  /** 选定目录后回调（父组件负责关窗并回填）。 */
  onPick: (path: string) => void
  /** 取消 / 关闭。 */
  onClose: () => void
}): ReactNode {
  const { initialPath, onPick, onClose } = props
  /** 当前浏览目录（'' 表示根锚点视图：Windows 列盘符，类 Unix 从 / 开始）。 */
  const [current, setCurrent] = useState<string>('')
  const [data, setData] = useState<BrowsePayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** 拉取某目录的子项。 */
  const load = useCallback(async (dir: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/kb/browse?path=${encodeURIComponent(dir)}`)
      const payload = (await res.json()) as BrowsePayload
      if (!res.ok || payload.error !== undefined) {
        setError(payload.error ?? `HTTP ${res.status}`)
        setData(null)
        return
      }
      setData(payload)
      setCurrent(payload.path ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  // 打开时定位到初始路径（无效则回落锚点）。
  useEffect(() => {
    void load(initialPath.trim())
  }, [initialPath, load])

  // Esc 关闭。
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const atRoot = data?.parent === null || data?.parent === undefined
  const canPick = data?.path != null && data.path !== ''

  return (
    <div style={overlay} onClick={onClose}>
      {/* 点击对话框内部不冒泡到遮罩，避免误关。 */}
      <div style={dialog} onClick={(e) => e.stopPropagation()}>
        <div style={header}>
          <span style={title}>选择监控目录</span>
          <button style={btn} onClick={onClose}>取消</button>
        </div>

        <div style={pathBar}>
          <button
            style={{ ...btn, opacity: atRoot ? 0.4 : 1 }}
            disabled={atRoot || loading}
            onClick={() => { void load(data?.parent ?? '') }}
          >
            ← 上一级
          </button>
          <span style={pathText} title={data?.path ?? ''}>
            {data?.path ?? (error === null ? '选择磁盘' : '')}
          </span>
        </div>

        <div style={list}>
          {loading && (
            <div style={{ padding: '24px 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', textAlign: 'center' }}>
              读取目录…
            </div>
          )}
          {!loading && error !== null && (
            <div style={{ padding: '16px 12px', fontSize: 12.5, color: 'var(--dsw-alias-state-error-primary)' }}>
              无法读取：{error}
            </div>
          )}
          {!loading && error === null && data !== null && data.children.length === 0 && (
            <div style={{ padding: '24px 12px', fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary)', textAlign: 'center' }}>
              没有子目录 —— 当前就是可选择的目录，点右下角「选择此目录」。
            </div>
          )}
          {!loading && error === null && data?.children.map((child) => (
            <div
              key={child.path}
              style={row}
              onClick={() => { void load(child.path) }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--dsw-alias-interactive-bg-hover)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            >
              <span style={{ flexShrink: 0 }}>📁</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={child.path}>
                {child.name}
              </span>
            </div>
          ))}
          {!loading && data?.hasMore === true && (
            <div style={{ padding: '8px 12px', fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
              子目录过多，仅列出前一部分。
            </div>
          )}
        </div>

        <div style={footer}>
          <span style={{ flex: 1, fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)' }}>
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
