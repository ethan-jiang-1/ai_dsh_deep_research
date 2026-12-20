// research-bugs-771.spec.ts — BUG-771：交付过的报告被重新打开重跑时，顶栏胶囊必须显示「重跑中」
// 并进状态页（不是绿「报告已就绪」直达旧终稿）；未重跑的交付保持原样（负控）。
//
// 负例留证 2026-12-09：BUG-771 —— `ResearchHeaderPill` 只看 journal 的 deliveredPath：
// present 之后同一 bundle 在更晚回合被写（重跑），胶囊仍亮绿「报告已就绪」，点击打开旧 v1。
// 红配方：去掉 pill 里 `reopened` 判据（label/dotState/click 分支回到只看 deliveredPath）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { ResearchHeaderPillProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'

const stubAs = <T>(value: Partial<T>): T => value as T
const tZh = makeTranslator(zh) as ResearchHeaderPillProps['t']
const tEn = makeTranslator(en) as ResearchHeaderPillProps['t']

function makeFollow(events: readonly unknown[]): ResearchHeaderPillProps['follow'] {
  return stubAs<ResearchHeaderPillProps['follow']>(async function* () {
    yield { kind: 'history', events }
  })
}

const T = 1_800_000_000_000

const deliveredEvents = [
  { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
  { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
  { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
  { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
]

const reworkedEvents = [
  ...deliveredEvents,
  { type: 'turn/start', seq: 5, time: T, data: { turn: 3 } },
  { type: 'tool/call', seq: 6, time: T + 1, data: { turn: 3, step: 1, callId: 'c2', name: 'edit', arguments: { file_path: 'drt_demo/final/v2.md' } } },
]

async function renderPill(
  events: readonly unknown[],
  t: ResearchHeaderPillProps['t'],
) {
  const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
  const rtl = await loadRtl()
  const { source } = makeMaliciousRunSource({
    tree: { drt_demo: { 'question.md': '# Q\n课题\n', final: { 'v1.md': '# V1\n\n正文\n' } } },
  })
  const counters = { openFinal: [] as (readonly unknown[])[], openStatus: 0 }
  const view = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
    sessionId: SessionId('s1'),
    t,
    follow: makeFollow(events),
    openStatus: () => { counters.openStatus += 1 },
    openFinal: (...args) => { counters.openFinal.push(args) },
    runSource: () => source,
  })))
  return { view, counters, rtl }
}

function pillButton(container: HTMLElement): HTMLElement {
  const btn = container.querySelector('[data-testid="research-header-pill"]')
  if (btn === null) throw new Error('research-header-pill 未渲染')
  return btn as HTMLElement
}

test('BUG-771 交付后同 bundle 重跑：胶囊显示「重跑中」，点击进状态页而非旧终稿', async () => {
  const { view, counters, rtl } = await renderPill(reworkedEvents, tZh)
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(container).textContent ?? '').includes(zh.pillRerunning)) throw new Error('wait rerunning pill')
    })
    assert.doesNotMatch(container.textContent ?? '', new RegExp(zh.pillDelivered), '重跑中不得再亮「报告已就绪」')
    assert.doesNotMatch(container.textContent ?? '', new RegExp(zh.pillResearching), '重跑中应说重跑，不是泛化的调研中')
    rtl.fireEvent.click(pillButton(container))
    assert.equal(counters.openStatus, 1, '重跑中点击胶囊必须进状态页')
    assert.equal(counters.openFinal.length, 0, '重跑中点击胶囊不得直达旧终稿')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-771 负控：交付后无更晚回合写 → 仍「报告已就绪」，点击打开终稿', async () => {
  const { view, counters, rtl } = await renderPill(deliveredEvents, tEn)
  const { container } = view
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(container).textContent ?? '').includes(en.pillDelivered)) throw new Error('wait delivered pill')
    })
    assert.doesNotMatch(container.textContent ?? '', new RegExp(en.pillRerunning), '未重跑不得显示重跑中')
    rtl.fireEvent.click(pillButton(container))
    assert.equal(counters.openFinal.length, 1, '已完成报告点击胶囊必须打开终稿')
    const [sessionArg, pathArg] = counters.openFinal[0] ?? []
    assert.equal(sessionArg, 's1')
    assert.equal(pathArg, 'drt_demo/final/v1.md')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-20：BUG-885——ResearchHeaderPill 折事件没传 { cwd }，绝对 present 路径
// `/ws/drt_demo/final/v1.md` 归一失败 → deliveredPath/reopenedAt 恒 null，重开态胶囊不显示。
test('BUG-885 绝对 present 路径带 cwd：重开中的会话 pill 仍显示「重跑中」', async () => {
  const absoluteReworked = [
    { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
    { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: '/ws/drt_demo/final/v1.md' }] } },
    { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
    { type: 'turn/start', seq: 5, time: T, data: { turn: 3 } },
    { type: 'tool/call', seq: 6, time: T + 1, data: { turn: 3, step: 1, callId: 'c2', name: 'edit', arguments: { file_path: 'drt_demo/final/v2.md' } } },
  ]
  const { view, rtl } = await renderPill(absoluteReworked, tZh)
  try {
    await rtl.waitFor(() => {
      if (!(pillButton(view.container).textContent ?? '').includes(zh.pillRerunning)) throw new Error('wait rerunning pill (absolute path)')
    })
  } finally {
    rtl.cleanup()
  }
})
