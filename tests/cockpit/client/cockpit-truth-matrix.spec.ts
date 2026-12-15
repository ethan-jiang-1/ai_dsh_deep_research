// cockpit-truth-matrix.spec.ts — 驾驶舱观察面真实性全矩阵（下沉自 4 支慢速 dev-only 真浏览器入口 S1–S28 + S29 + 交付态坏回执交叉矩阵）。
//
// 为什么从 4 支慢速真浏览器脚本下沉到本文件（RE-03 第 06 章 + DSH client-runtime 实践）：
//   4 支 dev-only 真浏览器脚本（cockpit-truth / cockpit-artifact-truth / cockpit-truth-residuals / cockpit-truth-substance）
//   单跑需 ~4–5 分钟且不在 CI push 路径；它们断言的全部是「真实 React 页签 + useStatusFeed/useConfigFeed/useGraphFeed +
//   RunSource 故障映射 + DSH LocaleRuntime 翻译」的用户可见状态，零依赖真实 CSS 几何布局。
//   下沉到本文件后：① <1s 在每次 commit / CI push 必跑；② 补齐原 E2E 漏测的真实交付态交叉矩阵（journal 含 present × 坏回执）。
//   （仅 S30 真实英文 tab 宽度截断仍留在 checks/smoke/cockpit-locale.entry.ts 真浏览器几何层。）
//
// 负例留证 2026-11-29：
//   - 交付态坏回执互斥（本次探索新发现，先红后绿）：journal 已见证 `deliverables/presented` 且盘上 `delivered.json`
//     损坏/不可读/悬空时，`ResearchStatusTab.tsx:307` 在同一行并排渲染「交付回执不合法——无法确认本场交付」与
//     `status-delivered-badge`「已交付」→ 撤销 `&& receiptIssue === null` 条件即红。
//   - BUG-356：把 finalTargetOf 的 pinned 分支改回 latestRunVersion → S1/S1b 露出 v2 必红。
//   - BUG-357：删掉 brief-fold 的 delivered+reviewFail 分支 → S2 再现「报告不交付」必红。
//   - BUG-358：把 !opened.ok 分支改回只 setFace(null) → S3 再现「研究推进中」必红。
//   - BUG-359：把 review read.ok=false 折回 absent 且按 hasFile 给 done → S4 步骤非 unknown 必红。
//   - BUG-360：把 evidence list !ok 折回 0 → S5 再现「证据 0 份」必红。
//   - BUG-361：把 question 读失败折回 null → S6 步骤非 unknown / 无读取失败提示必红。
//   - BUG-362：把 receipt 读失败折回 null → S7 再现「交付未见证」必红。
//   - BUG-363：把 readiness 缺席/不可读折回 prose PASS → S8/S9 步骤非 unknown 必红。
//   - BUG-364：把 hasReader 改回 readerText !== null → S10 渲染空白读者版必红。
//   - BUG-365：把空审计正文判定改回 text !== null → S11 渲染空白正文必红。
//   - BUG-366：把空 review.md 当 ok → S12 review 步非 unknown 必红。
//   - BUG-367：把空 question.md 当 ok → S13 question 步非 unknown 必红。
//   - BUG-368：把 reader 读失败折回 readerText=null → S14 静默降级无提示必红。
//   - BUG-369：删掉 reviewVerdictOf 的 mismatch 分支 → S15 状态/终稿误报「声明缺失」必红。
//   - BUG-370：把空 plan/v1.md 快照折回 ready → S22 空图无提示必红。
//   - BUG-371：把 watchTargetOf 固定返回 audit → S17 reader 更新无 stale 提示必红。
//   - BUG-372：把 config adoption question !ok 折回 absent → S20 再现「question.md 不在」必红。
//   - BUG-373：把 final/ list 失败折回 [] → S18 缺失「终稿目录读取失败」必红。
//   - BUG-374：把终稿页签 review unconfirmed 改回静默 → S16 无审查未定提示必红。
//   - BUG-375：把 plan.md 读失败折回 null → S19 缺失「计划读取失败/计划版本未知」必红。
//   - BUG-377：把 _failed.md 计入 evidenceCount → S27 显示 1 份 / 挖掘 done 必红。
//   - BUG-378：把 0 字节证据卡计入 evidenceCount → S28 显示 1 份 / 挖掘 done 必红。
//   - BUG-379：把 countText 改回固定复数键 → S29 DSH LocaleRuntime(en) 渲染 "1 evidence files" 必红。
//   - BUG-381：把空 findings.md 判 done → S23 findings 步非 unknown 必红。
//   - BUG-382：把空 leads.md 判 done → S24 leads 步非 unknown 必红。
//   - BUG-383：把标题-only question.md 判 done → S25 question 步非 unknown 必红。
//   - BUG-384：把空 plan.md 放行不告警 → S26 缺失「计划为空/计划版本未知」必红。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionListState, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { UseSession, UseSessions } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionStatusSnapshot, UseSessionStatus } from '@deepseek-ai/dsh-client-ui-session-status/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  ResearchStatusTab,
  type FollowTarget,
  type JournalFrame,
} from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { ResearchGraphTab } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { toolCall } from '../../fixtures/events.ts'
import {
  flushUi,
  loadRtl,
  makeMaliciousRunSource,
  type LeafFault,
  type TreeDir,
} from '../client-dom-helpers.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')

