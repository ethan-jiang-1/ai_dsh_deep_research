// research-session-row.spec.mjs — 左栏会话行研究状态标、悬停摘要、菜单项与 HeroOptions 渲染回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '../../../packages/deep-research-pack/src/client/index.ts'
import { loadRtl, makeTranslator } from '../client-dom-helpers.ts'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { HubTab } from '../../../packages/deep-research-pack/src/client/contract/hub-types.ts'
import type { ResearchRunProjection } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import {
  ResearchSessionHover,
  ResearchSessionLeading,
  ResearchSessionOpenFinalMenuItem,
} from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSessionRow.tsx'
import { HeroResearchOptions } from '../../../packages/deep-research-pack/src/client/start-and-chrome/HeroResearchOptions.tsx'

type LeadingProps = Parameters<typeof ResearchSessionLeading>[0]
type HoverProps = Parameters<typeof ResearchSessionHover>[0]
type MenuItemProps = Parameters<typeof ResearchSessionOpenFinalMenuItem>[0]
type HeroOptionsProps = Parameters<typeof HeroResearchOptions>[0]
type TranslateFn = LeadingProps['t']
type UseSessionsFn = LeadingProps['useSessions']
type SessionListState = Parameters<Parameters<UseSessionsFn>[0]>[0]
type SessionSummary = NonNullable<SessionListState['byId'][SessionId]>

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const sid = SessionId

