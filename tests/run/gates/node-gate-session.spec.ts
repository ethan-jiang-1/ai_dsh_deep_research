// node-gate-session —— 会话面门：门①（HITL1 签名/绑定/断代）与门R（标题重复退化）。
// 路径/断代助手 = node-gate-helpers.mjs。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { gateBundle } from '../../../checks/lib/gates/node-gate-core.ts'
import { headingGate } from '../../../checks/lib/gates/node-gate-run-gates.ts'
import { approvalLabelOf, hitl2RowGate, hitlAskGate, isHitl2DecisionMention, isHitl2Mention, presentedInLogs } from '../../../checks/lib/shared/node-gate-session-gates.ts'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { toolCall } from '../../fixtures/events.ts'
import { bundle, sessions } from './node-gate-helpers.ts'



// 负例留证 2026-10-09：BUG-006 删掉门①的 HITL1 签名判据（退回"只要有关联 ask 就算"）→
//   本文件「零 ask 的关联会话」会被放行 → 例红；还原 → 绿。
test('门①反证：question.md 在场而关联会话零 ask → RED（BUG-006 形态：HITL1 自我豁免不可见即违法）', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-no-ask'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'RED', '零 ask 的 run 必须红——快路径豁免无合同授权')
  assert.equal(r.red, true)
})

test('门①合规：关联会话含 HITL1 签名 ask（研究类型问）→ PASS', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-complete'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'PASS', 'HITL1 锚点在场')
  const { detail } = r.gates.hitlAsk
  assert.ok(detail !== undefined, '门① detail 必须记账')
  assert.match(detail, /HITL1 签名 ask 1 次/)
})

test('门①WARN：计划确认卡正文超 ≤200 字 → PASS 但 detail 记账（WARN 不拦交付）', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-plan-over'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'PASS', '超限是 WARN 不是红——存量 2/2 超限下硬门会拦下每一场')
  const { detail } = r.gates.hitlAsk
  assert.ok(detail !== undefined, '门① WARN 必须落 detail 记账')
  assert.match(detail, /WARN 计划确认卡正文超 ≤200 字纪律：261 字/)
  assert.equal(r.red, false, 'WARN 不拦交付')
})

test('门①互补态：计划确认卡正文 ≤200 字 → 无 WARN，detail 记合规（条件判据的另一半）', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-plan-ok'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'PASS')
  const { detail } = r.gates.hitlAsk
  assert.ok(detail !== undefined, '门① detail 必须记账')
  assert.doesNotMatch(detail, /WARN/)
  assert.match(detail, /计划确认卡正文合规（1 张 ≤200 字）/)
})

test('门①N/A：question.md 缺席 → 无对象（方向契约未立，不越界）', () => {
  const r = gateBundle(bundle('fixture-no-question'), sessions('s-complete'))
  assert.equal(r.gates.hitlAsk.status, 'N/A')
})

test('门①断代：零 ask 而交付日早于契约日 → PRE-CONTRACT 不计红（历史交付不追溯）', () => {
  const r = gateBundle(bundle('fixture-early'), sessions('s-no-ask'), { hitlDate: '2026-10-01' })
  assert.equal(r.gates.hitlAsk.status, 'PRE-CONTRACT')
  assert.equal(r.red, false, 'PRE-CONTRACT 不计入红灯')
})

