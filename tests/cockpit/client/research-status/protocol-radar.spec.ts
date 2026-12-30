// 负例留证 2026-12-09：BUG-731——交付锚点出现即误判回边；红配方：reentry 改回 hasFace && loopOn && evidence。
// protocol-radar.spec.ts — 状态契约卡（ProtocolCard）与证据质量雷达（QualityRadar）静态渲染回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { ProtocolCard } from '../../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { QualityRadar } from '../../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { TrackRail } from '../../../../packages/deep-research-pack/src/client/research-status/index.ts'
import { deriveSteps } from '../../../../packages/deep-research-pack/src/lib/run/client-run.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'

const makeTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeTranslator(zh)
const tEn = makeTranslator(en)

test('研究状态契约卡与质量雷达：展示 protocol 契约与 Topic×Lens 矩阵，坏契约显性降级', () => {
  const invalidProtocol = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: { state: 'invalid', contract: null },
    hitlPending: true,
    onRetry: () => {},
    t: tZh,
  }))
  assert.match(invalidProtocol, /研究协议文件格式异常/)

  const okProtocol = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 1,
        status: 'approved',
        created: null,
        approvedAt: null,
        method: { id: '领域地图', kind: 'preset', libraryName: null, adjustments: [] },
        sourceScope: { families: ['official'], recency: '12m', authority: 'primary', language: ['zh'] },
        effort: { band: 'deep', nodesMax: 12, cellsMax: 8, wavesMax: 6 },
        output: null,
        gates: { hitl1: 'protocol_projection', hitl2: 'review', evidenceThreshold: 'B', critic: 'both', claimVerification: 'on' },
        deviations: [],
      },
    },
    hitlPending: false,
    onRetry: () => {},
    t: tZh,
  }))
  assert.match(okProtocol, /领域地图/)
  assert.match(okProtocol, /已定稿/)
  assert.match(okProtocol, /深度档/)
  assert.match(okProtocol, /报告\+主张双审/)
  assert.doesNotMatch(okProtocol, />approved</)
  assert.doesNotMatch(okProtocol, /\bboth\b/)

  // BUG-744：question 稿缺失/为空时不得把方法库名当「查清什么」兜底。
  const missingQuestion = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 1,
        status: 'approved',
        created: null,
        approvedAt: null,
        method: { id: '领域地图', kind: 'preset', libraryName: '格局调研', adjustments: [] },
        sourceScope: { families: ['official'], recency: '12m', authority: 'primary', language: ['zh'] },
        effort: { band: 'deep', nodesMax: 12, cellsMax: 8, wavesMax: 6 },
        output: null,
        gates: { hitl1: 'protocol_projection', hitl2: 'review', evidenceThreshold: 'B', critic: 'both', claimVerification: 'on' },
        deviations: [],
      },
    },
    hitlPending: false,
    questionLine: null,
    onRetry: () => {},
    t: tZh,
  }))
  const missingText = missingQuestion.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  assert.match(missingText, /查清什么\s+研究问题稿未读取或为空/, '缺失问题必须显示显式占位')
  assert.doesNotMatch(missingText, /查清什么\s+格局调研/, '不得把方法库名冒充研究问题')

  const radarHtml = renderToStaticMarkup(createElement(QualityRadar, {
    matrix: {
      state: 'ok',
      topicsState: 'ok',
      evidenceState: 'ok',
      topics: [{ id: 'T1', title: '格局', scopeRole: 'primary', lenses: ['arch'] }],
      lenses: ['arch'],
      cells: { T1: { arch: 2 } },
      validCards: 2,
      invalidCards: 0,
      emptyCards: 0,
      unreadableCards: 0,
      gapCards: 0,
      byTier: { primary: 2, secondary: 0, tertiary: 0, weak: 0, unknown: 0 },
      byQuality: { A: 2, B: 0, C: 0, D: 0, unknown: 0 },
      uniquePublishers: 2,
    },
    onRetry: () => {},
    t: tZh,
  }))
  assert.match(radarHtml, /2 个独立域名/)
  assert.match(radarHtml, /T1/)
})

