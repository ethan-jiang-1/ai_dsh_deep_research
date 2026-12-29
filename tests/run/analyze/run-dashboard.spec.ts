// run-dashboard 回归 — RFC notes/archived/feature/2026-09-24-m2-run-dashboard.md 的 keyless 验收：
// fixture run 目录 → 断言矩阵计数与分级统计精确；fail-soft（缺失/畸形不 throw）。
// 反证方法：改 fixture 数字（如 evidence quality A→B）本文件必须红——见 RFC 验收判据。
// 负例留证 2026-10-12：BUG-012——仪表盘若另立第二套 HITL 状态机而不调 pack 的共享折算，
//   timed pending 与后续事件边界即与驾驶舱分叉；红配方 = 让 dashboard 本地手算状态 → 下方投影例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildModel,
  deriveStep,
  topicEvidenceMatrix,
  gapStats,
  parseReview,
} from '../../../checks/lib/analyze/run-dashboard-core.ts'
import type { RunModel } from '../../../checks/lib/analyze/run-dashboard-core.ts'
import { renderHtml } from '../../../checks/lib/analyze/run-dashboard-html.ts'

const RUN = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'run-dashboard', 'run')

// 模型/矩阵的类型正本 = core 导出的 RunModel（HTML 壳的 DashboardHtmlModel 只是它的展示字段扩展）——
// 本文件不再镜像形状：镜像接口会随 core 演进漂移，把不兼容写成「恰好可跑」的假绿。
test('run 头部：question 快照与 Decisions 计数', () => {
  const m = buildModel(RUN)
  assert.ok(m.question !== null)
  assert.equal(m.question.profile, 'exploratory_map')
  assert.equal(m.question.depth, '标准报告')
  assert.equal(m.question.decisions, 1)
  assert.ok(m.question.question !== null)
  assert.match(m.question.question, /Deep Research/)
})

test('topic × evidence 矩阵：计数与 A–D 分布精确', () => {
  const m = buildModel(RUN)
  assert.equal(m.topics.length, 2)
  assert.deepEqual(m.topics.map(t => t.questions), [2, 2])
  const rows = topicEvidenceMatrix(m.topics, m.evidence)
  const t1 = rows.find(r => r.topic === 'T1')
  const t2 = rows.find(r => r.topic === 'T2')
  assert.ok(t1 !== undefined && t2 !== undefined)
  assert.equal(t1.count, 1)
  assert.deepEqual(t1.dist, { A: 1, B: 0, C: 0, D: 0 })
  assert.equal(t2.count, 1)
  assert.deepEqual(t2.dist, { A: 0, B: 0, C: 0, D: 1 })
})

test('leads 概览：方向数 / 挖深 vs 排除 / 分级', () => {
  const m = buildModel(RUN)
  assert.equal(m.leads.length, 2)
  assert.equal(m.leads.filter(x => x.status === 'dig').length, 1)
  const exc = m.leads.find(x => x.status === 'excluded')
  assert.ok(exc !== undefined)
  assert.equal(exc.excludedReason, '样本偏 anecdotes、口径不明——交叉价值低')
  assert.ok(m.leads[0] !== undefined)
  assert.deepEqual(m.leads[0].grades, ['A', 'B'])
})

test('findings：gap 四态统计与证据链接', () => {
  const m = buildModel(RUN)
  assert.equal(m.findings.length, 2)
  assert.deepEqual(gapStats(m.findings), { supported: 1, needs_search: 0, contradicted: 1, insufficient: 0 })
  const f1 = m.findings.find(f => f.id === 'F1')
  assert.ok(f1 !== undefined)
  assert.equal(f1.evidence.length, 2)
  assert.ok(f1.evidence.every(e => e.startsWith('evidence/')))
})

test('review：readiness 与分级计数', () => {
  const m = buildModel(RUN)
  assert.ok(m.review !== null)
  assert.equal(m.review.readiness, 'PASS')
  assert.equal(m.review.critical, 0)
  assert.equal(m.review.major, 1)
  assert.equal(m.review.minor, 1)
})

