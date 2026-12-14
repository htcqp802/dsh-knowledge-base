/**
 * dsh-knowledge-base — 文件解析与切块（通用）。
 *
 * 支持的格式与解析方式（按可用性降级）：
 *   md / txt / json / yml   直读文本（零依赖）
 *   csv / tsv               内置解析：编码自动识别（UTF-8/GB18030/Big5）+ RFC 4180（零依赖）
 *   docx / docm             Python(python-docx) → 内置解 zip 读 XML → soffice/pandoc
 *   xlsx / xlsm             Python(openpyxl) → 内置解 zip 读 XML → soffice
 *   doc（97-2003）          soffice → 内置 OLE2 + Word97 分片表
 *   xls（97-2003）          soffice → 内置 OLE2 + BIFF8 → pandas/xlrd
 *   pdf                     pdftotext → 内置 pdfjs-dist（跨平台，零系统依赖）
 *
 * 大文档按标题/段落切块，每块一条知识条目，检索更精准。
 */

import { extname, basename, join } from 'node:path'
import { runCommand } from './subproc.ts'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  parseDocx, parseXlsx, parseLegacyDoc, parseLegacyXls,
  type OfficeParseOptions,
} from './office.ts'
import { parseDelimited, decodeBuffer, csvBufferToText } from './csv.ts'

export interface Chunk {
  name: string
  summary: string
  payload: string
}

export interface ParsedDocument {
  source: string
  chunks: Chunk[]
}

/** 解析选项（透传给 Office 解析层）。 */
export interface ParseOptions extends OfficeParseOptions {}

/** 切块选项（来自共享配置；未提供时用默认值）。 */
export interface ChunkOptions {
  /** 单块最大字符数（超出硬切）。 */
  chunkMax?: number
  /** 最小块字符数（小于它的相邻块会被合并）。 */
  minChunk?: number
}

/** 默认单块最大长度。 */
const DEFAULT_CHUNK_MAX = 2000
/** 默认最小块长度：小于它的相邻块会被合并，减少碎片。 */
const DEFAULT_MIN_CHUNK = 600

/** 读取文件文本。不支持的格式抛出带指引的错误。 */
export async function readTextFile(filePath: string, options: ParseOptions = {}): Promise<string> {
  const ext = extname(filePath).toLowerCase()
  switch (ext) {
    case '.md':
    case '.markdown':
    case '.txt':
    case '.text':
    case '.json':
    case '.yml':
    case '.yaml':
      return (await readFile(filePath)).toString('utf8')
    case '.csv':
    case '.tsv':
      return csvBufferToText(await readFile(filePath), filePath)
    case '.docx':
    case '.docm':
      return parseDocx(filePath, options)
    case '.xlsx':
    case '.xlsm':
      return parseXlsx(filePath, options)
    case '.doc': {
      // 老格式：先按扩展名当作 Word 97-2003；若实为 docx（改了扩展名）也能识别。
      if (await looksLikeZip(filePath)) return parseDocx(filePath, options)
      return parseLegacyDoc(filePath, options)
    }
    case '.xls': {
      if (await looksLikeZip(filePath)) return parseXlsx(filePath, options)
      return parseLegacyXls(filePath, options)
    }
    case '.pdf': {
      if (await hasPdftotext()) {
        const viaPdftotext = await runCommand('pdftotext', [filePath, '-'], { timeoutMs: 30_000 })
        if (viaPdftotext.status === 0 && viaPdftotext.stdout !== '') return viaPdftotext.stdout
      }
      try {
        return await extractPdfWithPdfjs(filePath)
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        throw new Error(`无法解析 pdf：${detail}。若为扫描版（图片 PDF）需 OCR，或请先转为 txt/md 再导入`)
      }
    }
    default:
      throw new Error(`暂不支持的文件类型：${ext}（支持 md/txt/json/yml/csv/docx/xlsx/doc/xls/pdf）`)
  }
}

/** 异步读文件（宿主进程内不做同步 IO）。 */
async function readFile(filePath: string): Promise<Buffer> {
  const fsp = await import('node:fs/promises')
  return fsp.readFile(filePath)
}

/**
 * pdftotext 是否可用（结果缓存）。
 *
 * 多数环境没装 poppler：旧实现每个 PDF 都同步 spawn 一次注定失败的探测，
 * 既拖慢扫描又冻结事件循环，故这里探测一次并记住结论。
 */
