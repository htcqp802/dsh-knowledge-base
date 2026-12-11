/**
 * dsh-knowledge-base — `.doc`（Word 97-2003 二进制）文本提取。
 *
 * `.doc` 是 OLE2 容器，正文在 `WordDocument` 流里。Word 97 起正文不再是连续区块，
 * 而是由「分片表（piece table / CLX）」描述的多段拼接：
 *   1. 读 FIB（文件信息块）判断版本，取 fcClx / lcbClx 定位 CLX；
 *   2. CLX 在 Table 流（`1Table` 或 `0Table`，由 FIB 标志位决定）；
 *   3. CLX 里的 PlcPcd 给出每个分片的字符区间与数据位置；
 *   4. 逐片读取，按压缩位区分单字节（cp1252）与 UTF-16LE。
 *
 * Word 6/95 等更老版本没有分片表，退回 fcMin..fcMac 的连续文本。
 * 零第三方依赖。
 */
/** 从 .doc 文件提取纯文本。 */
export declare function parseDoc(filePath: string): string;
//# sourceMappingURL=doc.d.ts.map