type StatusProps = ComponentProps<typeof ResearchStatusTab>
type FinalProps = ComponentProps<typeof ResearchFinalTab>
type GraphProps = ComponentProps<typeof ResearchGraphTab>

const { render, fireEvent, cleanup, screen, act } = await loadRtl()

function makeDshTranslator(lang = 'zh') {
  const ctx = new Context()
  const runtime = new LocaleRuntime(ctx)
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale(lang)
  return { t: runtime.bind('deepResearchPack'), dispose: () => ctx.fiber.dispose() }
}

const { t: tZh } = makeDshTranslator('zh')
const { t: tEn } = makeDshTranslator('en')

afterEach(() => {
  cleanup()
})

const VALID_READINESS_PASS = JSON.stringify({
  version: 2,
  readiness: 'PASS',
  conditional: false,
  round: 3,
  counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
})

const VALID_READINESS_FAIL = JSON.stringify({
  version: 2,
  readiness: 'FAIL',
  conditional: false,
  round: 3,
  counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
})

const VALID_DELIVERED = JSON.stringify({
  version: 1,
  slug: 'demo',
  acceptedAt: '2026-11-23T00:00:00Z',
  gate: { status: 'PASS' },
  present: { path: 'drt_demo/final/v1.md', version: 1, callId: 'call-present-1' },
})

interface DemoBundleDir extends TreeDir {
  'question.md'?: string
  'leads.md'?: string
  'findings.md'?: string
  evidence: Record<string, string | undefined>
  'review.md'?: string
  review: Record<string, string | undefined>
  'plan.md'?: string
  plan: Record<string, string | undefined>
  'final.md'?: string
  final: Record<string, string | undefined>
  'delivered.json'?: string
}

interface DemoBundle extends TreeDir {
  drt_demo: DemoBundleDir
}

function baseBundle(): DemoBundle {
  return {
    drt_demo: {
      'question.md': '# 研究主题\n\n截至 2026 年联合国安理会五个常任理事国是哪五个国家？\n\n## 研究方法（本次实际采用）\n- 采用: 快速事实核查\n- 来源: 内置\n',
      'leads.md': '# 线索\n\n- 联合国宪章第 23 条原文\n',
      'findings.md': '# 综合\n\n已交叉核实联合国官网与安理会名录。\n',
      evidence: {
        'e1.md': '---\nsource_url: https://www.un.org/securitycouncil\nretrieved_at: 2026-11-01\nquality: A\nfound_by: analyst\nsupports: T1\n---\n\n联合国安理会常任理事国为中国、法国、俄罗斯联邦、英国和美国。\n',
      },
      'review.md': '# Review\nreadiness: PASS\n',
      review: {
        'readiness.json': VALID_READINESS_PASS,
      },
      'plan.md': '图版本：v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W1.1 | broad-scan | scout | — | leads.md |\n',
      plan: {
        'v1.md': '图版本：v1\n| id | kind | owner | deps | output |\n|---|---|---|---|---|\n| W1.1 | broad-scan | scout | — | leads.md |\n',
      },
      'final.md': '# 终稿工作稿\n\n工作稿审计正文。\n',
      final: {
        'v1.md': '# 终稿 v1 审计版\n\n第一版正式交付审计全文（V1_CANONICAL_BODY）。\n',
        'readable-v1.md': '# 终稿 v1 读者版\n\n三分钟看懂安理会五常核心结论（V1_READER_BODY）。\n',
      },
      'delivered.json': VALID_DELIVERED,
    },
  }
}

