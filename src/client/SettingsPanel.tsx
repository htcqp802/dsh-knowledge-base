/**
 * 知识库设置面板 — DSH 设置里的「知识库」一节。
 *
 * 覆盖：使用模式、切块参数、检索条数、兜底分类名、监控目录、同步行为、
 *       数据库路径（含迁移）、索引重建与健康检查。
 *
 * 数据全部走本插件自己的 /api/kb/settings 与 /api/kb/maintenance 端点
 * （不使用 ctx.configForms —— 本插件有两行，Config 命名空间会分叉）。
 *
 * 样式规范：颜色 / 圆角 / 阴影一律用 DSH 主题 token（`--dsw-alias-*` 等），
 * 与 KnowledgePanel 保持一致，light / dark / 跟随系统自动切换。
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { FolderPicker } from './FolderPicker.tsx'

/** 使用模式。 */
type KbMode = 'upload' | 'mirror'

/** 监控目录（与 host 的 KbFolderSetting 对应）。 */
interface FolderEntry {
  path: string
  label?: string
  categoryDepth?: number
  recursive?: boolean
}

/** 同步行为。 */
interface SyncSettings {
  watch?: boolean
  rescanMinutes?: number
  maxFileMB?: number
  maxFiles?: number
  pythonPath?: string
}

/** 完整配置（与 host 的 KbSettings 对应）。 */
interface KbSettings {
  mode: KbMode
  chunkMax: number
  minChunk: number
  searchLimit: number
  listLimit: number
  defaultCategory: string
  dbPath: string
  folders: FolderEntry[]
  sync: SyncSettings
}

/** 健康检查结果。 */
interface KbHealth {
  entries: number
  ftsRows: number
  ftsConsistent: boolean
  ftsProbeSamples: number
  fileStates: number
  orphanFileStates: number
  categories: number
  dbSizeBytes: number | null
  journalMode: string
  dbPath: string
}

interface SettingsPayload {
  settings: KbSettings
  defaults: KbSettings
  limits: {
    chunkMax: { min: number; max: number }
    minChunk: { min: number; max: number }
    searchLimit: { min: number; max: number }
    listLimit: { min: number; max: number }
    defaultCategoryMaxLength: number
  }
  restartFields: string[]
  settingsFile: string
  health: KbHealth
  folders: Array<{ label: string; path: string }>
  python: { available: boolean }
}

// ── 样式（全部走主题 token） ────────────────────────────────────────────

const card: React.CSSProperties = {
  border: '.5px solid var(--dsw-alias-border-l2)',
  borderRadius: 'var(--dsw-radius-lg)',
  padding: '14px 16px',
  background: 'var(--dsw-alias-card-fill)',
  color: 'var(--dsw-alias-label-primary)',
  marginBottom: 14,
}

const sectionTitle: React.CSSProperties = {
  margin: '0 0 10px', fontSize: 13.5, fontWeight: 600, color: 'var(--dsw-alias-label-primary)',
}

const hint: React.CSSProperties = {
  margin: '4px 0 0', fontSize: 11.5, color: 'var(--dsw-alias-label-tertiary)', lineHeight: 1.5,
}

const fieldRow: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, padding: '7px 0',
}

const fieldLabel: React.CSSProperties = {
  fontSize: 12.5, color: 'var(--dsw-alias-label-primary)', minWidth: 150, flexShrink: 0,
}

const input: React.CSSProperties = {
  flex: 1, minWidth: 0, padding: '6px 10px', fontSize: 12.5,
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-sm)',
  background: 'var(--dsw-specific-input-major)', color: 'var(--dsw-alias-label-primary)',
  outline: 'none', boxSizing: 'border-box',
}

const inputError: React.CSSProperties = {
  ...input, border: '.5px solid var(--dsw-alias-state-error-primary)',
}

