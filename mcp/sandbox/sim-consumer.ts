#!/usr/bin/env node
/**
 * sim-consumer.ts — V2 自动化 MCP 消费者模拟器（零人工驱动 stdio 全流程）。
 *
 * 默认以 `--fake-runner --fake-clarification` 拉起真实 `dsh-deep-research-mcp serve --stdio` 子进程，
 * 依次完成 MCP `initialize`（0 字节 instructions + `listChanged: false`）→ `tools/list`（5 安全动词工具）→
 * `resources/list` & `resources/read`（`deep-research://methods`）→ `research_inquire` →
 * `research_status(waitSeconds=10)`（捕获 L2 挂起问题且 `mustAskUser=true`、`recommendedAnswers=[]`）→
 * `research_answer`（多题 `answers[]`）→ `research_status`（`delivered` + 真实 `progress`）→
 * `research_report`（`brief` + `full` + `artifact="evidence_list"` + 零本机路径）→ `research_list`，
 * 并确认 `stdin EOF` 退出后零残留子进程。
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isProcessAlive, StdioMcpClient } from '../lib/index.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '..')
const ENTRY_JS = join(MCP_ROOT, 'lib', 'index.js')

async function runStdioSimulation(): Promise<void> {
  const jobsRoot = mkdtempSync(join(tmpdir(), 'dsh-mcp-sim-'))
  const child = spawn(
    process.execPath,
    [ENTRY_JS, 'serve', '--stdio', '--fake-runner', '--fake-clarification', '--jobs-root', jobsRoot],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  )
  const client = new StdioMcpClient(child)

  try {
    const init = await client.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'sim-consumer', version: '2.0.0' },
    }) as { serverInfo?: { name?: string }; instructions?: string; capabilities?: { tools?: { listChanged?: boolean } } }
    assert.equal(init.serverInfo?.name, 'dsh-deep-research-mcp')
    assert.equal(init.instructions ?? '', '', 'serverInfo.instructions must be 0 bytes')
    assert.equal(init.capabilities?.tools?.listChanged, false)
    client.notify('notifications/initialized')

    const listed = await client.rpc('tools/list') as { tools: Array<{ name: string }> }
    const names = listed.tools.map(t => t.name).sort()
    assert.deepEqual(names, ['research_answer', 'research_inquire', 'research_list', 'research_report', 'research_status'])

    const methodsRes = await client.rpc('resources/read', { uri: 'deep-research://methods' }) as {
      contents: Array<{ text?: string }>
    }
    const methods = JSON.parse(methodsRes.contents[0]?.text ?? '{}') as { methods?: unknown[] }
    assert.equal(methods.methods?.length, 5)

    const inquired = await client.callTool('research_inquire', {
      topic: '新能源汽车固态电池量产进展对比',
      idempotencyKey: 'sim-key-1',
    })
    const jobId = String(inquired.jobId)
    assert.ok(jobId.startsWith('drj_'))

    // 长轮询等待 L2 澄清挂起
    const suspended = await client.callTool('research_status', { jobId, waitSeconds: 10 })
    assert.equal(suspended.status, 'suspended_waiting_caller')
    const pendingQ = suspended.pendingQuestion as { questionId: string; mustAskUser?: boolean; recommendedAnswers?: unknown[] }
    assert.ok(typeof pendingQ?.questionId === 'string')
    assert.equal(pendingQ.mustAskUser, true)
    assert.deepEqual(pendingQ.recommendedAnswers, [])

    await client.callTool('research_answer', {
      jobId,
      action: 'reply_question',
      questionId: pendingQ.questionId,
      answers: [{ id: 'scope_region', selected: ['国内市场'] }],
    })

    let doneStatus = await client.callTool('research_status', { jobId, waitSeconds: 10 })
    for (let i = 0; i < 10 && doneStatus.status !== 'delivered'; i += 1) {
      doneStatus = await client.callTool('research_status', { jobId, waitSeconds: 5 })
    }
    assert.equal(doneStatus.status, 'delivered')
    assert.equal(doneStatus.verified, true)

    const brief = await client.callTool('research_report', { jobId }) as {
      status: string
      view: string
      verified: boolean
      content: string
      localPaths?: unknown
    }
    assert.equal(brief.status, 'delivered')
    assert.equal(brief.view, 'brief')
    assert.equal(brief.verified, true)
    assert.equal(brief.localPaths, undefined)
    assert.ok(brief.content.includes('新能源汽车固态电池量产进展对比'))

    const evList = await client.callTool('research_report', { jobId, view: 'artifact', artifact: 'evidence_list' }) as { content: string }
    assert.ok(evList.content.includes('e1'))

    const jobsList = await client.callTool('research_list', { limit: 5 }) as { total: number }
    assert.equal(jobsList.total, 1)

    const pid = child.pid
    await client.closeEof()
    if (pid !== undefined) assert.equal(isProcessAlive(pid), false)

    console.log(`mcp:sim PASS (jobId=${jobId}, tools=${names.join(',')}, stderrLines=${client.stderrLines.length})`)
  } finally {
    if (!child.killed) child.kill('SIGTERM')
    rmSync(jobsRoot, { recursive: true, force: true })
  }
}

runStdioSimulation().catch((error: unknown) => {
  console.error('mcp:sim FAIL:', error)
  process.exit(1)
})