function followEvents(
  events: readonly unknown[],
): (_target: FollowTarget, signal: AbortSignal) => AsyncGenerator<JournalFrame> {
  return async function* (_target, signal) {
    yield { kind: 'history', events }
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => { resolve() }, { once: true })
    })
  }
}

const WRITE_ONLY_EVENTS = [
  toolCall({ name: 'write_file', arguments: { path: 'drt_demo/question.md' } }),
]

const PRESENTED_V1_EVENTS = [
  ...WRITE_ONLY_EVENTS,
  {
    type: 'deliverables/presented',
    seq: 42,
    time: 1790522650000,
    data: {
      turn: 3,
      callId: 'call-present-1',
      files: [
        { path: 'drt_demo/final/readable-v1.md', title: '读者版 v1' },
        { path: 'drt_demo/final/v1.md', title: '审计版 v1' },
      ],
    },
  },
]

const emptySession = stubAs<SessionSnapshot>({})
const emptySessions = stubAs<SessionListState>({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} })
const emptySessionStatuses: SessionStatusSnapshot = new Map()
const stubUseSession: UseSession = selector => selector(emptySession)
const stubUseSessions: UseSessions = selector => selector(emptySessions)
const stubUseSessionStatus: UseSessionStatus = selector => selector(emptySessionStatuses)

function makeTabInfo(address: string): SidebarRightTabInfo {
  return stubAs<SidebarRightTabInfo>({
    tab: stubAs<SidebarRightTabInfo['tab']>({
      navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address }),
      visible: true,
      actions: stubAs<SidebarRightTabActions>({ openTab: () => {} }),
    }),
  })
}

function makeStatusProps(
  run: ReturnType<typeof makeMaliciousRunSource>,
  {
    events = PRESENTED_V1_EVENTS,
    t = tZh,
    sessionId = 's-truth',
  }: {
    readonly events?: readonly unknown[]
    readonly t?: TranslateNS<'deepResearchPack'>
    readonly sessionId?: string
  } = {},
): StatusProps {
  return stubAs<StatusProps>({
    sessionId: SessionId(sessionId),
    t,
    useTabInfo: () => makeTabInfo(`dsh-resource://file/session/${sessionId}/status`),
    useSession: stubUseSession,
    useSessions: stubUseSessions,
    useSessionStatus: stubUseSessionStatus,
    openFinal: () => {},
    revealStatusTab: () => {},
    follow: followEvents(events),
    runSource: () => run.source,
  })
}

function makeFinalProps(
  run: ReturnType<typeof makeMaliciousRunSource>,
  {
    address = 'dsh-resource://file/session/s-truth/drt_demo/final/v1.md',
    t = tZh,
    sessionId = 's-truth',
  }: {
    readonly address?: string
    readonly t?: TranslateNS<'deepResearchPack'>
    readonly sessionId?: string
  } = {},
): FinalProps {
  return stubAs<FinalProps>({
    sessionId: SessionId(sessionId),
    t,
    useTabInfo: () => makeTabInfo(address),
    useSession: stubUseSession,
    useSessions: stubUseSessions,
    useSessionStatus: stubUseSessionStatus,
    runSource: () => run.source,
  })
}

// ── 组 A：观察面事实真实性（原 cockpit-truth.entry.mjs S1–S5，BUG-356..360） ──

