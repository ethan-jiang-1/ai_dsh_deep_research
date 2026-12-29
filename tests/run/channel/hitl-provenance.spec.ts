// hitl-answer 代答 provenance 写盘回归（BUG-014 正修）——代理模拟必须真落 §Decisions/journal，
// 不许只打印承诺（BUG-014 症状实录：驱动输出声称"写进 bundle 的 question.md §Decisions 与
// journal.md"，两文件零命中，拍板行误归因"用户"）。立红记录：2026-10-05 首跑 = 模块缺席即红；
// 反证（缺件 fail-loud）同套钉住。红绿实录见 BUG-014 卡修复关联。
//
// 负例留证 2026-10-09：BUG-014（补记，正修红录见卡）——batchToAnswered 批缺席返回 null /
//   丢 id 标签（provenance 数据源缺席）→「盘侧 answer 批」测红；还原 → 绿。
// 负例留证 2026-10-09：BUG-017——空 id 走 ?? 链不回退 header（旧实现即红形态：空题面落盘）→
//   「questions 富集」deepEqual 红；还原 → 绿。
// 负例留证 2026-10-11：BUG-020——代答 provenance 归属旧实现 = 工作区根 drt_* 字典序
//   （bundleStateOf().activeBundle），无关在飞 bundle 在场 + 新 run 未实例化时误归（MCP run
//   三问卡与 sibling 卡两次误落 drt_cn-moe-2026）。红绿三段：
//   ① 旧调用方形态对同 fixtures 演算 = 'drt_zeta'（字典序）≠ 归属期望 'drt_beta'——一次性
//      演算留痕于 BUG-020 卡修复关联（bundleStateOf 契约本体由 tests/run-state.spec.mjs 钉）；
//   ② 归属谓词裸形态（写/读命中都归属）→「仅读命中」两用例红（read-misattribution 洞）；
//   ③ 收紧为「仅写命中归属，仅读一律延迟」→ 全绿（误归代价 ≫ 延迟代价的不对称裁决）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { answeredCountOf, landedAnswerOf, provenanceLines, appendProvenance, batchToAnswered, attributionBundleOf, appendDecisionsRow, closingProvenanceRow } from '../../../checks/lib/shared/hitl-provenance.ts'
import { toolCall } from '../../fixtures/events.ts'

const ANSWERED = [
  { step: 1, prompt: '定稿还是补研究？', selected: '按现稿定稿交付（Recommended）' },
]
const firstAnswered = (rows: ReturnType<typeof batchToAnswered>): ReturnType<typeof batchToAnswered>[number] => {
  const item = rows[0]
  assert.ok(item !== undefined, 'expected at least one answered row')
  return item
}

test('batchToAnswered：盘侧 answer 批 → answered 形态（id 作标签——UI 预选零点击形态的 provenance 数据源，BUG-014 第二缺口）', () => {
  const batch = [
    { id: 'delivery_review', selected: ['按现稿定稿（Recommended）'] },
    { id: 'research_type', selected: ['探索性全景（Recommended）'] },
  ]
  assert.deepEqual(batchToAnswered(batch), [
    { step: 1, prompt: 'delivery_review', selected: '按现稿定稿（Recommended）' },
    { step: 2, prompt: 'research_type', selected: '探索性全景（Recommended）' },
  ])
  const absentResult = batchToAnswered(null)
  assert.deepEqual(absentResult, [], '批缺席 → 空数组（不猜）')
})

