// viewport-geometry.ts — 真浏览器通用物理几何、可达性与样式命中率纯判据（v3）。
//
// 为什么存在（BUG-642 → BUG-657 / BUG-662 / BUG-667 / BUG-670 / BUG-671 / BUG-673 复盘）：
//   用 readFileSync 正则测 CSS 选择器会在上游 DOM 多一层包裹时 100% 假绿（BUG-657）。
export const GEOMETRY_THRESHOLDS = Object.freeze({
  overflowTolerancePx: 2,
  minInteractiveWidthPx: 18,
  minInteractiveHeightPx: 18,
  minInputWidthPx: 44,
  minContrastRatio: 3.0,
})
type GeometryThresholds = typeof GEOMETRY_THRESHOLDS
export interface OverflowSample {
  label: string
  scrollWidth: number
  clientWidth: number
  overflowX?: string | undefined
  textOverflow?: string | undefined
  rectRight?: number | undefined
  containerRight?: number | undefined
}
export interface InteractiveSample {
  label: string
  tag?: string | undefined
  width: number
  height: number
  disabled?: boolean | undefined
  hitTestOk?: boolean | null | undefined
  hitTargetDesc?: string | null | undefined
}
export interface PopoverRect {
  label: string
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}
export interface ViewportSize {
  width: number
  height: number
}
export interface RgbColor {
  r: number
  g: number
  b: number
  a: number
}
export interface ContrastSample {
  label: string
  color: string
  backgroundColor: string
}
export interface LiveDomContrastSample {
  label: string
  color: string
  bgLayers: readonly string[]
  bodyBg: string
}
export function evaluateOverflowIssues(
  samples: readonly OverflowSample[],
  opts: { tolerancePx?: number } = {},
): string[] {
  const tol = opts.tolerancePx ?? GEOMETRY_THRESHOLDS.overflowTolerancePx
  const issues: string[] = []
  for (const s of samples) {
    const allowsXScroll = s.overflowX === 'auto' || s.overflowX === 'scroll'
    const isIntentionalEllipsis = s.textOverflow === 'ellipsis' && s.overflowX === 'hidden'
    if (!allowsXScroll && !isIntentionalEllipsis && s.clientWidth > 0 && s.scrollWidth > s.clientWidth + tol) {
      issues.push(`${s.label}: 横向溢出 scrollWidth(${Math.round(s.scrollWidth)}) > clientWidth(${Math.round(s.clientWidth)})`)
    }
    if (
      typeof s.rectRight === 'number'
      && typeof s.containerRight === 'number'
      && s.containerRight > 0
      && s.rectRight > s.containerRight + tol
    ) {
      issues.push(`${s.label}: 右缘裁切 rectRight(${Math.round(s.rectRight)}) > containerRight(${Math.round(s.containerRight)})`)
    }
  }
  return issues
}
export function evaluateInteractiveReachability(
  samples: readonly InteractiveSample[],
  thresholds: Partial<GeometryThresholds> = {},
): string[] {
  const minW = thresholds.minInteractiveWidthPx ?? GEOMETRY_THRESHOLDS.minInteractiveWidthPx
  const minH = thresholds.minInteractiveHeightPx ?? GEOMETRY_THRESHOLDS.minInteractiveHeightPx
  const minInputW = thresholds.minInputWidthPx ?? GEOMETRY_THRESHOLDS.minInputWidthPx
  const issues: string[] = []
  for (const s of samples) {
    const tag = (s.tag || '').toLowerCase()
    const isTextInput = tag === 'input' || tag === 'textarea'
    if (isTextInput && s.width < minInputW) {
      issues.push(`${s.label}: 输入框宽度过窄 width=${Math.round(s.width)}px < ${minInputW}px（疑似被 flex 压扁）`)
    } else if (s.width < minW || s.height < minH) {
      issues.push(`${s.label}: 交互控件尺寸过小 ${Math.round(s.width)}×${Math.round(s.height)}px < ${minW}×${minH}px`)
    }
    if (!s.disabled && s.hitTestOk === false) {
      const blocker = s.hitTargetDesc ? `（被 ${s.hitTargetDesc} 遮挡）` : ''
      issues.push(`${s.label}: 中心点 hit-test 失败${blocker}`)
    }
  }
  return issues
}
/**
 * 断言跨宿主覆盖 CSS 选择器在目标页面场景下真实命中 >= 1 个 DOM 节点（防 BUG-657）。
 */
export function evaluateSelectorHits(expectedSelectors: readonly string[], hitCounts: Readonly<Record<string, number>>): string[] {
  const issues: string[] = []
  for (const sel of expectedSelectors) {
    const count = hitCounts[sel] ?? 0
    if (count < 1) {
      issues.push(`styles.ts 选择器 0 命中（疑似上游 DOM 包裹结构漂移）：${sel}`)
    }
  }
  return issues
}
/**
 * 断言触发后的弹层/抽屉/目录与当前视口相交（防展开在视口外，BUG-454 / BUG-670）。
 */