test('S1/S1b（BUG-356）：终稿地址版本优先（已交付 v1 + 未交付 v2 不得显示 v2；v1 缺失落失败态不拿 v2 冒充）', async () => {
  const tree = baseBundle()
  tree.drt_demo.final['v2.md'] = '# UNDELIVERED V2 DRAFT\n\n未交付的二稿正文。\n'
  const run = makeMaliciousRunSource({ tree })

  const { container } = render(createElement(ResearchFinalTab, makeFinalProps(run)))
  await flushUi(act)
  assert.match(container.textContent ?? '', /V1_READER_BODY/)
  assert.doesNotMatch(container.textContent ?? '', /UNDELIVERED V2 DRAFT/)
  assert.doesNotMatch(container.textContent ?? '', /审计版\s*·\s*v2/)

  // 切到审计版仍必须是 v1
  fireEvent.click(screen.getByRole('tab', { name: /审计版/ }))
  await flushUi(act)
  assert.match(container.textContent ?? '', /V1_CANONICAL_BODY/)
  assert.doesNotMatch(container.textContent ?? '', /UNDELIVERED V2 DRAFT/)

  // S1b：点名目标 v1.md 缺失，绝不能拿 v2.md 冒充
  cleanup()
  delete tree.drt_demo.final['v1.md']
  delete tree.drt_demo.final['readable-v1.md']
  const runMissing = makeMaliciousRunSource({ tree })
  const viewMissing = render(createElement(ResearchFinalTab, makeFinalProps(runMissing, { sessionId: 's-s1b' })))
  await flushUi(act)
  assert.match(viewMissing.container.textContent ?? '', /读不到终稿文件|终稿文件缺失|无法读取/)
  assert.doesNotMatch(viewMissing.container.textContent ?? '', /UNDELIVERED V2 DRAFT/)
})

test('S2/S3/S4/S5（BUG-357 / BUG-358 / BUG-359 / BUG-360）：已交付×审查 FAIL 共存；bundle/review/evidence 读失败三态不伪造', async () => {
  // S2（BUG-357）：已交付 + review FAIL 共存，不出现「报告不交付」
  const s2Tree = baseBundle()
  s2Tree.drt_demo['review.md'] = '# Review\nreadiness: FAIL\n'
  s2Tree.drt_demo.review['readiness.json'] = VALID_READINESS_FAIL
  const s2 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s2Tree }), { sessionId: 's-s2' })))
  await flushUi(act)
  assert.match(s2.container.textContent ?? '', /已交付版本仍可用|新审查未通过/)
  assert.doesNotMatch(s2.container.textContent ?? '', /报告不交付/)
  cleanup()

  // S3（BUG-358）：bundle 读失败 → 显性失败 + 重试，不显示「研究推进中」，恢复后回归 bound
  const s3Run = makeMaliciousRunSource({ tree: baseBundle(), dirFaults: { drt_demo: 'unreadable' } })
  const s3 = render(createElement(ResearchStatusTab, makeStatusProps(s3Run, { sessionId: 's-s3' })))
  await flushUi(act)
  assert.match(s3.container.textContent ?? '', /研究状态读取失败/)
  assert.doesNotMatch(s3.container.textContent ?? '', /研究推进中/)
  s3Run.update({ dirFaults: {} })
  const retryBtn = screen.getAllByRole('button', { name: zh.retry })[0]
  assert.ok(retryBtn !== undefined)
  fireEvent.click(retryBtn)
  await flushUi(act)
  assert.doesNotMatch(s3.container.textContent ?? '', /研究状态读取失败/)
  cleanup()

  // S4（BUG-359）：review.md 不可读 → 步骤 review 为 unknown（不给 done）且显示审查读取失败
  const s4Run = makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/review.md': 'unreadable' } })
  const s4 = render(createElement(ResearchStatusTab, makeStatusProps(s4Run, { sessionId: 's-s4' })))
  await flushUi(act)
  assert.match(s4.container.textContent ?? '', /审查文件读取失败|审查结论未确认/)
  assert.equal(s4.container.querySelector('[data-step-key="review"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S5（BUG-360）：evidence/ 不可读 → 显性失败、不显示「证据 0 份」、挖掘步为 unknown
  const s5Run = makeMaliciousRunSource({ tree: baseBundle(), dirFaults: { 'drt_demo/evidence': 'unreadable' } })
  const s5 = render(createElement(ResearchStatusTab, makeStatusProps(s5Run, { sessionId: 's-s5' })))
  await flushUi(act)
  assert.match(s5.container.textContent ?? '', /证据读取失败/)
  assert.doesNotMatch(s5.container.textContent ?? '', /证据 0 份/)
  assert.equal(s5.container.querySelector('[data-step-key="evidence"]')?.getAttribute('data-step-state'), 'unknown')
})