// 负例留证 2026-11-27：BUG-443——TrackRail 改用 SVG StateDot 后，unknown 步骤带 data-step-key/data-step-state
// 且「?」在步骤名之后；cockpit-truth-substance 旧前缀正则 /\?\s*综合/ 误红。红配方：去掉 data-step-state → 红。
test('BUG-443 TrackRail：unknown 步骤暴露 data-step-key/data-step-state="unknown" 与后缀问号', () => {
  const steps = deriveSteps({
    question: 'present', team: 'present', leads: 'unknown', evidence: 'unknown', findings: 'unknown', review: 'present', final: 'present',
  }, tZh)
  const html = renderToStaticMarkup(createElement(TrackRail, {
    anchors: [
      { key: 'anchor-1', label: '立项确认', state: 'passed', questions: 0 },
      { key: 'anchor-2', label: '交付审阅', state: 'passed', questions: 0 },
    ],
    steps,
    faceVersions: 1,
    hitlPending: false,
    t: tZh,
  }))
  assert.match(html, /data-step-key="findings"[^>]*data-step-state="unknown"/)
  assert.match(html, /data-step-key="leads"[^>]*data-step-state="unknown"/)
  assert.match(html, /data-step-key="evidence"[^>]*data-step-state="unknown"/)
  assert.match(html, /综合 \?/)
  assert.match(html, /侦察 \?/)
  assert.match(html, /挖掘 \?/)
})

// BUG-731：交付后的锚点不等于回边——只有真实多版本（faceVersions>=2）才允许 evidence 回边环。
test('BUG-731 TrackRail：v1 已交付 run 的 evidence 步不得带 reentry 环；v2 run 仍带', () => {
  const steps = deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 1, findings: 'present', review: 'present', final: 'present' }, tZh)
  const anchors = [
    { key: 'anchor-1', label: '立项确认', state: 'passed' as const, questions: 0 },
    { key: 'anchor-2', label: '交付审阅', state: 'passed' as const, questions: 0 },
  ]
  const render = (faceVersions: number): string => renderToStaticMarkup(
    createElement(TrackRail, { anchors, steps, faceVersions, hitlPending: false, t: tZh }),
  )
  const v1 = render(1)
  assert.doesNotMatch(v1, /data-step-key="evidence"[^>]*data-step-reentry="true"/, 'v1 已交付 run 不得显示回边环')
  assert.match(v1, /data-step-key="evidence"[^>]*data-step-state="done"/)
  const v2 = render(2)
  assert.match(v2, /data-step-key="evidence"[^>]*data-step-reentry="true"/, 'v2 run 仍应显示回边环')
})

// 负例留证 2026-11-27：BUG-444——ProtocolCard 将 empty/unreadable/invalid 全折叠为同一读错文案。
// 红配方：把 ProtocolCard 的 empty/unreadable/invalid 分支合回 statusProtocolUnreadable → 本例红。
test('BUG-444 ProtocolCard：empty / unreadable / invalid 三态渲染各自独立标签与提示', () => {
  const stripHtml = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  const renderState = (state: 'empty' | 'unreadable' | 'invalid', t: TranslateNS<'deepResearchPack'>): string => stripHtml(renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: { state, contract: null },
    hitlPending: true,
    onRetry: () => {},
    t,
  })))
  for (const t of [tZh, tEn]) {
    const emptyText = renderState('empty', t)
    const unreadableText = renderState('unreadable', t)
    const invalidText = renderState('invalid', t)
    assert.notEqual(emptyText, unreadableText, 'empty 与 unreadable 可见文案必须区分')
    assert.notEqual(emptyText, invalidText, 'empty 与 invalid 可见文案必须区分')
    assert.notEqual(unreadableText, invalidText, 'unreadable 与 invalid 可见文案必须区分')
  }
})

