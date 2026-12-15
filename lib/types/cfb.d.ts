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
export interface CfbFile {
    /** 按名字（不区分大小写）取流内容；不存在返回 undefined。 */
    getStream(name: string): Buffer | undefined;
    /** 列出所有流名（调试用）。 */
    listStreams(): string[];
}
/** 解析 OLE2 容器。格式非法时抛出带指引的错误。 */
export declare function openCfb(filePath: string): CfbFile;
export declare function parseCfb(data: Buffer): CfbFile;
/** 判断某缓冲是否为 OLE2 容器（用于 .doc/.xls 真实性校验）。 */
export declare function isOle2(data: Buffer): boolean;
//# sourceMappingURL=cfb.d.ts.map