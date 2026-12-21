#!/usr/bin/env node
/**
 * sim-consumer.ts — 自动化 MCP 消费者模拟器（零人工驱动 stdio/HTTP 全流程）。
 *
 * 默认以 `--fake-runner --fake-clarification` 拉起真实 `dsh-deep-research-mcp serve --stdio` 子进程，
 * 依次完成 MCP `initialize` → `tools/list` → `research_inquire` → `research_status`（捕获 L2 挂起问题）
 * → `research_answer`（`reply_question`）→ `research_report` 端到端闭环验证，并确认退出后零残留子进程。
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isProcessAlive } from '../src/sdk-client.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '..')
const ENTRY_JS = join(MCP_ROOT, 'lib', 'index.js')

interface RpcResponse {
  id?: number
  result?: unknown
  error?: { code?: number; message?: string }
}

async function runStdioSimulation(): Promise<void> {
  const jobsRoot = mkdtempSync(join(tmpdir(), 'dsh-mcp-sim-'))
  const child = spawn(
    process.execPath,
    [ENTRY_JS, 'serve', '--stdio', '--fake-runner', '--fake-clarification', '--jobs-root', jobsRoot],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  )
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')

  const stderrLines: string[] = []
  child.stderr.on('data', (chunk: string) => stderrLines.push(chunk))

  let buf = ''
  let seq = 0
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  child.stdout.on('data', (chunk: string) => {
    buf += chunk
    let nl = buf.indexOf('\n')
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line.length > 0) {
        const msg = JSON.parse(line) as RpcResponse
        if (msg.id !== undefined) {
          const p = pending.get(msg.id)
          if (p !== undefined) {
            pending.delete(msg.id)
            if (msg.error !== undefined) p.reject(new Error(`MCP error ${String(msg.error.code)}: ${msg.error.message}`))
            else p.resolve(msg.result)
          }
        }
      }
      nl = buf.indexOf('\n')
    }
  })

  const rpc = (method: string, params?: Record<string, unknown>): Promise<unknown> => {
    const id = ++seq
    return new Promise((res, rej) => {
      pending.set(id, { resolve: res, reject: rej })
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) })}\n`)
    })
  }
  const notify = (method: string, params?: Record<string, unknown>): void => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) })}\n`)
  }
  const callTool = async (name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const res = await rpc('tools/call', { name, arguments: args }) as {
      isError?: boolean
      content?: Array<{ type: string; text?: string }>
    }
    assert.notEqual(res.isError, true, `Tool ${name} returned error: ${JSON.stringify(res)}`)
    const text = res.content?.[0]?.text ?? '{}'
    return JSON.parse(text) as Record<string, unknown>
  }

  try {
    const init = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'sim-consumer', version: '1.0.0' },
    }) as { serverInfo?: { name?: string }; instructions?: string }
    assert.equal(init.serverInfo?.name, 'dsh-deep-research-mcp')
    assert.equal(init.instructions ?? '', '', 'serverInfo.instructions must be 0 bytes')
    notify('notifications/initialized')

    const listed = await rpc('tools/list') as { tools: Array<{ name: string }> }
    const names = listed.tools.map(t => t.name).sort()
    assert.deepEqual(names, ['research_answer', 'research_inquire', 'research_report', 'research_status'])

    const inquired = await callTool('research_inquire', {
      topic: '新能源汽车固态电池量产进展对比',
      idempotencyKey: 'sim-key-1',
    })
    const jobId = String(inquired.jobId)
    assert.ok(jobId.startsWith('drj_'))

    // 轮询直到 L2 澄清挂起
    let status: Record<string, unknown> = {}
    for (let i = 0; i < 40; i += 1) {
      status = await callTool('research_status', { jobId })
      if (status.status === 'suspended_waiting_caller') break
      await new Promise(r => setTimeout(r, 25))
    }
    assert.equal(status.status, 'suspended_waiting_caller')
    const pendingQ = status.pendingQuestion as { questionId: string }
    assert.ok(typeof pendingQ?.questionId === 'string')

    await callTool('research_answer', {
      jobId,
      action: 'reply_question',
      questionId: pendingQ.questionId,
      selected: ['国内市场'],
    })

    for (let i = 0; i < 40; i += 1) {
      status = await callTool('research_status', { jobId })
      if (status.status === 'delivered') break
      await new Promise(r => setTimeout(r, 25))
    }
    assert.equal(status.status, 'delivered')

    const report = await callTool('research_report', { jobId }) as { status: string; report: { content: string } }
    assert.equal(report.status, 'delivered')
    assert.ok(report.report.content.includes('新能源汽车固态电池量产进展对比'))

    const pid = child.pid
    child.stdin.end()
    await new Promise<void>(res => child.once('exit', () => res()))
    if (pid !== undefined) assert.equal(isProcessAlive(pid), false)

    console.log(`mcp:sim PASS (jobId=${jobId}, tools=${names.join(',')}, stderrLines=${stderrLines.length})`)
  } finally {
    if (!child.killed) child.kill('SIGTERM')
    rmSync(jobsRoot, { recursive: true, force: true })
  }
}

runStdioSimulation().catch((error: unknown) => {
  console.error('mcp:sim FAIL:', error)
  process.exit(1)
})
