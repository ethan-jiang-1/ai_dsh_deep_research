// client 纯逻辑直测（W0-4 / S1）——测试资产围栏研究点名的 6 个无直测/无路径件：
// `lead-prompt`、`research-graph/format`、`method-library/{coach-prompts,operation-prompts}`、
// `research-config/section-labels`、`defaults/labels`。
//
// 为什么需要：这些件要么进模型请求（coach/operation 指令），要么决定用户可见文案/短标签
// （format/section-labels/defaults-labels），要么决定 steer→queue 的发送语义（lead-prompt）。
// 它们此前只被组件或真浏览器慢档间接覆盖；组件一改，判据就漂。这里全部走纯函数直测，
// 不引 DOM、不引 React、不碰慢档。
//
// 边界：不测 React 组件/hook 的渲染与生命周期（归 `client-load` 与后续 hook harness）；
// `defaults/labels` 的表与 `research-defaults` 的枚举数组对账，防「新枚举值没标签」。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createLeadPrompt, type LeadPromptRemote } from '../../../packages/deep-research-pack/src/client/contract/lead-prompt.ts'
import { shortLabel, severityIcon } from '../../../packages/deep-research-pack/src/client/research-graph/format.ts'
import { coachContextOf, coachStartAction, manualEditPrompt } from '../../../packages/deep-research-pack/src/client/method-library/coach-prompts.ts'
import { saveOperationInstruction, removeOperationInstruction, setDefaultOperationInstruction, clearDefaultOperationInstruction } from '../../../packages/deep-research-pack/src/client/method-library/operation-prompts.ts'
import { DEPTH_LABEL, SHAPE_LABEL, FAMILY_LABEL, AUTHORITY_LABEL, RECENCY_LABEL } from '../../../packages/deep-research-pack/src/client/defaults/labels.ts'
import { splitDisplayClauses } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { EFFORT_BANDS, OUTPUT_SHAPES, SOURCE_FAMILIES, AUTHORITIES, RECENCIES } from '../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
import type { LibraryEntry } from '../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import type { RunSourceCandidate } from '../../../packages/deep-research-pack/src/client/method-library/index.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const S1 = SessionId('s1')
const S2 = SessionId('s2')

interface PromptCall {
  readonly requestId: string
  readonly sessionId: SessionId
  readonly content: readonly { readonly type: 'text'; readonly text: string }[]
  readonly mode: string
}

function isPromptCall(value: unknown): value is PromptCall {
  return typeof value === 'object'
    && value !== null
    && 'mode' in value
    && 'sessionId' in value
    && 'requestId' in value
    && 'content' in value
}

type PromptResponse = { readonly ok: boolean; readonly error?: unknown } | Error

function leadHarness(responses: PromptResponse[]) {
  const calls: PromptCall[] = []
  const remote: LeadPromptRemote = {
    async prompt(input) {
      assert.ok(isPromptCall(input))
      calls.push(input)
      const next = responses.shift()
      if (next instanceof Error) throw next
      return next ?? { ok: false, error: 'missing mock response' }
    },
  }
  return { calls, ...createLeadPrompt(remote, key => `t:${key}`) }
}

test('lead-prompt：steer 成功 → 只发一次 steer，回执 leadSent', async () => {
  const { calls, sendInstruction } = leadHarness([{ ok: true }])
  const result = await sendInstruction(S1, 'hello')
  assert.deepEqual(result, { ok: true, detail: 't:leadSent' })
  assert.equal(calls.length, 1)
  const [call0] = calls
  assert.ok(call0 !== undefined)
  assert.equal(call0.mode, 'steer')
  assert.equal(call0.sessionId, S1)
  assert.deepEqual(call0.content, [{ type: 'text', text: 'hello' }])
  assert.match(call0.requestId, UUID)
})