const errorText: React.CSSProperties = {
  margin: 0, fontSize: 11.5, color: 'var(--dsw-alias-state-error-primary)', flexBasis: '100%',
}

const btn: React.CSSProperties = {
  padding: '5px 12px', fontSize: 12, cursor: 'pointer',
  border: '.5px solid var(--dsw-alias-border-l2)', borderRadius: 'var(--dsw-radius-sm)',
  background: 'var(--dsw-alias-fill-l1)', color: 'var(--dsw-alias-label-primary)',
}

const primaryBtn: React.CSSProperties = {
  ...btn,
  background: 'var(--dsw-alias-button-primary-fill)',
  color: 'var(--dsw-alias-label-primary-foreground)',
  border: '.5px solid var(--dsw-alias-button-primary-fill)',
}

const dangerBtn: React.CSSProperties = {
  ...btn, color: 'var(--dsw-alias-state-error-primary)',
  border: '.5px solid var(--dsw-alias-state-error-primary)',
}

const banner = (kind: 'warn' | 'ok' | 'error'): React.CSSProperties => ({
  padding: '8px 12px', borderRadius: 'var(--dsw-radius-sm)', fontSize: 12.5, marginBottom: 12,
  background: kind === 'warn' ? 'var(--dsw-alias-state-warning-tertiary)'
    : kind === 'ok' ? 'var(--dsw-alias-state-success-tertiary)'
    : 'var(--dsw-alias-state-error-tertiary)',
  color: kind === 'warn' ? 'var(--dsw-alias-state-warning-primary)'
    : kind === 'ok' ? 'var(--dsw-alias-state-success-primary)'
    : 'var(--dsw-alias-state-error-primary)',
})

// ── 网络 ──────────────────────────────────────────────────────────────

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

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
    data = {} as T
  }
  return { status: res.status, data }
}

/** 字节数的可读表示。 */
function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

/**
 * 设置面板主体。
 *
 * 交互模型：所有输入先存草稿，「保存」时一次提交；需重启的字段单独提示。
 */
