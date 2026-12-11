/**
 * dsh-knowledge-base — OLE2 复合文档（Compound File Binary）读取器。
 *
 * `.doc` / `.xls`（97-2003 二进制格式）都是 OLE2 容器，正文数据藏在名为
 * `WordDocument` / `Workbook` 的流里。本模块只做一件事：把指定名字的流完整读出来，
 * 交给上层（./doc.ts / ./xls.ts）解析。零第三方依赖。
 *
 * 结构参考 [MS-CFB]：
 *   偏移 0    : 8 字节魔数 D0CF11E0A1B11AE1
 *   偏移 0x1E : 扇区位移（通常 9 → 512 字节/扇区）
 *   偏移 0x20 : 迷你扇区位移（通常 6 → 64 字节）
 *   偏移 0x2C : FAT 扇区数
 *   偏移 0x30 : 目录起始扇区
 *   偏移 0x3C : 迷你流（MiniFAT）起始扇区
 *   偏移 0x44 : DIFAT 起始扇区
 * 扇区 n 在文件中的偏移 = (n + 1) * 扇区大小。
 */
import { readFileSync } from 'node:fs';
/** 特殊扇区标记：链结束 / 空闲 / FAT / DIFAT。 */
const END_OF_CHAIN = 0xfffffffe;
const FREE_SECT = 0xffffffff;
/** 目录项大小（固定 128 字节）。 */
const DIR_ENTRY_SIZE = 128;
/** 根目录项在目录流中的索引。 */
const ROOT_INDEX = 0;
/** 解析 OLE2 容器。格式非法时抛出带指引的错误。 */
export function openCfb(filePath) {
    return parseCfb(readFileSync(filePath));
}
export function parseCfb(data) {
    if (data.length < 512)
        throw new Error('文件太小，不是有效的 OLE2 复合文档');
    if (!isOle2(data)) {
        throw new Error('不是 OLE2 复合文档（魔数不匹配）：请确认文件确实是 .doc/.xls 格式');
    }
    const sectorShift = data.readUInt16LE(0x1e);
    const miniSectorShift = data.readUInt16LE(0x20);
    const sectorSize = 1 << sectorShift;
    const miniSectorSize = 1 << miniSectorShift;
    const numFatSectors = data.readUInt32LE(0x2c);
    const dirStartSector = data.readUInt32LE(0x30);
    const miniStreamCutoff = data.readUInt32LE(0x38);
    const miniFatStartSector = data.readUInt32LE(0x3c);
    const difatStartSector = data.readUInt32LE(0x44);
    const numDifatSectors = data.readUInt32LE(0x48);
    if (sectorSize < 128 || sectorSize > 65536) {
        throw new Error(`OLE2 扇区大小异常（${sectorSize} 字节），文件可能已损坏`);
    }
    /** 把逻辑扇区号转为文件内偏移。 */
    const sectorOffset = (sector) => (sector + 1) * sectorSize;
    // ── DIFAT：FAT 扇区号的列表（前 109 个在头部，其余在 DIFAT 扇区链里）──────
    const fatSectorIds = [];
    for (let i = 0; i < 109; i++) {
        const id = data.readUInt32LE(0x4c + i * 4);
        if (id === FREE_SECT || id === END_OF_CHAIN)
            continue;
        fatSectorIds.push(id);
    }
    let difatSector = difatStartSector;
    let difatGuard = 0;
    while (difatSector !== END_OF_CHAIN && difatSector !== FREE_SECT && difatGuard++ < numDifatSectors + 16) {
        const base = sectorOffset(difatSector);
        if (base + sectorSize > data.length)
            break;
        // 一个 DIFAT 扇区末尾 4 字节指向下一个 DIFAT 扇区。
        const perSector = sectorSize / 4 - 1;
        for (let i = 0; i < perSector; i++) {
            const id = data.readUInt32LE(base + i * 4);
            if (id === FREE_SECT || id === END_OF_CHAIN)
                continue;
            fatSectorIds.push(id);
        }
        difatSector = data.readUInt32LE(base + perSector * 4);
    }
    if (fatSectorIds.length === 0)
        throw new Error('OLE2 缺少 FAT 表，文件可能已损坏');
    // ── FAT：扇区链映射（每个表项 4 字节）────────────────────────────────────
    const fat = [];
    for (const id of fatSectorIds.slice(0, Math.max(numFatSectors, fatSectorIds.length))) {
        const base = sectorOffset(id);
        if (base + sectorSize > data.length)
            continue;
        for (let i = 0; i < sectorSize / 4; i++)
            fat.push(data.readUInt32LE(base + i * 4));
    }
    /** 沿 FAT 链把起始扇区起的全部数据拼起来。 */
    const readChain = (start, limitBytes) => {
        const parts = [];
        let sector = start;
        let guard = 0;
        const maxSectors = fat.length + 1;
        while (sector !== END_OF_CHAIN && sector !== FREE_SECT && guard++ < maxSectors) {
            const base = sectorOffset(sector);
            if (base + sectorSize > data.length)
                break;
            parts.push(data.subarray(base, base + sectorSize));
            sector = fat[sector] ?? END_OF_CHAIN;
        }
        const joined = Buffer.concat(parts);
        return limitBytes === undefined ? joined : joined.subarray(0, limitBytes);
    };
    // ── 目录项 ──────────────────────────────────────────────────────────────
    const dirData = readChain(dirStartSector);
    const entries = [];
    for (let offset = 0; offset + DIR_ENTRY_SIZE <= dirData.length; offset += DIR_ENTRY_SIZE) {
        const nameLen = dirData.readUInt16LE(offset + 0x40);
        if (nameLen < 2 || nameLen > 64) {
            entries.push({ name: '', type: dirData[offset + 0x42] ?? 0, startSector: 0, size: 0 });
            continue;
        }
        // 目录名是 UTF-16LE，nameLen 含结尾的 0x0000。
        const name = dirData.subarray(offset, offset + nameLen - 2).toString('utf16le');
        entries.push({
            name,
            type: dirData[offset + 0x42] ?? 0,
            startSector: dirData.readUInt32LE(offset + 0x74),
            size: dirData.readUInt32LE(offset + 0x78),
        });
    }
    const root = entries[ROOT_INDEX];
    if (root === undefined)
        throw new Error('OLE2 缺少根目录项，文件可能已损坏');
    // ── MiniFAT 与迷你流：小于 cut-off 的流走 64 字节迷你扇区 ─────────────────
    const miniFatData = miniFatStartSector === END_OF_CHAIN || miniFatStartSector === FREE_SECT
        ? Buffer.alloc(0)
        : readChain(miniFatStartSector);
    const miniFat = [];
    for (let i = 0; i + 4 <= miniFatData.length; i += 4)
        miniFat.push(miniFatData.readUInt32LE(i));
    const miniStream = root.startSector === END_OF_CHAIN || root.size === 0
        ? Buffer.alloc(0)
        : readChain(root.startSector, root.size);
    const readMiniChain = (start, size) => {
        const parts = [];
        let sector = start;
        let guard = 0;
        while (sector !== END_OF_CHAIN && sector !== FREE_SECT && guard++ <= miniFat.length) {
            const base = sector * miniSectorSize;
            if (base + miniSectorSize > miniStream.length)
                break;
            parts.push(miniStream.subarray(base, base + miniSectorSize));
            sector = miniFat[sector] ?? END_OF_CHAIN;
        }
        return Buffer.concat(parts).subarray(0, size);
    };
    /** 按名字取流（type=2 为流，type=1 为存储目录，type=5 为根）。 */
    const getStream = (target) => {
        const lower = target.toLowerCase();
        const entry = entries.find((e) => e.type === 2 && e.name.toLowerCase() === lower);
        if (entry === undefined)
            return undefined;
        if (entry.size === 0)
            return Buffer.alloc(0);
        // 小流走 MiniFAT，大流走 FAT（判定用 cut-off，通常 4096）。
        if (entry.size < miniStreamCutoff)
            return readMiniChain(entry.startSector, entry.size);
        return readChain(entry.startSector, entry.size);
    };
    return {
        getStream,
        listStreams: () => entries.filter((e) => e.type === 2 && e.name !== '').map((e) => e.name),
    };
}
/** 判断某缓冲是否为 OLE2 容器（用于 .doc/.xls 真实性校验）。 */
export function isOle2(data) {
    return data.length >= 8 &&
        data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0 &&
        data[4] === 0xa1 && data[5] === 0xb1 && data[6] === 0x1a && data[7] === 0xe1;
}
//# sourceMappingURL=cfb.js.map