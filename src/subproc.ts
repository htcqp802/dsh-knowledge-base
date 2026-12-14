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

import { spawn } from 'node:child_process'

/** 外部命令执行结果。`status` 为退出码；命令起不来时为 `null`。 */
export interface RunResult {
  /** 退出码；进程无法启动时为 null。 */
  status: number | null
  stdout: string
  stderr: string
  /** 无法启动 / 超时等异常说明（正常结束为空串）。 */
  error: string
}

/** 默认超时：Python 导入大型库较慢，给宽松一些。 */
export const DEFAULT_TIMEOUT_MS = 60_000
/** 默认输出上限（64MB），超出即截断并终止子进程。 */
export const DEFAULT_MAX_BUFFER = 64 * 1024 * 1024

/** 同时存活的外部子进程上限（解析可并行，但不能挤占宿主）。 */
const MAX_CONCURRENT = 2

/** 当前占用的并发槽位数。 */
let running = 0
/** 等待槽位的回调队列。 */
const waiters: Array<() => void> = []

/**
 * 获取一个并发槽位；池满时排队等待。
 * 调用方必须在结束后 `release()`。
 */
async function acquire(): Promise<void> {
  if (running < MAX_CONCURRENT) {
    running++
    return
  }
  await new Promise<void>((resolve) => waiters.push(resolve))
  running++
}

/** 释放槽位并唤醒队首等待者。 */
function release(): void {
  running--
  const next = waiters.shift()
  next?.()
}

/**
 * 异步执行外部命令并捕获 stdout / stderr。
 *
 * 与 `spawnSync` 的差别仅在于不阻塞事件循环；超时与输出上限行为保持一致。
 * 命令不存在（ENOENT）也走正常返回（`status = null` + `error`），不抛异常——
 * 调用方本就靠"探测失败即降级"来选解析路径。
 */
export function runCommand(
  command: string,
  args: readonly string[],
  options: {
    timeoutMs?: number
    maxBuffer?: number
    env?: NodeJS.ProcessEnv
  } = {},
): Promise<RunResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxBuffer = options.maxBuffer ?? DEFAULT_MAX_BUFFER
  return new Promise<RunResult>(resolve => {
    void (async () => {
      await acquire()
      let child: ReturnType<typeof spawn>
      try {
        child = spawn(command, [...args], {
          env: options.env ?? process.env,
          windowsHide: true,
          shell: false,
        })
      } catch (error) {
        release()
        resolve({ status: null, stdout: '', stderr: '', error: errorMessage(error) })
        return
      }

      let stdout = ''
      let stderr = ''
      let outBytes = 0
      let errBytes = 0
      let truncated = false
      let settled = false
      let timedOut = false
      let spawnFailed = false

      const finish = (result: RunResult) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        release()
        resolve(result)
      }

      const timer = setTimeout(() => {
        timedOut = true
        // SIGKILL：Windows 上 SIGTERM 对部分进程无效，直接强杀。
        child.kill('SIGKILL')
      }, timeoutMs)

      child.stdout?.on('data', (chunk: Buffer) => {
        outBytes += chunk.length
        if (outBytes > maxBuffer) {
          // 输出超限：正文不完整，必须当失败处理，否则截断的文档会被当成完整内容入库。
          truncated = true
          child.kill('SIGKILL')
          return
        }
        stdout += chunk.toString('utf8')
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        errBytes += chunk.length
        if (errBytes > maxBuffer) {
          // 仅 stderr 超限：截断诊断信息即可，不影响正文有效性。
          return
        }
        stderr += chunk.toString('utf8')
      })
      child.on('error', (error: Error) => {
        // ENOENT / EACCES：命令不可用，等价于旧实现里的非零退出。
        spawnFailed = true
        finish({ status: null, stdout: '', stderr: '', error: errorMessage(error) })
      })
      child.on('close', code => {
        if (spawnFailed || settled) return
        if (truncated) {
          finish({ status: null, stdout: '', stderr: '', error: `输出超过上限（>${Math.round(maxBuffer / 1024 / 1024)}MB）` })
          return
        }
        if (timedOut) {
          finish({ status: null, stdout: '', stderr: '', error: `超时（>${Math.round(timeoutMs / 1000)}s）已终止` })
          return
        }
        finish({ status: code, stdout, stderr, error: '' })
      })
    })()
  })
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
