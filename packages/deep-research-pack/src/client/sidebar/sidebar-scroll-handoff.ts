/**
 * sidebar-scroll-handoff.ts —— 对齐 DSH 0.2.2 `ui-sidebar` 的侧栏滚轮接力协议（BUG-713）。
 *
 * 当用户在侧栏顶部（品牌区、新研究按钮或面板导航列表）滚动垂直滚轮时，
 * 将滚动量平滑接力给 `sidebar.workspaces` 槽位通过 `useSectionScroller().bindScrollerRef`
 * 注册的列表滚动容器；水平滚轮、Ctrl 缩放手势、模态遮罩与容器内原生滚动均保持礼让。
 */
import type { RefCallback } from 'react'
import type { SectionScroller, SidebarSectionHookContext } from '@deepseek-ai/dsh-client-ui-sidebar/client'

export interface SidebarScrollHandoff {
  readonly bindViewportRef: RefCallback<HTMLElement>
  readonly hookContext: SidebarSectionHookContext
}

function verticalWheelPixels(event: WheelEvent, page: number): number | undefined {
  if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return undefined
  if (event.deltaMode === 1) return event.deltaY * 16
  if (event.deltaMode === 2) return event.deltaY * page
  return event.deltaY
}

function scrollClamped(element: HTMLElement, delta: number): number {
  const before = element.scrollTop
  const maxTop = Math.max(0, element.scrollHeight - element.clientHeight)
  const target = Math.max(0, Math.min(maxTop, before + delta))
  element.scrollTop = target
  return element.scrollTop - before
}

/** 创建单棵侧栏渲染树的滚轮接力控制器，返回稳定的 viewport ref 与槽位 hookContext。 */
export function createSidebarScrollHandoff(): SidebarScrollHandoff {
  let scroller: HTMLElement | null = null
  let releaseViewport: (() => void) | undefined

  const handle = (viewport: HTMLElement, event: WheelEvent): void => {
    if (scroller === null || event.defaultPrevented) return
    const delta = verticalWheelPixels(event, viewport.clientHeight)
    if (delta === undefined || delta === 0) return
    const target = event.target as Node | null
    // 指针已在滚动容器内部时保留原生惯性滚动
    if (target !== null && scroller.contains(target)) return
    const maxScroll = scroller.scrollHeight - scroller.clientHeight
    if (maxScroll <= 0) return
    const moved = scrollClamped(scroller, delta)
    if (moved !== 0 && event.cancelable) event.preventDefault()
  }

  const sectionScroller: SectionScroller = {
    bindScrollerRef: (element) => { scroller = element },
  }

  const bindViewportRef: RefCallback<HTMLElement> = (element) => {
    releaseViewport?.()
    releaseViewport = undefined
    if (element === null) return
    const onWheel = (event: WheelEvent): void => { handle(element, event) }
    element.addEventListener('wheel', onWheel, { passive: false })
    releaseViewport = () => { element.removeEventListener('wheel', onWheel) }
  }

  return {
    bindViewportRef,
    hookContext: { useSectionScroller: () => sectionScroller },
  }
}