let cachedPdftotext: Promise<boolean> | undefined
function hasPdftotext(): Promise<boolean> {
  if (cachedPdftotext !== undefined) return cachedPdftotext
  cachedPdftotext = runCommand(process.platform === 'win32' ? 'where' : 'which', ['pdftotext'], {
    timeoutMs: 10_000,
  }).then(result => result.status === 0)
  return cachedPdftotext
}

/** 文件头是否为 zip（PK\x03\x04）——用于识别"扩展名是 .doc/.xls 但实为 OOXML"的文件。 */
async function looksLikeZip(filePath: string): Promise<boolean> {
  let handle: import('node:fs/promises').FileHandle | undefined
  try {
    const fsp = await import('node:fs/promises')
    handle = await fsp.open(filePath, 'r')
    const buffer = Buffer.alloc(4)
    const { bytesRead } = await handle.read(buffer, 0, 4, 0)
    return bytesRead === 4 && buffer[0] === 0x50 && buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)
  } catch {
    return false
  } finally {
    // Windows 上句柄不关会拖住后续删除/重命名（扫描器要反复读同一批文件）。
    await handle?.close().catch(() => undefined)
  }
}

/** 用 pdfjs-dist（Mozilla PDF.js，纯 JS）提取 PDF 文本。 */
async function extractPdfWithPdfjs(filePath: string): Promise<string> {
  // node 环境缺浏览器 DOM 全局（DOMMatrix 等）；pdfjs 文本提取只用 2D 矩阵部分，
  // 提供最小 polyfill（覆盖构造/属性同步/translate/scale/rotate/multiply/inverse/transformPoint）。
  installPdfjsPolyfills()
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const data = new Uint8Array(await readFile(filePath))
  const loadingTask = getDocument({
    data,
    // node 下 cmaps/字体通过 file:// URL 提供给 pdfjs（内置资源，无需网络）。
    cMapUrl: pathToFileURL(join(fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url)), 'cmaps') + '/').href,
    cMapPacked: true,
    standardFontDataUrl: pathToFileURL(join(fileURLToPath(new URL('../node_modules/pdfjs-dist/', import.meta.url)), 'standard_fonts') + '/').href,
  })
  const doc = await loadingTask.promise
  try {
    const parts: string[] = []
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo)
      try {
        const content = await page.getTextContent()
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join('')
        parts.push(text)
      } finally {
        page.cleanup()
      }
    }
    return parts.join('\n')
  } finally {
    await loadingTask.destroy()
  }
}

/**
 * 按标题/段落切块。
 *
 * @param text       文档全文。
 * @param sourceName 来源文件名（用于生成条目名前缀）。
 * @param options    切块参数（来自共享配置，未提供则用默认 2000 / 600）。
 */