test('batchToAnswered：questions 富集（BUG-017——空 id 不再落空题面；mcp-hosts 实证 Q1「」形态）', () => {
  const questions = [
    { id: 'delivery_review', header: '交付审阅', prompt: '成稿质量如何，是否定稿？', options: [] },
    { id: 'research_type', header: '研究类型', prompt: '这是什么类型的研究？', options: [] },
  ]
  // 空 id（'' 非 nullish，旧实现 ?? 链不回退 → 空题面）+ 位序 join → header 标签
  assert.deepEqual(
    batchToAnswered([{ id: '', selected: ['按现稿定稿（Recommended）'] }], questions),
    [{ step: 1, prompt: '交付审阅', selected: '按现稿定稿（Recommended）' }],
  )
  // id join 优先于位序（乱序批）
  assert.equal(firstAnswered(batchToAnswered([{ id: 'research_type', selected: ['x'] }], questions)).prompt, '研究类型')
  // 无 questions 时 id 仍在（既有行为不变）
  assert.equal(firstAnswered(batchToAnswered([{ id: 'research_type', selected: ['x'] }])).prompt, 'research_type')
  // 无任何可解析标签 → 诚实标记而非空串（空串 = 静默，与「显性化而不是静默」纪律相悖）
  assert.equal(firstAnswered(batchToAnswered([{ selected: ['x'] }], [])).prompt, '（题面缺席）')
})

test('provenanceLines：两行都带代理模拟标注、作答内容与日期', () => {
  const lines = provenanceLines({ date: '2026-10-05', pick: 'recommended', answered: ANSWERED })
  assert.ok(lines.decisions.includes('操作侧代理模拟'), '§Decisions 行缺代理模拟标注')
  assert.ok(lines.decisions.includes('按现稿定稿交付'), '§Decisions 行缺作答内容')
  assert.ok(lines.decisions.includes('2026-10-05'), '§Decisions 行缺日期')
  assert.ok(lines.decisions.includes('hitl-answer'), '§Decisions 行缺驱动名')
  assert.ok(lines.journal.includes('hitl-answer'), 'journal 行缺驱动名')
  assert.ok(lines.journal.includes('代理模拟'), 'journal 行缺代理模拟标注')
})

