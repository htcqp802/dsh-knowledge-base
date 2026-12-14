/**
 * 目录选择弹窗 —— 内置浏览器（选择监控目录的唯一方式）。
 *
 * 后端 /api/kb/browse 逐级列子目录，/api/kb/search-dir 按名称有界搜索。
 * 体验对齐原生选择框：盘符一键切换、手输路径直达、面包屑跳转、目录名搜索。
 *
 * 只列目录、不读文件内容；后端已过滤系统噪音目录并限制单层数量与搜索规模。
 * 样式全部走 DSH 主题 token，light / dark 自适应。
 */
import { type ReactNode } from 'react';
/** 内置目录浏览器：逐级进入 + 盘符切换 + 手输直达 + 名称搜索。 */
export declare function FolderPicker(props: {
    /** 打开时的初始路径（可为空 → 从锚点开始）。 */
    initialPath: string;
    /** 选定目录后回调（父组件负责关窗并回填）。 */
    onPick: (path: string) => void;
    /** 取消 / 关闭。 */
    onClose: () => void;
}): ReactNode;
//# sourceMappingURL=FolderPicker.d.ts.map