test('lead-prompt：steer 失败 → 降级 queue；两次失败 → ok:false 带 error', async () => {
  const { calls, sendInstruction } = leadHarness([{ ok: false, error: 'busy' }, { ok: true }])
  assert.deepEqual(await sendInstruction(S1, 'hello'), { ok: true, detail: 't:leadSent' })
  assert.deepEqual(calls.map(c => c.mode), ['steer', 'queue'])

  const failed = leadHarness([{ ok: false, error: 'one' }, { ok: false, error: 'two' }])
  assert.deepEqual(await failed.sendInstruction(S2, 'x'), { ok: false, detail: 'two' })
})

test('lead-prompt：remote 抛错 → ok:false，不伪装成功', async () => {
  const { sendInstruction } = leadHarness([new Error('boom')])
  assert.deepEqual(await sendInstruction(S1, 'hello'), { ok: false, detail: 'Error: boom' })
})

test('research-graph/format：短标签折叠空白、按 max 截断并加省略号；severity 图标三态', () => {
  assert.equal(shortLabel('  a   b\n c  '), 'a b c')
  assert.equal(shortLabel('x'.repeat(30), 15), `${'x'.repeat(14)}…`)
  assert.equal(shortLabel('short', 15), 'short')
  assert.equal(shortLabel('   ', 15), '')
  assert.equal(severityIcon('critical'), '✕')
  assert.equal(severityIcon('warning'), '⚠')
  assert.equal(severityIcon('info'), '·')
})

test('coach-prompts：上下文带库/草稿/内置/研究来源；来源类型决定首问；手改只带勾选字段', () => {
  const sections = { source: 'a', verify: 'b', report: 'c', limit: 'd' }
  const base = { text: null, draft: null, draftRevision: 0, selectedBuiltinSource: null, selectedRunSource: null }
  const empty = coachContextOf(base)
  assert.match(empty, /当前方法库（method-library\.md）：\n（未加载）/)
  assert.match(empty, /当前草稿（版本 0）：\n（新建：六字段为空）/)
  assert.match(empty, /内置参考/)
  assert.doesNotMatch(empty, /用户选择的/)

  const full = coachContextOf({
    text: '## 方法A\n- 找来源: a',
    draft: { name: '方法A', sections, provenance: null, legacyText: null },
    draftRevision: 3,
    selectedBuiltinSource: { name: '内置A', sections, provenance: null, isDefault: false, legacyText: null },
    selectedRunSource: {
      name: 'RunA',
      finalPath: 'final.md',
      question: { kind: 'ok', eof: true, text: 'Q' },
      deliverable: { kind: 'ok', eof: false, text: 'D' },
      eligible: true,
      status: 'delivered',
    },
  })
  assert.match(full, /当前草稿（版本 3）/)
  assert.match(full, /用户选择的内置参考（只读）：内置A/)
  assert.match(full, /用户选择的已完成研究：RunA/)
  assert.match(full, /研究问题预览（eof=true）：\nQ/)
  assert.match(full, /交付物预览（eof=false）：\nD/)

  assert.match(coachStartAction(null, null), /从零开始/)
  const builtinEntry: LibraryEntry = {
    name: '内置A',
    sections,
    provenance: null,
    legacyText: null,
    isDefault: false,
  }
  const builtinAction = coachStartAction(null, builtinEntry)
  assert.match(builtinAction, /内置参考“内置A”/)
  assert.match(builtinAction, /保留内置写法/)
  assert.match(builtinAction, /零实质修改仅改名/)
  const runCandidate: RunSourceCandidate = {
    name: 'RunA',
    finalPath: 'drt_run-a/final/v1.md',
    question: { kind: 'ok', text: 'Q', eof: true },
    deliverable: { kind: 'ok', text: 'D', eof: true },
    eligible: true,
    status: 'ready',
  }
  assert.match(coachStartAction(runCandidate, null), /已完成研究“RunA”/)

  const manual = manualEditPrompt({ name: '方法A', sections, provenance: null, legacyText: null }, new Set(['name', 'source']))
  assert.match(manual, /【用户手改，以下值以用户为准，不要覆盖】/)
  assert.match(manual, /名称：方法A/)
  assert.match(manual, /找来源：a/)
  assert.doesNotMatch(manual, /怎么核实/)
})

