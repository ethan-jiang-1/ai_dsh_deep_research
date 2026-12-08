// 负例留证 2026-12-01：BUG-505 —— 对活等待（`timeout: -1`）的 HITL 卡注入自由文本时，
// run-kickoff 只执行了记账动作：会话日志没有任何新事件（文本只会 splice 进 next-turn，永不被
// 消费），question.md §Decisions 却多了一条「用户拍板」行——给未拍板的 run 伪造交付记录。
// 红配方：去掉活等待拒绝（或把 `## Decisions` 写盘移回送达对账之前）→ 本文件对应例红。
//
// 边界：本 spec 走 `checks/lib/channel/resume-kickoff.mjs`（CLI 的决策与写盘时序正本）——
// 假 rpc + 真临时会话日志 + 真 bundle 文件，进程内覆盖「拒绝注入」与「先对账后记账」两件事；
// CLI 只做参数搬运，故不在真通道/真浏览器上重复这三层（L4 真模型档证据另记在卡上）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { resumeKickoff } from '../../../checks/lib/channel/resume-kickoff.mjs'

const GROUP = '--workspace-research-workspace--'
const SESSION_ID = 'session-test-505'

interface FixtureOptions {
  ask?: Record<string, unknown> | null
  events?: Record<string, unknown>[]
}

function fixture({ ask = null, events = [] }: FixtureOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), 'resume-kickoff-505-'))
  const home = join(root, 'home')
  const workspace = join(root, 'workspace')
  const sessionDir = join(home, 'sessions', GROUP, SESSION_ID)
  mkdirSync(sessionDir, { recursive: true })
  const bundle = join(workspace, 'drt_test-505')
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(bundle, 'question.md'), '# 研究问题\n\n## Decisions（append-only，最新在上）\n\n- 既有行\n')
  writeFileSync(join(bundle, 'journal.md'), '# journal\n')
  const logPath = join(sessionDir, 'session.v4.jsonl')
  const all = [...events]
  if (ask !== null) all.push(ask)
  writeFileSync(logPath, all.map(e => JSON.stringify(e)).join('\n') + '\n')
  return { root, home, workspace, bundle, logPath, sessionDir }
}

interface AskEventOptions {
  timeout?: number
  wait?: number
  questions?: Record<string, unknown>[]
}