export function evaluatePopoverInViewport(rect: PopoverRect, viewport: ViewportSize): string[] {
  const issues: string[] = []
  if (rect.width <= 0 || rect.height <= 0) {
    issues.push(`${rect.label}: 弹层/目录未渲染出有效尺寸 (${Math.round(rect.width)}×${Math.round(rect.height)})`)
    return issues
  }
  const visibleY = rect.bottom > 4 && rect.top < viewport.height - 4
  const visibleX = rect.right > 4 && rect.left < viewport.width - 4
  if (!visibleY || !visibleX) {
    issues.push(`${rect.label}: 弹层/目录落在视口外 rect=[${Math.round(rect.left)},${Math.round(rect.top)}..${Math.round(rect.right)},${Math.round(rect.bottom)}] vs viewport=${viewport.width}×${viewport.height}`)
  }
  return issues
}
function colorText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return ''
}
function parseColorToken(token: string, pctScale: number, numScale: number): number | null {
  const t = token.trim().toLowerCase()
  if (t === 'none') return 0
  if (t.endsWith('%')) {
    const pct = Number(t.slice(0, -1))
    return Number.isFinite(pct) ? (pct / 100) * pctScale : null
  }
  if (t === '') return null
  const num = Number(t)
  return Number.isFinite(num) ? num * numScale : null
}
function rgbFromMatch(match: RegExpExecArray, numScale: number): RgbColor | null {
  const r = parseColorToken(match[1] ?? '', 255, numScale)
  const g = parseColorToken(match[2] ?? '', 255, numScale)
  const b = parseColorToken(match[3] ?? '', 255, numScale)
  const aToken: string | undefined = match[4]
  const a = aToken === undefined ? 1 : parseColorToken(aToken, 1, 1)
  if (r === null || g === null || b === null || a === null) return null
  return {
    r: Math.max(0, Math.min(255, r)),
    g: Math.max(0, Math.min(255, g)),
    b: Math.max(0, Math.min(255, b)),
    a: Math.max(0, Math.min(1, a)),
  }
}
export function parseRgbColor(cssColor: unknown): RgbColor | null {
  const raw = colorText(cssColor).trim()
  const rgbMatch = /^rgba?\(\s*([^\s,/]+)\s*[,\s]\s*([^\s,/]+)\s*[,\s]\s*([^\s,/)]+)(?:\s*[,/]\s*([^\s)]+))?\s*\)$/i.exec(raw)
  if (rgbMatch !== null) return rgbFromMatch(rgbMatch, 1)
  const srgbMatch = /^color\(\s*srgb\s+([^\s/]+)\s+([^\s/]+)\s+([^\s/)]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/i.exec(raw)
  if (srgbMatch !== null) return rgbFromMatch(srgbMatch, 255)
  return null
}
export function relativeLuminance(rgb: RgbColor): number {
  const chan = (c: number): number => {
    const s = Math.max(0, Math.min(255, c)) / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b)
}
export function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const bgOpaque: RgbColor = bg.a < 1
    ? {
      r: bg.r * bg.a + 255 * (1 - bg.a),
      g: bg.g * bg.a + 255 * (1 - bg.a),
      b: bg.b * bg.a + 255 * (1 - bg.a),
      a: 1,
    }
    : bg
  const fgBlended: RgbColor = fg.a < 1
    ? {
      r: fg.r * fg.a + bgOpaque.r * (1 - fg.a),
      g: fg.g * fg.a + bgOpaque.g * (1 - fg.a),
      b: fg.b * fg.a + bgOpaque.b * (1 - fg.a),
      a: 1,
    }
    : fg
  const l1 = relativeLuminance(fgBlended)
  const l2 = relativeLuminance(bgOpaque)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}
/**
 * 评估文本前景与背景在当前媒体/主题下的对比度底线（防 BUG-439 / BUG-671 白底白字）。
 */
export function evaluateContrastIssues(samples: readonly ContrastSample[], minRatio = GEOMETRY_THRESHOLDS.minContrastRatio): string[] {
  const issues: string[] = []
  for (const s of samples) {
    const fg = parseRgbColor(s.color)
    const bg = parseRgbColor(s.backgroundColor)
    if (fg === null || bg === null) {
      issues.push(`${s.label}: 颜色无法解析（fg=${s.color} bg=${s.backgroundColor}）——禁止静默跳过对比度校验`)
      continue
    }
    const ratio = contrastRatio(fg, bg)
    if (ratio < minRatio) {
      issues.push(`${s.label}: 对比度不足 ratio=${ratio.toFixed(2)} < ${minRatio.toFixed(1)}（fg=${s.color} bg=${s.backgroundColor}）`)
    }
  }
  return issues
}
export function evaluateLiveDomContrastSamples(raw: readonly LiveDomContrastSample[], minRatio = GEOMETRY_THRESHOLDS.minContrastRatio): {
  sampleCount: number
  issues: string[]
} {
  const unparseableIssues: string[] = []
  const resolved: ContrastSample[] = []
  for (const item of raw) {
    const base = parseRgbColor(item.bodyBg)
    if (base === null) {
      unparseableIssues.push(`${item.label}: bodyBg 无法解析（${item.bodyBg}）`)
      continue
    }
    let bg = base.a < 1
      ? {
        r: base.r * base.a + 255 * (1 - base.a),
        g: base.g * base.a + 255 * (1 - base.a),
        b: base.b * base.a + 255 * (1 - base.a),
        a: 1,
      }
      : { r: base.r, g: base.g, b: base.b, a: 1 }
    let badLayer: string | null = null
    for (let i = item.bgLayers.length - 1; i >= 0; i -= 1) {
      const rawLayer = item.bgLayers[i] ?? ''
      const layer = parseRgbColor(rawLayer)
      if (layer === null) {
        badLayer = rawLayer
        break
      }
      bg = {
        r: layer.r * layer.a + bg.r * (1 - layer.a),
        g: layer.g * layer.a + bg.g * (1 - layer.a),
        b: layer.b * layer.a + bg.b * (1 - layer.a),
        a: 1,
      }
    }
    if (badLayer !== null) {
      unparseableIssues.push(`${item.label}: 背景层无法解析（${badLayer}）`)
      continue
    }
    resolved.push({
      label: item.label,
      color: item.color,
      backgroundColor: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
    })
  }
  return {
    sampleCount: resolved.length,
    issues: [...unparseableIssues, ...evaluateContrastIssues(resolved, minRatio)],
  }
}
