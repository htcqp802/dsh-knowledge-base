/**
 * dsh-knowledge-base — Office Open XML（docx/xlsx）纯 JS 文本提取。
 *
 * 这是 `office.ts` 里「Python 不可用」时的兜底实现，目标是**结构还原**而不只是抽文本：
 *   docx  → 标题样式（w:pStyle HeadingN）还原为 `## `，段落原样，表格按行合并为制表符分隔
 *   xlsx  → 工作表名作为 `## ` 小节，单元格按行合并为制表符分隔
 *
 * 之所以要单独成文件：`office.ts` 负责多路降级编排（Python/转换器/JS），
 * 这里专注 XML → 文本的结构还原，两者职责不同，便于各自测试。
 */
/** 解码 XML 实体（Office 文档里常见的 5 个 + 数字实体）。 */
export declare function decodeXmlEntities(text: string): string;
/**
 * 提取 docx 正文。
 *
 * 按文档顺序遍历 `<w:body>` 的直接子节点（段落 `w:p` / 表格 `w:tbl`），这样表格
 * 不会被当作普通段落拆散。标题通过 `w:pStyle` 的 Heading1..6（或中文「标题 N」）识别。
 */
export declare function extractDocxFromXml(filePath: string): string;
/** 提取 xlsx 内容：每个工作表一个小节（`## 表名`）+ 制表符分隔的行。 */
export declare function extractXlsxFromXml(filePath: string): string;
//# sourceMappingURL=ooxml.d.ts.map