function askEvent({
  timeout,
  wait,
  questions = [{ id: 'hitl2_delivery', header: '交付审阅', question: '定稿还是补研究？', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
}: AskEventOptions = {}): Record<string, unknown> {
  const args: Record<string, unknown> = { questions }
  if (timeout !== undefined) args.timeout = timeout
  if (wait !== undefined) args.wait = wait
  return { type: 'tool/call', seq: 1, time: 1_796_000_000_000, data: { turn: 1, step: 1, name: 'ask_user_question', arguments: JSON.stringify(args) } }
}

function bindingEvent(): Record<string, unknown> {
  return { type: 'tool/call', seq: 2, time: 1_796_000_001_000, data: { turn: 1, step: 2, name: 'write', arguments: JSON.stringify({ path: 'drt_test-505/final.md', content: 'x' }) } }
}

interface FakeRpcOptions {
  onPrompt?: ((payload: unknown) => void) | null
}

function fakeRpc({ onPrompt = null }: FakeRpcOptions = {}) {
  const calls: Array<{ endpoint: string; payload: unknown }> = []
  const rpc = async (endpoint: string, payload: unknown): Promise<Record<string, never>> => {
    calls.push({ endpoint, payload })
    if (endpoint === 'session/prompt' && onPrompt !== null) onPrompt(payload)
    return {}
  }
  return { rpc, calls }
}

function appendDelivered(logPath: string, text: string): void {
  const line = { type: 'user/message', seq: 9, time: Date.now(), data: { content: [{ type: 'text', text }] } }
  writeFileSync(logPath, readFileSync(logPath, 'utf8') + JSON.stringify(line) + '\n')
}

function rowCount(bundle: string): number {
  return readFileSync(join(bundle, 'question.md'), 'utf8').split('run-kickoff 自由文本关闭挂起').length - 1
}

test('BUG-505：活等待（timeout:-1）拒绝注入，exit 2 且 §Decisions 零改动', async () => {
  const fx = fixture({ ask: askEvent({ timeout: -1 }), events: [bindingEvent()] })
  try {
    const before = readFileSync(join(fx.bundle, 'question.md'), 'utf8')
    const { rpc, calls } = fakeRpc()
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt: '补派 critic 重裁 C1/C9', home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 1, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 2, '活等待注入必须以「前置形态不允许」退出（2），不是送达失败（1）')
    assert.equal(calls.length, 0, '活等待形态不得发送 session/prompt——发了也永不被消费')
    assert.equal(readFileSync(join(fx.bundle, 'question.md'), 'utf8'), before, '活等待形态不得写 §Decisions（零改动）')
    assert.ok(result.notices.some(n => n.includes('真浏览器')), '拒绝时必须给可执行处方（真浏览器作答）')
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})

test('BUG-505：历史 wait:-1 形态同样拒绝（两版参数名都算活等待）', async () => {
  const fx = fixture({ ask: askEvent({ wait: -1 }), events: [bindingEvent()] })
  try {
    const { rpc, calls } = fakeRpc()
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt: 'x', home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 1, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 2)
    assert.equal(calls.length, 0)
    assert.equal(rowCount(fx.bundle), 0)
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})

test('BUG-505：timed 形态送达后记账（拍板行落 §Decisions 与 journal）', async () => {
  const fx = fixture({ ask: askEvent({ timeout: 600 }), events: [bindingEvent()] })
  try {
    const prompt = '按计划开跑'
    const { rpc, calls } = fakeRpc({ onPrompt: () =>{  appendDelivered(fx.logPath, prompt) } })
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt, home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 2, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 0)
    assert.equal(calls.length, 1)
    assert.equal(result.landed, true)
    assert.equal(rowCount(fx.bundle), 1, '送达成立后必须落一条拍板行')
    assert.match(readFileSync(join(fx.bundle, 'journal.md'), 'utf8'), /自由文本关闭/)
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})

test('BUG-505：送达未对账时 exit 1 且 §Decisions 零改动（记账不得先于事实）', async () => {
  const fx = fixture({ ask: askEvent({ timeout: 600 }), events: [bindingEvent()] })
  try {
    const { rpc, calls } = fakeRpc()
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt: 'x', home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 1, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 1)
    assert.equal(calls.length, 1)
    assert.equal(result.landed, false)
    assert.equal(rowCount(fx.bundle), 0, '未送达不得留下「已拍板」假账')
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})

test('BUG-505 负控：无挂起问询的会话注入送达 → exit 0，不写任何拍板行', async () => {
  const fx = fixture({ events: [bindingEvent()] })
  try {
    const prompt = '继续'
    const { rpc } = fakeRpc({ onPrompt: () =>{  appendDelivered(fx.logPath, prompt) } })
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt, home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 2, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 0)
    assert.equal(rowCount(fx.bundle), 0)
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})

test('EXP-012 resumeKickoff：会话日志存在但损坏不可读时拒绝注入（exit 2），不盲注也不落账', async () => {
  const fx = fixture({ events: [] })
  try {
    writeFileSync(fx.logPath, '{"type":"session"\n{broken-json')
    const { rpc, calls } = fakeRpc()
    const result = await resumeKickoff({
      sessionId: SESSION_ID, prompt: '继续', home: fx.home, workspaceRoot: fx.workspace, rpc,
      attempts: 1, intervalMs: 0, sleep: async () => {},
    })
    assert.equal(result.code, 2, '损坏日志必须以不可预检拒注（exit 2）')
    assert.equal(result.refused, true)
    assert.equal(calls.length, 0, '日志不可读时不得盲注 session/prompt（可能处于 timeout:-1 活等待）')
    assert.equal(rowCount(fx.bundle), 0)
  } finally {
    rmSync(fx.root, { recursive: true, force: true })
  }
})