export function chunkText(text: string, sourceName: string, options: ChunkOptions = {}): Chunk[] {
  const chunkMax = resolveChunkMax(options.chunkMax)
  const minChunk = resolveMinChunk(options.minChunk, chunkMax)
  const lines = text.split(/\r?\n/)
  const chunks: Chunk[] = []
  let current: string[] = []
  let currentTitle: string | undefined

  const flush = (): void => {
    const body = current.join('\n').trim()
    if (body === '') return
    const title = currentTitle ?? firstMeaningfulLine(body)
    const label = title.length > 40 ? `${title.slice(0, 40)}…` : title
    chunks.push({
      name: `${sourceName} · ${label}`,
      summary: body.slice(0, 120).replace(/\s+/g, ' ').trim(),
      payload: body,
    })
    current = []
    currentTitle = undefined
  }

  for (const line of lines) {
    const heading = /^(#{1,4})\s+(.+)$/.exec(line.trim())
    if (heading !== null) {
      flush()
      currentTitle = (heading[2] ?? '').trim()
      current.push(line)
      continue
    }
    current.push(line)
    if (current.join('\n').length >= chunkMax) flush()
  }
  flush()

  // 超长单行的兜底硬切：上面只在「行边界」判断长度，若某一行自身就超过 chunkMax
  // （典型是 CSV 长行、压缩成一行的 JSON、无换行的长文档），它会被整体塞进一个
  // 超大块。这里按字符把它切开，保证任何块都不超过 chunkMax。
  const normalized = splitOversizeChunks(chunks, chunkMax)

  // 空文件兜底：给一条占位条目，避免知识库吞掉文件却无内容可查。
  if (normalized.length === 0) {
    normalized.push({ name: sourceName, summary: '(文件无有效文本内容)', payload: text.slice(0, chunkMax) })
  }
  return mergeSmallChunks(normalized, sourceName, chunkMax, minChunk)
}

/**
 * 把超过 chunkMax 的块按字符硬切。
 * 尽量在换行或句子边界处切，避免把词语截断；找不到边界才纯按长度切。
 *
 * 尾块过小（不足 chunkMax 的四分之一）时并入前一块，而不是单独成块——
 * 否则调小 chunkMax 后会产生大量十几字的碎片条目，反而降低检索质量。
 */
function splitOversizeChunks(chunks: Chunk[], chunkMax: number): Chunk[] {
  const out: Chunk[] = []
  for (const chunk of chunks) {
    if (chunk.payload.length <= chunkMax) {
      out.push(chunk)
      continue
    }
    const pieces: string[] = []
    let rest = chunk.payload
    while (rest.length > chunkMax) {
      const boundary = findSplitBoundary(rest, chunkMax)
      pieces.push(rest.slice(0, boundary))
      rest = rest.slice(boundary)
    }
    if (rest !== '') {
      // 尾块太小就并进前一块（允许略微超限，换取块的可读性）。
      const tail = rest
      const lastIndex = pieces.length - 1
      if (lastIndex >= 0 && tail.trim().length < Math.floor(chunkMax / 4)) {
        pieces[lastIndex] = `${pieces[lastIndex] ?? ''}${tail}`
      } else {
        pieces.push(tail)
      }
    }
    for (let i = 0; i < pieces.length; i++) {
      out.push(makeSplitChunk(chunk, pieces[i] ?? '', i))
    }
  }
  return out
}

/** 在 [0, limit] 内找一个尽量自然的切点（换行 > 句号 > 空格 > 硬切）。 */
function findSplitBoundary(text: string, limit: number): number {
  const window = text.slice(0, limit)
  // 优先级从高到低：换行、中文句末标点、空格。各取窗口内最后一个出现位置。
  const candidates: Array<RegExp> = [/\n/g, /[。！？；!?;]/g, /\s/g]
  for (const pattern of candidates) {
    let last = -1
    for (const match of window.matchAll(pattern)) {
      const index = match.index ?? -1
      if (index > 0) last = index + 1
    }
    // 不允许切出过小的块（至少一半长度），否则退到下一种边界。
    if (last >= Math.floor(limit / 2)) return last
  }
  return limit
}

/** 由原块派生一个切片块：名称加「(续N)」区分，摘要按切片重算。 */
function makeSplitChunk(origin: Chunk, payload: string, part: number): Chunk {
  const body = payload.trim() === '' ? payload : payload.trim()
  if (part === 0) {
    return {
      name: origin.name,
      summary: body.slice(0, 120).replace(/\s+/g, ' ').trim(),
      payload: body,
    }
  }
  return {
    name: `${origin.name} (续${part})`,
    summary: body.slice(0, 120).replace(/\s+/g, ' ').trim(),
    payload: body,
  }
}

/**
 * 相邻小块合并：标题密集导致的碎片（如每个小标题只有一两行）合并成更完整的块，
 * 减少条目数量、提升检索命中与可读性。块不小于 minChunk 为止（末尾不足也并入前一块）。
 *
 * 合并上限用 `chunkMax * 2`：允许一个块在合并后略超上限，但不无限膨胀。
 */
function mergeSmallChunks(chunks: Chunk[], sourceName: string, chunkMax: number, minChunk: number): Chunk[] {
  if (chunks.length <= 1) return chunks
  const merged: Chunk[] = []
  for (const chunk of chunks) {
    const last = merged[merged.length - 1]
    if (last !== undefined && chunk.payload.length < minChunk && last.payload.length + chunk.payload.length <= chunkMax * 2) {
      // 并入前一块（保留分隔），并刷新名称/摘要。
      last.payload = `${last.payload}\n\n${chunk.payload}`
      last.summary = last.payload.slice(0, 120).replace(/\s+/g, ' ').trim()
      const title = firstMeaningfulLine(last.payload)
      const label = title.length > 40 ? `${title.slice(0, 40)}…` : title
      last.name = `${sourceName} · ${label}`
    } else {
      merged.push({ ...chunk })
    }
  }
  return merged
}

/** 切块上限兜底：非法/未提供时用默认值，并保证不小于 1。 */
function resolveChunkMax(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return DEFAULT_CHUNK_MAX
  return Math.floor(value)
}

/** 最小块兜底：不能超过上限（否则所有块都会被合并）。 */
function resolveMinChunk(value: number | undefined, chunkMax: number): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) return Math.min(DEFAULT_MIN_CHUNK, chunkMax)
  return Math.min(Math.floor(value), chunkMax)
}

