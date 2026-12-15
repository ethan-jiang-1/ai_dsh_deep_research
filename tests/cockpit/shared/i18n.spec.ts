// i18n.spec.ts — 折层翻译桥与数据面英文覆盖（BUG-055 残留收口）。
//
// 为什么存在：组件字面量走 `t()` 只解决了 chrome；七步标签、业务摘要、图谱状态词、版本面、
// 回执、rerun 三改法等由 `src/lib` 纯折算生成，英文 locale 下曾整片中文。本文件钉两件：
//   ① `lib/i18n.ts` 的插值/缺省语义（缺参原样留 `{k}`，缺省翻译器 = zh）；
//   ② 每个产文案的折层函数在 `en` 字典下输出零 CJK（组件漏传 t = 字典缺键时函数仍可断言红）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import { countText, interpolate, translateZh } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { ResearchStatusTab, type JournalFrame, type ResearchStatusTabProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { ResearchGraphTab, type ResearchGraphTabProps } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { deriveSteps } from '../../../packages/deep-research-pack/src/lib/run/run-fold.ts'
import { deriveAnchors } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { deriveBusinessBrief } from '../../../packages/deep-research-pack/src/lib/run/brief-fold.ts'
import { foldActivityRows } from '../../../packages/deep-research-pack/src/lib/events/activity-fold.ts'
import { foldMemberActivity } from '../../../packages/deep-research-pack/src/lib/events/member-activity.ts'
import { runVersionFaceOf } from '../../../packages/deep-research-pack/src/lib/run/run-version.ts'
import {
  coverageLineOf, coverageOf, coverageWarningOf, nodeStateOf, planMappingOf, planNodeStateOf,
} from '../../../packages/deep-research-pack/src/lib/plan/graph-model.ts'
import { planDiffOf } from '../../../packages/deep-research-pack/src/lib/plan/plan-diff.ts'
import { planIndex, planIssuesOf } from '../../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { attentionOf, DEFAULT_ATTENTION_THRESHOLDS } from '../../../packages/deep-research-pack/src/lib/plan/plan-graph.ts'
import { graphStateNote } from '../../../packages/deep-research-pack/src/client/research-graph/state-note.ts'
import { rerunTriageRowsOf } from '../../../packages/deep-research-pack/src/lib/run/rerun-triage.ts'
import { cardTitleOf } from '../../../packages/deep-research-pack/src/lib/events/tool-card.ts'
import { libraryDiff, receiptOf } from '../../../packages/deep-research-pack/src/lib/run/receipt-fold.ts'
import { endorsementSummaryOf, formatClaimFollowupDraft } from '../../../packages/deep-research-pack/src/lib/run/evidence-preview.ts'
import { AUTHORITY_LABEL, DEPTH_LABEL, FAMILY_LABEL, RECENCY_LABEL, SHAPE_LABEL } from '../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts'

const CJK = /[\u4e00-\u9fa5]/
const enDict: Readonly<Record<string, string>> = en
/** 与 DSH translate 同形的英文翻译器（缺参原样留 `{k}`）。 */
const tEn = (key: string, params: Record<string, unknown> = {}): string => interpolate(String(enDict[key]), params)

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

/** 断言一组输出行在英文下零 CJK，并给出命中的行。 */
function assertNoCjk(label: string, values: readonly (string | null | undefined)[]): void {
  const bad = values.filter(value => value !== null && value !== undefined && CJK.test(value))
  assert.deepEqual(bad, [], `${label} 在英文 locale 下仍含中文：${bad.map(String).join(' | ')}`)
}

test('i18n 插值：缺参原样保留；缺省翻译器 = 中文正本', () => {
  assert.equal(interpolate('a {b} c', { b: 'X' }), 'a X c')
  assert.equal(interpolate('a {b} c'), 'a {b} c')
  assert.equal(interpolate('a {b} c', { c: 'Y' }), 'a {b} c')
  assert.equal(translateZh('stepQuestion'), zh.stepQuestion)
  assert.equal(translateZh('graphCoverageMapped', { count: 2 }), '已映射 2')
})