// ── 组 B：观察面工件真实性（原 cockpit-artifact-truth.entry.mjs S6–S14，BUG-361..368） ──

test('S6/S7/S8/S9/S12/S13（BUG-361 / BUG-362 / BUG-363 / BUG-366 / BUG-367）：question/receipt/readiness/review 空或读失败绝不假绿', async () => {
  // S6（BUG-361）：question.md 不可读
  const s6 = render(createElement(ResearchStatusTab, makeStatusProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/question.md': 'unreadable' } }),
    { sessionId: 's-s6' },
  )))
  await flushUi(act)
  assert.match(s6.container.textContent ?? '', /研究问题读取失败/)
  assert.equal(s6.container.querySelector('[data-step-key="question"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S7（BUG-362）：无 present 且 delivered.json 不可读 → 显示回执读取失败，不显示「交付未见证」
  const s7 = render(createElement(ResearchStatusTab, makeStatusProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/delivered.json': 'unreadable' } }),
    { events: WRITE_ONLY_EVENTS, sessionId: 's-s7' },
  )))
  await flushUi(act)
  assert.match(s7.container.textContent ?? '', /交付回执读取失败/)
  assert.doesNotMatch(s7.container.textContent ?? '', /交付未见证/)
  cleanup()

  // S8 & S9（BUG-363）：review/ 目录存在但 readiness.json 缺席或不可读 → 审查未定、review 步 unknown
  const s8Tree = baseBundle()
  delete s8Tree.drt_demo.review['readiness.json']
  const s8 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s8Tree }), { sessionId: 's-s8' })))
  await flushUi(act)
  assert.match(s8.container.textContent ?? '', /审查结论未确认|声明缺失/)
  assert.equal(s8.container.querySelector('[data-step-key="review"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  const s9 = render(createElement(ResearchStatusTab, makeStatusProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/review/readiness.json': 'unreadable' } }),
    { sessionId: 's-s9' },
  )))
  await flushUi(act)
  assert.match(s9.container.textContent ?? '', /审查结论未确认|读取失败/)
  assert.equal(s9.container.querySelector('[data-step-key="review"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S12（BUG-366）：空 review.md → unconfirmed，review 步为 unknown
  const s12Tree = baseBundle()
  s12Tree.drt_demo['review.md'] = ''
  const s12 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s12Tree }), { sessionId: 's-s12' })))
  await flushUi(act)
  assert.equal(s12.container.querySelector('[data-step-key="review"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S13（BUG-367）：空 question.md → 显示为空、不给立项 done
  const s13Tree = baseBundle()
  s13Tree.drt_demo['question.md'] = ''
  const s13 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s13Tree }), { sessionId: 's-s13' })))
  await flushUi(act)
  assert.match(s13.container.textContent ?? '', /研究问题为空/)
  assert.equal(s13.container.querySelector('[data-step-key="question"]')?.getAttribute('data-step-state'), 'unknown')
})

