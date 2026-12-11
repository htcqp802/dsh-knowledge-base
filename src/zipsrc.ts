/**
 * dsh-knowledge-base — 极简 ZIP 读取器（docx / xlsx 的 JS 兜底路径用）。
 *
 * 只做"读取条目内容"这一件事：定位中央目录 → 读本地文件头 → inflateRaw 解压。
 * 支持 stored(0) 与 deflate(8) 两种压缩方式，这是 Office Open XML 的全部实际用法。
 * 零第三方依赖（node:zlib 内置）。
 */

import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
/** 中央目录项固定长度（不含可变长的名字/extra/comment）。 */
const CENTRAL_HEADER_SIZE = 46
const LOCAL_HEADER_SIZE = 30
/** EOCD 最小长度。 */
const EOCD_MIN_SIZE = 22
/** 注释最大长度（用于回扫 EOCD）。 */
const MAX_COMMENT = 0xffff

export interface ZipReader {
  /** 按路径取条目内容；不存在返回 undefined。 */
  read(name: string): Buffer | undefined
  /** 列出全部条目名。 */
  list(): string[]
}

/** 从文件打开 zip。 */
export function openZip(filePath: string): ZipReader {
  return parseZip(readFileSync(filePath))
}

export function parseZip(data: Buffer): ZipReader {
  const entries = readCentralDirectory(data)
  return {
    read: (name: string): Buffer | undefined => {
      const entry = entries.get(name)
      if (entry === undefined) return undefined
      return readEntry(data, entry)
    },
    list: () => [...entries.keys()],
  }
}

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
}

/**
 * 定位并解析中央目录。
 * EOCD 在文件尾部且长度可变（可有注释），因此从尾部回扫签名。
 */
function readCentralDirectory(data: Buffer): Map<string, ZipEntry> {
  const entries = new Map<string, ZipEntry>()
  if (data.length < EOCD_MIN_SIZE) throw new Error('文件太小，不是有效的 zip（docx/xlsx）')

  const searchStart = Math.max(0, data.length - EOCD_MIN_SIZE - MAX_COMMENT)
  let eocd = -1
  for (let i = data.length - EOCD_MIN_SIZE; i >= searchStart; i--) {
    if (data.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i
      break
    }
  }
  if (eocd === -1) {
    throw new Error('找不到 zip 中央目录：文件可能已损坏，或不是 docx/xlsx 格式（可能是 .doc/.xls 老格式改了扩展名）')
  }

  const total = data.readUInt16LE(eocd + 10)
  let offset = data.readUInt32LE(eocd + 16)

  for (let i = 0; i < total; i++) {
    if (offset + CENTRAL_HEADER_SIZE > data.length) break
    if (data.readUInt32LE(offset) !== CENTRAL_SIGNATURE) break
    const method = data.readUInt16LE(offset + 10)
    const compressedSize = data.readUInt32LE(offset + 20)
    const uncompressedSize = data.readUInt32LE(offset + 24)
    const nameLen = data.readUInt16LE(offset + 28)
    const extraLen = data.readUInt16LE(offset + 30)
    const commentLen = data.readUInt16LE(offset + 32)
    const localOffset = data.readUInt32LE(offset + 42)
    const name = data.subarray(offset + CENTRAL_HEADER_SIZE, offset + CENTRAL_HEADER_SIZE + nameLen).toString('utf8')
    entries.set(name, { name, method, compressedSize, uncompressedSize, localOffset })
    offset += CENTRAL_HEADER_SIZE + nameLen + extraLen + commentLen
  }
  return entries
}

/** 按本地文件头读取并解压一个条目。 */
function readEntry(data: Buffer, entry: ZipEntry): Buffer | undefined {
  const local = entry.localOffset
  if (local + LOCAL_HEADER_SIZE > data.length) return undefined
  if (data.readUInt32LE(local) !== LOCAL_SIGNATURE) return undefined
  const nameLen = data.readUInt16LE(local + 26)
  const extraLen = data.readUInt16LE(local + 28)
  const start = local + LOCAL_HEADER_SIZE + nameLen + extraLen
  const raw = data.subarray(start, Math.min(start + entry.compressedSize, data.length))

  if (entry.method === 0) return raw
  if (entry.method === 8) {
    try {
      return inflateRawSync(raw)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`解压 zip 条目「${entry.name}」失败：${detail}（文件可能已损坏）`)
    }
  }
  throw new Error(`不支持的 zip 压缩方式 ${entry.method}（条目「${entry.name}」）`)
}