test('operation-prompts：写库指令逐字含动作/工具/operation 契约；四种指令不混', () => {
  const entry = '## 方法A\n- 找来源: a'
  const create = saveOperationInstruction({ name: '方法A', entryText: entry, setDefault: true, mode: 'new' })
  assert.match(create, /保存方法「方法A」/)
  assert.match(create, /动作：新建/)
  assert.match(create, /defaultAction=set/)
  assert.match(create, /method_library_upsert/)
  assert.match(create, /```method-draft\n## 方法A\n- 找来源: a\n```/)

  const update = saveOperationInstruction({ name: '方法A', entryText: entry, setDefault: false, mode: 'edit' })
  assert.match(update, /动作：更新/)
  assert.match(update, /defaultAction=preserve/)

  assert.match(removeOperationInstruction('方法A'), /method_library_remove/)
  assert.match(setDefaultOperationInstruction('方法A'), /method_library_set_default/)
  assert.match(setDefaultOperationInstruction('方法A'), /action=set/)
  assert.match(clearDefaultOperationInstruction(), /action=clear/)
  assert.match(clearDefaultOperationInstruction(), /不传 name/)
})

function assertEnumLabelCoverage<K extends string>(
  table: Readonly<Record<K, string>>,
  values: readonly K[],
): void {
  assert.deepEqual(Object.keys(table).sort(), [...values].sort())
  for (const value of values) assert.equal(typeof table[value], 'string')
}

test('defaults/labels：五张标签表与 enum 数组一一覆盖，无缺无多', () => {
  assertEnumLabelCoverage(DEPTH_LABEL, EFFORT_BANDS)
  assertEnumLabelCoverage(SHAPE_LABEL, OUTPUT_SHAPES)
  assertEnumLabelCoverage(FAMILY_LABEL, SOURCE_FAMILIES)
  assertEnumLabelCoverage(AUTHORITY_LABEL, AUTHORITIES)
  assertEnumLabelCoverage(RECENCY_LABEL, RECENCIES)
})

test('splitDisplayClauses：顶层中英文分号折条，跳过括号内分号且保留原文语义', () => {
  assert.deepEqual(splitDisplayClauses(''), [])
  assert.deepEqual(splitDisplayClauses('单句无分号。'), ['单句无分号'])
  assert.deepEqual(
    splitDisplayClauses('不做排行榜式绝对排名；不把未覆盖说成不存在；不做无时间窗的预测。'),
    ['不做排行榜式绝对排名', '不把未覆盖说成不存在', '不做无时间窗的预测'],
  )
  // 括号内分号负控（源自投研尽调-示范真实语料）：不得把法规括号拦腰斩断
  const demo = '先对齐口径——会计年度（A 股＝公历 1 月 1 日至 12 月 31 日；美股改财年按 17 CFR 240.13a-10 出过渡期报告）；非 GAAP 指标须与最可比 GAAP 等量呈现。'
  assert.deepEqual(splitDisplayClauses(demo), [
    '先对齐口径——会计年度（A 股＝公历 1 月 1 日至 12 月 31 日；美股改财年按 17 CFR 240.13a-10 出过渡期报告）',
    '非 GAAP 指标须与最可比 GAAP 等量呈现',
  ])
  // 英文分号 + 空格同样支持且跳过圆括号内分号
  assert.deepEqual(
    splitDisplayClauses('Verify filings (10-K; 10-Q); cite two independent sources; keep units aligned.'),
    ['Verify filings (10-K; 10-Q)', 'cite two independent sources', 'keep units aligned.'],
  )
  // 边界负控：嵌套括号、未闭合括号、连续分号、尾部英文分号与多行换行
  assert.deepEqual(
    splitDisplayClauses('规则A（含「子项1；子项2」与【注；释】）；规则B；；'),
    ['规则A（含「子项1；子项2」与【注；释】）', '规则B'],
  )
  assert.deepEqual(
    splitDisplayClauses('未闭合括号（前段；后段不会乱拆'),
    ['未闭合括号（前段；后段不会乱拆'],
  )
  assert.deepEqual(
    splitDisplayClauses('first line;\nsecond line;'),
    ['first line', 'second line'],
  )
})
