// research-brief-contract.spec.ts — HITL1 typed 输入与 Strategy 派生行的 keyless 源面合同。
// 为什么读文件：这些是模型可见文本，组件/门禁不解析它们；用源面断言钉住「三问仍三问、
// source/output 落格、plan 头有派生策略行」，行为证据仍归 L1/L4-lite。
// 反证：删掉任一 typed 落格句或 plan 的策略行 → 本例红。

import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseBriefDocument } from '../../../packages/deep-research-pack/src/lib/run/brief-schema.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SKILL = join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'SKILL.md')
const PROTOCOL_GUIDE = join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'references', 'protocol-guide.md')
const LIBRARY_GUIDE = join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'references', 'method-library-guide.md')
const PLAN = join(ROOT, 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'plan.md')
const LEAD = join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml')

test('research-brief：三问带 output/source typed 落格，不新增第四问', () => {
  const skill = readFileSync(SKILL, 'utf8')
  assert.match(skill, /输出形态/)
  assert.match(skill, /families = official/)
  assert.match(skill, /protocol\.output\.shape/)
  assert.match(skill, /protocol\.source_scope/)
  assert.match(skill, /不新增\s*第四问/)
})

test('research-brief：项目默认被消费（项目默认 / Lead 判断 / 用户本次三分）', () => {
  const skill = readFileSync(SKILL, 'utf8')
  assert.match(skill, /research:defaults/, '未点名项目默认注入段')
  assert.match(skill, /项目默认/, '未要求标「项目默认」')
  assert.match(skill, /Lead 判断/, '未要求自动维度标「Lead 判断」')
  assert.match(skill, /用户本次/, '未记录用户本次覆盖')
  assert.match(skill, /\{\{默认偏好\}\}|〔默认偏好〕/, '方法默认未进消费链')
  assert.match(skill, /不新增\s*第四问/)
})

test('lead persona：HITL1 三问卡把 output/source 写进选项，quick 也照发', () => {
  const lead = readFileSync(LEAD, 'utf8')
  assert.match(lead, /深度与篇幅 \+ 输出形态/)
  assert.match(lead, /时间口径与语言 \+ 来源范围/)
  assert.match(lead, /quick_factual 也照发/)
})

test('plan 模板：头含派生策略行（通道/worker/门/预算）', () => {
  const plan = readFileSync(PLAN, 'utf8')
  assert.match(plan, /^> - 策略:/m)
  assert.match(plan, /通道=/)
  assert.match(plan, /worker=/)
  assert.match(plan, /预算=/)
})

test('Goal A（D2/D6）：五种说法纪律、同轮正文回读、quick_factual 3行、kind=library 接通与窄写库工具', () => {
  const skill = readFileSync(SKILL, 'utf8')
  const protocolGuide = readFileSync(PROTOCOL_GUIDE, 'utf8')
  const libraryGuide = readFileSync(LIBRARY_GUIDE, 'utf8')
  const lead = readFileSync(LEAD, 'utf8')

  for (const label of ['盖住了', '无可执行约束', '想拿掉底线', '两处来源打架', '说的是另一道题']) {
    assert.ok(skill.includes(label), `research-brief 缺少五种说法条目：${label}`)
  }
  assert.match(skill, /≤6\s*行回读/, '普通 run 带口头规矩须声明同轮 ≤6 行正文回读')
  assert.match(skill, /3\s*行回读/, 'quick_factual 带口头规矩须声明派工前 3 行回读')
  assert.match(skill, /必须在\s*`?text`?\s*正文块实际输出/, '必须明示在 text 正文块实际输出回读，不可只留思考过程')
  assert.match(skill, /按计划开跑\(Recommended\)[^\n]*description/, '计划确认卡 按计划开跑 description 须承载已挂兜底摘要')
  assert.match(skill, /选项 label 中\*\*禁止出现\*\*「中文\/英文\/中英」/, '项目默认选项 label 禁止混入语言词')
  assert.match(skill, /不自动写\s*`?method-library\.md`?/, '计划确认卡点头开跑不得自动写库')
  assert.match(skill, /method\.kind:\s*"library"/, 'skill 须明确教写 method.kind: "library"')
  assert.match(skill, /library_name/, 'skill 须教写 library_name')
  assert.match(skill, /method\.adjustments/, 'skill 须教写 method.adjustments')
  assert.match(skill, /lead_method_library_save/, 'skill 须指引调用 lead_method_library_save')
  assert.match(protocolGuide, /`library`/, 'protocol-guide 须写明 method.kind=library')
  assert.match(libraryGuide, /lead_method_library_set_default/, 'method-library-guide 须写明窄工具')
  assert.match(libraryGuide, /lead_method_library_remove/, 'method-library-guide 须写明删库窄工具')
  assert.match(lead, /lead_method_library_\*/, 'lead persona 须呼应窄写库工具')
  assert.match(lead, /lead-method-library-tool/, 'lead.patch.yml 须挂载 lead-method-library-tool')

  for (const [label, text] of [['SKILL', skill], ['protocol-guide', protocolGuide], ['method-library-guide', libraryGuide], ['lead.patch.yml', lead]] as const) {
    assert.equal(text.includes('钉子'), false, `${label} 不得使用原型词「钉子」`)
  }
})

