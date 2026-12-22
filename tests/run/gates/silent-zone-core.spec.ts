// silent-zone-core —— BUG-491 静默区播报审计判据核（两点交互纪律的机械面；先红后绿）。
// 判据正本 = 研究手册 §交互纪律 + BUG-491 卡红谓词；断代/豁免/边界口径正本 =
// checks/lib/gates/silent-zone-core.ts 头注。夹具 = tests/fixtures/silent-zone/（真实会话线形
// 最小化，assistant 文本逐字取自 BUG-491 会话 session-71b2cce3）。
//
// 负例留证 2026-12-01：BUG-491 守卫红配方（四条变异各实跑看红一次后还原）：
//   ① 可见文本谓词置空（visibleTextBlocksOf 恒 []）→ 6 例红，含「红例 RED 2 条」——报告例被放行即红；
//   ② 豁免判据放宽（去掉 source.kind==='user' 判定）→ 3 例红（红例/豁免边界/豁免反证）——
//     subagent-settled 唤醒回合冒充真人消息即漏判；
//   ③ 断代比较反转（created < contract → created > contract）→ 6 例红——契约日后会话被断代吞掉；
//   ④ 豁免基准退回全回合任意 user 消息（不锚区内、不排 [guard: 机器注入）→ 2 例红
//     （豁免基准①②——BUG-491 会话实抓的两例假绿形态）；
//   还原 → 17/17 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditSilentZone, silentZoneOfLog, SILENT_ZONE_CONTRACT_DATE } from '../../../checks/lib/gates/silent-zone-core.ts'
import { emptyOnUnreadableLogReader } from '../../../checks/lib/shared/node-gate-session-gates.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const SESSIONS = join(HERE, '..', '..', 'fixtures', 'silent-zone', 'sessions')
const readLog = emptyOnUnreadableLogReader

interface SilentZoneViolation {
  seq: number | null
  turn: unknown
  time: number | null
  chars: number
  excerpt: string
  kind: 'interactive' | 'narration'
}

interface SilentZoneSessionResult {
  sessionId: string
  status: string
  violations: SilentZoneViolation[]
  detail: string
  readable?: boolean
}

interface SilentZoneAuditResult {
  status: 'PASS' | 'RED' | 'MAJOR' | 'N/A' | 'PRE-CONTRACT' | 'UNATTESTED'
  detail: string
  sessions: SilentZoneSessionResult[]
}

const auditZone = auditSilentZone as (
  sessionsRoot: string,
  slug: string,
  opts?: {
    readLog?: typeof readLog
    contract?: string | null
    readLogOf?: (sessionsRoot: string, sessionId: string, scannedLogPath?: string) => string | null
  },
) => SilentZoneAuditResult

const firstOf = <T>(items: readonly T[]): T => {
  const head = items[0]
  assert.ok(head !== undefined)
  return head
}