test('appendProvenance：两文件各追加一行；二次调用 = 两行（追加式，不改写既有内容）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-prov-'))
  const bundle = join(dir, 'drt_probe')
  mkdirSync(bundle)
  writeFileSync(join(bundle, 'question.md'), '# Question\n\n## Decisions\n\n- 旧拍板行\n')
  writeFileSync(join(bundle, 'journal.md'), '# Journal\n\n- 旧记账行\n')
  try {
    const written = appendProvenance({ bundle, date: '2026-10-05', pick: 'recommended', answered: ANSWERED })
    assert.ok(written.question.endsWith('question.md'), '返回的 question 路径异常')
    const q = readFileSync(join(bundle, 'question.md'), 'utf8')
    const j = readFileSync(join(bundle, 'journal.md'), 'utf8')
    assert.ok(q.includes('- 旧拍板行'), 'question.md 既有内容被改写')
    assert.ok(q.includes('操作侧代理模拟'), 'question.md 未落代理模拟行')
    assert.ok(j.includes('hitl-answer'), 'journal.md 未落记账行')
    assert.ok((q.match(/操作侧代理模拟/g) ?? []).length === 1, 'question.md 追加次数异常')
    appendProvenance({ bundle, date: '2026-10-05', pick: 'recommended', answered: ANSWERED })
    const q2 = readFileSync(join(bundle, 'question.md'), 'utf8')
    assert.ok((q2.match(/操作侧代理模拟/g) ?? []).length === 2, '幂等追加失败（二次应两行）')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('appendProvenance：缺件 fail-loud——bundle 缺 journal.md 即抛并报出文件名，不静默', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-prov-neg-'))
  const bundle = join(dir, 'drt_probe')
  mkdirSync(bundle)
  writeFileSync(join(bundle, 'question.md'), '# Q\n')
  try {
    assert.throws(
      () => appendProvenance({ bundle, date: '2026-10-05', pick: 'recommended', answered: ANSWERED }),
      /journal\.md/,
      '缺 journal.md 应 fail-loud 报出文件名',
    )
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// ── attributionBundleOf（BUG-020 正修）：归属 = 被答会话自己的 bundle-bind，字典序全废 ──
// fixtures 事件构造（wire 形状正本 = tests/fixtures/events.ts：data.arguments 为 JSON 字符串
// ——与真 journal 一致）。
const call = (name: string, args: unknown) => toolCall({ name, arguments: args })
const writeInto = (slug: string) => call('write', { file_path: `drt_${slug}/question.md`, content: '# Q' })
const readInto = (slug: string) => call('read', { file_path: `drt_${slug}/journal.md` })
const kickoffAsk = () => call('ask_user_question', { questions: [{ header: '研究类型', options: [] }] })

test('attributionBundleOf：归属 = 被答会话写命中；字典序更晚的无关在场 bundle 不参与（BUG-020 主反例）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-attr-'))
  try {
    // 盘上两个在飞 bundle：被答会话写的是 beta，字典序更晚的 zeta 是无关停滞 run
    for (const s of ['beta', 'zeta']) mkdirSync(join(dir, `drt_${s}`))
    assert.equal(attributionBundleOf([writeInto('beta')]), 'beta')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('attributionBundleOf：仅读命中不归属（读 = 预检或恢复，写缺席即证据不足——延迟补记）', () => {
  // 恢复会话「继续 drt_gamma」形态：只有读。保守延迟而非归属（误归代价 ≫ 延迟代价）。
  assert.equal(attributionBundleOf([readInto('gamma')]), null)
})

test('attributionBundleOf：立项预检的仅读命中不归属（BUG-020 实测误归路径——三问卡时窗）', () => {
  // 新会话立项：research-brief/ask 信号 + 预检读过旧 bundle——新 bundle 未实例化 → 延迟
  assert.equal(attributionBundleOf([kickoffAsk(), readInto('alpha')]), null)
  assert.equal(attributionBundleOf([call('skill', { name: 'research-brief' }), readInto('alpha')]), null)
})

test('attributionBundleOf：无任何绑定 → null（零 bundle 与预检期同走延迟分支）', () => {
  assert.equal(attributionBundleOf([kickoffAsk()]), null)
  assert.equal(attributionBundleOf([]), null)
})

test('attributionBundleOf：写命中盖过立项窗口的预检读（计划确认卡形态——定稿写入后归属新 bundle）', () => {
  assert.equal(attributionBundleOf([kickoffAsk(), readInto('old'), writeInto('new')]), 'new')
})

// 负例留证 2026-12-27：BUG-1242 —— HITL2 代答 provenance 的归属也必须用 workspaceRoot 锚定。
test('BUG-1242 attributionBundleOf：祖先 drt_* 不抢写命中 slug', () => {
  const writeAbs = call('write', { file_path: '/Users/alice/drt_projects/drt_demo/question.md' })
  assert.equal(attributionBundleOf([writeAbs], '/Users/alice/drt_projects'), 'demo')
  assert.equal(attributionBundleOf([writeAbs]), 'projects', '无 workspaceRoot 的旧调用保持原样')
})

// ── appendDecisionsRow（BUG-041 的写盘半边，2026-10-21 六维卫生轮补守卫）──
// 负例留证 2026-10-21：BUG-041——run-kickoff 自由文本关闭挂起（官方恢复手段）的落账函数此前
//   零测试消费（export 级对账实证；同形事故 BUG-014/041 均「声称写盘实际没写」）。红绿实录：
//   ①「尾随节」与「§Decisions 缺节 fail-loud」两用例首跑即红——旧实现盲 append 到文件尾，
//   question.md 在 §Decisions 后有尾随节时记账行落节外（node-gate 门③ isHitl2Mention 只读节内行
//   = 记账白落），缺节时静默落错位；②改节内插入 + 缺节 fail-loud 后全绿；③sabotage（journal
//   双写降级 no-op）→ journal 断言红 → 还原绿。

test('appendDecisionsRow：记账行落 §Decisions 节内 + journal 双写；二次调用追加式（BUG-041 写盘半边）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'adr-'))
  const bundle = join(dir, 'drt_probe')
  mkdirSync(bundle)
  writeFileSync(join(bundle, 'question.md'), '# Q\n\n## Decisions（append-only，最新在上）\n\n- 旧拍板行\n')
  writeFileSync(join(bundle, 'journal.md'), '# Journal\n\n- 旧记账行\n')
  try {
    const row = closingProvenanceRow({ cardKey: 'anchor-2', text: '定稿', date: '2026-10-21' })
    const written = appendDecisionsRow({ bundle, row, journalNote: '自由文本关闭挂起' })
    assert.ok(written.question.endsWith('question.md'), '返回路径异常')
    const q = readFileSync(join(bundle, 'question.md'), 'utf8')
    assert.ok(q.includes('- 旧拍板行'), 'question.md 既有内容被改写')
    assert.ok(q.indexOf('## Decisions') < q.indexOf('操作侧代理模拟'), '记账行落到 §Decisions 节之前')
    const j = readFileSync(join(bundle, 'journal.md'), 'utf8')
    assert.ok(j.includes('自由文本关闭挂起'), 'journal 双写未落')
    appendDecisionsRow({ bundle, row, journalNote: '' })
    const q2 = readFileSync(join(bundle, 'question.md'), 'utf8')
    assert.ok((q2.match(/操作侧代理模拟/g) ?? []).length === 2, '幂等追加失败（二次应两行）')
    const j2 = readFileSync(join(bundle, 'journal.md'), 'utf8')
    assert.ok((j2.match(/自由文本关闭挂起/g) ?? []).length === 1, '空 journalNote 不应写 journal')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('appendDecisionsRow：§Decisions 后有尾随节 → 行落节内而非文件尾（门③只读节内行，2026-10-21 立红）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'adr-tail-'))
  const bundle = join(dir, 'drt_probe')
  mkdirSync(bundle)
  writeFileSync(join(bundle, 'question.md'), '# Q\n\n## Decisions\n\n- 旧拍板行\n\n## 附录\n\n附录内容\n')
  writeFileSync(join(bundle, 'journal.md'), '# Journal\n')
  try {
    const row = '- 2026-10-21｜**HITL 交互 = 操作侧代理模拟（run-kickoff 自由文本关闭挂起）**：交付审阅 → 「定稿」——作答者非用户本人。'
    appendDecisionsRow({ bundle, row })
    const q = readFileSync(join(bundle, 'question.md'), 'utf8')
    const appendixAt = q.indexOf('## 附录')
    assert.ok(appendixAt > q.indexOf('## Decisions'), '夹具形态错误')
    assert.ok(q.indexOf('操作侧代理模拟') < appendixAt, '记账行落到 §Decisions 节外（尾随节形态）——门③ isHitl2Mention 读不到 = 记账白落')
    assert.ok(q.includes('附录内容'), '尾随节内容被改写')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('appendDecisionsRow：缺件 fail-loud——bundle 缺席 / 契约件不全 / §Decisions 节缺席各报因，不静默', () => {
  assert.throws(() => appendDecisionsRow({ bundle: '', row: '- x' }), /bundle 路径缺席/)
  const dir = mkdtempSync(join(tmpdir(), 'adr-neg-'))
  const bundle = join(dir, 'drt_probe')
  mkdirSync(bundle)
  writeFileSync(join(bundle, 'question.md'), '# Q\n')
  try {
    assert.throws(
      () => appendDecisionsRow({ bundle, row: '- x' }),
      /journal\.md/,
      '缺 journal.md 应 fail-loud 报出文件名',
    )
    writeFileSync(join(bundle, 'journal.md'), '# J\n')
    assert.throws(
      () => appendDecisionsRow({ bundle, row: '- x' }),
      /## Decisions/,
      'question.md 缺 §Decisions 节应 fail-loud——盲落 = 静默错位',
    )
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-13：BUG-147——「共作答 0 题」被当已答。还原法 = 正则 \\d+ 接受 0。
test('BUG-147 answeredCountOf：0 题 → 0（不得当已答），1 题 → 1，无计数 → null', () => {
  assert.equal(answeredCountOf('hitl-answer: 共作答 0 题 / 卡共 1 题 · Submit 已点击'), 0)
  assert.equal(answeredCountOf('hitl-answer: 共作答 1 题 / 卡共 1 题'), 1)
  assert.equal(answeredCountOf('no count'), null)
})

// 负例留证 2026-11-13：BUG-151——点击计数 0 但盘侧 answer 批已落地，client-hitl ⑤b 假红。
// 判据 = landedAnswerOf（tool/result 或 inbox 的 selected 非空），不是点击计数。
test('BUG-151 landedAnswerOf：预选 Recommended 的 tool/result selected 非空 → 已答', () => {
  const events = [
    { type: 'tool/call', data: { callId: 'c1', name: 'ask_user_question', arguments: '{}' } },
    { type: 'tool/result', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'x', selected: ['要 (Recommended)'] }] }) }] } } },
  ]
  assert.deepEqual(landedAnswerOf(events), { callId: 'c1', selected: ['要 (Recommended)'] })
  assert.equal(landedAnswerOf([events[0]]), null)
  assert.equal(landedAnswerOf([events[0], { type: 'tool/result', data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'x', selected: [] }] }) }] } } }]), null)
})