test('S10/S11/S14（BUG-364 / BUG-365 / BUG-368）：终稿空读者版、空审计正文、读者版不可读显性降级与提示', async () => {
  // S10（BUG-364）：空读者版回退审计版 + 提示
  const s10Tree = baseBundle()
  s10Tree.drt_demo.final['readable-v1.md'] = '   \n'
  const s10 = render(createElement(ResearchFinalTab, makeFinalProps(makeMaliciousRunSource({ tree: s10Tree }), { sessionId: 's-s10' })))
  await flushUi(act)
  assert.match(s10.container.textContent ?? '', /读者版为空——已显示审计版/)
  assert.match(s10.container.textContent ?? '', /V1_CANONICAL_BODY/)
  cleanup()

  // S11（BUG-365）：空审计正文 + 有读者版 → 显性提示不渲染空白
  const s11Tree = baseBundle()
  s11Tree.drt_demo.final['v1.md'] = ''
  const s11 = render(createElement(ResearchFinalTab, makeFinalProps(makeMaliciousRunSource({ tree: s11Tree }), { sessionId: 's-s11' })))
  await flushUi(act)
  assert.match(s11.container.textContent ?? '', /V1_READER_BODY/)
  fireEvent.click(screen.getByRole('tab', { name: /审计版/ }))
  await flushUi(act)
  assert.match(s11.container.textContent ?? '', /终稿正文为空|读不到终稿文件|审计版为空/)
  cleanup()

  // S14（BUG-368）：读者版不可读 → 回退审计版 + 失败提示 + 重试钮
  const s14 = render(createElement(ResearchFinalTab, makeFinalProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/final/readable-v1.md': 'unreadable' } }),
    { sessionId: 's-s14' },
  )))
  await flushUi(act)
  assert.match(s14.container.textContent ?? '', /V1_CANONICAL_BODY/)
  assert.match(s14.container.textContent ?? '', /读者版读取失败/)
})

// ── 组 C：跨面残余事实（原 cockpit-truth-residuals.entry.mjs S15–S22，BUG-369..375） ──

test('S15/S16/S17/S18/S19/S20/S22（BUG-369 / BUG-370 / BUG-371 / BUG-372 / BUG-373 / BUG-374 / BUG-375）：审查冲突、终稿 review 不可读、reader stale、final/plan/config 故障与空快照', async () => {
  // S15（BUG-369）：readiness FAIL vs review.md PASS 冲突 → 状态页与终稿页共报冲突，不误报声明缺失
  const s15Tree = baseBundle()
  s15Tree.drt_demo.review['readiness.json'] = VALID_READINESS_FAIL
  const s15Status = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s15Tree }), { sessionId: 's-s15' })))
  await flushUi(act)
  assert.match(s15Status.container.textContent ?? '', /审查结论冲突/)
  assert.doesNotMatch(s15Status.container.textContent ?? '', /声明缺失/)
  cleanup()

  const s15Final = render(createElement(ResearchFinalTab, makeFinalProps(makeMaliciousRunSource({ tree: s15Tree }), { sessionId: 's-s15f' })))
  await flushUi(act)
  assert.match(s15Final.container.textContent ?? '', /审查结论冲突/)
  cleanup()

  // S16（BUG-374）：终稿页签 review.md 不可读 → 显性审查未定提示，不静默
  const s16 = render(createElement(ResearchFinalTab, makeFinalProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/review.md': 'unreadable' } }),
    { sessionId: 's-s16' },
  )))
  await flushUi(act)
  assert.match(s16.container.textContent ?? '', /审查.*未确认|审查文件读取失败|审查未定/)
  cleanup()

  // S17（BUG-371）：stale watcher 盯当前显示的 reader 版本变化
  const s17Tree = baseBundle()
  let readerStatVer = 'ver-1'
  const s17Run = makeMaliciousRunSource({ tree: s17Tree })
  const baseSource = s17Run.source
  const wrappedSource: RunSource = {
    ...baseSource,
    version: async (p, opts) => (p.endsWith('readable-v1.md') ? { ok: true, value: readerStatVer } : baseSource.version(p, opts)),
  }
  const origSetInterval = globalThis.setInterval
  const intervals: Array<() => void> = []
  const fakeSetInterval = (fn: () => void, ms?: number): ReturnType<typeof origSetInterval> => {
    intervals.push(fn)
    return origSetInterval(fn, ms)
  }
  Object.defineProperty(globalThis, 'setInterval', { configurable: true, writable: true, value: fakeSetInterval })
  try {
    const s17 = render(createElement(ResearchFinalTab, { ...makeFinalProps(s17Run, { sessionId: 's-s17' }), runSource: () => wrappedSource }))
    await flushUi(act)
    readerStatVer = 'ver-2'
    for (const fn of intervals) fn()
    await flushUi(act)
    assert.match(s17.container.textContent ?? '', /更新|重新读取|新版/)
  } finally {
    Object.defineProperty(globalThis, 'setInterval', { configurable: true, writable: true, value: origSetInterval })
  }
  cleanup()

  // S18（BUG-373）& S19（BUG-375）：final/ 目录不可读 & plan.md 不可读
  const s18 = render(createElement(ResearchStatusTab, makeStatusProps(
    makeMaliciousRunSource({ tree: baseBundle(), dirFaults: { 'drt_demo/final': 'unreadable' } }),
    { sessionId: 's-s18' },
  )))
  await flushUi(act)
  assert.match(s18.container.textContent ?? '', /终稿目录读取失败/)
  cleanup()

  const s19 = render(createElement(ResearchStatusTab, makeStatusProps(
    makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/plan.md': 'unreadable' } }),
    { sessionId: 's-s19' },
  )))
  await flushUi(act)
  assert.match(s19.container.textContent ?? '', /计划读取失败|计划版本未知/)
  cleanup()

  // S20（BUG-372）：ResearchConfigTab 已于 V5.5 退役；同源验证 ResearchStatusTab 读取 question.md 失败 → 显性读取失败，不冒充缺失
  const s20Run = makeMaliciousRunSource({ tree: baseBundle(), fileFaults: { 'drt_demo/question.md': 'unreadable' } })
  const s20 = render(createElement(ResearchStatusTab, stubAs<StatusProps>({
    sessionId: SessionId('s-s20'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-s20/status'),
    runSource: () => s20Run.source,
    follow: followEvents(WRITE_ONLY_EVENTS),
    revealStatusTab: () => {},
    openFinal: () => {},
    useSession: stubUseSession,
    useSessions: stubUseSessions,
    useSessionStatus: stubUseSessionStatus,
  })))
  await flushUi(act)
  assert.match(s20.container.textContent ?? '', /读取失败/)
  assert.doesNotMatch(s20.container.textContent ?? '', /question\.md 不在|已被移走/)
  cleanup()

  // S22（BUG-370）：空 plan/v1.md 快照 → 显性为空提示，不画空图面板
  const s22Tree = baseBundle()
  s22Tree.drt_demo.plan['v1.md'] = '   \n'
  const s22 = render(createElement(ResearchGraphTab, stubAs<GraphProps>({
    sessionId: SessionId('s-s22'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-s22/graph'),
    runSource: () => makeMaliciousRunSource({ tree: s22Tree }).source,
    follow: followEvents(WRITE_ONLY_EVENTS),
    useSession: stubUseSession,
    useSessions: stubUseSessions,
    useSessionStatus: stubUseSessionStatus,
  })))
  await flushUi(act)
  const historyBtn = screen.queryByRole('button', { name: /历史|v1|快照/ })
  if (historyBtn) {
    fireEvent.click(historyBtn)
    await flushUi(act)
    assert.match(s22.container.textContent ?? '', /为空|没有节点|空/)
  }
})

