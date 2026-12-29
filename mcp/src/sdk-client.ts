/**
 * sdk-client.ts — 零 `@deepseek-ai/dsh` 依赖的 NDJSON JSON-RPC 2.0 SDK 子进程客户端。
 *
 * 严格对齐 vendor/dsh `@deepseek-ai/dsh-sdk-protocol` 线格式：
 *   - 每行一个 JSON-RPC 2.0 帧（纯 NDJSON，无 Content-Length 头）；
 *   - 父进程环境先清洗所有密钥/代理变量，仅透传显式白名单变量（N11）；
 *   - `stdout`/`stderr` 均先 `setEncoding('utf8')` 防多字节分片撕裂；
 *   - 关闭阶梯：`shutdown` RPC → 关闭 `stdin`（EOF）→ `SIGTERM` → `SIGKILL` → `process.kill(pid, 0)` 确认 `ESRCH`（N5/N7）。
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { parseStrictJson } from 'dsh-deep-research-pack/domain'
import { errnoCodeOf } from './atomic-fs.ts'

/**
 * 父进程环境显式白名单（BUG-976）。只透传运行时必需的通用变量；任何凭据或凭据指针
 * （DATABASE_URL / SSH_AUTH_SOCK / GOOGLE_APPLICATION_CREDENTIALS / KUBECONFIG / AWS_PROFILE …）
 * 都不在名单里。API key / baseUrl 只经 explicit 显式传入，绝不让父进程的同名变量漏进来。
 */
const INHERITED_ENV_ALLOWLIST = new Set([
  'PATH',
  'HOME',
  'TMPDIR',
  'TMP',
  'TEMP',
  'LANG',
  'TERM',
  'TZ',
  'DSH_HOME',
])

function isInheritedEnvKey(key: string): boolean {
  return INHERITED_ENV_ALLOWLIST.has(key) || key.startsWith('LC_')
}

/** 清洗父进程环境变量并仅叠加显式白名单（N11 凭据防泄露）。 */
export function buildScrubbedChildEnv(
  explicit: Readonly<Record<string, string | undefined>>,
  parentEnv: Readonly<Record<string, string | undefined>> = process.env,
): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value === undefined) continue
    if (!isInheritedEnvKey(key)) continue
    out[key] = value
  }
  for (const [key, value] of Object.entries(explicit)) {
    if (value !== undefined) out[key] = value
  }
  return out
}