test('EXP-011 batchToAnswered：多选、--custom 自由文本与全空白 id 回退不丢信息', () => {
  assert.equal(firstAnswered(batchToAnswered([{ id: 'q1', selected: ['A', 'B'] }])).selected, 'A / B')
  assert.equal(firstAnswered(batchToAnswered([{ id: 'q1', selected: [], custom: '仅补来源日期' }])).selected, '仅补来源日期')
  assert.equal(firstAnswered(batchToAnswered([{ id: '   ', selected: ['X'] }], [{ id: 'hitl1', header: '研究类型' }])).prompt, '研究类型')
})

// 负例留证 2026-12-20：BUG-871——hitl-provenance 用 appendFileSync/writeFileSync 会跟随 bundle 内
// symlink 把 question.md/journal.md 写到 bundle 外。修复后用 safeWriteFile/safeReadText，symlink 必拒。
test('BUG-871 hitl-provenance：question.md / journal.md 是 symlink 时必须拒绝写盘', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hitl-prov-871-'))
  try {
    const outside = join(dir, 'outside.txt')
    writeFileSync(outside, 'OUTSIDE-ORIGINAL')
    const b1 = join(dir, 'b1')
    mkdirSync(b1)
    writeFileSync(join(b1, 'question.md'), '# Q\n\n## Decisions\n\n- old\n')
    writeFileSync(join(b1, 'journal.md'), '# J\n')
    rmSync(join(b1, 'question.md'))
    symlinkSync(outside, join(b1, 'question.md'))
    assert.throws(() => appendProvenance({ bundle: b1, date: '2026-12-20', pick: 'recommended', answered: ANSWERED }), /symlink/)
    assert.equal(readFileSync(outside, 'utf8'), 'OUTSIDE-ORIGINAL', 'symlink 目标不得被写穿')

    const b2 = join(dir, 'b2')
    mkdirSync(b2)
    writeFileSync(join(b2, 'question.md'), '# Q\n\n## Decisions\n\n- old\n')
    writeFileSync(join(b2, 'journal.md'), '# J\n')
    rmSync(join(b2, 'journal.md'))
    symlinkSync(outside, join(b2, 'journal.md'))
    assert.throws(() => appendDecisionsRow({ bundle: b2, row: '- 2026-12-20｜row', journalNote: 'note' }), /symlink/)
    assert.equal(readFileSync(outside, 'utf8'), 'OUTSIDE-ORIGINAL', 'journal symlink 目标不得被写穿')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
