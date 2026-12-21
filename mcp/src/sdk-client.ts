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

const SECRET_ENV_RE = /(KEY|SECRET|TOKEN|PASSWORD)/i
const PROXY_ENV_RE = /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY)$/i

/** 清洗父进程环境变量并仅叠加显式白名单（N11 凭据防泄露）。 */
export function buildScrubbedChildEnv(
  explicit: Readonly<Record<string, string | undefined>>,
  parentEnv: Readonly<Record<string, string | undefined>> = process.env,
): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(parentEnv)) {
    if (value === undefined) continue
    if (SECRET_ENV_RE.test(key) || PROXY_ENV_RE.test(key)) continue
    out[key] = value
  }
  for (const [key, value] of Object.entries(explicit)) {
    if (value !== undefined) out[key] = value
  }
  return out
}

interface JsonRpcFrame {
  readonly jsonrpc?: string
  readonly id?: string | number
  readonly method?: string
  readonly params?: Record<string, unknown>
  readonly result?: unknown
  readonly error?: { readonly code?: number; readonly message?: string; readonly data?: unknown }
}

interface PendingRpc {
  readonly resolve: (value: unknown) => void
  readonly reject: (error: Error) => void
}

interface StatusWaiter {
  readonly sessionId: string
  readonly status: 'idle' | 'running'
  readonly resolve: () => void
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
  private readonly statusWaiters: StatusWaiter[] = []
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
      ...(options.extraEnv ?? {}),
    }

    const child = spawn(options.dshCommand, args, {
      cwd: options.cwd,
      env: buildScrubbedChildEnv(explicitEnv),
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child = child

    this.exitPromise = new Promise((resolveExit) => {
      child.once('exit', (code, signal) => {
        this.exited = true
        const tail = [...this.stderrLines, this.stderrBuf].filter(Boolean).slice(-30).join('\n')
        const message = `DSH SDK worker exited (code=${String(code)}, signal=${String(signal)})${tail ? `\n${tail}` : ''}`
        for (const req of this.pending.values()) req.reject(new Error(message))
        this.pending.clear()
        for (const waiter of this.statusWaiters.splice(0)) waiter.reject(new Error(message))
        resolveExit({ code, signal })
      })
      child.once('error', (error) => {
        this.exited = true
        for (const req of this.pending.values()) req.reject(error)
        this.pending.clear()
        for (const waiter of this.statusWaiters.splice(0)) waiter.reject(error)
        resolveExit({ code: null, signal: null })
      })
    })

    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      this.stderrBuf += chunk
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
    let frame: JsonRpcFrame
    try {
      frame = JSON.parse(line) as JsonRpcFrame
    } catch {
      return
    }

    if (frame.id !== undefined && typeof frame.method === 'string') {
      const id = frame.id
      const method = frame.method
      const params = frame.params ?? {}
      const handler = this.requestHandler
      if (handler === undefined) {
        this.writeFrame({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unhandled host request: ${method}` } })
        return
      }
      void handler(method, params).then(
        (result) => this.writeFrame({ jsonrpc: '2.0', id, result }),
        (error: unknown) => this.writeFrame({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
        }),
      )
      return
    }

    if (frame.id !== undefined) {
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
      if (frame.method === 'session.status') {
        const sid = String(params.sessionId ?? '')
        const status = String(params.status ?? '')
        for (let i = this.statusWaiters.length - 1; i >= 0; i -= 1) {
          const waiter = this.statusWaiters[i]
          if (waiter !== undefined && waiter.sessionId === sid && waiter.status === status) {
            this.statusWaiters.splice(i, 1)
            waiter.resolve()
          }
        }
      }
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
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolveReq(value) },
        reject: (error) => { clearTimeout(timer); rejectReq(error) },
      })
      this.writeFrame(params === undefined ? { jsonrpc: '2.0', id, method } : { jsonrpc: '2.0', id, method, params })
    })
  }

  waitSessionIdle(sessionId: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
    if (this.exited) return Promise.reject(new Error(`SDK worker already exited before session ${sessionId} reached idle`))
    return new Promise((resolveWait, rejectWait) => {
      let settled = false
      const cleanup = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        const idx = this.statusWaiters.findIndex(w => w.resolve === onResolve)
        if (idx >= 0) this.statusWaiters.splice(idx, 1)
      }
      const onResolve = () => {
        if (settled) return
        settled = true
        cleanup()
        resolveWait()
      }
      const onReject = (error: Error) => {
        if (settled) return
        settled = true
        cleanup()
        rejectWait(error)
      }
      const onAbort = () => onReject(new Error('Session wait aborted'))
      const timer = setTimeout(() => onReject(new Error(`Timed out after ${timeoutMs}ms waiting for session ${sessionId} idle`)), timeoutMs)
      if (signal?.aborted) {
        onAbort()
        return
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.statusWaiters.push({ sessionId, status: 'idle', resolve: onResolve, reject: onReject })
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

  private async doClose(graceMs: number): Promise<void> {
    const pid = this.child.pid
    if (!this.exited) {
      try {
        await Promise.race([
          this.request('shutdown', undefined, Math.min(4_000, graceMs)),
          this.exitPromise,
        ])
      } catch {
        // Ignore RPC error when child exits cleanly on shutdown/EOF
      }
      try {
        this.child.stdin.end()
      } catch {
        // Ignore broken pipe
      }
    }

    if (!this.exited) {
      const winner = await Promise.race([
        this.exitPromise.then(() => 'exited' as const),
        new Promise<'timeout'>(res => setTimeout(() => res('timeout'), graceMs)),
      ])
      if (winner === 'timeout' && !this.exited) {
        try { this.child.kill('SIGTERM') } catch { /* already gone */ }
        const second = await Promise.race([
          this.exitPromise.then(() => 'exited' as const),
          new Promise<'timeout'>(res => setTimeout(() => res('timeout'), 3_000)),
        ])
        if (second === 'timeout' && !this.exited) {
          try { this.child.kill('SIGKILL') } catch { /* already gone */ }
          await this.exitPromise
        }
      }
    }

    if (pid !== undefined && isProcessAlive(pid)) {
      try { process.kill(pid, 'SIGKILL') } catch { /* gone */ }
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
    const code = (error as NodeJS.ErrnoException).code
    return code !== 'ESRCH'
  }
}
