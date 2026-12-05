/**
 * research-final/panel-state.ts —— 终稿页签里必须跨「studio ↔ sidebar」重挂存活的阅读态。
 *
 * 全屏切换按 `studioActive` 在两条布局分支间换容器（不同 `key`），React 会销毁重建子树；
 * 只要状态留在子组件（如 `BriefView` 的 16:9 模式与页码）就会被清零（BUG-656）。
 */
import { useEffect, useState } from 'react'

/** 简报演示态：模式 + 当前页（页码 0-based）。 */
export interface BriefSlideState {
  readonly mode: boolean
  readonly index: number
}

/**
 * 简报演示态：页签体持有，文档作用域（会话 + 目录 + 文件）变化时复位。
 * @param scopeKey - 文档身份键；变化即回到滚动模式第 1 页。
 * @returns 当前态与两个局部更新器。
 */
export function useBriefSlides(scopeKey: string): {
  readonly slides: BriefSlideState
  readonly setMode: (mode: boolean) => void
  readonly setIndex: (index: number) => void
} {
  const [slides, setSlides] = useState<BriefSlideState>({ mode: false, index: 0 })
  useEffect(() => { setSlides({ mode: false, index: 0 }) }, [scopeKey])
  return {
    slides,
    setMode: (mode) => { setSlides((prev) => ({ ...prev, mode })) },
    setIndex: (index) => { setSlides((prev) => ({ ...prev, index })) },
  }
}