// 负例留证 2026-11-27：BUG-449——英文模式下 QualityRadar 仅有 1 个独立域名时固定打印 `1 domains`。
// 红配方：把 QualityRadar 改回直读 statusRadarPublishers → 下方 `1 domain` 断言红。
test('BUG-449 QualityRadar：英文模式 1 个独立域名使用单数 "1 domain"，0/2 使用复数', () => {
  const renderCount = (uniquePublishers: number, t: TranslateNS<'deepResearchPack'>): string => renderToStaticMarkup(createElement(QualityRadar, {
    matrix: {
      state: 'ok',
      topicsState: 'ok',
      evidenceState: 'ok',
      topics: [{ id: 'T1', title: 'Topic', scopeRole: 'primary', lenses: ['official'] }],
      lenses: ['official'],
      cells: { T1: { official: 1 } },
      validCards: 1,
      invalidCards: 0,
      emptyCards: 0,
      unreadableCards: 0,
      gapCards: 0,
      byTier: { primary: 1, secondary: 0, tertiary: 0, weak: 0, unknown: 0 },
      byQuality: { A: 1, B: 0, C: 0, D: 0, unknown: 0 },
      uniquePublishers,
    },
    onRetry: () => {},
    t,
  }))
  const enOne = renderCount(1, tEn)
  assert.match(enOne, /\b1 domain\b/)
  assert.doesNotMatch(enOne, /\b1 domains\b/)
  assert.match(renderCount(0, tEn), /\b0 domains\b/)
  assert.match(renderCount(2, tEn), /\b2 domains\b/)
  assert.match(renderCount(1, tZh), /1 个独立域名/)
})

// 负例留证 2026-11-27：BUG-457——TrackRail 在 loopOn 时将箭头 ▲ 绝对定位在容器左侧 3px，
// 与重入步进「挖掘」脱节并在窄屏指向「立项确认 / 审查」。红配方：保留 ▲ 或删掉 evidence 上的 ↺ 徽标 → 红。
test('BUG-457 TrackRail：loopOn 时不在图例区渲染左偏 ▲ 箭头，改为在重入节点 evidence 内附带 ↺ 标记', () => {
  const html = renderToStaticMarkup(createElement(TrackRail, {
    anchors: [
      { key: 'a1', label: '立项确认', state: 'passed', questions: 0 },
      { key: 'a2', label: '交付审阅', state: 'passed', questions: 0 },
    ],
    steps: [
      { key: 'question', label: '立项', state: 'done' },
      { key: 'team', label: '组队', state: 'done' },
      { key: 'leads', label: '侦察', state: 'done' },
      { key: 'evidence', label: '挖掘', state: 'done' },
      { key: 'findings', label: '综合', state: 'done' },
      { key: 'review', label: '审查', state: 'done' },
      { key: 'final', label: '交付', state: 'done' },
    ],
    faceVersions: 2,
    hitlPending: false,
    t: tZh,
  }))
  assert.doesNotMatch(html, /▲/, '不得再渲染固定 left:3px 错位 pointing arrow ▲')
  assert.match(html, /data-step-key="evidence"[^>]*data-step-reentry="true"[^>]*>[\s\S]*↺/, '重入标记 ↺ 必须随 evidence 步骤锚定渲染')
  assert.match(html, /图例（非执行记录）/, 'rerun 图例说明仍应保留')
})

