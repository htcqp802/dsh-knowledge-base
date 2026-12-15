/**
 * dsh-knowledge-base — 极简 ZIP 读取器（docx / xlsx 的 JS 兜底路径用）。
 *
 * 只做"读取条目内容"这一件事：定位中央目录 → 读本地文件头 → inflateRaw 解压。
 * 支持 stored(0) 与 deflate(8) 两种压缩方式，这是 Office Open XML 的全部实际用法。
 * 零第三方依赖（node:zlib 内置）。
 */
export interface ZipReader {
    /** 按路径取条目内容；不存在返回 undefined。 */
    read(name: string): Buffer | undefined;
    /** 列出全部条目名。 */
    list(): string[];
}
/** 从文件打开 zip。 */
export declare function openZip(filePath: string): ZipReader;
export declare function parseZip(data: Buffer): ZipReader;
//# sourceMappingURL=zipsrc.d.ts.map