const translateOf = (table: Record<string, string>): TranslateFn => {
  const base = makeTranslator(table)
  return (key, params) => {
    if (!params) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = translateOf(zh)
const tEn = translateOf(en)

function makeSessionsHook(projectionById: Record<string, ResearchRunProjection | undefined>): UseSessionsFn {
  const byId: Record<string, SessionSummary> = Object.fromEntries(
    Object.entries(projectionById).map(([id, p]) => [
      id,
      stubAs<SessionSummary>({
        id: sid(id),
        ...(p !== undefined ? { projectionValues: { researchRun: p } } : {}),
      }),
    ]),
  )
  const state = stubAs<SessionListState>({
    ids: Object.keys(projectionById).map(sid),
    byId,
    projectionsBySession: {},
  })
  return <Selected>(selector: (s: SessionListState) => Selected): Selected => selector(state)
}

test('ResearchSessionLeading：非研究/idle 零渲染，hitl_pending / running / delivered 渲染对应状态与无障碍文案', async () => {
  const rtl = await loadRtl()
  const useSessions = makeSessionsHook({
    sIdle: { schemaVersion: 1, slug: null, phase: 'idle', hitlKind: null, deliveredPath: null, updatedAt: 1 },
    sHitl: { schemaVersion: 1, slug: 'ai-chip', phase: 'hitl_pending', hitlKind: 'hitl1', deliveredPath: null, updatedAt: 2 },
    sDeliv: { schemaVersion: 1, slug: 'un-sc', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_un-sc/final/readable-v1.md', updatedAt: 3 },
  })
  try {
    const rIdle = rtl.render(createElement(ResearchSessionLeading, stubAs<LeadingProps>({ sessionId: sid('sIdle'), useSessions, t: tZh })))
    assert.equal(rIdle.container.innerHTML, '', 'idle 会话不得渲染任何指示器')
    rIdle.unmount()

    const rHitl = rtl.render(createElement(ResearchSessionLeading, stubAs<LeadingProps>({ sessionId: sid('sHitl'), useSessions, t: tZh })))
    const mark = rHitl.container.querySelector('[data-research-row-phase="hitl_pending"]')
    assert.ok(mark, 'HITL 挂起必须渲染 hitl_pending 状态标')
    assert.match(mark.textContent ?? '', /方案待确认/)
    assert.match(mark.textContent ?? '', /drt_ai-chip/)
    let bubbled = 0
    rHitl.container.addEventListener('click', () => { bubbled += 1 })
    rtl.fireEvent.click(mark)
    assert.equal(bubbled, 1, '点击左侧状态点必须冒泡到会话行，不得阻断打开会话')
    rHitl.unmount()

    const rDeliv = rtl.render(createElement(ResearchSessionLeading, stubAs<LeadingProps>({ sessionId: sid('sDeliv'), useSessions, t: tEn })))
    const markEn = rDeliv.container.querySelector('[data-research-row-phase="delivered"]')
    assert.ok(markEn, '已交付必须渲染 delivered 状态标')
    assert.match(markEn.textContent ?? '', /Report ready/)
  } finally {
    rtl.cleanup()
  }
})

test('ResearchSessionHover 与 ResearchSessionOpenFinalMenuItem：展示 slug/阶段并在已交付会话执行打开终稿', async () => {
  const rtl = await loadRtl()
  const useSessions = makeSessionsHook({
    sDeliv: { schemaVersion: 1, slug: 'un-sc', phase: 'delivered', hitlKind: null, deliveredPath: 'drt_un-sc/final/readable-v1.md', updatedAt: 3 },
    sRun: { schemaVersion: 1, slug: 'active-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 2 },
  })
  try {
    const rHover = rtl.render(createElement(ResearchSessionHover, stubAs<HoverProps>({ sessionId: sid('sDeliv'), useSessions, t: tZh })))
    assert.match(rHover.container.textContent ?? '', /drt_un-sc/)
    assert.match(rHover.container.textContent ?? '', /报告已就绪/)
    rHover.unmount()

    let closed = false
    const opened: Array<readonly [SessionId, string]> = []
    const rMenuRun = rtl.render(createElement(ResearchSessionOpenFinalMenuItem, stubAs<MenuItemProps>({
      sessionId: sid('sRun'),
      displayTitle: 'Active',
      useSessions,
      useMenuOpenState: () => [true, () => { closed = true }],
      openSessionFinal: (sessionId, p) => { opened.push([sessionId, p]) },
      t: tZh,
    })))
    assert.equal(rMenuRun.container.innerHTML, '', '未交付会话菜单不得显示打开终稿')
    rMenuRun.unmount()

    const rMenuDeliv = rtl.render(createElement(ResearchSessionOpenFinalMenuItem, stubAs<MenuItemProps>({
      sessionId: sid('sDeliv'),
      displayTitle: 'Delivered',
      useSessions,
      useMenuOpenState: () => [true, () => { closed = true }],
      openSessionFinal: (sessionId, p) => { opened.push([sessionId, p]) },
      t: tZh,
    })))
    const btn = rMenuDeliv.container.querySelector('[role="menuitem"]')
    assert.ok(btn, '已交付会话必须显示打开研究终稿菜单项')
    assert.match(btn.textContent ?? '', /打开研究终稿/)
    rtl.fireEvent.click(btn)
    assert.equal(closed, true, '点击后必须关闭行菜单')
    assert.deepEqual(opened, [[sid('sDeliv'), 'drt_un-sc/final/readable-v1.md']])
  } finally {
    rtl.cleanup()
  }
})

test('HeroResearchOptions：单枚「自动托管 · 偏好」菜单收口，点击展开并直达方法 / 视角 / 归档', async () => {
  const rtl = await loadRtl()
  const opened: HubTab[] = []
  try {
    const { container } = rtl.render(createElement(HeroResearchOptions, stubAs<HeroOptionsProps>({
      openHubTab: (tab) => { opened.push(tab) },
      t: tZh,
    })))
    const trigger = container.querySelector('[data-testid="hero-opt-preferences"]')
    assert.ok(trigger, '应渲染单枚克制偏好触发器')
    assert.match(trigger.textContent ?? '', /自动托管 · 偏好/)

    for (const label of ['研究方法', '分析视角', '方法与归档']) {
      rtl.fireEvent.click(trigger)
      const items = [...document.querySelectorAll('[role="menuitem"]')]
      const target = items.find(node => (node.textContent ?? '').includes(label))
      assert.ok(target, `偏好菜单应包含「${label}」`)
      rtl.fireEvent.click(target)
    }
    assert.deepEqual(opened, ['methods', 'lenses', 'runs'])
  } finally {
    rtl.cleanup()
  }
})
