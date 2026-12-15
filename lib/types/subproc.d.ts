/**
 * dsh-knowledge-base — 外部子进程的异步封装。
 *
 * 为什么需要这一层：插件运行在 DSH 宿主进程内，宿主同时是 Web GUI 的服务端。
 * 早期实现用 `child_process.spawnSync` 调 Python / soffice / pandoc / where，
 * `spawnSync` 会**同步冻结整个 Node 事件循环**——一次 Python 冷启动 1~2 秒，
 * 一轮几百个文件的扫描累计下来，宿主的 HTTP 接口（会话列表、工作区、本插件的
 * /api/kb/*）全部无响应，前端只能渲染成空数据，看起来就像"会话全没了"。
 *
 * 这里改用异步 `spawn`（不阻塞事件循环），并用信号量限制并发：解析可以并行，
 * 但同一时刻最多 N 个外部进程，避免一次性把用户的 CPU 吃满、反过来拖慢宿主。
 */
/** 外部命令执行结果。`status` 为退出码；命令起不来时为 `null`。 */
export interface RunResult {
    /** 退出码；进程无法启动时为 null。 */
    status: number | null;
    stdout: string;
    stderr: string;
    /** 无法启动 / 超时等异常说明（正常结束为空串）。 */
    error: string;
}
/** 默认超时：Python 导入大型库较慢，给宽松一些。 */
export declare const DEFAULT_TIMEOUT_MS = 60000;
/** 默认输出上限（64MB），超出即截断并终止子进程。 */
export declare const DEFAULT_MAX_BUFFER: number;
/**
 * 异步执行外部命令并捕获 stdout / stderr。
 *
 * 与 `spawnSync` 的差别仅在于不阻塞事件循环；超时与输出上限行为保持一致。
 * 命令不存在（ENOENT）也走正常返回（`status = null` + `error`），不抛异常——
 * 调用方本就靠"探测失败即降级"来选解析路径。
 */
export declare function runCommand(command: string, args: readonly string[], options?: {
    timeoutMs?: number;
    maxBuffer?: number;
    env?: NodeJS.ProcessEnv;
}): Promise<RunResult>;
//# sourceMappingURL=subproc.d.ts.map