export function SettingsPanel(): ReactNode {
  const [payload, setPayload] = useState<SettingsPayload | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState<KbSettings | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [restartFields, setRestartFields] = useState<string[]>([])
  const [maintaining, setMaintaining] = useState(false)
  const [maintenanceResult, setMaintenanceResult] = useState<string | null>(null)
  const [migrateOnSave, setMigrateOnSave] = useState(false)
  // 目录选择弹窗：记录正在编辑哪一条目录（索引），null = 未打开。
  const [pickingIndex, setPickingIndex] = useState<number | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await getJson<SettingsPayload>('/api/kb/settings')
      setPayload(data)
      setDraft(data.settings)
      setErrors({})
      setLoadError(null)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error))
    }
  }, [])

  useEffect(() => { void load() }, [load])

  /** 修改草稿的单个字段。 */
  const patch = useCallback(<K extends keyof KbSettings>(key: K, value: KbSettings[K]) => {
    setDraft((prev) => (prev === null ? prev : { ...prev, [key]: value }))
    setErrors((prev) => {
      if (prev[key] === undefined) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    setSaveMessage(null)
  }, [])

  /** 数字字段：空串视为不修改（避免输入中途把 0 写进去）。 */
  const patchNumber = useCallback((key: keyof KbSettings, raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === '' || !/^-?\d+$/.test(trimmed)) {
      setErrors((prev) => ({ ...prev, [key]: '请输入整数' }))
      return
    }
    patch(key, Number(trimmed) as never)
  }, [patch])

  /** 保存配置。 */
  const save = useCallback(async () => {
    if (draft === null) return
    setSaving(true)
    setSaveMessage(null)
    try {
      const result = await postJsonExpectAny<{
        settings?: KbSettings
        error?: string
        errors?: string[]
        restartRequired?: boolean
        restartFields?: string[]
      }>('/api/kb/settings', { settings: draft, migrate: migrateOnSave })

      if (result.status !== 200) {
        const text = result.data.error ?? `HTTP ${result.status}`
        setSaveMessage({ kind: 'error', text })
        return
      }
      if (result.data.settings !== undefined) {
        setDraft(result.data.settings)
        setPayload((prev) => (prev === null ? prev : { ...prev, settings: result.data.settings as KbSettings }))
      }
      setRestartFields(result.data.restartRequired === true ? (result.data.restartFields ?? []) : [])
      setMigrateOnSave(false)
      setSaveMessage({ kind: 'ok', text: '已保存' })
    } catch (error) {
      setSaveMessage({ kind: 'error', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setSaving(false)
    }
  }, [draft, migrateOnSave])

  /** 恢复默认（只改草稿，仍需点保存）。 */
  const resetToDefaults = useCallback(() => {
    if (payload === null) return
    setDraft(payload.defaults)
    setErrors({})
    setSaveMessage({ kind: 'ok', text: '已恢复默认值（尚未保存）' })
  }, [payload])

  /** 维护动作。 */
  const runMaintenance = useCallback(async (action: 'rebuild-fts' | 'health-check') => {
    setMaintaining(true)
    setMaintenanceResult(null)
    try {
      const result = await postJsonExpectAny<{
        health?: KbHealth
        rebuilt?: number
        error?: string
      }>('/api/kb/maintenance', { action })
      if (result.status !== 200) {
        setMaintenanceResult(`失败：${result.data.error ?? `HTTP ${result.status}`}`)
        return
      }
      const h = result.data.health
      if (h === undefined) {
        setMaintenanceResult('完成（无健康数据返回）')
        return
      }
      if (action === 'rebuild-fts') {
        setMaintenanceResult(
          `索引已重建：${result.data.rebuilt ?? 0} 条。` +
          `当前条目 ${h.entries}，索引 ${h.ftsRows}，${h.ftsConsistent ? '一致 ✓' : '仍不一致 ✗'}。`,
        )
      } else {
        setMaintenanceResult(
          `条目 ${h.entries} · 索引 ${h.ftsRows}（${h.ftsConsistent ? '一致 ✓' : '不一致 ✗'}）` +
          ` · 文件状态 ${h.fileStates}（异常 ${h.orphanFileStates}）· 分类 ${h.categories}` +
          ` · 体积 ${formatBytes(h.dbSizeBytes)} · ${h.journalMode}`,
        )
      }
      await load()
    } catch (error) {
      setMaintenanceResult(`失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setMaintaining(false)
    }
  }, [load])

  // ── 目录编辑辅助 ────────────────────────────────────────────────────
  const updateFolder = useCallback((index: number, changes: Partial<FolderEntry>) => {
    setDraft((prev) => {
      if (prev === null) return prev
      const folders = prev.folders.map((f, i) => (i === index ? { ...f, ...changes } : f))
      return { ...prev, folders }
    })
    setSaveMessage(null)
  }, [])

  /**
   * 选择目录：优先弹宿主原生文件夹对话框（Electron 下可切盘符、输入路径、搜索）；
   * 宿主非 Electron（/api/kb/pick-folder 返回 native:false）时回落到内置模态浏览器。
   * 原生对话框里点了取消 → 不再弹回落，避免「取消」被当成「换个选择器」。
   */
  const pickFolder = useCallback(async (index: number, initialPath: string) => {
    try {
      const data = await getJson<{ native?: boolean; canceled?: boolean; path?: string }>(
        `/api/kb/pick-folder?path=${encodeURIComponent(initialPath)}`,
      )
      if (data.native === true) {
        if (data.canceled !== true && data.path !== undefined && data.path !== '') {
          updateFolder(index, { path: data.path })
        }
        return
      }
    } catch {
      // 端点异常同样回落模态浏览器，功能不丢。
    }
    setPickingIndex(index)
  }, [updateFolder])

  const addFolder = useCallback(() => {
    // 追加一条空目录后立即打开选择器，定位到这条（索引 = 追加前的长度）。
    const newIndex = draft?.folders.length ?? 0
    setDraft((prev) => (prev === null ? prev : { ...prev, folders: [...prev.folders, { path: '', categoryDepth: 1, recursive: true }] }))
    setSaveMessage(null)
    void pickFolder(newIndex, '')
  }, [draft, pickFolder])

  const removeFolder = useCallback((index: number) => {
    setDraft((prev) => (prev === null ? prev : { ...prev, folders: prev.folders.filter((_, i) => i !== index) }))
    setSaveMessage(null)
  }, [])

  if (loadError !== null) {
    return (
      <div style={{ color: 'var(--dsw-alias-label-primary)' }}>
        <div style={banner('error')}>无法读取知识库配置：{loadError}</div>
        <p style={hint}>请确认知识库插件的 Web 端点已挂载（/api/kb/settings 可访问）。</p>
        <button style={btn} onClick={() => void load()}>重试</button>
      </div>
    )
  }

  if (payload === null || draft === null) {
    return <div style={{ color: 'var(--dsw-alias-label-secondary)', fontSize: 13 }}>加载知识库配置…</div>
  }

  const isMirror = draft.mode === 'mirror'
  const limits = payload.limits

  return (
    <div style={{ color: 'var(--dsw-alias-label-primary)' }}>
      {restartFields.length > 0 && (
        <div style={banner('warn')}>
          以下改动需要<span style={{ fontWeight: 600 }}>重启 DSH</span>后生效：
          {restartFields.map((f) => ` ${labelOfField(f)}`).join('、')}。
        </div>
      )}
      {saveMessage !== null && (
        <div style={banner(saveMessage.kind === 'ok' ? 'ok' : 'error')}>{saveMessage.text}</div>
      )}

      {/* ── 使用模式 ── */}
      <div style={card}>
        <h4 style={sectionTitle}>使用模式</h4>
        <div
          style={{
            display: 'flex', gap: 10, padding: '11px 12px', cursor: 'pointer',
            borderRadius: 'var(--dsw-radius-md)', marginBottom: 8,
            border: draft.mode === 'upload'
              ? '.5px solid var(--dsw-alias-border-selected)' : '.5px solid var(--dsw-alias-border-l2)',
            background: draft.mode === 'upload' ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          }}
          onClick={() => patch('mode', 'upload')}
        >
          <input type="radio" checked={draft.mode === 'upload'} onChange={() => patch('mode', 'upload')} style={{ marginTop: 3 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>上传模式（默认）</div>
            <p style={{ ...hint, margin: '3px 0 0' }}>
              自己上传文件、自己管理目录与内容。内容可自由编辑：新建/重命名/删除目录、
              移动/重命名/删除文件、删除条目。不启动磁盘扫描。
            </p>
          </div>
        </div>
        <div
          style={{
            display: 'flex', gap: 10, padding: '11px 12px', cursor: 'pointer',
            borderRadius: 'var(--dsw-radius-md)',
            border: draft.mode === 'mirror'
              ? '.5px solid var(--dsw-alias-border-selected)' : '.5px solid var(--dsw-alias-border-l2)',
            background: draft.mode === 'mirror' ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
          }}
          onClick={() => patch('mode', 'mirror')}
        >
          <input type="radio" checked={draft.mode === 'mirror'} onChange={() => patch('mode', 'mirror')} style={{ marginTop: 3 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>映射模式</div>
            <p style={{ ...hint, margin: '3px 0 0' }}>
              知识库严格映射你指定的文件夹，内容<span style={{ fontWeight: 600 }}>只读</span>：
              目录与文件结构由磁盘决定，界面上不提供编辑入口。
              要改内容就直接改磁盘文件，插件会自动同步。
            </p>
          </div>
        </div>
        <p style={hint}>切换模式需要重启 DSH 才生效。已有内容不会被清理。</p>
      </div>

      {/* ── 切块与检索 ── */}
      <div style={card}>
        <h4 style={sectionTitle}>切块与检索</h4>

        <div style={fieldRow}>
          <span style={fieldLabel}>单块最大字符数</span>
          <input
            style={errors.chunkMax !== undefined ? inputError : input}
            value={String(draft.chunkMax)}
            onChange={(e) => patchNumber('chunkMax', e.target.value)}
          />
        </div>
        <p style={hint}>
          参考范围 {limits.chunkMax.min}–{limits.chunkMax.max}。超长内容会按此长度切分，影响每条结果的粒度。
        </p>
        {errors.chunkMax !== undefined && <p style={errorText}>{errors.chunkMax}</p>}

        <div style={fieldRow}>
          <span style={fieldLabel}>最小块字符数</span>
          <input
            style={errors.minChunk !== undefined ? inputError : input}
            value={String(draft.minChunk)}
            onChange={(e) => patchNumber('minChunk', e.target.value)}
          />
        </div>
        <p style={hint}>
          小于此长度的相邻碎片会被合并，减少零碎条目。不能超过「单块最大字符数」。
        </p>
        {errors.minChunk !== undefined && <p style={errorText}>{errors.minChunk}</p>}

        <div style={fieldRow}>
          <span style={fieldLabel}>检索返回条数</span>
          <input
            style={errors.searchLimit !== undefined ? inputError : input}
            value={String(draft.searchLimit)}
            onChange={(e) => patchNumber('searchLimit', e.target.value)}
          />
        </div>
        <p style={hint}>{limits.searchLimit.min}–{limits.searchLimit.max}。过大时单次检索返回内容会变多。</p>
        {errors.searchLimit !== undefined && <p style={errorText}>{errors.searchLimit}</p>}

        <div style={fieldRow}>
          <span style={fieldLabel}>列表条数上限</span>
          <input
            style={errors.listLimit !== undefined ? inputError : input}
            value={String(draft.listLimit)}
            onChange={(e) => patchNumber('listLimit', e.target.value)}
          />
        </div>
        <p style={hint}>{limits.listLimit.min}–{limits.listLimit.max}。</p>
        {errors.listLimit !== undefined && <p style={errorText}>{errors.listLimit}</p>}

        <div style={fieldRow}>
          <span style={fieldLabel}>兜底分类名</span>
          <input
            style={errors.defaultCategory !== undefined ? inputError : input}
            value={draft.defaultCategory}
            onChange={(e) => patch('defaultCategory', e.target.value)}
          />
        </div>
        <p style={hint}>未指定分类的条目归入此分类。最多 {limits.defaultCategoryMaxLength} 个字符。</p>
        {errors.defaultCategory !== undefined && <p style={errorText}>{errors.defaultCategory}</p>}
      </div>

      {/* ── 监控目录（仅映射模式） ── */}
      <div style={card}>
        <h4 style={sectionTitle}>监控目录</h4>
        {!isMirror && (
          <p style={{ ...hint, margin: '0 0 8px', color: 'var(--dsw-alias-label-secondary)' }}>
            当前是上传模式，磁盘目录同步未启用。要启用请先把使用模式切到「映射模式」。
          </p>
        )}
        <div style={{ opacity: isMirror ? 1 : .5, pointerEvents: isMirror ? 'auto' : 'none' }}>
          {draft.folders.length === 0 && (
            <p style={{ ...hint, margin: '0 0 8px' }}>还没有配置目录。</p>
          )}
          {draft.folders.map((folder, index) => (
            <div
              key={index}
              style={{
                padding: '9px 10px', marginBottom: 8,
                border: '.5px solid var(--dsw-alias-border-l2)',
                borderRadius: 'var(--dsw-radius-md)',
                background: 'var(--dsw-alias-fill-l1)',
              }}
            >
              <div style={fieldRow}>
                <span style={fieldLabel}>路径</span>
                <input
                  style={input}
                  placeholder="绝对路径，如 D:/我的文档"
                  value={folder.path}
                  onChange={(e) => updateFolder(index, { path: e.target.value })}
                />
                <button style={btn} onClick={() => void pickFolder(index, folder.path)}>选择目录…</button>
              </div>
              <div style={fieldRow}>
                <span style={fieldLabel}>显示名</span>
                <input
                  style={input}
                  placeholder="留空则用目录名"
                  value={folder.label ?? ''}
                  onChange={(e) => updateFolder(index, { label: e.target.value === '' ? undefined : e.target.value })}
                />
              </div>
              <div style={fieldRow}>
                <span style={fieldLabel}>子目录层级（分类深度）</span>
                <input
                  style={input}
                  value={String(folder.categoryDepth ?? 1)}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    if (Number.isFinite(n)) updateFolder(index, { categoryDepth: Math.max(1, Math.floor(n)) })
                  }}
                />
              </div>
              <div style={{ ...fieldRow, gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={folder.recursive !== false}
                    onChange={(e) => updateFolder(index, { recursive: e.target.checked })}
                  />
                  递归子目录
                </label>
                <button style={{ ...dangerBtn, marginLeft: 'auto' }} onClick={() => removeFolder(index)}>
                  移除
                </button>
              </div>
            </div>
          ))}
          <button style={btn} onClick={addFolder}>＋ 添加目录</button>
        </div>
        <p style={hint}>分类由子目录结构推导（子目录即分类）；根目录下的文件归入以文件夹名命名的分类。</p>
      </div>

      {/* ── 同步行为（仅映射模式） ── */}
      <div style={card}>
        <h4 style={sectionTitle}>同步行为</h4>
        <div style={{ opacity: isMirror ? 1 : .5, pointerEvents: isMirror ? 'auto' : 'none' }}>
          <div style={fieldRow}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draft.sync.watch !== false}
                onChange={(e) => patch('sync', { ...draft.sync, watch: e.target.checked })}
              />
              实时监听目录变化
            </label>
          </div>
          <div style={fieldRow}>
            <span style={fieldLabel}>定时兜底重扫（分钟）</span>
            <input
              style={input}
              value={String(draft.sync.rescanMinutes ?? 30)}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isFinite(n)) patch('sync', { ...draft.sync, rescanMinutes: Math.max(0, Math.floor(n)) })
              }}
            />
          </div>
          <p style={hint}>0 = 关闭定时扫描。Windows 上监听偶有丢事件，建议保留一个兜底间隔。</p>
          <div style={fieldRow}>
            <span style={fieldLabel}>单文件大小上限（MB）</span>
            <input
              style={input}
              value={String(draft.sync.maxFileMB ?? 50)}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isFinite(n)) patch('sync', { ...draft.sync, maxFileMB: Math.max(1, Math.floor(n)) })
              }}
            />
          </div>
          <div style={fieldRow}>
            <span style={fieldLabel}>单次扫描文件数上限</span>
            <input
              style={input}
              value={String(draft.sync.maxFiles ?? 5000)}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isFinite(n)) patch('sync', { ...draft.sync, maxFiles: Math.max(1, Math.floor(n)) })
              }}
            />
          </div>
          <div style={fieldRow}>
            <span style={fieldLabel}>Python 路径</span>
            <input
              style={input}
              placeholder="留空自动探测（用于 docx/xlsx 增强解析）"
              value={draft.sync.pythonPath ?? ''}
              onChange={(e) => patch('sync', { ...draft.sync, pythonPath: e.target.value })}
            />
          </div>
          <p style={hint}>
            当前 Python {payload.python.available ? '可用 ✓（docx/xlsx 走 Python 解析）' : '不可用（走内置 JS 解析，能力等价）'}。
          </p>
        </div>
      </div>

      {/* ── 存储 ── */}
      <div style={card}>
        <h4 style={sectionTitle}>数据库存储</h4>
        <div style={fieldRow}>
          <span style={fieldLabel}>当前数据库</span>
          <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-all' }}>
            {payload.health.dbPath !== '' ? payload.health.dbPath : '（默认位置）'}
          </span>
        </div>
        <p style={hint}>体积 {formatBytes(payload.health.dbSizeBytes)} · 日志模式 {payload.health.journalMode}</p>

        <div style={fieldRow}>
          <span style={fieldLabel}>自定义路径</span>
          <input
            style={errors.dbPath !== undefined ? inputError : input}
            placeholder="留空使用默认位置；填目录或 kk.sqlite 完整路径"
            value={draft.dbPath}
            onChange={(e) => patch('dbPath', e.target.value)}
          />
        </div>
        {errors.dbPath !== undefined && <p style={errorText}>{errors.dbPath}</p>}
        <p style={hint}>
          必须是绝对路径。修改后勾选下方「迁移数据」再保存，会把现有数据库复制到新位置。
        </p>

        <div style={fieldRow}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={migrateOnSave} onChange={(e) => setMigrateOnSave(e.target.checked)} />
            迁移数据到新路径（复制现有数据库；目标已存在同名文件时会被拒绝）
          </label>
        </div>
        <p style={hint}>配置保存在 {payload.settingsFile}</p>
      </div>

      {/* ── 维护 ── */}
      <div style={card}>
        <h4 style={sectionTitle}>维护</h4>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <button
            style={btn}
            disabled={maintaining}
            onClick={() => void runMaintenance('health-check')}
          >
            {maintaining ? '执行中…' : '库健康检查'}
          </button>
          <button
            style={btn}
            disabled={maintaining}
            onClick={() => void runMaintenance('rebuild-fts')}
          >
            {maintaining ? '执行中…' : '重建全文索引'}
          </button>
        </div>
        {maintenanceResult !== null && (
          <div style={banner('ok')}>{maintenanceResult}</div>
        )}
        <p style={hint}>
          条目 {payload.health.entries} · 索引 {payload.health.ftsRows}
          （{payload.health.ftsConsistent ? '一致 ✓' : '不一致 ✗'}）
          · 文件状态 {payload.health.fileStates} · 分类 {payload.health.categories}
        </p>
        <p style={hint}>
          检索结果异常、或怀疑索引损坏时，点「重建全文索引」。索引不一致通常表现为
          「条目明明在，却搜不出来」。
        </p>
      </div>

      {/* ── 操作条 ── */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', paddingBottom: 8 }}>
        <button style={primaryBtn} disabled={saving} onClick={() => void save()}>
          {saving ? '保存中…' : '保存'}
        </button>
        <button style={btn} disabled={saving} onClick={resetToDefaults}>恢复默认值</button>
        <button style={btn} disabled={saving} onClick={() => { setDraft(payload.settings); setErrors({}); setSaveMessage(null) }}>
          放弃改动
        </button>
      </div>

      {/* ── 目录选择弹窗（按需渲染） ── */}
      {pickingIndex !== null && draft.folders[pickingIndex] !== undefined && (
        <FolderPicker
          initialPath={draft.folders[pickingIndex]?.path ?? ''}
          onClose={() => setPickingIndex(null)}
          onPick={(path) => {
            updateFolder(pickingIndex, { path })
            setPickingIndex(null)
          }}
        />
      )}
    </div>
  )
}

/** 字段名 → 中文显示名（用于「需重启」提示）。 */
function labelOfField(field: string): string {
  switch (field) {
    case 'mode': return '使用模式'
    case 'folders': return '监控目录'
    case 'sync': return '同步行为'
    case 'dbPath': return '数据库路径'
    default: return field
  }
}