/**
 * 解析并切块一个文件。
 *
 * @param filePath 文件路径。
 * @param options  解析选项（含 Office 相关的 pythonPath）与切块参数。
 */
export async function parseDocument(filePath: string, options: ParseOptions & ChunkOptions = {}): Promise<ParsedDocument> {
  const source = basename(filePath)
  const text = await readTextFile(filePath, options)
  const chunks = chunkText(text, source, { chunkMax: options.chunkMax, minChunk: options.minChunk })
  return { source, chunks }
}

/**
 * 启发式建议分类：把文件名与首段文本与类别名/类别关键词做匹配，
 * 命中第一个即返回；未命中返回空（由用户/AI 决定）。
 */
export function suggestCategory(filePath: string, text: string, categories: readonly string[]): string | undefined {
  const haystack = `${basename(filePath)} ${text.slice(0, 300)}`
  for (const category of categories) {
    // 类别名本身就是关键词（如"文档"）；同时允许类别名拆词匹配。
    if (haystack.includes(category)) return category
  }
  return undefined
}

/** 块内第一行有意义的文本（作为条目名兜底）。 */
function firstMeaningfulLine(body: string): string {
  const line = body.split('\n').find((l) => l.trim() !== '')
  return (line ?? '未命名片段').trim().slice(0, 60)
}

/**
 * 最小 DOMMatrix polyfill（node 环境；仅覆盖 pdfjs 文本提取用到的 2D 矩阵能力）。
 * 不参与渲染，够 getTextContent 使用即可。
 */