/** 带超时的 `Promise.race`：谁赢都 `clearTimeout`，timer 也不阻止事件循环自然退出（BUG-977）。 */
async function raceWithTimeout<T>(promise: Promise<T>, ms: number): Promise<T | 'timeout'> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race<T | 'timeout'>([
      promise,
      new Promise<'timeout'>((resolveTimeout) => {
        timer = setTimeout(() => { resolveTimeout('timeout') }, ms)
        timer.unref()
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

interface JsonRpcFrame {
  readonly jsonrpc?: string
  readonly id?: string | number | null
  readonly method?: string
  readonly params?: Record<string, unknown>
  readonly result?: unknown
  readonly error?: { readonly code?: number; readonly message?: string; readonly data?: unknown }
}

interface PendingRpc {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
}

/** 构造 SDK 子进程启动参数。 */
export interface SpawnSdkClientOptions {
  readonly dshCommand: string
  readonly dshArgs?: readonly string[]
  readonly profileName: string
  readonly patches: readonly string[]
  readonly cwd: string
  readonly dshHome: string
  readonly apiKey?: string
  readonly baseUrl?: string
  readonly extraEnv?: Readonly<Record<string, string | undefined>>
}

/** `SdkJsonRpcClient` 服务器通知回调。 */
export interface SdkNotification {
  readonly method: string
  readonly params: Record<string, unknown>
}

/** 单次 DSH `sdk-preset` 子进程会话驱动器。 */
export class SdkJsonRpcClient {
  readonly child: ChildProcessWithoutNullStreams
  readonly stderrLines: string[] = []
  private readonly pending = new Map<string, PendingRpc>()
  private requestHandler: ((method: string, params: Record<string, unknown>) => Promise<unknown>) | undefined
  private notificationHandler: ((notification: SdkNotification) => void) | undefined
  private seq = 0
  private stdoutBuf = ''
  private stderrBuf = ''
  private exited = false
  private closeTask: Promise<void> | undefined
  private readonly exitPromise: Promise<{ readonly code: number | null; readonly signal: NodeJS.Signals | null }>

  constructor(options: SpawnSdkClientOptions) {
    const args: string[] = [
      ...(options.dshArgs ?? []),
      '--profile',
      options.profileName,
    ]
    for (const patch of options.patches) {
      args.push('--patch', patch)
    }

    const explicitEnv: Record<string, string | undefined> = {
      DSH_HOME: options.dshHome,
      ...(options.apiKey !== undefined && options.apiKey !== '' ? { DEEPSEEK_API_KEY: options.apiKey } : {}),
      ...(options.baseUrl !== undefined && options.baseUrl !== '' ? { DEEPSEEK_BASE_URL: options.baseUrl } : {}),
      ...options.extraEnv,
    }

    const child = spawn(options.dshCommand, args, {
      cwd: options.cwd,
      env: buildScrubbedChildEnv(explicitEnv),
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    })
    this.child = child

    this.exitPromise = new Promise((resolveExit) => {
      // BUG-1130：监听 close 而非仅 exit，确保 stdout/stderr 尾帧完全排空。
      child.once('close', (code, signal) => {
        this.exited = true
        const tail = [...this.stderrLines, this.stderrBuf].filter(Boolean).slice(-30).join('\n')
        const message = `DSH SDK worker exited (code=${String(code)}, signal=${String(signal)})${tail ? `\n${tail}` : ''}`
        for (const req of this.pending.values()) req.reject(new Error(message))
        this.pending.clear()
        resolveExit({ code, signal })
      })
      child.once('error', (error) => {
        this.exited = true
        for (const req of this.pending.values()) req.reject(error)
        this.pending.clear()
        resolveExit({ code: null, signal: null })
      })
    })

    const failPipe = (error: Error): void => {
      this.exited = true
      for (const req of this.pending.values()) req.reject(new Error(`SDK worker pipe error: ${error.message}`))
      this.pending.clear()
    }
    const MAX_LINE_BUF_BYTES = 16 * 1024 * 1024
    child.stdin.on('error', failPipe)
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      this.stderrBuf += chunk
      if (this.stderrBuf.length > MAX_LINE_BUF_BYTES) {
        this.stderrBuf = this.stderrBuf.slice(-MAX_LINE_BUF_BYTES)
      }
      let nl = this.stderrBuf.indexOf('\n')
      while (nl >= 0) {
        this.stderrLines.push(this.stderrBuf.slice(0, nl))
        if (this.stderrLines.length > 400) this.stderrLines.shift()
        this.stderrBuf = this.stderrBuf.slice(nl + 1)
        nl = this.stderrBuf.indexOf('\n')
      }
    })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.stdoutBuf += chunk
      if (this.stdoutBuf.length > MAX_LINE_BUF_BYTES) {
        failPipe(new Error('stdout line buffer exceeded 16MB safety cap'))
        try { this.child.kill('SIGKILL') } catch { /* @silent-catch: 超限强杀 */ }
        this.stdoutBuf = ''
        return
      }
      let nl = this.stdoutBuf.indexOf('\n')
      while (nl >= 0) {
        const line = this.stdoutBuf.slice(0, nl).trim()
        this.stdoutBuf = this.stdoutBuf.slice(nl + 1)
        if (line.length > 0) this.handleLine(line)
        nl = this.stdoutBuf.indexOf('\n')
      }
    })
  }

  get pid(): number | undefined {
    return this.child.pid
  }

  get isExited(): boolean {
    return this.exited
  }

  onRequest(handler: (method: string, params: Record<string, unknown>) => Promise<unknown>): void {
    this.requestHandler = handler
  }

  onNotification(handler: (notification: SdkNotification) => void): void {
    this.notificationHandler = handler
  }

  private writeFrame(frame: object): void {
    if (this.exited || this.child.stdin.destroyed) return
    this.child.stdin.write(`${JSON.stringify(frame)}\n`)
  }

  private handleLine(line: string): void {
    const strict = parseStrictJson(line)
    if (!strict.ok) {
      // 子进程 stdout 非 JSON/重复键行跳过，不中断 NDJSON RPC 解析流
      return
    }
    const parsed: unknown = strict.value
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return
    }
    const frame = parsed as JsonRpcFrame

    if (frame.id !== undefined && frame.id !== null && typeof frame.method === 'string') {
      const id = frame.id
      const method = frame.method
      const params = frame.params ?? {}
      const handler = this.requestHandler
      if (handler === undefined) {
        this.writeFrame({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unhandled host request: ${method}` } })
        return
      }
      void handler(method, params).then(
        (result) => { this.writeFrame({ jsonrpc: '2.0', id, result }) },
        (error: unknown) => {
          this.writeFrame({
            jsonrpc: '2.0',
            id,
            error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
          })
        },
      )
      return
    }

    if (frame.id !== undefined && frame.id !== null) {
      const pending = this.pending.get(String(frame.id))
      if (pending === undefined) return
      this.pending.delete(String(frame.id))
      if (frame.error !== undefined) {
        pending.reject(new Error(`SDK RPC error (${String(frame.error.code)}): ${frame.error.message ?? 'unknown'}`))
      } else {
        pending.resolve(frame.result)
      }
      return
    }

    if (typeof frame.method === 'string') {
      const params = frame.params ?? {}
      this.notificationHandler?.({ method: frame.method, params })
    }
  }

  request(method: string, params?: Record<string, unknown>, timeoutMs = 45_000): Promise<unknown> {
    if (this.exited) return Promise.reject(new Error(`Cannot send ${method}: SDK worker exited`))
    const id = `mcp-rpc-${++this.seq}`
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rejectReq(new Error(`SDK RPC ${method} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      timer.unref()
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolveReq(value) },
        reject: (error) => { clearTimeout(timer); rejectReq(error) },
      })
      this.writeFrame(params === undefined ? { jsonrpc: '2.0', id, method } : { jsonrpc: '2.0', id, method, params })
    })
  }

  /**
   * 优雅关闭并确认 OS 进程完全退出（EOF → SIGTERM → SIGKILL → `ESRCH`）。
   * 幂等：并发调用共享同一收尾 Promise。
   */
  close(graceMs = 8_000): Promise<void> {
    this.closeTask ??= this.doClose(graceMs)
    return this.closeTask
  }

  private hasExited(): boolean {
    return this.exited
  }

  private async doClose(graceMs: number): Promise<void> {
    const pid = this.child.pid
    if (!this.exited) {
      try {
        await Promise.race([
          this.request('shutdown', undefined, Math.min(4_000, graceMs)),
          this.exitPromise,
        ])
      } catch {
        /* @silent-catch: 子进程在 shutdown/EOF 期间先退出时 RPC 报错属预期清理竞态 */
      }
      try {
        this.child.stdin.end()
      } catch {
        /* @silent-catch: 子进程已关闭管道时 end() 抛 EPIPE 属预期清理竞态 */
      }
    }

    if (!this.hasExited()) {
      const winner = await raceWithTimeout(this.exitPromise.then(() => 'exited' as const), graceMs)
      if (winner === 'timeout' && !this.hasExited()) {
        try { this.child.kill('SIGTERM') } catch { /* @silent-catch: 子进程已退出时 SIGTERM 抛 ESRCH 属预期清理竞态 */ }
        const second = await raceWithTimeout(this.exitPromise.then(() => 'exited' as const), 3_000)
        if (second === 'timeout' && !this.hasExited()) {
          try { this.child.kill('SIGKILL') } catch { /* @silent-catch: 子进程已退出时 SIGKILL 抛 ESRCH 属预期清理竞态 */ }
          await this.exitPromise
        }
      }
    }

    if (pid !== undefined && isProcessAlive(pid)) {
      const target = process.platform !== 'win32' ? -pid : pid
      try { process.kill(target, 'SIGKILL') } catch { /* @silent-catch: 探活后子进程已退出时 process.kill 抛 ESRCH 属预期清理竞态 */ }
      try { process.kill(pid, 'SIGKILL') } catch { /* @silent-catch: 兜底直系 PID */ }
      await new Promise(res => setTimeout(res, 100))
    }
  }
}

/** OS 级探活判定：`process.kill(pid, 0)` 抛 `ESRCH` 才确认已退出。 */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    const code = errnoCodeOf(error)
    return code !== 'ESRCH'
  }
}