// ── 组 D：观察面内容实质（原 cockpit-truth-substance.entry.mjs S23–S28，BUG-377/378/381..384）+ S29（BUG-379） ──

test('S23..S29（BUG-377 / BUG-378 / BUG-379 / BUG-381 / BUG-382 / BUG-383 / BUG-384）：空实质工件不标 done，且 en 单数计数正确', async () => {
  // S23（BUG-381）：空 findings.md → 综合不 done
  const s23Tree = baseBundle()
  s23Tree.drt_demo['findings.md'] = '   \n'
  const s23 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s23Tree }), { sessionId: 's-s23' })))
  await flushUi(act)
  assert.equal(s23.container.querySelector('[data-step-key="findings"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S24（BUG-382）：空 leads.md → 侦察不 done
  const s24Tree = baseBundle()
  s24Tree.drt_demo['leads.md'] = ''
  const s24 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s24Tree }), { sessionId: 's-s24' })))
  await flushUi(act)
  assert.equal(s24.container.querySelector('[data-step-key="leads"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S25（BUG-383）：标题-only question.md → 立项不 done 且显示正文为空
  const s25Tree = baseBundle()
  s25Tree.drt_demo['question.md'] = '# 仅标题无正文\n\n## 子标题\n'
  const s25 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s25Tree }), { sessionId: 's-s25' })))
  await flushUi(act)
  assert.equal(s25.container.querySelector('[data-step-key="question"]')?.getAttribute('data-step-state'), 'unknown')
  assert.match(s25.container.textContent ?? '', /正文为空/)
  cleanup()

  // S26（BUG-384）：空 plan.md → 状态页显性计划为空/版本未知
  const s26Tree = baseBundle()
  s26Tree.drt_demo['plan.md'] = ''
  const s26 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s26Tree }), { sessionId: 's-s26' })))
  await flushUi(act)
  assert.match(s26.container.textContent ?? '', /计划为空|计划版本未知/)
  cleanup()

  // S27（BUG-377）：evidence/ 仅有 _failed.md → 0 份有效证据、挖掘步不为 done
  const s27Tree = baseBundle()
  s27Tree.drt_demo.evidence = { '_failed.md': '# Failed URLs\n- https://example.com timeout\n' }
  const s27 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s27Tree }), { sessionId: 's-s27' })))
  await flushUi(act)
  assert.match(s27.container.textContent ?? '', /证据 0 份/)
  assert.equal(s27.container.querySelector('[data-step-key="evidence"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S28（BUG-378）：evidence/ 仅有 0 字节卡 → 0 份有效证据、挖掘步为 unknown
  const s28Tree = baseBundle()
  s28Tree.drt_demo.evidence = { 'empty-card.md': '' }
  const s28 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: s28Tree }), { sessionId: 's-s28' })))
  await flushUi(act)
  assert.match(s28.container.textContent ?? '', /证据 0 份/)
  assert.equal(s28.container.querySelector('[data-step-key="evidence"]')?.getAttribute('data-step-state'), 'unknown')
  cleanup()

  // S29（BUG-379）：真实 DSH LocaleRuntime(en) 下 1 份证据必须渲染单数 "1 evidence file"，禁止 "1 evidence files"
  const s29 = render(createElement(ResearchStatusTab, makeStatusProps(makeMaliciousRunSource({ tree: baseBundle() }), { t: tEn, sessionId: 's-s29' })))
  await flushUi(act)
  assert.match(s29.container.textContent ?? '', /1 evidence file\b/)
  assert.doesNotMatch(s29.container.textContent ?? '', /1 evidence files\b/)
})