// 负例留证 2026-12-04：BUG-549——TrackRail 将 anchors.slice(2) 拼到 steps.slice(6)「交付」之后；红配方：把 anchors.slice(2) 放回数组末尾 → BUG-549 用例红。
// 负例留证 2026-12-04：BUG-550——ProtocolCard 仅在 effort.band !== null 时渲染且忽略 output/deviations；
// 红配方：移除 protocolOutputSummary/deviations 或 nodesMax 独立条件 → BUG-550 用例红。
test('BUG-549 & BUG-550 TrackRail / ProtocolCard：中段扩展锚点不落在交付后；effort.nodesMax/output/deviations 全量渲染', () => {

  const railHtml = renderToStaticMarkup(createElement(TrackRail, {
    anchors: [
      { key: 'a1', label: '立项确认', state: 'passed', questions: 0 },
      { key: 'a2', label: '交付审阅', state: 'upcoming', questions: 0 },
      { key: 'a3', label: '中段纠偏', state: 'pending', questions: 1 },
    ],
    steps: [
      { key: 'question', label: '立项', state: 'done' },
      { key: 'team', label: '组队', state: 'done' },
      { key: 'leads', label: '侦察', state: 'done' },
      { key: 'evidence', label: '挖掘', state: 'current' },
      { key: 'findings', label: '综合', state: 'pending' },
      { key: 'review', label: '审查', state: 'pending' },
      { key: 'final', label: '交付', state: 'pending' },
    ],
    faceVersions: 1,
    hitlPending: true,
    t: tZh,
  }))
  const extraPos = railHtml.indexOf('中段纠偏')
  const deliverPos = railHtml.indexOf('data-step-key="final"')
  assert.ok(extraPos !== -1 && deliverPos !== -1)
  assert.ok(extraPos < deliverPos, `BUG-549：扩展锚点(pos=${extraPos})必须排在「交付」(pos=${deliverPos})之前`)

  const cardHtml = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 2,
        status: 'approved',
        created: null,
        approvedAt: null,
        method: null,
        sourceScope: null,
        effort: { band: null, nodesMax: 6, cellsMax: null, wavesMax: null },
        output: {
          shape: 'comparison_table',
          audience: '工程VP',
          sections: [],
          lengthMin: 1500,
          lengthMax: 2500,
          lengthUnit: '字',
        },
        gates: null,
        deviations: ['跳过海外专利库', '仅覆盖近12个月'],
      },
    },
    hitlPending: false,
    onRetry: () => {},
    t: tZh,
  }))
  assert.ok(cardHtml.includes('≤6 节点'), 'BUG-550：band=null 时仍须展示 effort.nodesMax')
  assert.ok(cardHtml.includes(tZh('defaultsShapeComparisonTable')) && cardHtml.includes('工程VP') && cardHtml.includes('1500–2500 字'), 'BUG-550：必须渲染 output 形态、受众与篇幅区间')
  assert.ok(cardHtml.includes('跳过海外专利库') && cardHtml.includes('仅覆盖近12个月'), 'BUG-550：必须渲染 deviations 偏离说明')
})

// 负例留证 2026-12-04：BUG-566——QualityRadar 在 matrix.state === 'unreadable' 且 unreadableCards===0 时不显示原因，仅剩「0 个独立域名 + 重试」。
test('BUG-566 QualityRadar：matrix.state=unreadable 且卡计数全 0 时显性展示失败原因', () => {
  const html = renderToStaticMarkup(createElement(QualityRadar, {
    matrix: {
      state: 'unreadable',
      topicsState: 'unreadable',
      evidenceState: 'unreadable',
      topics: [],
      lenses: [],
      cells: {},
      validCards: 0,
      invalidCards: 0,
      emptyCards: 0,
      unreadableCards: 0,
      gapCards: 0,
      byTier: { primary: 0, secondary: 0, tertiary: 0, weak: 0, unknown: 0 },
      byQuality: { A: 0, B: 0, C: 0, D: 0, unknown: 0 },
      uniquePublishers: 0,
    },
    onRetry: () => {},
    t: tZh,
  }))
  assert.ok(zh.statusRadarUnreadable && html.includes(zh.statusRadarUnreadable), 'BUG-566：必须显示 statusRadarUnreadable 明确提示雷达数据读取失败')
})

