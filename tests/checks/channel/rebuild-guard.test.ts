// 自愈重建的在飞守卫（run-driver up 的 host 漂移自愈面）——keyless 纯 fs。
//
// 为什么要有这条：host 侧漂移必须停通道重建镜像（host 代码在 boot 时装载并缓存），而停通道
// 会截断在写会话的日志尾部（BUG-007）。自愈要能"不问人"地做，就得先机械证明没有正在写的
// 回合；判据本身必须可单测，不能只活在 run-driver 的子进程里。
//
// 语义分层（与 vendor/dsh 对齐）：重启后挂起的 ask 不终局化（BUG-009），所以**停着的开回合**
// 不是阻碍；阻碍只有"仍在写"的回合——按日志 mtime 近 + turn/start 未配 turn/end 判。
//
// 负例留证 2026-11-30：把「停着的开回合（HITL 挂着）」用例的 ageMs 由 3 * 3600_000 改成 5_000
// （= 伪造成正在写）→ 第 2 例必须红（实测 not ok，其余 6 例仍绿）；还原 → 7/7 绿。
// 实现前本文件首跑红（checks/lib/channel/rebuild-guard.ts 缺席），实现后转绿。
// 守卫对象 = BUG-009（重启不终局化挂起的 ask），故"开回合但长时间静默"不算在飞。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inFlightBlockersOf, rebuildDecision } from '../../../checks/lib/channel/rebuild-guard.ts'

const GROUP = '--Users-example-ai_dsh_deep_research-research-workspace--'

interface MockSessionSpec {
  events: object[]
  ageMs: number
  raw?: string
}

/**
 * @param {Record<string, { events: object[], ageMs: number, raw?: string }>} sessions
 *   sessionId → 日志形状与 mtime 年龄。
 */
function fixture(sessions: Record<string, MockSessionSpec>) {
  const root = mkdtempSync(join(tmpdir(), 'rebuild-guard-'))
  const group = join(root, GROUP)
  mkdirSync(group, { recursive: true })
  const now = Date.now()
  for (const [id, spec] of Object.entries(sessions)) {
    const dir = join(group, id)
    mkdirSync(dir, { recursive: true })
    const log = join(dir, 'session.v4.jsonl')
    const text = spec.raw ?? spec.events.map(event => JSON.stringify(event)).join('\n') + '\n'
    writeFileSync(log, text)
    const at = (now - spec.ageMs) / 1000
    utimesSync(log, at, at)
  }
  return { root, now }
}

test('在写回合（mtime 近 + turn/start 未配 end）→ 挡', () => {
  const { root, now } = fixture({ s1: { events: [{ type: 'turn/start' }], ageMs: 5_000 } })
  try {
    const blockers = inFlightBlockersOf({ sessionsRoot: root, now })
    assert.equal(blockers.length, 1)
    const blocker = blockers[0]
    assert.ok(blocker !== undefined)
    assert.equal(blocker.sessionId, 's1')
    assert.equal(blocker.reason, 'active-turn')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('停着的开回合（HITL 挂着，mtime 老）→ 不挡（重启不终局化挂起 ask，BUG-009）', () => {
  const { root, now } = fixture({ s2: { events: [{ type: 'turn/start' }, { type: 'tool/call' }], ageMs: 3 * 3600_000 } })
  try {
    assert.deepEqual(inFlightBlockersOf({ sessionsRoot: root, now }), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('已收口回合（turn/end 在场）→ 永不挡，无论多新', () => {
  const { root, now } = fixture({ s3: { events: [{ type: 'turn/start' }, { type: 'turn/end' }], ageMs: 1_000 } })
  try {
    assert.deepEqual(inFlightBlockersOf({ sessionsRoot: root, now }), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('刚写过但读不出的日志 → 保守挡（不把读失败折成"没有回合"）', () => {
  const { root, now } = fixture({ s4: { events: [], ageMs: 2_000, raw: '{"type":"turn/start"}\n{not json\n' } })
  try {
    const blockers = inFlightBlockersOf({ sessionsRoot: root, now })
    assert.equal(blockers.length, 1)
    const blocker = blockers[0]
    assert.ok(blocker !== undefined)
    assert.equal(blocker.reason, 'unreadable')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('读不出但已经很久没写 → 不挡（旧坏尾巴不是在飞证据）', () => {
  const { root, now } = fixture({ s5: { events: [], ageMs: 3 * 3600_000, raw: '{not json\n' } })
  try {
    assert.deepEqual(inFlightBlockersOf({ sessionsRoot: root, now }), [])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('sessions 根缺席 → 空清单（未开过会话的 home 是合法形态）', () => {
  assert.deepEqual(inFlightBlockersOf({ sessionsRoot: '/nonexistent/rebuild-guard-fixture', now: Date.now() }), [])
})

test('判决：无阻碍放行 / 有阻碍拒绝 / --rebuild 显式放行且仍点名', () => {
  assert.deepEqual(rebuildDecision([]), { allowed: true, reason: 'idle' })
  const blocked = rebuildDecision([{ sessionId: 's1', group: GROUP, mtimeMs: 1, reason: 'active-turn' }])
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.reason, 'in-flight')
  const forced = rebuildDecision([{ sessionId: 's1', group: GROUP, mtimeMs: 1, reason: 'active-turn' }], { force: true })
  assert.equal(forced.allowed, true)
  assert.equal(forced.reason, 'forced')
})

// 负例留证 2026-12-25：BUG-1231 — 不可读 sessions 组必须作为 blocker 拦截重建，不得当成空列表放行。
test('BUG-1231: an unreadable sessions group is a blocker, not an empty blocker list', async () => {
  if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) return
  const { chmodSync } = await import('node:fs')
  const root = mkdtempSync(join(tmpdir(), 'r8w3-guard-'))
  const group = join(root, 'group'); const session = join(group, 'session-abc')
  mkdirSync(session, { recursive: true })
  writeFileSync(join(session, 'session.v4.jsonl'), '{"type":"turn/start"}\n')
  try {
    assert.equal(inFlightBlockersOf({ sessionsRoot: root, now: Date.now() }).length, 1)
    chmodSync(group, 0o000)
    const blocked = inFlightBlockersOf({ sessionsRoot: root, now: Date.now() })
    assert.ok(blocked.length > 0)
    assert.equal(blocked.some(b => b.reason === 'unreadable'), true)
  } finally {
    try { chmodSync(group, 0o755) } catch { /* ignore */ }
    rmSync(root, { recursive: true, force: true })
  }
})
