/**
 * stdio-client.ts — 轻量 NDJSON MCP stdio 测试/消费者客户端（供 `sim-consumer`、T2 冒烟与 T4 探针共用，零克隆）。
 */
import { parseStrictJson } from 'dsh-deep-research-pack/domain'
import { isProcessAlive } from './sdk-client.ts'

/** `StdioMcpClient` 所需的最小子进程接口（真 `ChildProcessWithoutNullStreams` 与轻量测试替身均直接满足）。 */
export interface StdioMcpChild {
  readonly pid?: number | undefined
  readonly stdout: {
    setEncoding(encoding: BufferEncoding): unknown
    on(event: 'data', listener: (chunk: string) => void): unknown
  }
  readonly stderr: {
    setEncoding(encoding: BufferEncoding): unknown
    on(event: 'data', listener: (chunk: string) => void): unknown
  }
  readonly stdin: {
    readonly destroyed?: boolean | undefined
    on(event: 'error', listener: (err: Error) => void): unknown
    write(chunk: string): unknown
    end(): unknown
  }
  once(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown
  once(event: 'error', listener: (err: Error) => void): unknown
  kill(signal?: NodeJS.Signals | number): boolean
}

/** 轻量 MCP stdio JSON-RPC 客户端。 */
export class StdioMcpClient {
  readonly child: StdioMcpChild
  readonly stderrLines: string[] = []
  private buf = ''
  private seq = 0
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private closedError: Error | null = null

  private rejectAllPending(error: Error): void {
    if (this.closedError === null) this.closedError = error
    for (const entry of this.pending.values()) entry.reject(error)
    this.pending.clear()
  }

  constructor(child: StdioMcpChild) {
    this.child = child
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => this.stderrLines.push(chunk))
    // BUG-1073：监听子进程 exit/error 与 stdin error，防 EPIPE 崩进程与 30s 挂死。
    child.once('exit', (code, signal) => {
      this.rejectAllPending(new Error(`MCP stdio child exited (code=${String(code)}, signal=${String(signal)})\nstderr:\n${this.stderrLines.join('')}`))
    })
    child.once('error', (err) => {
      this.rejectAllPending(new Error(`MCP stdio child error: ${err.message}`))
    })
    child.stdin.on('error', (err) => {
      this.rejectAllPending(new Error(`MCP stdio stdin error: ${err.message}`))
    })
    child.stdout.on('data', (chunk: string) => {
      this.buf += chunk
      if (Buffer.byteLength(this.buf, 'utf8') > 16 * 1024 * 1024) {
        this.rejectAllPending(new Error('MCP stdio stdout buffer exceeded 16MB limit'))
        try { this.child.kill('SIGKILL') } catch { /* @silent-catch: 超限强杀 */ }
        this.buf = ''
        return
      }
      let nl = this.buf.indexOf('\n')
      while (nl >= 0) {
        const line = this.buf.slice(0, nl).trim()
        this.buf = this.buf.slice(nl + 1)
        if (line.length > 0) {
          const strict = parseStrictJson(line)
          const parsed: unknown = strict.ok ? strict.value : null
          if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const rawId: unknown = Object.getOwnPropertyDescriptor(parsed, 'id')?.value
            const numericId = typeof rawId === 'number'
              ? rawId
              : (typeof rawId === 'string' && /^[1-9]\d*$/.test(rawId) ? Number(rawId) : null)
            if (numericId !== null) {
              const entry = this.pending.get(numericId)
              if (entry !== undefined) {
                this.pending.delete(numericId)
                const rawErr: unknown = Object.getOwnPropertyDescriptor(parsed, 'error')?.value
                if (rawErr !== undefined) {
                  const errCode: unknown = typeof rawErr === 'object' && rawErr !== null
                    ? Object.getOwnPropertyDescriptor(rawErr, 'code')?.value
                    : undefined
                  const errMsg: unknown = typeof rawErr === 'object' && rawErr !== null
                    ? Object.getOwnPropertyDescriptor(rawErr, 'message')?.value
                    : undefined
                  entry.reject(new Error(`MCP error ${String(errCode)}: ${typeof errMsg === 'string' ? errMsg : 'unknown'}`))
                } else {
                  entry.resolve(Object.getOwnPropertyDescriptor(parsed, 'result')?.value)
                }
              }
            }
          }
        }
        nl = this.buf.indexOf('\n')
      }
    })
  }

  rpc(method: string, params?: Record<string, unknown>, timeoutMs = 30_000): Promise<unknown> {
    if (this.closedError !== null) return Promise.reject(this.closedError)
    const id = ++this.seq
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rej(new Error(`MCP stdio ${method} timed out\nstderr:\n${this.stderrLines.join('')}`))
      }, timeoutMs)
      timer.unref()
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); res(v) },
        reject: (e) => { clearTimeout(timer); rej(e) },
      })
      try {
        this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`)
      } catch (err) {
        this.pending.delete(id)
        clearTimeout(timer)
        rej(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (this.closedError !== null || this.child.stdin.destroyed) return
    try {
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })}\n`)
    } catch {
      /* @silent-catch: BUG-1130 notify 为单向通知，断管写入安全早退不抛 ERR_STREAM_DESTROYED */
    }
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res: unknown = await this.rpc('tools/call', { name, arguments: args })
    const resObj = typeof res === 'object' && res !== null && !Array.isArray(res) ? res : null
    if (resObj !== null && Object.getOwnPropertyDescriptor(resObj, 'isError')?.value === true) {
      throw new Error(`Tool ${name} returned error: ${JSON.stringify(res)}`)
    }
    const contentField: unknown = resObj !== null ? Object.getOwnPropertyDescriptor(resObj, 'content')?.value : undefined
    const firstItem: unknown = Array.isArray(contentField) ? contentField[0] : undefined
    const rawText: unknown = typeof firstItem === 'object' && firstItem !== null
      ? Object.getOwnPropertyDescriptor(firstItem, 'text')?.value
      : undefined
    const strict = parseStrictJson(typeof rawText === 'string' ? rawText : '{}')
    if (!strict.ok) throw new Error(`Tool ${name} returned invalid JSON: ${strict.detail}`)
    if (strict.value === null || typeof strict.value !== 'object' || Array.isArray(strict.value)) {
      throw new Error(`Tool ${name} returned non-object JSON payload`)
    }
    return strict.value as Record<string, unknown>
  }

  async closeEof(timeoutMs = 15_000): Promise<void> {
    const pid = this.child.pid
    this.child.stdin.end()
    if (pid === undefined) return
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (!isProcessAlive(pid)) return
      await new Promise(r => setTimeout(r, 50))
    }
    throw new Error(`MCP server PID=${pid} did not exit after stdin EOF within ${timeoutMs}ms`)
  }
}