test('数据面：七步标签 / 锚点 / 业务摘要 / 活动行 / 队员行 / 版本面在英文下零 CJK', () => {
  const steps = deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 2, findings: 'present', review: 'present', final: 'present' }, tEn)
  assert.deepEqual(steps.map(step => step.label), ['Kickoff', 'Team', 'Scout', 'Dig', 'Synthesize', 'Review', 'Deliver'])
  assertNoCjk('deriveSteps', steps.map(step => step.label))

  const anchors = deriveAnchors([], { question: true, delivered: false }, tEn)
  assert.equal(anchors[0]!.label, 'Kickoff confirmed')
  assertNoCjk('deriveAnchors', anchors.map(anchor => anchor.label))

  const brief = deriveBusinessBrief({ kind: 'unbound', hitl: { kind: 'idle' }, question: { kind: 'absent' } }, tEn)
  assertNoCjk('deriveBusinessBrief', [brief.goal, brief.stageLine, brief.knownLine, brief.unknownLine, brief.actionLine])

  const activity = foldActivityRows([
    { type: 'tool/call', data: { name: 'web_search', arguments: JSON.stringify({ queries: ['q1', 'q2'] }) } },
    { type: 'tool/call', data: { name: 'spawn_teammate', arguments: JSON.stringify({ name: 'scout-a', description: 'map the field' }) } },
    { type: 'tool/call', data: { name: 'present', arguments: '{}' } },
    { type: 'tool/call', data: { name: 'wait_agent', arguments: '{}' } },
  ], tEn)
  assertNoCjk('foldActivityRows', activity.map(row => row.text))

  const member = foldMemberActivity([
    { type: 'tool/call', data: { name: 'web_search', arguments: JSON.stringify({ queries: ['q1'] }) } },
    { type: 'tool/call', data: { name: 'web_fetch', arguments: JSON.stringify({ url: 'https://example.com' }) } },
    { type: 'tool/result', data: { name: 'web_fetch', message: { isError: true, content: [{ type: 'text', text: 'Error: blocked' }] } } },
  ], tEn)
  assertNoCjk('foldMemberActivity', member.rows.map(row => row.text))

  const version = runVersionFaceOf({ delivered: true, finalFileNames: ['v1.md'], draftPresent: true }, tEn)
  assertNoCjk('runVersionFaceOf', [version.label])
})

test('数据面：图谱状态 / 覆盖率 / 结构差异 / plan 提示 / 注意力 / 降级说明在英文下零 CJK', () => {
  const plan = planIndex('| id | kind | deps | parent | task_id |\n|---|---|---|---|---|\n| W1.1 | broad-scan | | | task-1 |\n| W2.1 | deep-dive | W1.1 | | |\n')
  assert.ok(plan.nodes.length >= 2, '夹具应解析出节点')
  const tasks = [{ id: 'task-1', status: 'completed', blockedBy: [] }]
  const mapping = planMappingOf(plan, tasks)
  const coverage = coverageOf(plan, tasks, mapping)
  assertNoCjk('coverageLineOf', [coverageLineOf(coverage, tEn)])
  assertNoCjk('coverageWarningOf', [coverageWarningOf(coverage, tEn)])
  assertNoCjk('nodeStateOf', [nodeStateOf(tasks[0]!, true, undefined, tEn).text])
  assertNoCjk('planNodeStateOf', [planNodeStateOf(mapping.mapping.get('W2.1'), undefined, undefined, tEn).text])

  const previous = planIndex('| id | deps |\n|---|---|\n| W1.1 | |\n')
  const next = planIndex('| id | deps |\n|---|---|\n| W1.1 | |\n| W1.2 | W1.1 |\n')
  const diff = planDiffOf(previous, next, tEn)
  assertNoCjk('planDiffOf', [diff.summary])

  const issues = planIssuesOf(planIndex('| id | kind | deps | parent |\n|---|---|---|---|\n| W1.1 | broad-scan | | |\n| W1.1 | deep-dive | W1.1 | |\n| W2.1 | deep-dive | W9.9 | W9 |\n'), tEn)
  assert.ok(issues.length >= 2, '夹具应产生结构提示')
  assertNoCjk('planIssuesOf', issues.map(issue => issue.message))

  const attention = attentionOf(
    [{ id: 'task-1', status: 'in_progress', ownerName: 'scout-a', since: 0 }],
    new Map([['scout-a', { phase: 'inactive', running: false, since: 0 }]]),
    10 * 60_000,
    DEFAULT_ATTENTION_THRESHOLDS,
    tEn,
  )
  assert.ok(attention.length >= 1, '夹具应产生注意力条目')
  assertNoCjk('attentionOf', attention.map(item => item.message))

  const note = graphStateNote({ planState: 'missing', boundSlug: null, followError: null, hasPlan: false, hasEdges: false, hasTopLevel: false }, tEn)
  assert.ok(note !== null)
  assertNoCjk('graphStateNote', [note.title, note.body])
})