// —— 构造助手（变异矩阵用；wire shape 同冻结夹具）——
const T = Date.parse('2026-12-02T10:00:00+08:00')
let seq = 0
const ev = (type: string, data: Record<string, unknown>) => ({ type, seq: ++seq, time: T + seq * 1000, data })
const headerOf = (id: string, createdAt: number | undefined) => ({ type: 'session', version: 4, id, createdAt, cwd: '/__WORKSPACE__', delegationDepth: 0, agentPreset: 'lead' })
const writeCall = (slug: string) => ev('tool/call', { name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/question.md`, content: '# Q' }) })
const askOf = (questions: Array<Record<string, unknown>>) => ev('tool/call', { name: 'ask_user_question', arguments: JSON.stringify({ questions }) })
const hitl1 = () => askOf([{ id: 'research_type', header: '研究类型', question: '这次按哪类研究做？', options: [{ label: '多候选对比（Recommended）' }] }])
const planCard = () => askOf([{ id: 'plan_confirm', header: '计划确认', question: '要点', options: [{ label: '按计划开跑(Recommended)' }, { label: '修订计划' }, { label: '放弃' }] }])
const turnStart = (turn: number) => ev('turn/start', { turn })
const assistantText = (turn: number, text: string) => ev('assistant/message', { turn, step: 1, message: { role: 'assistant', content: [{ type: 'text', text }] } })
const userMsg = (kind: string) => ev('user/message', { content: [{ type: 'text', text: 'x' }], source: { kind }, role: 'user', id: 'm1' })

type LogLine = Record<string, unknown> | (() => Record<string, unknown>)

/** 临时会话根 + 单会话写入；返回 sessionsRoot（组目录 g/ 下，findSessionDir 可定位）。 */
function tmpSessions(lines: LogLine[], { createdAt = T, sessionId = 'sess-x' }: { createdAt?: number | undefined; sessionId?: string } = {}) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'silent-zone-spec-'))
  const dir = join(root, 'g', sessionId)
  mkdirSync(dir, { recursive: true })
  seq = 0
  const body = [headerOf(sessionId, createdAt), ...lines.map((l: LogLine) => (typeof l === 'function' ? l() : l))]
  writeFileSync(join(dir, 'session.v4.jsonl'), body.map(l => JSON.stringify(l)).join('\n') + '\n')
  return {
    root,
    dispose: () => {
      if (dirname(root) === realpathSync(tmpdir())) {
        rmSync(root, { recursive: true, force: true })
      }
    },
  }
}

const REAL_B1 = '正在等三路 analyst 的证据卡回仓（T1/T2/T3 并行 + 前提校验）；回来后我直接进综合，不再打断你。'
const REAL_B2 = '三路取证仍在回仓（T1/T2 已有 16 张卡，T3 刚开始）；我继续等齐再综合。'
const REAL_B3 = 'T1 已 13 张卡、T2 18 张、T3 12 张；等最后两路收尾后进入口径对账（W3.1）与综合。'

// ── 冻结语料：卡上报告例（红例 = 真实会话线形）──

test('BUG-491 红例（冻结语料）：计划确认卡后两回合各一条播报（真实文本）→ MAJOR 2 条（叙述类；交付前仍须为零）', () => {
  const r = auditZone(SESSIONS, 'case-red', { readLog })
  assert.equal(r.status, 'MAJOR')
  assert.equal(r.sessions.length, 1)
  const v = firstOf(r.sessions).violations
  assert.equal(v.length, 2, '两条静默区可见文本（逐字取自 BUG-491 真实会话）')
  const [v0, v1] = v
  assert.ok(v0 !== undefined && v1 !== undefined)
  assert.equal(v0.excerpt, REAL_B1.slice(0, 80))
  assert.equal(v1.excerpt, REAL_B2.slice(0, 80))
  assert.equal(v0.kind, 'narration', '状态叙述归 narration（MAJOR；交付前仍须为零）')
  assert.match(r.detail, /静默区可见文本 2 条（interactive 0 \/ narration 2；合同要求 0）/)
})

// 负例留证 2026-12-01：BUG-508 项目裁定——narration 与 interactive 分开判；后者继续阻断（RED），
// 前者记 MAJOR（交付前仍须为零）。红配方：删 INTERACTIVE_RE / 把 interactive 也归 narration → 本例红。
test('BUG-508 拆分：interactive（问句/要许可）→ RED；narration → MAJOR', () => {
  const { root, dispose } = tmpSessions([
    turnStart(1), () => writeCall('case-interactive'), () => hitl1(), () => assistantText(1, '要不要我现在暂停，等你许可？'),
  ])
  try {
    const r = auditZone(root, 'case-interactive', { readLog })
    assert.equal(r.status, 'RED', 'interactive 继续阻断')
    assert.equal(firstOf(firstOf(r.sessions).violations).kind, 'interactive')
    assert.match(r.detail, /interactive 1/)
  } finally { dispose() }
})

test('BUG-491 绿例（冻结语料）：同样回合结构、末条消息仅 reasoning + 工具调用 → PASS（空白 text 块不计）', () => {
  const r = auditZone(SESSIONS, 'case-silent', { readLog })
  assert.equal(r.status, 'PASS')
  assert.equal(firstOf(r.sessions).violations.length, 0)
})

// 负例留证 2026-12-01：BUG-511——真模型按「对话零可见文本」收尾时会发只含 U+200B 的 text 块
// （agent-d run `drt_deepseek-api-model-list` 实测 8 条）；旧谓词 trim() 不剥 Cf 类别字符 →
// 把不可见占位计成「可见播报」假红。红配方：可见谓词去掉 Cf 归一（回到 trim-only）→ 本例红。
test('BUG-511：仅零宽占位（U+200B / 软连字符）的 text 块不计可见文本 → PASS', () => {
  const zw = tmpSessions([turnStart(1), hitl1(), turnStart(2), assistantText(2, '\u200B')])
  try {
    const r = silentZoneOfLog(readFileSync(join(zw.root, 'g', 'sess-x', 'session.v4.jsonl'), 'utf8'))
    assert.equal(r.status, 'JUDGED')
    assert.deepEqual(r.violations, [], 'U+200B-only 不可见，不是播报')
  } finally { zw.dispose() }
  const shy = tmpSessions([turnStart(1), hitl1(), turnStart(2), assistantText(2, '\u00AD\u200B')])
  try {
    const r = silentZoneOfLog(readFileSync(join(shy.root, 'g', 'sess-x', 'session.v4.jsonl'), 'utf8'))
    assert.deepEqual(r.violations, [], '软连字符 + 零宽同样不可见')
  } finally { shy.dispose() }
})

test('BUG-511：零宽 + 真实文本 → 仍计违约（只剥不可见字符，不吞正文）', () => {
  const zw = tmpSessions([turnStart(1), hitl1(), turnStart(2), assistantText(2, '\u200B我继续等三路取证')])
  try {
    const r = silentZoneOfLog(readFileSync(join(zw.root, 'g', 'sess-x', 'session.v4.jsonl'), 'utf8'))
    assert.equal(r.violations.length, 1)
    const v0 = firstOf(r.violations)
    assert.equal(v0.excerpt, '我继续等三路取证', '摘录必须从真实文本起，不带零宽')
    assert.equal(v0.chars, 8)
  } finally { zw.dispose() }
})

test('BUG-511：ZWJ emoji（👨‍👩‍👧）不是零宽占位 → 仍计违约', () => {
  const zw = tmpSessions([turnStart(1), hitl1(), turnStart(2), assistantText(2, '👨‍👩‍👧')])
  try {
    const r = silentZoneOfLog(readFileSync(join(zw.root, 'g', 'sess-x', 'session.v4.jsonl'), 'utf8'))
    assert.equal(r.violations.length, 1, '剥 ZWJ 后 emoji 主体仍可见')
  } finally { zw.dispose() }
})

test('BUG-491 豁免例（冻结语料）：真人消息（source.kind=user）回合内的直接回答不计 → PASS', () => {
  const r = auditZone(SESSIONS, 'case-user', { readLog })
  assert.equal(r.status, 'PASS')
  assert.equal(firstOf(r.sessions).violations.length, 0, '直接回答是手册允许的可见文本（两点之外）')
})

test('BUG-491 豁免边界（变异矩阵）：答完同回合后，下一回合（subagent-settled 唤醒）再播报 → 计违约 MAJOR（叙述类）', () => {
  const { root, dispose } = tmpSessions([
    turnStart(1), () => writeCall('case-m'), () => hitl1(), () => planCard(), () => ev('turn/end', { turn: 1, reason: { kind: 'completed' } }),
    turnStart(2), () => userMsg('user'), () => assistantText(2, '答用户：T1 完成。'), () => ev('turn/end', { turn: 2, reason: { kind: 'completed' } }),
    turnStart(3), () => userMsg('subagent-settled'), () => assistantText(3, REAL_B3), () => ev('turn/end', { turn: 3, reason: { kind: 'completed' } }),
  ])
  try {
    const r = auditZone(root, 'case-m', { readLog })
    assert.equal(r.status, 'MAJOR', '豁免只覆盖真人消息所在回合；后续唤醒回合的播报照判')
    const s0 = firstOf(r.sessions)
    assert.equal(s0.violations.length, 1)
    assert.equal(firstOf(s0.violations).excerpt, REAL_B3.slice(0, 80))
  } finally { dispose() }
})

test('BUG-491 豁免反证（变异矩阵）：subagent-settled / agent-message 唤醒不是真人消息——不豁免', () => {
  for (const kind of ['subagent-settled', 'agent-message', 'runtime-context', 'time-context']) {
    const { root, dispose } = tmpSessions([
      turnStart(1), () => writeCall('case-m'), () => hitl1(), () => planCard(),
      () => userMsg(kind), () => assistantText(1, REAL_B1),
    ])
    try {
      const r = auditZone(root, 'case-m', { readLog })
      assert.equal(r.status, 'MAJOR', `source.kind=${kind} 的消息不构成「用户主动发消息」`)
      assert.equal(firstOf(r.sessions).violations.length, 1)
    } finally { dispose() }
  }
})

test('BUG-491 边界（冻结语料）：HITL1 问答期文本与 HITL2 ask 之后的交付叙述都在区外 → PASS', () => {
  const r = auditZone(SESSIONS, 'case-hitl2', { readLog })
  assert.equal(r.status, 'PASS')
  assert.equal(firstOf(r.sessions).violations.length, 0, '静默区 = 计划确认卡之后、首条 HITL2 ask 之前')
})

test('BUG-491 边界（变异矩阵）：quick_factual 无计划确认卡 → 三问卡即静默区起点，其后播报照判 MAJOR', () => {
  const { root, dispose } = tmpSessions([
    turnStart(1), () => writeCall('case-qf'), () => hitl1(), () => assistantText(1, '已立项并开工：quick_factual 免发计划确认卡，直接进入取证。'),
  ])
  try {
    const r = auditZone(root, 'case-qf', { readLog })
    assert.equal(r.status, 'MAJOR', 'quick_factual 的静默区起点 = HITL1 三问卡（计划卡豁免不免静默）')
  } finally { dispose() }
})

test('BUG-491 断代（冻结语料，真实 createdAt）：契约日前的播报会话 → PRE-CONTRACT 如实报告不计红', () => {
  const r = auditZone(SESSIONS, 'case-pre', { readLog })
  assert.equal(r.status, 'PRE-CONTRACT')
  assert.equal(firstOf(r.sessions).status, 'PRE-CONTRACT')
  assert.match(r.detail, /历史不追改/)
})

test('BUG-491 断代反转（--require 语义）：contract:null 全判 → 同一会话 MAJOR（红证复现通道）', () => {
  const r = auditZone(SESSIONS, 'case-pre', { readLog, contract: null })
  assert.equal(r.status, 'MAJOR')
  assert.equal(firstOf(firstOf(r.sessions).violations).excerpt, REAL_B3.slice(0, 80), '不断代时契约日前会话照判')
})

test('BUG-491 断代收紧（变异矩阵）：createdAt 缺席/非法 = 无断代证据，直接判（可定而不定 = 逃逸口）', () => {
  const { root, dispose } = tmpSessions([
    turnStart(1), () => writeCall('case-nodate'), () => hitl1(), () => planCard(), () => assistantText(1, REAL_B1),
  ], { createdAt: undefined })
  try {
    const r = auditZone(root, 'case-nodate', { readLog })
    assert.equal(r.status, 'MAJOR', '头部 createdAt 缺席不得借断代逃检')
  } finally { dispose() }
})

test('BUG-491 豁免基准①（冻结语料，实抓形态）：kickoff 问题在区外、同回合横跨区起点——不豁免区内播报 → MAJOR', () => {
  const r = auditZone(SESSIONS, 'case-kickoff', { readLog })
  assert.equal(r.status, 'MAJOR', '区外真人消息（由 HITL 卡作答）不构成「直接回答」豁免')
  const s0 = firstOf(r.sessions)
  assert.equal(s0.violations.length, 1)
  assert.equal(firstOf(s0.violations).excerpt, REAL_B1.slice(0, 80))
})

test('BUG-491 豁免基准②（冻结语料，实抓形态）：[guard:*] 机器护栏注入（source.kind 也是 user）不作豁免 → MAJOR', () => {
  const r = auditZone(SESSIONS, 'case-guard', { readLog })
  assert.equal(r.status, 'MAJOR', 'pack src/guards 注册格式是机器消息，不是用户发言')
  const s0 = firstOf(r.sessions)
  assert.equal(s0.violations.length, 1)
  assert.match(firstOf(s0.violations).excerpt, /主体已完成并通过两轮 claim 复核/)
})

test('BUG-491 无对象（冻结语料）：绑定会话零 HITL1/计划卡锚点 → N/A（锚点缺席归 node-gate 门①，不越界双判）', () => {
  const r = auditZone(SESSIONS, 'case-noanchor', { readLog })
  assert.equal(r.status, 'N/A')
  assert.match(r.detail, /门①/)
})

test('BUG-491 空语料：会话根缺席 / 语料在场但无绑定会话 → UNATTESTED（无证据 ≠ 通过）', () => {
  const absent = auditZone(join(tmpdir(), 'silent-zone-absent-root'), 'case-red', { readLog })
  assert.equal(absent.status, 'UNATTESTED')
  assert.match(absent.detail, /会话语料缺席/)
  const noBound = auditZone(SESSIONS, 'case-not-bound-anywhere', { readLog })
  assert.equal(noBound.status, 'UNATTESTED')
  assert.match(noBound.detail, /无绑定本 bundle 的 lead 会话/)
})

test('BUG-491 多会话聚合（变异矩阵）：绑定会话一脏一净 → MAJOR（叙述类）；全断代 → PRE-CONTRACT', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'silent-zone-spec-'))
  try {
    const writeSess = (id: string, createdAt: number, slug: string, withBroadcast: boolean) => {
      const dir = join(root, 'g', id)
      mkdirSync(dir, { recursive: true })
      seq = 0
      const lines = [
        headerOf(id, createdAt), turnStart(1), writeCall(slug), hitl1(), planCard(),
        ...(withBroadcast ? [assistantText(1, REAL_B1)] : [ev('assistant/message', { turn: 1, step: 2, message: { role: 'assistant', content: [{ type: 'reasoning', text: '静默' }] } })]),
      ]
      writeFileSync(join(dir, 'session.v4.jsonl'), lines.map(l => JSON.stringify(l)).join('\n') + '\n')
    }
    writeSess('sess-clean', T, 'case-agg', false)
    writeSess('sess-dirty', T, 'case-agg', true)
    assert.equal(auditZone(root, 'case-agg', { readLog }).status, 'MAJOR', '判据内会话带播报 → 整 run 红')
    writeSess('sess-pre-1', 1796050610185, 'case-aggpre', true)
    assert.equal(auditZone(root, 'case-aggpre', { readLog }).status, 'PRE-CONTRACT', '全部绑定会话在契约日前 → 如实报告')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BUG-491 契约纪元钉住：SILENT_ZONE_CONTRACT_DATE = 判据机械化落地日（断代口径的唯一正本值）', () => {
  assert.equal(SILENT_ZONE_CONTRACT_DATE, '2026-12-01', '存量标定（13/260 会话）与 lead skill 可执行禁令同日落地')
})

test('BUG-491 判据哨兵：日志不可读（零事件）→ 单会话 N/A 语义（聚合在 auditSilentZone 判 UNATTESTED）', () => {
  const r = silentZoneOfLog('')
  assert.equal(r.status, 'N/A')
  assert.match(r.detail, /不可读或零事件/)
})

test('BUG-491 夹具冻结自证：冻结语料的 assistant 文本与 BUG-491 会话逐字一致', () => {
  const red = readFileSync(join(SESSIONS, 'g', 'sess-red-broadcast', 'session.v4.jsonl'), 'utf8')
  assert.ok(red.includes(REAL_B1), '播报原文一逐字')
  assert.ok(red.includes(REAL_B2), '播报原文二逐字')
  const pre = readFileSync(join(SESSIONS, 'g', 'sess-precontract', 'session.v4.jsonl'), 'utf8')
  assert.ok(pre.includes(REAL_B3), '播报原文三逐字')
  assert.ok(pre.includes('"createdAt":1796050610185'), '断代例保留真实 createdAt')
})

test('EXP-015 auditSilentZone：未显式传入 readLog 时仍用默认 .jsonl reader，不得全判 UNATTESTED', () => {
  const root = mkdtempSync(join(tmpdir(), 'sz-default-reader-'))
  try {
    const dir = join(root, 'g', 'sess-clean-default')
    mkdirSync(dir, { recursive: true })
    seq = 0
    const lines = [headerOf('sess-clean-default', T), turnStart(1), writeCall('case-def'), hitl1(), planCard()]
    writeFileSync(join(dir, 'session.v4.jsonl'), lines.map(l => JSON.stringify(l)).join('\n') + '\n')
    const r = auditSilentZone(root, 'case-def')
    assert.equal(r.status, 'PASS', `缺省 readLog 不应退化成不可读 UNATTESTED: ${r.detail}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-07：BUG-681——修复前 `defaultReadLogOf` 仅走两层 `findSessionDir`，
// 本用例对单层 `<sessionsRoot>/<sessionId>` 先红报 `UNATTESTED !== PASS`；红配方：移除 `scannedLogPath` 回落 → 本用例红。
test('BUG-681 auditSilentZone：单层 --sessions/<sessionId> 目录可正常判 PASS/MAJOR，真不可读仍 fail-closed 判 UNATTESTED', () => {
  const root = mkdtempSync(join(tmpdir(), 'sz-single-level-'))
  try {
    const cleanDir = join(root, 'sess-flat-clean')
    mkdirSync(cleanDir, { recursive: true })
    seq = 0
    writeFileSync(
      join(cleanDir, 'session.v4.jsonl'),
      [headerOf('sess-flat-clean', T), turnStart(1), writeCall('flat-ok'), hitl1(), planCard()].map(l => JSON.stringify(l)).join('\n') + '\n',
    )
    const okRes = auditZone(root, 'flat-ok')
    assert.equal(okRes.status, 'PASS', `单层会话目录不应误判 UNATTESTED: ${okRes.detail}`)

    const dirtyDir = join(root, 'sess-flat-dirty')
    mkdirSync(dirtyDir, { recursive: true })
    seq = 0
    writeFileSync(
      join(dirtyDir, 'session.v4.jsonl'),
      [headerOf('sess-flat-dirty', T), turnStart(1), writeCall('flat-red'), hitl1(), planCard(), assistantText(1, REAL_B1)].map(l => JSON.stringify(l)).join('\n') + '\n',
    )
    const redRes = auditZone(root, 'flat-red')
    assert.equal(redRes.status, 'MAJOR', `单层目录存在静默区播报必须判 MAJOR: ${redRes.detail}`)

    // 负控：读取回调显式返回空时仍 fail-closed 判 UNATTESTED
    const unreadRes = auditZone(root, 'flat-ok', { readLogOf: () => '' })
    assert.equal(unreadRes.status, 'UNATTESTED', '不可读日志必须继续 fail-closed 判 UNATTESTED')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-13：BUG-779——Goal A quick_factual 派发首个 worker 前输出 1 条 ≤6 行/≤360 字约束回读，
// 旧 silentZoneOfLog 无前置派工回读有界豁免而误判 MAJOR（exit 1）。
// 红配方：去掉 silent-zone-core.ts 中 !hasPlanCard && firstDispatchAt !== null && i < firstDispatchAt 的单条有界回读豁免 → 下方正面用例红。
test('BUG-779 quick_factual：无计划卡时 HITL1→首个 subagent/spawn_teammate 之间单条 ≤6 行/≤360 字 narration 豁免 PASS；负控全红', () => {
  const dispatchCall = (name: 'subagent' | 'spawn_teammate', slug: string) =>
    ev('tool/call', { name, arguments: JSON.stringify({ name: 'w1', prompt: `run drt_${slug}` }) })
  const hitl2 = () => askOf([{ id: 'hitl2_review', header: '交付审阅', question: '请确认', options: [{ label: '定稿(Recommended)' }] }])
  const readback = '已按「事实核查」骨架接手：\n- 找来源→research-worker：仅看官方 release notes，不采信二手博客\n- 其余沿用默认，六条底线不变。'

  // 1) 正面例：quick_factual（无计划卡）→ 回读（3 行 79 字）→ write → subagent 派工 → HITL2 → PASS
  const okRun = tmpSessions([
    turnStart(1),
    () => writeCall('qf-ok'),
    () => hitl1(),
    () => ev('tool/result', { message: { role: 'tool', source: { callId: 'c1' }, content: [{ type: 'text', text: 'quick_factual' }] } }),
    () => assistantText(1, readback),
    () => dispatchCall('subagent', 'qf-ok'),
    () => hitl2(),
  ])
  try {
    const res = auditZone(okRun.root, 'qf-ok', { readLog })
    assert.equal(res.status, 'PASS', `quick_factual 派工前单条有界回读应 PASS: ${res.detail}`)
  } finally { okRun.dispose() }

  // 2) 正面变体：首个 spawn_teammate 前单条有界回读（另起 turn）→ PASS
  const okTeam = tmpSessions([
    turnStart(1), () => writeCall('qf-team'), () => hitl1(),
    turnStart(2), () => assistantText(2, readback), () => dispatchCall('spawn_teammate', 'qf-team'),
  ])
  try {
    assert.equal(auditZone(okTeam.root, 'qf-team', { readLog }).status, 'PASS')
  } finally { okTeam.dispose() }

  // 3) 负控①：派工（subagent）之后的进度叙述不得豁免 → MAJOR
  const postDispatch = tmpSessions([
    turnStart(1), () => writeCall('qf-post'), () => hitl1(),
    () => assistantText(1, readback),
    () => dispatchCall('subagent', 'qf-post'),
    turnStart(2), () => assistantText(2, '正在等待 research-worker 返回证据卡。'),
  ])
  try {
    assert.equal(auditZone(postDispatch.root, 'qf-post', { readLog }).status, 'MAJOR')
  } finally { postDispatch.dispose() }

  // 4) 负控②：派工前第 2 条 narration 不得豁免 → MAJOR
  const twoPre = tmpSessions([
    turnStart(1), () => writeCall('qf-two'), () => hitl1(),
    () => assistantText(1, readback),
    () => assistantText(1, '补充说明：准备写 protocol.json 并派工。'),
    () => dispatchCall('subagent', 'qf-two'),
  ])
  try {
    assert.equal(auditZone(twoPre.root, 'qf-two', { readLog }).status, 'MAJOR')
  } finally { twoPre.dispose() }

  // 5) 负控③：派工前超行（>6 非空行）或超长（>360 字）→ MAJOR
  const sevenLines = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7'].join('\n')
  const overLines = tmpSessions([
    turnStart(1), () => writeCall('qf-lines'), () => hitl1(),
    () => assistantText(1, sevenLines),
    () => dispatchCall('subagent', 'qf-lines'),
  ])
  try {
    assert.equal(auditZone(overLines.root, 'qf-lines', { readLog }).status, 'MAJOR')
  } finally { overLines.dispose() }

  const overChars = tmpSessions([
    turnStart(1), () => writeCall('qf-chars'), () => hitl1(),
    () => assistantText(1, '甲'.repeat(361)),
    () => dispatchCall('subagent', 'qf-chars'),
  ])
  try {
    assert.equal(auditZone(overChars.root, 'qf-chars', { readLog }).status, 'MAJOR')
  } finally { overChars.dispose() }

  // 6) 负控④：标准 run（存在计划确认卡）不得借此豁免任何区后播报 → MAJOR
  const withPlan = tmpSessions([
    turnStart(1), () => writeCall('qf-plan'), () => hitl1(), () => planCard(),
    () => assistantText(1, readback),
    () => dispatchCall('subagent', 'qf-plan'),
  ])
  try {
    assert.equal(auditZone(withPlan.root, 'qf-plan', { readLog }).status, 'MAJOR')
  } finally { withPlan.dispose() }

  // 7) 负控⑤：派工前的 interactive 问询永远阻断 → RED
  const interactivePre = tmpSessions([
    turnStart(1), () => writeCall('qf-ask'), () => hitl1(),
    () => assistantText(1, '你要不要再补充两条信源范围？'),
    () => dispatchCall('subagent', 'qf-ask'),
  ])
  try {
    assert.equal(auditZone(interactivePre.root, 'qf-ask', { readLog }).status, 'RED')
  } finally { interactivePre.dispose() }
})

// 负例留证 2026-12-23：BUG-1119 — 前导空白/BOM 的 [guard:x] 不得被误认真人发言豁免静默区。
test('BUG-1119 silent-zone-core：前导空白与 BOM 的 [guard:foo] 仍识别为守卫注入', () => {
  const withBomGuard = tmpSessions([
    turnStart(1), () => writeCall('bom-g'), () => hitl1(),
    () => ({ type: 'user/message', seq: 99, time: Date.now(), data: { source: { kind: 'user' }, content: [{ type: 'text', text: '\uFEFF  [guard:foo] blocked' }] } }),
    () => assistantText(1, '你要不要继续？'),
  ])
  try {
    assert.equal(auditZone(withBomGuard.root, 'bom-g', { readLog }).status, 'RED', 'BUG-1119：BOM/空白前导 [guard:] 不得豁免静默区')
  } finally { withBomGuard.dispose() }
})