function installPdfjsPolyfills(): void {
  const g = globalThis as Record<string, unknown>
  if (g.DOMMatrix === undefined) {
    class DOMMatrix {
      m11 = 1; m12 = 0; m13 = 0; m14 = 0
      m21 = 0; m22 = 1; m23 = 0; m24 = 0
      m31 = 0; m32 = 0; m33 = 1; m34 = 0
      m41 = 0; m42 = 0; m43 = 0; m44 = 1
      a = 1; b = 0; c = 0; d = 1; e = 0; f = 0

      constructor(init?: unknown) {
        this.#sync()
        if (init === undefined || init === null) return
        if (typeof init === 'string') {
          const m = /matrix\(([^)]+)\)/.exec(init)
          if (m !== null) {
            const nums: number[] = (m[1] ?? '').split(',').map((n) => Number(n) || 0)
            if (nums.length === 6) {
              const g = (i: number): number => nums[i] ?? 0
              this.#set2d(g(0), g(1), g(2), g(3), g(4), g(5))
            }
          }
          return
        }
        if (Array.isArray(init)) {
          if (init.length === 16) {
            const arr = init as number[]
            const get = (i: number): number => arr[i] ?? 0
            this.m11 = get(0); this.m12 = get(1); this.m13 = get(2); this.m14 = get(3)
            this.m21 = get(4); this.m22 = get(5); this.m23 = get(6); this.m24 = get(7)
            this.m31 = get(8); this.m32 = get(9); this.m33 = get(10); this.m34 = get(11)
            this.m41 = get(12); this.m42 = get(13); this.m43 = get(14); this.m44 = get(15)
            this.#sync()
          }
          return
        }
        if (typeof init === 'object') {
          const o = init as Record<string, number>
          if (o.m11 !== undefined) {
            this.m11 = o.m11 ?? 1; this.m12 = o.m12 ?? 0; this.m13 = o.m13 ?? 0; this.m14 = o.m14 ?? 0
            this.m21 = o.m21 ?? 0; this.m22 = o.m22 ?? 1; this.m23 = o.m23 ?? 0; this.m24 = o.m24 ?? 0
            this.m31 = o.m31 ?? 0; this.m32 = o.m32 ?? 0; this.m33 = o.m33 ?? 1; this.m34 = o.m34 ?? 0
            this.m41 = o.m41 ?? 0; this.m42 = o.m42 ?? 0; this.m43 = o.m43 ?? 0; this.m44 = o.m44 ?? 1
          } else {
            this.#set2d(o.a ?? 1, o.b ?? 0, o.c ?? 0, o.d ?? 1, o.e ?? 0, o.f ?? 0)
          }
        }
      }

      #set2d(a: number, b: number, c: number, d: number, e: number, f: number): void {
        this.m11 = a; this.m12 = b; this.m13 = 0; this.m14 = 0
        this.m21 = c; this.m22 = d; this.m23 = 0; this.m24 = 0
        this.m31 = 0; this.m32 = 0; this.m33 = 1; this.m34 = 0
        this.m41 = e; this.m42 = f; this.m43 = 0; this.m44 = 1
        this.#sync()
      }

      #sync(): void {
        this.a = this.m11; this.b = this.m12
        this.c = this.m21; this.d = this.m22
        this.e = this.m41; this.f = this.m42
      }

      #values(): [number, number, number, number, number, number] {
        return [this.m11, this.m12, this.m21, this.m22, this.m41, this.m42]
      }

      set(...args: number[]): this {
        if (args.length >= 6) {
          const g = (i: number): number => args[i] ?? 0
          this.#set2d(g(0), g(1), g(2), g(3), g(4), g(5))
        }
        return this
      }

      multiply(other: DOMMatrix): DOMMatrix {
        return new DOMMatrix(multiply2d(this.#values(), other.#values()))
      }

      multiplySelf(other: DOMMatrix): this {
        this.#set2d(...multiply2d(this.#values(), other.#values()))
        return this
      }

      preMultiplySelf(other: DOMMatrix): this {
        this.#set2d(...multiply2d(other.#values(), this.#values()))
        return this
      }

      translate(tx: number, ty: number): DOMMatrix {
        return new DOMMatrix(multiply2d(this.#values(), [1, 0, 0, 1, tx, ty]))
      }

      translateSelf(tx: number, ty: number): this {
        this.#set2d(...multiply2d(this.#values(), [1, 0, 0, 1, tx, ty]))
        return this
      }

      scale(sx: number, sy: number): DOMMatrix {
        return new DOMMatrix(multiply2d(this.#values(), [sx, 0, 0, sy, 0, 0]))
      }

      scaleSelf(sx: number, sy: number): this {
        this.#set2d(...multiply2d(this.#values(), [sx, 0, 0, sy, 0, 0]))
        return this
      }

      rotate(angle: number): DOMMatrix {
        const rad = (angle * Math.PI) / 180
        const cos = Math.cos(rad)
        const sin = Math.sin(rad)
        return new DOMMatrix(multiply2d(this.#values(), [cos, sin, -sin, cos, 0, 0]))
      }

      inverse(): DOMMatrix {
        const [a, b, c, d, e, f] = this.#values()
        const det = a * d - b * c
        if (det === 0) return new DOMMatrix()
        return new DOMMatrix([d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det])
      }

      transformPoint(p: { x: number; y: number }): { x: number; y: number } {
        const [a, b, c, d, e, f] = this.#values()
        return { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f }
      }
    }
    g.DOMMatrix = DOMMatrix
  }
  if (g.DOMPoint === undefined) {
    g.DOMPoint = class {
      x = 0
      y = 0
      z = 0
      w = 1
      constructor(x = 0, y = 0, z = 0, w = 1) {
        this.x = x; this.y = y; this.z = z; this.w = w
      }
    }
  }
}

/** 2D 矩阵乘法（[a,b,c,d,e,f] 表示 a=m11, b=m12, c=m21, d=m22, e=m41, f=m42）。 */
function multiply2d(left: [number, number, number, number, number, number], right: [number, number, number, number, number, number]): [number, number, number, number, number, number] {
  const [a1, b1, c1, d1, e1, f1] = left
  const [a2, b2, c2, d2, e2, f2] = right
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ]
}