test('review：两相 review.md 取终局判定（首审 FAIL → 复核 PASS）', () => {
  // 边界形态 = 真实形态（drt_cn-us-cpu-gap/review.md）：结论摘要里一处散文提及 + 首审
  // `# readiness: FAIL` + lead 改稿后文末复核 `## readiness: PASS`。取首个匹配会把已交付的
  // run 报成 FAIL（本轮修的真实缺陷）。
  const twoPhase = [
    '# Review — drt_demo（审查对象：final.md）',
    '- **结论摘要**：**readiness: FAIL**——三处口径没随结论走。',
    '## objection 1 — 下限无来源',
    '# readiness: FAIL',
    '# 复核（lead 改稿后）：终审',
    '## readiness: PASS',
  ].join('\n')
  const parsedTwoPhase = parseReview(twoPhase)
  assert.ok(parsedTwoPhase !== null)
  assert.equal(parsedTwoPhase.readiness, 'PASS')
  const parsedFail = parseReview('## readiness: FAIL')
  assert.ok(parsedFail !== null)
  assert.equal(parsedFail.readiness, 'FAIL') // 单相仍取唯一判定
  assert.equal(parseReview('本文件没有判定行'), null) // fail-soft 不变
})

test('journal 尾部与文件统计', () => {
  const m = buildModel(RUN)
  assert.ok(m.journal.length >= 1 && m.journal.length <= 15)
  assert.equal(m.stats.evidence, 2)
  assert.ok(m.stats.lastModified)
})

test('fail-soft：缺席的 run 目录不 throw，渲染继续', () => {
  const m = buildModel(join(RUN, '..', 'no-such-run'))
  assert.ok(m.missing.includes('question.md'))
  assert.ok(m.missing.includes('evidence/'))
  assert.equal(m.review, null)
  const html = renderHtml(m)
  assert.match(html, /未开始/)
  assert.doesNotThrow(() => renderHtml(m))
})

test('渲染壳：关键区块与 meta refresh 在场', () => {
  const m = buildModel(RUN)
  const html = renderHtml(m)
  assert.match(html, /run dashboard — run/) // slug = run 目录名（basename）
  assert.match(html, /PASS/)
  assert.match(html, /A:1 B:0 C:0 D:0/) // T1 行
  assert.match(html, /A:0 B:0 C:0 D:1/) // T2 行
  assert.match(html, /http-equiv="refresh" content="5"/)
  assert.match(html, /只读投影/)
})

