/**
 * stdio-client.ts — 轻量 NDJSON MCP stdio 测试/消费者客户端（供 `sim-consumer`、T2 冒烟与 T4 探针共用，零克隆）。
 */
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { isProcessAlive } from './sdk-client.ts'

/** 轻量 MCP stdio JSON-RPC 客户端。 */
export class StdioMcpClient {
  readonly child: ChildProcessWithoutNullStreams
  readonly stderrLines: string[] = []
  private buf = ''
  private seq = 0
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => this.stderrLines.push(chunk))
    child.stdout.on('data', (chunk: string) => {
      this.buf += chunk
      let nl = this.buf.indexOf('\n')
      while (nl >= 0) {
        const line = this.buf.slice(0, nl).trim()
        this.buf = this.buf.slice(nl + 1)
        if (line.length > 0) {
          const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: { code?: number; message?: string } }
          if (msg.id !== undefined) {
            const entry = this.pending.get(msg.id)
            if (entry !== undefined) {
              this.pending.delete(msg.id)
              if (msg.error !== undefined) {
                entry.reject(new Error(`MCP error ${String(msg.error.code)}: ${msg.error.message ?? 'unknown'}`))
              } else {
                entry.resolve(msg.result)
              }
            }
          }
        }
        nl = this.buf.indexOf('\n')
      }
    })
  }

  rpc(method: string, params?: Record<string, unknown>, timeoutMs = 30_000): Promise<unknown> {
    const id = ++this.seq
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rej(new Error(`MCP stdio ${method} timed out\nstderr:\n${this.stderrLines.join('')}`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); res(v) },
        reject: (e) => { clearTimeout(timer); rej(e) },
      })
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`)
    })
  }

  notify(method: string, params?: Record<string, unknown>): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })}\n`)
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await this.rpc('tools/call', { name, arguments: args }) as {
      isError?: boolean
      content?: Array<{ type: string; text?: string }>
    }
    if (res.isError === true) {
      throw new Error(`Tool ${name} returned error: ${JSON.stringify(res)}`)
    }
    return JSON.parse(res.content?.[0]?.text ?? '{}') as Record<string, unknown>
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
