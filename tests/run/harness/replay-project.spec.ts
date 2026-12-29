// replay-project 回归 — fixture 投影：入库 fixture 必须是归一化**不动点**（project(x) === x）。
// 规则正本 = vendor `@deepseek-ai/dsh-session-snapshot`（vendor/dsh/snapshots/AGENTS.md：
// "Committed sessions are normalization fixed points … Fix fixtures, not normalizers"）。
// 为什么要有这层：此前本仓 fixture 保留 seq/time 包络、随机 uuid、录制机绝对路径，比对侧靠 5 条
// **句式正则**（replay-request.normalizeRuntime）擦掉——句式一变正则静默失配 = 假红/假绿，且插一个事件
// 后面所有行重编号。写入侧与比对侧共用同一投影后：fixture 本身就是稳定形态，正则退役。
// 反证留证 2026-11-30（本文件首次落地实跑）：
//   ① 迁移前对 5 份入库 fixture 跑「固定点」用例 → 全红（header 带 uuid / 正文带 seq / cwd 绝对路径）；
//   ② 迁移后 → 绿；再向 lead fixture 任一行塞回 `"seq"` → 红；
//   ③ 投影幂等：project(project(x)) === project(x) 逐字节。
// 边界：本文件只管**形状**（固定点 / 幂等 / 令牌形态 / 残留位置根），不证明侧车内容正确——那一层仍是
// B 层对着真 replay 的实得请求逐字全等（snapshots/README §请求面 pin）。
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
// 迁移时的录制根（本机、本仓）：固定点判据只要求「再投影不变」，根表取何值不影响已投影 fixture——
// 已是令牌的文本里不再含任何真实根。这里给一组真实值是为了让「残留真实根」也能被同一函数抓到。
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
  // 不在 data 里误伤同名字段（vendor envelope-projection：嵌套同名字段保持不变）。
  const nested = projectLog(jsonl([header(), { type: 'x', seq: 1, time: 2, data: { seq: 9, time: 9 } }]), ROOTS)
  assert.deepEqual(asRecord(atLine(lines(nested.log), 1).data), { seq: 9, time: 9 })
})

test('projectLog 把 header 身份换成 vendor 同形令牌：id → {{session:1}}、cwd → {{cwd}}', () => {
  const out = lines(projectLog(jsonl([header()]), ROOTS).log)
  const first = atLine(out, 0)
  assert.equal(first.id, '{{session:1}}')
  assert.equal(first.cwd, POSITION_TOKENS.cwd)
  // 其余 header 字段逐字保留（agentPreset 是本仓 profile 的稳定身份，不是易变值）。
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
  // 非 uuid 形的 callId 不令牌化（vendor 同判：DeepSeek call id 不是 uuid，回放器原样回放，C 层按它锚定）。
  assert.equal(asRecord(atLine(out, 3).data).callId, 'call_00_NOT_A_UUID')
  // 嵌在字符串里的同一 uuid → 同一令牌（首见序 1 已被 user 消息占用；header 的 session id 是另一类型）。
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
  // 幂等：已令牌化文本再投影逐字节不变。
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

// 实录 2026-11-30：method-editor 录于 3106（非默认 3105），首轮迁移按全局端口建根表留下字面端口，
// 固定点守卫（当时只扫根）没抓到，回放 B·runtime-context 才红。守卫因此加「GUI 端口槽」检查，
// 迁移器改为从每份 fixture 的「Web GUI URL」句读录制端口（recordedGuiPort）。
test('GUI 端口槽：runtime-context「Web GUI URL」句是唯一位置端口槽；字面端口 = 不是不动点；工具结果里的端口不算', () => {
  const rc = (port: number) => userMessage('runtime-context', `Current DeepSeek Harness Web GUI URL: "http://127.0.0.1:${port}".`)
  // 根表端口 3105；fixture 录于 3106 → 残留被点名。
  const wrong = projectLog(jsonl([header(), rc(3106)]), ROOTS).log
  assert.ok(fixedPointViolations(wrong, ROOTS).some(m => /GUI 端口未令牌化（3106）/.test(m)))
  assert.equal(recordedGuiPort(jsonl([header(), rc(3106)])), 3106)
  // 正确根表 → 不动点。
  const right = projectLog(jsonl([header(), rc(3106)]), positionRoots({ cwd: join(ROOT, 'research-workspace'), dshHome: join(ROOT, 'runtime', 'harness-home'), repoRoot: ROOT, guiPort: 3106 })).log
  assert.deepEqual(fixedPointViolations(right, ROOTS), [])
  assert.equal(recordedGuiPort(right), null, '已是令牌 → 无可读端口')
  // 工具结果里抓回的页面正文含字面端口（scout 实录 3080）——不是位置身份，守卫不咬。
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
  // 已投影 → 空。
  assert.deepEqual(fixedPointViolations(projectLog(raw, ROOTS).log, ROOTS), [])
  // captured-source 字段（DeepSeek reasoning `replayState.blocks[].signature` 是 uuid 形）**不是**身份位置：
  // vendor 明确保留（"Never redact arbitrary user or tool text merely because it resembles an identifier"），
  // 回放时随 chunk 原样重放、fixture↔live 不变；守卫不得把它当残留。
  const signed = projectLog(jsonl([header(), userMessage('user', 'x'), { type: 'assistant/message', seq: 9, time: 9, data: { message: { role: 'assistant', content: [], source: { kind: 'model', replayState: { blocks: [{ type: 'reasoning', signature: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }] } }, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' } } }]), ROOTS).log
  assert.deepEqual(fixedPointViolations(signed, ROOTS), [])
  assert.ok(signed.includes('"signature":"dddddddd-dddd-4ddd-8ddd-dddddddddddd"'), 'signature 原样保留')
  // 但若 signature 恰与某个已声明身份**同值**，按「同值同令牌」一并替换（保关系优先于位置）。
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