// ── debug-dashboard-plus（RFC notes/archived/process/2026-09-24-debug-dashboard-plus.md）──────
// 多场扫描 / 场内进度 / 步骤推导 / final 与 review 双命名容纳 / HITL 等待检测（zstd 夹具
// 测试内生成——node:zlib 原生，无子进程，layering 纪律不破）。
import { mkdirSync, rmSync, writeFileSync, utimesSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { listScenes, sceneState, detectHitlWait, isArchivedScene, isParkedScene } from '../../../checks/lib/analyze/run-dashboard-core.ts'
import { toolCall, writeZstdLog } from '../../fixtures/events.ts'

const mktmp = (): string => {
  const dir = join(tmpdir(), `dash-${Math.random().toString(36).slice(2)}`)
  mkdirSync(dir, { recursive: true })
  return dir
}

// --latest stdout 归档标注（2026-10-21 卫生轮 维度6 件④，红先行）：isArchivedScene 未实现时
// 本断言 import 即红；还原后绿。背景：全部归档后 --latest 把最新归档场当"当前 run"报
// `run: drt_x`——只看一行会误以为在飞；HTML 内有归档标注而 stdout 无。判据正本（哪个 label
// 算归档）住 core，CLI 壳只问本函数。
test('isArchivedScene：归档 label 判据（--latest stdout 标注的知识正本住 core）', () => {
  const root = mktmp()
  try {
    const rw = join(root, 'rw')
    const ar = join(root, 'archive')
    mkdirSync(join(rw, 'drt_a'), { recursive: true })
    mkdirSync(join(ar, 'drt_b'), { recursive: true })
    const scenes = listScenes([
      { dir: rw, kind: 'drt', label: 'drt' },
      { dir: ar, kind: 'drt', label: 'drt·归档' },
    ])
    const bySlug = new Map(scenes.map(s => [s.slug, s]))
    assert.equal(isArchivedScene(bySlug.get('drt_b')), true, '归档根下的场 = 已归档')
    assert.equal(isArchivedScene(bySlug.get('drt_a')), false, '工作区根下的场 = 在飞')
    assert.equal(isArchivedScene(undefined), false, '无场（空仓 --latest）不标注')
    assert.equal(isArchivedScene({ label: null }), false, 'label 缺席不猜')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('多场扫描：drt_ 前缀过滤 + ad-hoc 全收 + mtime 降序', () => {
  const root = mktmp()
  try {
    const rw = join(root, 'rw')
    const ah = join(root, 'ah')
    mkdirSync(join(rw, 'drt_b'), { recursive: true })
    mkdirSync(join(rw, 'drt_a'), { recursive: true })
    writeFileSync(join(rw, 'README.md'), 'x') // 文件非 run 场，排除
    mkdirSync(join(ah, 'adhoc-x'), { recursive: true })
    const t = Date.now() / 1000
    utimesSync(join(rw, 'drt_a'), t - 100, t - 100)
    utimesSync(join(rw, 'drt_b'), t - 10, t - 10)
    utimesSync(join(ah, 'adhoc-x'), t - 50, t - 50)
    const scenes = listScenes([
      { dir: rw, kind: 'drt', label: 'drt' },
      { dir: ah, kind: 'ad-hoc', label: 'ad-hoc·无契约' },
    ])
    assert.deepEqual(scenes.map(s => s.slug), ['drt_b', 'adhoc-x', 'drt_a'])
    assert.deepEqual(scenes.map(s => s.kind), ['drt', 'ad-hoc', 'drt'])
    assert.equal(listScenes([{ dir: join(root, 'nope'), kind: 'drt', label: 'drt' }]).length, 0) // 根缺席 fail-soft
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('场内进度与步骤推导：final/review 双命名容纳 + 流程语义', () => {
  const root = mktmp()
  try {
    const run = join(root, 'drt_x')
    mkdirSync(run, { recursive: true })
    for (const f of ['question.md', 'topics.md', 'leads.md', 'findings.md']) writeFileSync(join(run, f), 'x')
    mkdirSync(join(run, 'evidence'))
    writeFileSync(join(run, 'evidence', 'a.md'), 'x')
    writeFileSync(join(run, 'review-critic.md'), 'readiness: PASS') // 化石命名
    mkdirSync(join(run, 'final'))
    writeFileSync(join(run, 'final', 'v1.md'), 'x')
    writeFileSync(join(run, 'final', 'v2.md'), 'x')
    writeFileSync(join(run, 'final', 'v9.md'), 'x')
    writeFileSync(join(run, 'final', 'v10.md'), 'x')
    const st = sceneState(run)
    assert.equal(st.lastStep, 'final')
    assert.equal(st.done, 7)
    const m = buildModel(run)
    assert.deepEqual(m.final, { file: 'final/v10.md', versioned: true }) // 最大数值版号 = 当前版
    assert.ok(m.review !== null)
    assert.equal(m.review.readiness, 'PASS')
    const steps = deriveStep(m)
    const finalStep = steps.find(s => s.key === 'final')
    const questionStep = steps.find(s => s.key === 'question')
    assert.ok(finalStep !== undefined && questionStep !== undefined)
    assert.equal(finalStep.state, 'current')
    assert.equal(questionStep.state, 'done')
    // 有合法 delivered.json 时，buildModel 标 delivered=true 且 deriveStep 将 final 推为 done
    writeFileSync(join(run, 'delivered.json'), JSON.stringify({
      version: 1,
      slug: 'x',
      acceptedAt: '2026-12-03T00:00:00Z',
      gate: { status: 'PASS' },
      present: { path: 'drt_x/final/v10.md', version: 10 },
      final: { version: 10 },
    }))
    const deliveredModel = buildModel(run)
    assert.equal(deliveredModel.delivered, true)
    assert.equal(deriveStep(deliveredModel).find(s => s.key === 'final')?.state, 'done')
    // final.md 化石命名同样容纳
    const run2 = join(root, 'drt_y')
    mkdirSync(run2, { recursive: true })
    writeFileSync(join(run2, 'final.md'), 'x')
    const run2Model = buildModel(run2)
    assert.ok(run2Model.final !== null)
    assert.equal(run2Model.final.versioned, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('HITL 等待检测：v4 未答 ask 等待；匹配 callId 的 v3 答案/取消结果关闭', () => {
  const root = mktmp()
  try {
    const sess = join(root, 'sessions', '--x-research-workspace--')
    // 夹具对齐真实日志格式：逐次 append 的 zstd 多帧拼接（一次写入一帧；DSH 实测 357 帧/639 行）
    // ——帧构造正本 = tests/fixtures/events.ts 的 writeZstdLog。
    const mk = (id: string, lineGroups: Array<string | Buffer | ReadonlyArray<unknown>>, generation = 'v4') => {
      const d = join(sess, id)
      mkdirSync(d, { recursive: true })
      writeZstdLog(join(d, `session.${generation}.jsonl.zstd`), lineGroups)
    }
    const t = Date.now()
    const ask = (id: string, time: number) => toolCall({ callId: id, name: 'ask_user_question', arguments: '{}', time })
    mk('session-waiting', [
      [{ type: 'session', time: t - 60000 }, { type: 'turn/start', time: t - 50000 }],
      [ask('c1', t - 30000)], // 最后一帧 = 未答 ask → 等待
    ])
    mk('session-answered', [
      [{ type: 'tool/call', time: t - 30000, data: { callId: 'c1', name: 'ask_user_question', arguments: '{}' } },
        { type: 'tool/result', time: t - 10000, data: { message: { role: 'user', source: { kind: 'tool', callId: 'c1' }, content: [{ type: 'tool-result', toolCallId: 'c1', content: 'answer' }] } } }],
    ], 'v3')
    mk('session-cancelled', [
      [{ type: 'tool/call', time: t - 30000, data: { callId: 'c2', name: 'ask_user_question', arguments: '{}' } },
        { type: 'tool/result', time: t - 5000, data: { message: { role: 'user', source: { kind: 'tool', callId: 'c2' }, content: [{ type: 'tool-result', toolCallId: 'c2', content: 'cancelled' }], isError: true } } }],
    ], 'v3')
    // 反证夹具：**冒烟工作区**组里的同形挂起**不得**被投影（run 投影只扫 run 工作区）
    const smoke = join(root, 'sessions', '--x-runtime-smoke-workspace--')
    mkdirSync(join(smoke, 'session-smoke'), { recursive: true })
    writeZstdLog(join(smoke, 'session-smoke', 'session.v4.jsonl.zstd'), [[ask('cs', t - 40000)]])
    const waiting = detectHitlWait(join(root, 'sessions'), { maxAgeMs: 3600 * 1000 })
    assert.equal(waiting.length, 1)
    assert.ok(waiting[0] !== undefined)
    assert.equal(waiting[0].session, 'waiting')
    assert.equal(waiting[0].since, new Date(t - 30000).toISOString())
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('HITL 公共投影：timed pending 与元数据/agent 后续事件不关闭；新代坏尾不回退旧代（BUG-012）', () => {
  const root = mktmp()
  try {
    const t = Date.now()
    const ask = { type: 'tool/call', time: t, data: { callId: 'c', name: 'ask_user_question' } }
    const pending = (generation: 'v3' | 'v4') => ({ type: 'tool/result', data: { message: generation === 'v3'
      ? { role: 'user', source: { kind: 'tool', callId: 'c' }, content: [{ type: 'tool-result', toolCallId: 'c', content: [{ type: 'text', text: '{"pending":true}' }] }] }
      : { role: 'tool', toolCallId: 'c', content: [{ type: 'text', text: '{"pending":true}' }] } } })
    const put = (id: string, generation: 'v3' | 'v4', events: ReadonlyArray<unknown>) => {
      const dir = join(root, '--x-research-workspace--', `session-${id}`)
      mkdirSync(dir, { recursive: true })
      return writeZstdLog(join(dir, `session.${generation}.jsonl.zstd`), [events])
    }
    for (const generation of ['v3', 'v4'] as const) {
      put(generation, generation, [ask, pending(generation), { type: 'assistant/message' }, { type: 'session/title' }, { type: 'turn/end' }])
    }
    put('closed', 'v3', [ask])
    // BUG-900：vendor 的 settle 判据 = source.kind === 'user-question-reply'（普通 user 消息不清 pending）。
    put('closed', 'v4', [ask, pending('v4'), { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'c' } } }])
    put('broken', 'v3', [ask])
    const broken = put('broken', 'v4', [ask])
    writeZstdLog(broken, [[ask], Buffer.from([0x28, 0xb5])]) // 坏尾帧 = 原始字节帧原样入列
    const linkedOld = put('linked', 'v3', [ask])
    // 路径构造而非字符串手术：`replace('v3','v4')` 会误命中 mkdtemp 随机目录名里的 'v3'
    // 子串（实测偶发 ENOENT：目录名 dash-v3… 被替换成不存在的 dash-v4…）
    symlinkSync(join(root, 'missing-log-target'), join(dirname(linkedOld), 'session.v4.jsonl.zstd'))
    put('cancel-only', 'v4', [ask, { type: 'session/cancel' }])
    const waiting = detectHitlWait(root)
    // 2026-11-24（BUG-434）：尾帧坏 = 崩溃形态，读取器保留可用前缀并标 truncatedTail——
    // broken 会话的 ask 在前缀里，必须照常投影为挂起（旧期望把它整份跳过，恰是崩溃现场盲掉）。
    // 「不回退旧代」仍成立：日志选择只取 canonical 代，前缀来自 v4 本身，不是 v3 的旧事件。
    assert.deepEqual(waiting.map(w => w.session).sort((a, b) => a.localeCompare(b)), ['broken', 'cancel-o', 'v3', 'v4'])
    assert.ok(waiting.every(w => w.since === new Date(t).toISOString()))
    assert.deepEqual(detectHitlWait(root, { maxAgeMs: -1000 }), [], '过期日志不投影')
    assert.deepEqual(detectHitlWait(join(root, 'missing')), [], '缺席日志 fail-soft')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('deriveStep 保留 dashboard 内容解析语义，sceneState.done 保留文件计数', () => {
  const empty: RunModel = {
    runDir: '',
    slug: '',
    generatedAt: '',
    missing: [],
    question: null,
    topics: [],
    evidence: [],
    leads: [],
    findings: [],
    review: null,
    final: null,
    delivered: false,
    journal: [],
    stats: { evidence: 0, drafts: 0, lastModified: null },
  }
  assert.deepEqual(deriveStep(empty).map(s => [s.label, s.state]), [
    ['立项', 'pending'], ['组队', 'pending'], ['侦察', 'pending'], ['挖掘', 'pending'],
    ['综合', 'pending'], ['审查', 'pending'], ['交付', 'pending'],
  ])
  // 内容未解析全 null 的 question 对象仍算「立项在场」——deriveStep 判定在场性，不判定内容。
  const blankQuestion = { question: null, purpose: null, profile: null, depth: null, decisions: 0 }
  assert.deepEqual(deriveStep({ ...empty, question: blankQuestion }).map(s => s.state), ['done', 'current', 'pending', 'pending', 'pending', 'pending', 'pending'])
  const lastStep = deriveStep({ ...empty, final: { file: 'final.md', versioned: false } }).at(-1)
  assert.ok(lastStep !== undefined)
  assert.equal(lastStep.state, 'current')
  const root = mktmp()
  try {
    writeFileSync(join(root, 'final.md'), '# Final\n')
    assert.deepEqual(sceneState(root), { lastStep: 'final', done: 1 }, '仅 final 在场不能算前六步完成')
    rmSync(join(root, 'final.md'))
    writeFileSync(join(root, 'question.md'), '# Question\n')
    assert.deepEqual(sceneState(root), { lastStep: 'team', done: 2 }, '组队在场性随立项计数')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('D28 桶标签：archive 是归档桶、_abandoned 是停放桶，都不当状态证明', () => {
  assert.equal(isArchivedScene({ label: 'drt·归档' }), true)
  assert.equal(isArchivedScene({ label: 'drt·停放' }), false)
  assert.equal(isParkedScene({ label: 'drt·停放' }), true)
  assert.equal(isParkedScene({ label: 'drt' }), false)
})

test('D28 总表：_abandoned/ 作为停放场被 listScenes 列出（不再从总表消失）', () => {
  const root = mktmp()
  try {
    const rw = join(root, 'rw')
    const ab = join(root, '_abandoned')
    mkdirSync(join(rw, 'drt_a'), { recursive: true })
    mkdirSync(join(ab, 'drt_p'), { recursive: true })
    const scenes = listScenes([
      { dir: rw, kind: 'drt', label: 'drt' },
      { dir: ab, kind: 'drt', label: 'drt·停放' },
    ])
    assert.deepEqual(scenes.map(s => s.slug).sort(), ['drt_a', 'drt_p'])
    assert.equal(isParkedScene(scenes.find(s => s.slug === 'drt_p')), true)
    assert.equal(isArchivedScene(scenes.find(s => s.slug === 'drt_p')), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-11-23：BUG-402——真实中文 run 依 SKILL 模板写全角冒号（`## F1：…`、`- 支撑证据：…`、
// `- gap：supported`、`## T1：…`、`## 方向：…`），旧正则只认半角 `:` → findings/topics/leads 全 0 且
// synthesis 误判 pending。红配方：把 `[:：]` 改回 `:`。
test('BUG-402 findings/topics/leads 兼容全角「：」；deriveStep 不再误判 synthesis pending', () => {
  const root = mktmp()
  try {
    writeFileSync(join(root, 'question.md'), '## 研究问题（定稿）\n问题\n\n## HITL1 Alignment Snapshot\n- 研究类型：exploratory_map\n- 深度与篇幅：标准报告\n')
    writeFileSync(join(root, 'topics.md'), '## T1：主题一\n- must_answer:\n  - 子问题 a\n  - 子问题 b\n\n## T2: 主题二\n- must_answer:\n  - 子问题 c\n')
    writeFileSync(join(root, 'leads.md'), '## 方向：官方定价\n- 状态：建议挖深\n- 支持来源：官方页（A）\n\n## 方向: 第三方对比\n- 状态：已排除（单一二手来源）\n')
    writeFileSync(join(root, 'findings.md'), '## F1：核心结论\n- 支撑证据：evidence/e1.md\n- gap：supported\n\n## F2: 第二条\n- 支撑证据：evidence/e2.md\n- gap：partial\n')
    const model = buildModel(root)
    assert.equal(model.topics.length, 2)
    assert.ok(model.topics[0] !== undefined)
    assert.equal(model.topics[0].questions, 2)
    assert.equal(model.leads.length, 2)
    assert.ok(model.leads[0] !== undefined && model.leads[1] !== undefined)
    assert.equal(model.leads[0].status, 'dig')
    assert.equal(model.leads[1].status, 'excluded')
    assert.equal(model.findings.length, 2)
    assert.ok(model.findings[0] !== undefined)
    assert.equal(model.findings[0].gap, 'supported')
    assert.deepEqual(model.findings[0].evidence, ['evidence/e1.md'])
    assert.ok(model.question !== null)
    assert.equal(model.question.profile, 'exploratory_map')
    assert.equal(model.question.depth, '标准报告')
    const synth = deriveStep(model).find(s => s.label === '综合')
    assert.ok(synth !== undefined)
    assert.notEqual(synth.state, 'pending', '综合已产出却仍判 pending')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：BUG-1131 — run-dashboard HTML XSS 转义、javascript: URL 拦截、Object.hasOwn、日期容错与末行 web.log token。
test('BUG-1131 run-dashboard：转义 readiness/state XSS，拦截 javascript: URL，gap/quality 原型安全，取末行 guiBase', async () => {
  const { readGuiBase } = await import('../../../checks/lib/analyze/run-dashboard-core.ts')
  const fs = await import('node:fs')
  const os = await import('node:os')
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'dash-1131-'))
  try {
    const logPath = join(dir, 'web.log')
    fs.writeFileSync(logPath, 'dsh web: http://127.0.0.1:1111/?t=old\ndsh web: http://127.0.0.1:2222/?t=fresh\n')
    assert.equal(readGuiBase(logPath), 'http://127.0.0.1:2222/?t=fresh', 'BUG-1131：readGuiBase 应取最后一条匹配 URL')
    for (const protoKey of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      assert.equal(gapStats([{ id: 'F1', conclusion: 'x', gap: protoKey, evidence: [] }]).supported, 0, `原型键 ${protoKey} 不得污染 gapStats`)
    }
    const html = renderHtml({
      runDir: dir,
      slug: 'demo',
      question: null,
      review: { readiness: '<script>xss</script>', critical: 0, major: 0, minor: 0 },
      journal: [],
      missing: [],
      topics: [],
      leads: [],
      evidence: [],
      stats: { evidence: 0, drafts: 0 },
      generatedAt: '2026-12-23T00:00:00Z',
      findings: [],
      guiBase: 'javascript:alert(1)',
      hitlWait: [{ session: 's1', since: '2026-12-23T00:00:00Z' }],
      scenes: [{ dir, slug: 's', kind: 'drt', label: 'l', mtimeMs: Number.NaN, state: { done: 1, lastStep: null } }],
    } as never)
    assert.equal(html.includes('<script>xss</script>'), false, 'BUG-1131：readiness 必须转义')
    assert.equal(html.includes('href="javascript:'), false, 'BUG-1131：guiBase 必须拒绝 javascript: scheme')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('C4.3 run-dashboard：多 topic 证据卡 [T1, T2] 双计入且缺口卡不冒充有效证据', () => {
  const root = mktmp()
  try {
    mkdirSync(join(root, 'evidence'), { recursive: true })
    writeFileSync(join(root, 'topics.md'), '# Topics\n\n## T1: 芯片供给\n- must_answer:\n  - 产能\n\n## T2: 生态兼容\n- must_answer:\n  - 算子\n')
    writeFileSync(join(root, 'evidence', 'cross-t1t2.md'), [
      '---',
      'source_url: https://example.org/report',
      'retrieved_at: 2026-12-26',
      'quality: A',
      'found_by: analyst',
      'supports: [T1, T2]',
      'lens: official',
      'source_tier: primary',
      'publisher: example.org',
      '---',
      '',
      '## 原文摘录',
      '> quote',
    ].join('\n'))
    writeFileSync(join(root, 'evidence', 'gap-t2.md'), [
      '---',
      'source_url: https://example.org/gap',
      'retrieved_at: 2026-12-26',
      'quality: B',
      'found_by: analyst',
      'supports: T2',
      'lens: official',
      'source_tier: secondary',
      'publisher: example.org',
      '---',
      '',
      '# 缺口卡 — T2',
      '本卡不承载任何结论。',
    ].join('\n'))
    const m = buildModel(root)
    const rows = topicEvidenceMatrix(m.topics, m.evidence)
    assert.equal(rows.find(r => r.topic === 'T1')?.count, 1, 'supports: [T1, T2] 必须计入 T1')
    assert.equal(rows.find(r => r.topic === 'T2')?.count, 1, 'supports: [T1, T2] 必须计入 T2 且排除缺口卡')
    assert.equal(rows.find(r => r.topic === 'T2')?.dist.A, 1)
    assert.equal(rows.find(r => r.topic === 'T2')?.dist.B, 0, '缺口卡不得计入质量分布')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