// 负例留证 2026-12-07：BUG-694——英文界面下 ProtocolCard 协议卡方法名直接渲染中文规范名（领域地图）；红配方：去掉 ProtocolCard 的 displayNameOf 投影 → BUG-694 用例红。
test('BUG-694 ProtocolCard：英文语言下内置方法名通过 displayNameOf 本地化展示', async () => {
  const { displayNameOf } = await import('../../../../packages/deep-research-pack/src/client/contract/builtin-display.ts')
  const expectedEnName = displayNameOf('领域地图', tEn)
  assert.doesNotMatch(expectedEnName, /[\u4e00-\u9fa5]/, '基线：领域地图在英文下应有英文显示名')
  const html = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1,
        version: 1,
        status: 'approved',
        created: null,
        approvedAt: null,
        method: { id: 'custom', kind: 'custom', libraryName: '领域地图', adjustments: [] },
        effort: null,
        sourceScope: null,
        output: null,
        gates: null,
        deviations: [],
      },
    },
    hitlPending: false,
    onRetry: () => {},
    t: tEn,
  }))
  assert.ok(html.includes(expectedEnName), `BUG-694：英文 ProtocolCard 应展示本地化名 ${expectedEnName}`)
  assert.doesNotMatch(html, /领域地图/, 'BUG-694：英文 ProtocolCard 不得泄漏原始中文内置名')
})

test('UI-22 TrackRail：待到达锚点不渲染孤立中点分隔符', () => {
  const steps = deriveSteps({
    question: 'present', team: 'absent', leads: 'absent', evidence: 0, findings: 'absent', review: 'absent', final: 'absent',
  }, tZh)
  const html = renderToStaticMarkup(createElement(TrackRail, {
    anchors: [
      { key: 'anchor-1', label: '立项确认', state: 'passed', questions: 1 },
      { key: 'anchor-2', label: '交付审阅', state: 'upcoming', questions: 0 },
    ],
    steps,
    faceVersions: 0,
    hitlPending: false,
    t: tZh,
  }))
  const plain = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  assert.doesNotMatch(plain, /交付审阅\s*·\s*$/)
  assert.doesNotMatch(plain, /·\s*交付审阅\s*·/)
})

test('UX-11 / UI-17 ProtocolCard 将 adjustments 收进 details，StatusActivitySection 队员超过 6 人时折叠 0/0 队员', async () => {
  const { StatusActivitySection } = await import('../../../../packages/deep-research-pack/src/client/research-status/index.ts')
  const { SessionId } = await import('@deepseek-ai/dsh-session/types')
  const protoHtml = renderToStaticMarkup(createElement(ProtocolCard, {
    protocol: {
      state: 'ok',
      contract: {
        schema: 1, version: 1, status: 'approved', created: null, approvedAt: null,
        method: { id: '领域地图', kind: 'preset', libraryName: null, adjustments: ['补充反例检索上限'] },
        sourceScope: null, effort: null, output: null, gates: null, deviations: [],
      },
    },
    hitlPending: false,
    onRetry: () => {},
    t: tZh,
  }))
  const detailsIdx = protoHtml.indexOf('<details')
  const adjIdx = protoHtml.indexOf('补充反例检索上限')
  assert.ok(detailsIdx !== -1 && adjIdx > detailsIdx, 'adjustments 必须收进 collapsible details')

  const members = Array.from({ length: 7 }, (_, i) => ({
    id: `m-${i}`, name: `agent-${i}`, label: `agent-${i}`, mode: 'teammate', phase: 'inactive' as const, running: false,
  }))
  const actHtml = renderToStaticMarkup(createElement(StatusActivitySection, {
    observedSessionId: SessionId('lead-1'),
    rows: [],
    activityDotState: 'idle',
    activityRunning: false,
    members,
    memberSummaries: {
      'm-0': { searchCount: 3, fetchCount: 1, errorCount: 0, rows: [{ icon: '🔍', text: 'searched', time: undefined }] },
    },
    t: tZh,
  }))
  assert.match(actHtml, /data-testid="status-members-inactive"/)
  assert.match(actHtml, /展开其余 6 位未产生记录的队员/)
})