test('门①签名区分：只有 HITL2 签名 ask（无研究类型问）→ 仍 RED（HITL1 锚点缺失）', () => {
  // HITL2 问卡被答过但 HITL1 从未发起 = 锚点缺失的残余形态；门①认 HITL1 签名，不认 ask 总数
  const r = gateBundle(bundle('fixture-complete'), sessions('s-no-ask'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'RED')
})

test('门①绑定反证：邻场会话（无 write、只有 ask）的 HITL1 ask 不串场 → 仍 RED（真 bundle 两轮实拍串场形态）', () => {
  // 实拍两轮：宽松绑定（路径提及/时间窗）把邻场与历史场次的 ask 串进本门①——
  // 绑定语义 = HITL1 与立项同场（写过 question.md 的会话）。
  const r = gateBundle(bundle('fixture-complete'), sessions('s-time-anchor'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'RED', '邻场 ask 串场 = 门①假绿（写会话绑定反证）')
})

test('门①合规：写过 question.md 的会话里 HITL1 签名 ask 在场（先问后立）→ PASS', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-complete'), { hitlDate: '2026-10-06' })
  assert.equal(r.gates.hitlAsk.status, 'PASS', 'HITL1 锚点在场')
  const { detail } = r.gates.hitlAsk
  assert.ok(detail !== undefined, '门① detail 必须记账')
  assert.match(detail, /写过 question.md 的会话 1 个：HITL1 签名 ask 1 次/)
})

// ── 门R（标题重复退化门；oss-dr 候选 A1，LDR #6452 形态；契约日 2026-10-06）──
// 本节 = 门R 的永久反证记录：先红（夹具在、门未立时本文件导入即红）后绿。

test('门R反证：final.md 同一标题行重复 ≥4 次 → RED（LDR #6452 生成退化形态）', () => {
  const r = gateBundle(bundle('fixture-heading-degenerate'), sessions('s-complete'))
  assert.equal(r.gates.degeneration.status, 'RED', '同标题逐字 ×4 必须红——合法小节不会重发四遍')
  assert.match(r.gates.degeneration.detail, /×4/)
  assert.equal(r.red, true, '门R 红计入 bundle 红灯')
})

test('门R边界：同一标题 ×3 → PASS（判据 = ≥4；LDR："a legitimate subsection does not emit one identical heading four times"）', () => {
  const r = headingGate(bundle('fixture-heading-healthy'), '2026-10-06')
  assert.equal(r.status, 'PASS', '×3 是判据下界之外的合法形态')
})

test('门R合规：无重复标题的 final → PASS', () => {
  const r = gateBundle(bundle('fixture-complete'), sessions('s-complete'))
  assert.equal(r.gates.degeneration.status, 'PASS')
})

test('门R断代：交付日早于契约日 2026-10-06 → PRE-CONTRACT 不计红（历史交付不追溯）', () => {
  const r = headingGate(bundle('fixture-heading-degenerate'), '2026-10-01')
  assert.equal(r.status, 'PRE-CONTRACT', 'run bundle 是交付记录，不改历史')
})

test('门R N/A：final.md 缺席 → 无对象（在场级违约归 schema-scan，不越界双判）', () => {
  const r = headingGate(bundle('fixture-early'), '2026-10-06')
  assert.equal(r.status, 'N/A')
})

test('门R隔离：门R红不连坐其他门（其余门在本夹具全 N/A——红灯唯一来源可归因）', () => {
  const r = gateBundle(bundle('fixture-heading-degenerate'), sessions('s-complete'))
  assert.equal(r.gates.degeneration.status, 'RED')
  assert.equal(r.gates.version.status, 'N/A')
  assert.equal(r.gates.leads.status, 'N/A')
})

// ── 门A（交付完整性门；RFC 2026-10-07-delivery-criteria-mechanization；契约日 2026-10-08）──
// 本节 = 门A 的永久反证记录：先红（夹具在、门未立时 r.gates.delivery 缺席即红）后绿。
// 形态覆盖：audit.md 缺席（7 bundle 实测形态）/ final/v1.md 缺席（geometry-coaching 形态）/
// 记账在场 × readiness FAIL 交叉（交付越过审查前置）/ 附条件 PASS（WARN 注记不红）/
// 合规 / 断代 / N/A。日期注入（夹具 mtime 随检出时间漂——同门L/④ 成例）。

// 负例留证 2026-11-13：BUG-039——门③ 不认代理代答 provenance 行（记账白落）。
// 红配方：删掉 isHitl2Mention 的「代理模拟|hitl-answer」分支 → 下方代理行断言红。
test('isHitl2Mention：记录行只判在场；决策归门③ 的事件链（BUG-039）', () => {
  assert.equal(isHitl2Mention('- 2026-10-18 HITL2 定稿（用户原话: "可以"）'), true)
  assert.equal(isHitl2Mention('- 2026-10-18｜**HITL 交互 = 操作侧代理模拟（hitl-answer 驱动，pick=recommended）**：Q1「交付审阅」→「按现稿定稿（Recommended）」'), true)
  assert.equal(isHitl2Mention('- 2026-10-18 计划确认卡：「交付审阅」按推荐开跑'), false, '没有代理标记的普通提及不是记录行')
  assert.equal(isHitl2Mention('- 2026-10-18 用户要求修订表述'), false)
})

// ── BUG-432：门① 的 HITL1 签名必须与 askKindOf 同源（英文/结构化 id 不得误杀）──────────
const writeSessionLog = (root: string, events: readonly Record<string, unknown>[]) => {
  const logDir = join(root, 'sessions', 'grp', 'session-1')
  mkdirSync(logDir, { recursive: true })
  writeFileSync(join(logDir, 'session.v4.jsonl'), events.map(e => JSON.stringify(e)).join('\n') + '\n')
}

// 负例留证 2026-11-24：门① 只认 `JSON.stringify(args).includes('研究类型')`（BUG-432）；
// 英文题面（Research type）或结构化 id 的合规 HITL1 卡判 RED——同文件门③ 早有英文兜底。
// 红配方：把 hitlAskGate 的签名判据改回 `/研究类型/.test(args)` → 本例如期红。
test('BUG-432：英文题面 / 结构化 id 的 HITL1 卡同样满足门①（判型与 askKindOf 同源）', () => {
  const cases: readonly (readonly [string, Record<string, unknown>])[] = [
    ['zh 历史形态', { questions: [{ id: 'q1_type', header: '研究类型', question: '按哪类？', options: [{ label: 'A' }] }] }],
    ['en 题面', { questions: [{ header: 'Research type', question: 'Which type?', options: [{ label: 'A' }] }] }],
    ['结构化 id', { questions: [{ id: 'research_type', header: 'Type', options: [{ label: 'A' }] }] }],
  ]
  for (const [label, askArgs] of cases) {
    const root = mkdtempSync(join(tmpdir(), 'hitl1-sig-'))
    try {
      const bundleDir = join(root, 'ws', 'drt_demo')
      mkdirSync(bundleDir, { recursive: true })
      writeFileSync(join(bundleDir, 'question.md'), '# Q\n\nbody\n')
      writeFileSync(join(bundleDir, 'run.md'), '- schema: 2\n- created: 2026-11-20\n- phase: research\n- next: x\n- delivered: none\n- parked: none\n')
      writeSessionLog(root, [
        { type: 'session', version: 4, id: 'session-1', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
        toolCall({ callId: 'c-w', name: 'write', arguments: { file_path: 'drt_demo/question.md', content: '# Q' } }),
        toolCall({ callId: 'c-ask', name: 'ask_user_question', arguments: askArgs }),
      ])
      const gate = hitlAskGate(bundleDir, join(root, 'sessions'), '2026-11-24')
      assert.equal(gate.status, 'PASS', `${label}: ${gate.detail}`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

// ── BUG-433：门② 的 present 见证必须认终稿族（与 pack finalPathOf 同源）────────────────
// 负例留证 2026-11-24：BUG-433——见证正则只收 `final.md` / `final/vN.md`；只 present 读者版
// （`final/readable-v1.md`，真实日志里就是列表首项）的交付被判「present 缺席」RED。
// 红配方：把 scanWitnessLogs 的 pathRe 改回只认 `final(?:/vN)?\.md`。
test('BUG-433：只声明读者版的 present 同样构成见证（终稿族词法与 pack 同源）', () => {
  for (const paths of [
    ['drt_demo/final/v1.md'],
    ['drt_demo/final/readable-v1.md'],
    ['drt_demo/final/readable-v1.md', 'drt_demo/final/v1.md'],
    ['drt_demo/final/readable.md'],
    ['drt_demo/final.md'],
  ]) {
    const root = mkdtempSync(join(tmpdir(), 'present-family-'))
    try {
      const logDir = join(root, 'sessions', 'grp', 'session-1')
      mkdirSync(logDir, { recursive: true })
      writeFileSync(join(logDir, 'session.v4.jsonl'), [
        { type: 'session', version: 4, id: 'session-1', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
        toolCall({ callId: 'c-w', name: 'write', arguments: { file_path: 'drt_demo/question.md', content: '# Q' } }),
        { type: 'deliverables/presented', seq: 2, time: 1795224000000, data: { turn: 1, callId: 'c2', files: paths.map(path => ({ path, description: 'd' })) } },
      ].map(e => JSON.stringify(e)).join('\n') + '\n')
      const witness = presentedInLogs(join(root, 'sessions'), 'demo')
      assert.ok((witness.events?.length ?? 0) > 0, `${paths.join(',')} 必须构成见证（status=${witness.status}：${witness.detail}）`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

// 负例留证 2026-12-13：BUG-805——hitlAskGate 旧实现只认 `write` 且用 `args.includes(bindMark)`；
// `apply_patch`/`edit` 写 question.md 被判 RED，而无关会话在 content 正文提及该路径即被当成 writer
// 冒充 PASS。红配方：把 writer 判定退回 `d.name === 'write' && args.includes(bindMark)` → 两组均红。
test('BUG-805：apply_patch/edit 写 question.md 也算 writer；正文提及不冒充', () => {
  const ask = { questions: [{ id: 'research_type', header: '研究类型', questions: [{ id: 'q', header: '类型' }] }] }
  const makeBundle = (root: string): string => {
    const bundleDir = join(root, 'ws', 'drt_demo')
    mkdirSync(bundleDir, { recursive: true })
    writeFileSync(join(bundleDir, 'question.md'), '# Q\n\nbody\n')
    return bundleDir
  }
  const cases: readonly (readonly [string, Record<string, unknown>])[] = [
    ['apply_patch', toolCall({ callId: 'c-w', name: 'apply_patch', arguments: { input: '*** Begin Patch\n*** Add File: drt_demo/question.md\n+# Q\n*** End Patch' } })],
    ['edit', toolCall({ callId: 'c-w', name: 'edit', arguments: { file_path: 'drt_demo/question.md', old_string: 'a', new_string: 'b' } })],
  ]
  for (const [label, writeEvent] of cases) {
    const root = mkdtempSync(join(tmpdir(), 'hitl1-writer-'))
    try {
      const bundleDir = makeBundle(root)
      writeSessionLog(root, [
        { type: 'session', version: 4, id: 'session-1', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
        writeEvent,
        toolCall({ callId: 'c-ask', name: 'ask_user_question', arguments: ask }),
      ])
      const gate = hitlAskGate(bundleDir, join(root, 'sessions'), '2026-11-24')
      assert.equal(gate.status, 'PASS', `${label}: ${gate.detail}`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }

  // 跨会话劫持：A 真写 question.md 但没问；B 只在 drt_other/notes.md 正文提及该路径并问过 HITL1。
  // 旧 `args.includes` 会把 B 当成 writer → PASS；结构化路径后 B 不是 writer → 门① RED。
  const root = mkdtempSync(join(tmpdir(), 'hitl1-hijack-'))
  try {
    const bundleDir = makeBundle(root)
    const s1 = join(root, 'sessions', 'grp', 's1')
    const s2 = join(root, 'sessions', 'grp', 's2')
    mkdirSync(s1, { recursive: true }); mkdirSync(s2, { recursive: true })
    writeFileSync(join(s1, 'session.v4.jsonl'), [
      { type: 'session', version: 4, id: 's1', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
      toolCall({ callId: 'c-w', name: 'write', arguments: { file_path: 'drt_demo/question.md', content: '# Q' } }),
    ].map(e => JSON.stringify(e)).join('\n') + '\n')
    writeFileSync(join(s2, 'session.v4.jsonl'), [
      { type: 'session', version: 4, id: 's2', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
      toolCall({ callId: 'c-w2', name: 'write', arguments: { file_path: 'drt_other/notes.md', content: 'ref drt_demo/question.md only' } }),
      toolCall({ callId: 'c-ask2', name: 'ask_user_question', arguments: ask }),
    ].map(e => JSON.stringify(e)).join('\n') + '\n')
    const gate = hitlAskGate(bundleDir, join(root, 'sessions'), '2026-11-24')
    assert.equal(gate.status, 'RED', `正文提及不得冒充 writer：${gate.detail}`)
    assert.match(gate.detail ?? '', /写过 question\.md 的会话|HITL1/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-873——修复前 isHitl2Mention 把否定句「尚未完成 HITL2 拍板」当记录行；
// approvalLabelOf 漏中文否定前缀/后缀与英文 reject：拒绝定稿/定稿不行，先修改/reject finalize 当批准。
test('BUG-873：HITL2 否定句不是记录；中文/英文否定标签不得当批准', () => {
  assert.equal(isHitl2DecisionMention('- 尚未完成 HITL2 拍板'), false, '未完成式不是 HITL2 拍板记录')
  assert.equal(isHitl2Mention('- 尚未完成 HITL2 拍板'), true, '记录在场判据仍不变（决策归门③事件链）')
  assert.equal(isHitl2DecisionMention('- 2026-12-20 HITL2 定稿'), true, '肯定记录负控')
  assert.equal(approvalLabelOf('拒绝定稿'), null, '中文否定前缀不得当批准')
  assert.equal(approvalLabelOf('定稿不行，先修改'), null, '中文后置否定不得当批准')
  assert.equal(approvalLabelOf('reject finalize'), null, '英文 reject 前缀不得当批准')
  assert.equal(approvalLabelOf('按现稿定稿（Recommended）'), '按现稿定稿（Recommended）', '肯定中文负控')
  assert.equal(approvalLabelOf('Finalize (deliver as-is)'), 'Finalize (deliver as-is)', '肯定英文负控')
})

// 负例留证 2026-12-22：BUG-1058 — hitlAskGate 漏检 isLeadLog；scanWitnessLogs 在 header.cwd 为空时跳过 cwd 过滤。
test('BUG-1058 hitlAskGate：subagent 会话写的 HITL1 日志不得通过门①；别仓同 slug 会话不得作证', () => {
  const root = mkdtempSync(join(tmpdir(), 'hitl1-subagent-1058-'))
  try {
    const bundleDir = join(root, 'ws', 'drt_demo')
    mkdirSync(bundleDir, { recursive: true })
    writeFileSync(join(bundleDir, 'question.md'), '# Q\n\nbody\n')
    const sSub = join(root, 'sessions', 'grp', 's-sub')
    mkdirSync(sSub, { recursive: true })
    const ask = { questions: [{ id: 'research_type', header: '研究类型', options: [{ label: 'comparison' }] }] }
    writeFileSync(join(sSub, 'session.v4.jsonl'), [
      { type: 'session', version: 4, id: 's-sub', createdAt: 1, cwd: join(root, 'ws'), isSeeded: false, origin: 'subagent', delegationDepth: 1, agentPreset: 'analyst' },
      toolCall({ callId: 'c-w', name: 'write', arguments: { file_path: 'drt_demo/question.md', content: '# Q' } }),
      toolCall({ callId: 'c-a', name: 'ask_user_question', arguments: ask }),
    ].map(e => JSON.stringify(e)).join('\n') + '\n')
    const gate = hitlAskGate(bundleDir, join(root, 'sessions'), '2026-11-24')
    assert.equal(gate.status, 'RED', `BUG-1058：subagent 日志不得满足 HITL1 门①（实得 ${gate.status}）`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-22：BUG-1059 — approvalLabelOf 放行 "no finalize"/"暂缓定稿"/"finalize: false"；
// hitl2RowGate 漏检 reply.time >= ask.time。
test('BUG-1059 approvalLabelOf & hitl2RowGate：否定/暂缓标签与倒序时间答复均须拒绝', () => {
  assert.equal(approvalLabelOf('no finalize'), null)
  assert.equal(approvalLabelOf('暂缓定稿'), null)
  assert.equal(approvalLabelOf('finalize: false'), null)
  assert.equal(approvalLabelOf('defer finalize until review'), null)
  assert.equal(approvalLabelOf('按现稿定稿（Recommended）'), '按现稿定稿（Recommended）')

  const root = mkdtempSync(join(tmpdir(), 'hitl2-order-1059-'))
  try {
    const bundleDir = join(root, 'ws', 'drt_demo')
    mkdirSync(join(bundleDir, 'final'), { recursive: true })
    writeFileSync(join(bundleDir, 'final', 'v1.md'), '# v1\n')
    writeFileSync(join(bundleDir, 'run.md'), 'created: 2026-12-01\n')
    writeFileSync(join(bundleDir, 'question.md'), '# Q\n\n## Decisions\n- 2026-12-01 HITL2 定稿\n')
    const sDir = join(root, 'sessions', 'grp', 's-lead')
    mkdirSync(sDir, { recursive: true })
    writeFileSync(join(sDir, 'session.v4.jsonl'), [
      { type: 'session', version: 4, id: 's-lead', createdAt: 1000, cwd: join(root, 'ws'), isSeeded: false, delegationDepth: 0, agentPreset: 'lead' },
      toolCall({ callId: 'c-w', name: 'write', arguments: { file_path: 'drt_demo/question.md', content: '# Q' } }),
      {
        type: 'tool/call', time: 5000,
        data: { callId: 'ask-2', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', options: [{ label: '按现稿定稿' }] }] } },
      },
      {
        type: 'tool/result', time: 4000, // 倒序：早于 ask.time=5000！
        data: { message: { toolCallId: 'ask-2', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'hitl2_delivery', selected: ['按现稿定稿'] }] }) }] } },
      },
    ].map(e => JSON.stringify(e)).join('\n') + '\n')
    const { gate } = hitl2RowGate(bundleDir, join(root, 'sessions'))
    assert.equal(gate.status, 'RED', `BUG-1059：reply.time < ask.time 必须判 RED（实得 ${gate.status}）`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
