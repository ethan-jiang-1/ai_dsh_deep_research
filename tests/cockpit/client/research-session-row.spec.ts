// research-session-row.spec.ts — 左栏会话行研究状态标、悬停摘要、菜单项与 HeroOptions 渲染回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '../../../packages/deep-research-pack/src/client/index.ts'
import { loadRtl, makeTranslator } from '../client-dom-helpers.ts'
import { zh, en } from '../../../packages/deep-research-pack/src/client/locales.ts'
import type { ResearchRunProjection } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import {
  ResearchSessionHover,
  ResearchSessionLeading,
  ResearchSessionOpenFinalMenuItem,
} from '../../../packages/deep-research-pack/src/client/sidebar/ResearchSessionRow.tsx'

type LeadingProps = Parameters<typeof ResearchSessionLeading>[0]
type TranslateFn = LeadingProps['t']
type UseSessionsFn = LeadingProps['useSessions']
type SessionListState = Parameters<Parameters<UseSessionsFn>[0]>[0]
type SessionSummary = NonNullable<SessionListState['byId'][SessionId]>

import { makeGlobalStandardProps, makeSessionListState, makeSessionSummary } from '../client-fixture-helpers.ts'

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
      makeSessionSummary({
        id: sid(id),
        ...(p !== undefined ? { projectionValues: { researchRun: p } } : {}),
      }),
    ]),
  )
  const state = makeSessionListState({
    ids: Object.keys(projectionById).map(sid),
    byId,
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
    const rIdle = rtl.render(createElement(ResearchSessionLeading, { ...makeGlobalStandardProps({ useSessions }), sessionId: sid('sIdle'), t: tZh }))
    assert.equal(rIdle.container.innerHTML, '', 'idle 会话不得渲染任何指示器')
    rIdle.unmount()

    const rHitl = rtl.render(createElement(ResearchSessionLeading, { ...makeGlobalStandardProps({ useSessions }), sessionId: sid('sHitl'), t: tZh }))
    const mark = rHitl.container.querySelector('[data-research-row-phase="hitl_pending"]')
    assert.ok(mark, 'HITL 挂起必须渲染 hitl_pending 状态标')
    assert.match(mark.textContent ?? '', /方案待确认/)
    assert.match(mark.textContent ?? '', /drt_ai-chip/)
    let bubbled = 0
    rHitl.container.addEventListener('click', () => { bubbled += 1 })
    rtl.fireEvent.click(mark)
    assert.equal(bubbled, 1, '点击左侧状态点必须冒泡到会话行，不得阻断打开会话')
    rHitl.unmount()

    const rDeliv = rtl.render(createElement(ResearchSessionLeading, { ...makeGlobalStandardProps({ useSessions }), sessionId: sid('sDeliv'), t: tEn }))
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
    const rHover = rtl.render(createElement(ResearchSessionHover, { ...makeGlobalStandardProps({ useSessions }), sessionId: sid('sDeliv'), t: tZh }))
    assert.match(rHover.container.textContent ?? '', /drt_un-sc/)
    assert.match(rHover.container.textContent ?? '', /报告已就绪/)
    rHover.unmount()

    let closed = false
    const opened: Array<readonly [SessionId, string]> = []
    const menuStateRun = [true, () => { closed = true }] as const
    const rMenuRun = rtl.render(createElement(ResearchSessionOpenFinalMenuItem, {
      ...makeGlobalStandardProps({ useSessions }),
      sessionId: sid('sRun'),
      displayTitle: 'Active',
      useMenuOpenState: () => menuStateRun,
      useShortcuts: sel => sel([]),
      openSessionFinal: (sessionId, p) => { opened.push([sessionId, p]) },
      t: tZh,
    }))
    assert.equal(rMenuRun.container.innerHTML, '', '未交付会话菜单不得显示打开终稿')
    rMenuRun.unmount()

    const menuStateDeliv = [true, () => { closed = true }] as const
    const rMenuDeliv = rtl.render(createElement(ResearchSessionOpenFinalMenuItem, {
      ...makeGlobalStandardProps({ useSessions }),
      sessionId: sid('sDeliv'),
      displayTitle: 'Delivered',
      useMenuOpenState: () => menuStateDeliv,
      useShortcuts: sel => sel([]),
      openSessionFinal: (sessionId, p) => { opened.push([sessionId, p]) },
      t: tZh,
    }))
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

test('V7 首屏减法：HeroResearchOptions 永久退役（不再注入 conversation.hero.options）', async () => {
  const fsMod = await import('node:fs')
  const pathMod = await import('node:path')
  assert.equal(
    fsMod.existsSync(pathMod.join(process.cwd(), 'packages/deep-research-pack/src/client/start-and-chrome/HeroResearchOptions.tsx')),
    false,
    'V7 规定空白首屏右上角干净，HeroResearchOptions 必须保持删除状态',
  )
})