test('数据面：rerun 三改法 / 工具卡 / 回执 / 配置执行面与标本在英文下零 CJK', () => {
  const rows = rerunTriageRowsOf(tEn)
  assertNoCjk('rerunTriageRowsOf', rows.flatMap(row => [row.label, row.consequence, row.copy]))
  assert.equal(rows.length, 3)

  assertNoCjk('cardTitleOf', [
    cardTitleOf('spawn_teammate', { name: 'scout-a', description: 'map the field' }, '', tEn),
    cardTitleOf('web_search', { queries: ['q1', 'q2'] }, '', tEn),
    cardTitleOf('web_fetch', { url: 'https://example.com/docs' }, '', tEn),
    cardTitleOf('subagent', { subagent_type: 'Scout', description: 'check primary sources' }, '', tEn),
  ])

  const entry = { name: 'Fact check', provenance: null, isDefault: false, legacyText: null, sections: { source: 'a', verify: null, report: null, limit: null } }
  const diff = libraryDiff([], [entry], null, tEn)
  assertNoCjk('libraryDiff', [diff.text])
  const receipt = receiptOf({ ok: true, detail: '', replied: false, diff }, tEn)
  assertNoCjk('receiptOf', [receipt.text])

  const endorsement = endorsementSummaryOf({
    claimsState: 'ok',
    verdictsState: 'ok',
    counts: { total: 4, supported: 3, partial: 1, unsupported: 0, insufficient: 0, unverified: 0, critical: 1 },
    rows: [],
  })
  assert.deepEqual(endorsement, { total: 4, supported: 3, risk: 1 })
  const followupDraft = formatClaimFollowupDraft(
    { claimId: 'C2', text: 'Latency drops by 30%', status: 'partial', critical: true, topics: [], evidence: [], reason: 'single benchmark', quote: null, recheckedUrls: [], sourceTierOk: null },
    tEn,
  )
  assertNoCjk('formatClaimFollowupDraft', [followupDraft])
  assertNoCjk('defaults/labels', [
    ...Object.values(DEPTH_LABEL),
    ...Object.values(SHAPE_LABEL),
    ...Object.values(FAMILY_LABEL),
    ...Object.values(AUTHORITY_LABEL),
    ...Object.values(RECENCY_LABEL),
  ].map(key => tEn(key)))
})

// 负例留证 2026-11-23：BUG-379——en 计数固定复数；countText 必须按 1 选单数。
test('BUG-379 countText：en 1 单数 / 0·≥2 复数；zh 两形同值', () => {
  const enT = (key: string, params: Record<string, unknown> = {}): string => interpolate(String(enDict[key]), params)
  assert.equal(countText(enT, 1, 'statusEvidenceCountOne', 'statusEvidenceCountOther'), '1 evidence file')
  assert.equal(countText(enT, 0, 'statusEvidenceCountOne', 'statusEvidenceCountOther'), '0 evidence files')
  assert.equal(countText(enT, 2, 'statusEvidenceCountOne', 'statusEvidenceCountOther'), '2 evidence files')
  assert.equal(countText(enT, 1, 'statusDecisionStopsOne', 'statusDecisionStopsOther'), '1 checkpoint passed · each decision is recorded in question.md §Decisions')
  assert.equal(countText(enT, 1, 'graphKeptOne', 'graphKeptOther'), 'Kept 1 node')
  assert.equal(countText(enT, 1, 'graphCoverageOne', 'graphCoverageOther', { top: '4' }), '4 top-level / 1 node')
  assert.equal(countText(enT, 1, 'graphTeamTasksOne', 'graphTeamTasksOther', { done: '0' }), 'Team 1 task · 0 done')
  assert.equal(countText(translateZh, 1, 'statusEvidenceCountOne', 'statusEvidenceCountOther'), '证据 1 份')
  assert.equal(countText(translateZh, 2, 'statusEvidenceCountOne', 'statusEvidenceCountOther'), '证据 2 份')
})

test('英文 locale 下：研究状态 / 研究图谱空态不渲染任何中文（数据面折层同守）', () => {
  // 两页签的空态壳会走 brief-fold / run-fold / state-note 的折层文案——它们不是组件字面量，
  // 漏传 `t` 时只会在真实界面里露出中文。静态渲染是最便宜的端到端守卫（渲染面 = 组件树）。
  const sid = SessionId('session-test')
  const emptySession = stubAs<SessionSnapshot>({ sessionId: sid, subagent: null, running: false })
  const emptySessions: SessionListState = { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }
  const emptyStatuses: SessionStatusSnapshot = new Map()
  const emptyRunSource: RunSource = {
    list: async () => ({ ok: false, reason: 'missing' }),
    read: async () => ({ ok: false, reason: 'missing' }),
    version: async () => ({ ok: false, reason: 'missing' }),
  }
  const shared = {
    sessionId: sid,
    t: tEn,
    useSession: (<S>(sel: (s: SessionSnapshot) => S): S => sel(emptySession)),
    useSessions: (<S>(sel: (s: SessionListState) => S): S => sel(emptySessions)),
    useSessionStatus: (<S>(sel: (s: SessionStatusSnapshot) => S): S => sel(emptyStatuses)),
    follow: async function* () { yield* ([] as JournalFrame[]) },
    runSource: () => emptyRunSource,
  }
  const statusProps = stubAs<ResearchStatusTabProps>({
    ...shared,
    openFinal: () => {},
    revealStatusTab: () => {},
  })
  const graphProps = stubAs<ResearchGraphTabProps>({
    ...shared,
    openOwner: () => {},
  })
  const renders = {
    ResearchStatusTab: renderToStaticMarkup(createElement(ResearchStatusTab, statusProps)),
    ResearchGraphTab: renderToStaticMarkup(createElement(ResearchGraphTab, graphProps)),
  }
  for (const [name, html] of Object.entries(renders)) {
    const hit = html.match(new RegExp(CJK.source + '[^<]*'))
    assert.equal(hit, null, `${name} 在英文 locale 下仍渲染中文：${hit?.[0] ?? ''}`)
  }
})