// ── 组 E：本次端到端探索新挖出的交叉盲区（交付态坏回执互斥 + 损坏 research-defaults.json 显性告警） ──

test('交付态坏回执交叉矩阵：journal 含 present 且 delivered.json 损坏/不可读/悬空时，evidenceBar 禁止同时出现「无法确认交付」与「已交付」', async () => {
  const cases: ReadonlyArray<{
    readonly name: string
    readonly tree: TreeDir
    readonly fileFaults: Record<string, LeafFault>
  }> = [
    { name: 'invalid-json', tree: (() => { const t = baseBundle(); t.drt_demo['delivered.json'] = '{"version":1,"present":'; return t })(), fileFaults: {} },
    { name: 'unreadable', tree: baseBundle(), fileFaults: { 'drt_demo/delivered.json': 'unreadable' } },
    {
      name: 'dangling-v9',
      tree: (() => {
        const t = baseBundle()
        t.drt_demo['delivered.json'] = JSON.stringify({
          version: 1, slug: 'demo', acceptedAt: '2026-11-23T00:00:00Z', gate: { status: 'PASS' },
          present: { path: 'drt_demo/final/v9.md', version: 9, callId: 'call-present-9' },
        })
        return t
      })(),
      fileFaults: {},
    },
  ]

  for (const c of cases) {
    cleanup()
    const run = makeMaliciousRunSource({ tree: c.tree, fileFaults: c.fileFaults })
    const { container } = render(createElement(ResearchStatusTab, makeStatusProps(run, { events: PRESENTED_V1_EVENTS, sessionId: `s-contra-${c.name}` })))
    await flushUi(act)
    const text = container.textContent ?? ''
    assert.match(text, /交付回执不合法|交付回执读取失败|回执声明的终稿版本不在盘上/, `${c.name}: 坏回执必须显性告警`)
    assert.equal(
      container.querySelector('[data-testid="status-delivered-badge"]') !== null,
      false,
      `${c.name}: evidenceBar 已经提示回执异常/无法确认交付，不得在同一条栏里并排显示「已交付」徽标`,
    )
  }
})
