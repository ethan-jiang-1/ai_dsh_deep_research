// replay-project 回归 — fixture 投影：入库 fixture 必须是归一化**不动点**（project(x) === x）。
// 规则正本 = vendor `@deepseek-ai/dsh-session-snapshot`（vendor/dsh/snapshots/AGENTS.md：
// 反证留证 2026-11-30（本文件首次落地实跑）：
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  POSITION_TOKENS, fixedPointViolations, projectLog, projectText, projectTimeContext, positionRoots, recordedGuiPort,
} from '../../../checks/lib/shared/replay-project.ts'
import { loadReplayScene } from '../../../checks/lib/harness/replay-scene.ts'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const SCENE = join(ROOT, 'snapshots', 'replay', 'research-face')
const ROOTS = positionRoots({ cwd: join(ROOT, 'research-workspace'), dshHome: join(ROOT, 'runtime', 'harness-home'), repoRoot: ROOT, guiPort: 3105 })
const UUID = '3f2a9c1e-7b4d-4e8a-9c01-aaaaaaaaaaaa'
const header = (over = {}) => ({ type: 'session', version: 4, id: `session-${UUID}`, createdAt: 1795945602524, cwd: join(ROOT, 'research-workspace'), isSeeded: false, delegationDepth: 0, agentPreset: 'lead', ...over })
const userMessage = (kind: string, text: string, over: Record<string, unknown> = {}) => ({ type: 'user/message', seq: 7, time: 1795945602537, data: { content: [{ type: 'text', text }], source: { kind }, role: 'user', id: UUID, ...over } })
const jsonl = (events: ReadonlyArray<Record<string, unknown>>): string => `${events.map(e => JSON.stringify(e)).join('\n')}\n`
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function asRecord(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value), 'expected JSON object')
  return value
}
function lines(text: string): Array<Record<string, unknown>> {
  return text.split('\n').filter(Boolean).map((l) => {
    const parsed: unknown = JSON.parse(l)
    return asRecord(parsed)
  })
}
function atLine(rows: ReadonlyArray<Record<string, unknown>>, index: number): Record<string, unknown> {
  const row = rows[index]
  assert.ok(row !== undefined, `missing line at index ${index}`)
  return row
}
interface ReplaySceneCase {
  readonly id: string
  readonly fixture: string
}
function readReplayScene(): { readonly cases: readonly ReplaySceneCase[] } {
  const raw: unknown = loadReplayScene(SCENE, presetRoles(ROOT))
  assert.ok(isRecord(raw) && Array.isArray(raw.cases), 'expected scene with cases array')
  const cases = raw.cases.map((item: unknown): ReplaySceneCase => {
    assert.ok(isRecord(item) && typeof item.id === 'string' && typeof item.fixture === 'string', 'invalid scene case')
    return { id: item.id, fixture: item.fixture }
  })
  return { cases }
}
test('projectLog 剥正文 seq/time 包络但不动 header 的 version/createdAt（createdAt 归零是显式规则，不是包络剥离）', () => {
  const out = projectLog(jsonl([header(), userMessage('runtime-context', 'x')]), ROOTS)
  const parsed = lines(out.log)
  const h = atLine(parsed, 0)
  const body = atLine(parsed, 1)
  assert.equal(h.version, 4)
  assert.equal(h.createdAt, 0)
  assert.equal('seq' in body, false)
  assert.equal('time' in body, false)
  assert.equal(body.type, 'user/message')
  const nested = projectLog(jsonl([header(), { type: 'x', seq: 1, time: 2, data: { seq: 9, time: 9 } }]), ROOTS)
  assert.deepEqual(asRecord(atLine(lines(nested.log), 1).data), { seq: 9, time: 9 })
})
test('projectLog 把 header 身份换成 vendor 同形令牌：id → {{session:1}}、cwd → {{cwd}}', () => {
  const out = lines(projectLog(jsonl([header()]), ROOTS).log)
  const first = atLine(out, 0)
  assert.equal(first.id, '{{session:1}}')
  assert.equal(first.cwd, POSITION_TOKENS.cwd)
  assert.equal(first.agentPreset, 'lead')
  assert.equal(first.isSeeded, false)
})
test('projectLog 把 uuid 身份按首见序换成带类型令牌，同值同令牌（保关系）', () => {
  const other = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff'
  const out = lines(projectLog(jsonl([
    header(),
    userMessage('user', 'hi'),
    { type: 'user/message', seq: 8, time: 3, data: { content: [], source: { kind: 'user' }, role: 'user', id: other } },
    { type: 'tool/call', seq: 9, time: 4, data: { callId: 'call_00_NOT_A_UUID', arguments: `{"ref":"${UUID}"}` } },
  ]), ROOTS).log)
  assert.equal(asRecord(atLine(out, 1).data).id, '{{message:1}}')
  assert.equal(asRecord(atLine(out, 2).data).id, '{{message:2}}')
  assert.equal(asRecord(atLine(out, 3).data).callId, 'call_00_NOT_A_UUID')
  assert.equal(asRecord(atLine(out, 3).data).arguments, '{"ref":"{{message:1}}"}')
})
test('projectText 只做**精确根替换**（长根优先），句式一改不断、非位置文本一字不动', () => {
  const text = [
    `Current working directory: "${join(ROOT, 'research-workspace')}".`,
    `checkout: "${ROOT}/vendor/dsh/".`,
    `pack: ${join(ROOT, 'runtime', 'harness-home')}/profiles/deep-research/node_modules/dsh-deep-research-pack/content/x.md`,
    'URL: "http://127.0.0.1:3105".',
    'Unrelated /Users/someone/else/path and a date 2026-11-29 stay verbatim.',
  ].join('\n')
  const out = projectText(text, ROOTS)
  assert.equal(out, [
    `Current working directory: "${POSITION_TOKENS.cwd}".`,
    `checkout: "${POSITION_TOKENS.repoRoot}/vendor/dsh/".`,
    `pack: ${POSITION_TOKENS.dshHome}/profiles/deep-research/node_modules/dsh-deep-research-pack/content/x.md`,
    `URL: "http://127.0.0.1:${POSITION_TOKENS.guiPort}".`,
    'Unrelated /Users/someone/else/path and a date 2026-11-29 stay verbatim.',
  ].join('\n'))
  assert.equal(projectText(out, ROOTS), out)
})
test('projectTimeContext 只替换墙钟/时长（0.3.0 system-reminder 形态），静态文案保留且幂等', () => {
  const old = projectTimeContext('Time sampled while preparing turn 2, step 3: 2026-11-29T17:46:42+08:00[Asia/Shanghai]\nBrowser time zone for this request: Asia/Shanghai.\nElapsed: 1s.')
  assert.equal(old, 'Time sampled while preparing turn 2, step 3: {{time}}\nBrowser time zone for this request: Asia/Shanghai.\nElapsed: 1s.')
  const current = projectTimeContext('<system-reminder>\nTime sampled while preparing turn 1, step 1: 2026-12-16T00:02:12+08:00[Asia/Shanghai]\nBrowser time zone for this request: unavailable. Ask the user to clarify.\nElapsed since the preceding model-visible message: unavailable.\n</system-reminder>')
  assert.equal(current, '<system-reminder>\nTime sampled while preparing turn 1, step 1: {{time}}\nBrowser time zone for this request: unavailable. Ask the user to clarify.\nElapsed since the preceding model-visible message: {{elapsed}}.\n</system-reminder>')
  assert.equal(projectTimeContext(current), current)
  assert.equal(projectTimeContext('plain'), 'plain')
  assert.equal(projectTimeContext('time-context:turn=2;step=3'), 'time-context:turn=2;step=3', '旧结构令牌已是投影态')
})
test('projectLog 幂等：再投影逐字节不变（vendor「normalization fixed point」定义）', () => {
  const once = projectLog(jsonl([header(), userMessage('runtime-context', `cwd ${join(ROOT, 'research-workspace')} port 127.0.0.1:3105`), userMessage('time-context', 'Time sampled while preparing turn 1, step 1: 2026-01-01T00:00:00Z')]), ROOTS).log
  const twice = projectLog(once, ROOTS).log
  assert.equal(twice, once)
})
test('入库 fixture 全部是投影不动点（固定点守卫；迁移前必红）', () => {
  const scene = readReplayScene()
  for (const item of scene.cases) {
    const text = readFileSync(item.fixture, 'utf8')
    const violations = fixedPointViolations(text, ROOTS)
    assert.deepEqual(violations, [], `${item.id}: ${violations.join(' | ')}`)
  }
})
test('GUI 端口槽：runtime-context「Web GUI URL」句是唯一位置端口槽；字面端口 = 不是不动点；工具结果里的端口不算', () => {
  const rc = (port: number) => userMessage('runtime-context', `Current DeepSeek Harness Web GUI URL: "http://127.0.0.1:${port}".`)
  const wrong = projectLog(jsonl([header(), rc(3106)]), ROOTS).log
  assert.ok(fixedPointViolations(wrong, ROOTS).some(m => /GUI 端口未令牌化（3106）/.test(m)))
  assert.equal(recordedGuiPort(jsonl([header(), rc(3106)])), 3106)
  const right = projectLog(jsonl([header(), rc(3106)]), positionRoots({ cwd: join(ROOT, 'research-workspace'), dshHome: join(ROOT, 'runtime', 'harness-home'), repoRoot: ROOT, guiPort: 3106 })).log
  assert.deepEqual(fixedPointViolations(right, ROOTS), [])
  assert.equal(recordedGuiPort(right), null, '已是令牌 → 无可读端口')
  const toolResult = projectLog(jsonl([header(), rc(3105), { type: 'tool/result', seq: 1, time: 1, data: { message: { role: 'tool', content: [{ type: 'text', text: 'Web UI at http://127.0.0.1:3080 by default' }] } } }]), ROOTS).log
  assert.ok(toolResult.includes('127.0.0.1:3080'))
  assert.deepEqual(fixedPointViolations(toolResult, ROOTS), [])
})
test('fixedPointViolations 点名三类违规：残留包络 / 残留 uuid / 残留位置根', () => {
  const raw = jsonl([header(), userMessage('runtime-context', `cwd ${join(ROOT, 'research-workspace')}`)])
  const v = fixedPointViolations(raw, ROOTS)
  assert.ok(v.some(m => /seq|time/.test(m)), v.join('\n'))
  assert.ok(v.some(m => /uuid/i.test(m)), v.join('\n'))
  assert.ok(v.some(m => /位置根/.test(m)), v.join('\n'))
  assert.deepEqual(fixedPointViolations(projectLog(raw, ROOTS).log, ROOTS), [])
  const signed = projectLog(jsonl([header(), userMessage('user', 'x'), { type: 'assistant/message', seq: 9, time: 9, data: { message: { role: 'assistant', content: [], source: { kind: 'model', replayState: { blocks: [{ type: 'reasoning', signature: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }] } }, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } } }]), ROOTS).log
  assert.deepEqual(fixedPointViolations(signed, ROOTS), [])
  assert.ok(signed.includes('"signature":"dddddddd-dddd-4ddd-8ddd-dddddddddddd"'), 'signature 原样保留')
  const sameValue = projectLog(jsonl([header(), userMessage('user', 'x'), { type: 'assistant/message', seq: 9, time: 9, data: { message: { role: 'assistant', content: [], source: { kind: 'model', replayState: { blocks: [{ type: 'reasoning', signature: UUID }] } }, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } } }]), ROOTS).log
  assert.ok(sameValue.includes('"signature":"{{message:1}}"'))
})
test('场景目录里没有孤儿：每个 case 目录下的 session*.jsonl 都被 snapshot.json 登记', () => {
  const scene = readReplayScene()
  const declared = new Set(scene.cases.map(item => item.fixture))
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
    .flatMap((ent): string[] => (ent.isDirectory() ? walk(join(dir, ent.name)) : [join(dir, ent.name)]))
  const orphans = walk(SCENE).filter((p: string) => /session(\.\d+)?(\.v\d+)?\.jsonl$/.test(p) && !declared.has(p))
  assert.deepEqual(orphans, [])
})