// 负例留证 2026-12-21：BUG-917——parseBriefDocument 对非法枚举/类型静默改写（stance→mixed、verifiedCount:"12"→0、blindspot status→unavailable）。
// 红配方：把 parseStance/parseBlindspotStatus/verifiedCount 退回「无效给默认」→ 本例 ok:true 红。
test('BUG-917 parseBriefDocument：非法枚举/类型显式报错，缺席可选字段仍用默认', () => {
  const base = {
    schemaVersion: 1,
    title: 'T',
    subtitle: 'S',
    thesis: { headline: 'H', verdict: 'V', stance: 'split' },
    kpis: [],
    tensions: [],
    comparisons: [],
    decisions: [],
    boundaries: { verifiedCount: 12, blindspots: [] },
  }
  assert.equal(parseBriefDocument(JSON.stringify(base)).ok, true, '合法基线')

  const badStance = { ...base, thesis: { ...base.thesis, stance: 'bullish' } }
  const badCount = { ...base, boundaries: { ...base.boundaries, verifiedCount: '12' } }
  const badStatus = {
    ...base,
    boundaries: {
      ...base.boundaries,
      blindspots: [{ topic: 'T1', status: 'made_up', reason: 'r', detail: 'd' }],
    },
  }
  for (const [label, bad, field] of [
    ['stance', badStance, /stance/],
    ['verifiedCount', badCount, /verifiedCount/],
    ['blindspot status', badStatus, /status/],
  ] as const) {
    const parsed = parseBriefDocument(JSON.stringify(bad))
    assert.equal(parsed.ok, false, `${label} 非法必须 ok:false`)
    if (!parsed.ok) assert.match(parsed.error, field, `${label} 的 error 须指明字段`)
  }

  // 负控：缺席可选字段仍按现状默认
  const absent = parseBriefDocument(JSON.stringify({
    ...base,
    thesis: { headline: 'H', verdict: 'V' },
    boundaries: { blindspots: [] },
  }))
  assert.equal(absent.ok, true)
  if (absent.ok) {
    assert.equal(absent.value.thesis.stance, 'mixed')
    assert.equal(absent.value.boundaries.verifiedCount, 0)
  }
  const absentStatus = parseBriefDocument(JSON.stringify({
    ...base,
    boundaries: { verifiedCount: 1, blindspots: [{ topic: 'T1', reason: 'r', detail: 'd' }] },
  }))
  assert.equal(absentStatus.ok, true)
  if (absentStatus.ok) assert.equal(absentStatus.value.boundaries.blindspots[0]?.status, 'unavailable')
})

// 负例留证 2026-12-22：BUG-1044 — brief-schema 对错型/越界/小数/非字符串 cells 静默强转并造成错列。
test('BUG-1044 parseBriefDocument：拒绝非数组 tensions、越界 barPct、非字符串 cells、负数 verifiedCount 与小数 reviewRounds', () => {
  const base = {
    schemaVersion: 1,
    title: 'T',
    thesis: { headline: 'H', verdict: 'V' },
    kpis: [],
    comparisons: [{ title: 't', columns: ['A', 'B', 'C'], rows: [{ name: 'r', barPct: 50, cells: ['x', 'y', 'z'] }] }],
    boundaries: { verifiedCount: 1, reviewRounds: 2 },
  }
  assert.equal(parseBriefDocument(JSON.stringify(base)).ok, true, '合法基线通过')
  const cases: readonly [string, unknown][] = [
    ['tensions', { ...base, tensions: 'NOT_AN_ARRAY' }],
    ['barPct>100', { ...base, comparisons: [{ title: 't', columns: ['A'], rows: [{ name: 'r', barPct: 999 }] }] }],
    ['barPct<0', { ...base, comparisons: [{ title: 't', columns: ['A'], rows: [{ name: 'r', barPct: -1 }] }] }],
    ['cells non-string', { ...base, comparisons: [{ title: 't', columns: ['A', 'B', 'C'], rows: [{ name: 'r', cells: ['x', 42, 'z'] }] }] }],
    ['columns non-string', { ...base, comparisons: [{ title: 't', columns: ['A', 9], rows: [{ name: 'r' }] }] }],
    ['verifiedCount<0', { ...base, boundaries: { verifiedCount: -5 } }],
    ['reviewRounds decimal', { ...base, boundaries: { reviewRounds: 2.9 } }],
  ]
  for (const [label, payload] of cases) {
    assert.equal(parseBriefDocument(JSON.stringify(payload)).ok, false, `${label} 必须 ok:false`)
  }
})
