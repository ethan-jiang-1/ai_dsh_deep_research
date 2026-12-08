// viewport-geometry.ts — 真浏览器通用物理几何、可达性与样式命中率纯判据（v3）。
//
// 为什么存在（BUG-642 → BUG-657 / BUG-662 / BUG-667 / BUG-670 / BUG-671 / BUG-673 复盘）：
//   用 readFileSync 正则测 CSS 选择器会在上游 DOM 多一层包裹时 100% 假绿（BUG-657）。
//   本模块把「横向溢出/右缘裁切」「交互控件压扁/遮挡不可点」「宿主覆盖选择器 0 命中」
//   「弹层/目录在视口外」与「暗/打印模式对比度坍塌」抽为无 DOM/无 Playwright 依赖的纯判据，
//   由 client-load.entry.ts 在真 Chromium 采集坐标/计算样式后统一裁决，并在 tests/run/harness/ 直测。

export const GEOMETRY_THRESHOLDS = Object.freeze({
  overflowTolerancePx: 2,
  minInteractiveWidthPx: 18,
  minInteractiveHeightPx: 18,
  minInputWidthPx: 44,
  minContrastRatio: 3.0,
})

/** 阈值表的可覆盖子集（调用点只改关心的一项，其余用共享默认）。 */
type GeometryThresholds = typeof GEOMETRY_THRESHOLDS

/** 容器几何采样（`label` 用于问题文案；rect/container 右侧坐标可选——缺省 = 该元素不判右缘）。 */
export interface OverflowSample {
  label: string
  scrollWidth: number
  clientWidth: number
  overflowX?: string | undefined
  textOverflow?: string | undefined
  rectRight?: number | undefined
  containerRight?: number | undefined
}

/** 可见交互控件几何 + hit-test 采样。 */
export interface InteractiveSample {
  label: string
  tag?: string | undefined
  width: number
  height: number
  disabled?: boolean | undefined
  hitTestOk?: boolean | null | undefined
  hitTargetDesc?: string | null | undefined
}

/** 弹层/抽屉/目录的视口矩形。 */
export interface PopoverRect {
  label: string
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

/** 视口尺寸。 */
export interface ViewportSize {
  width: number
  height: number
}

/** 解析后的 RGB(A) 颜色通道（a = 0–1）。 */
export interface RgbColor {
  r: number
  g: number
  b: number
  a: number
}

/** 对比度采样（`color` / `backgroundColor` = 计算样式的 CSS 颜色串）。 */
export interface ContrastSample {
  label: string
  color: string
  backgroundColor: string
}

/** 活 DOM 文本节点的背景层采样（bgLayers = 祖先链半透明背景，bodyBg = body 背景）。 */
export interface LiveDomContrastSample {
  label: string
  color: string
  bgLayers: readonly string[]
  bodyBg: string
}

/**
 * 评估容器/控件是否存在意外横向溢出或右缘裁切。
 * @param samples - 元素几何采样（`label` 用于问题文案）。
 * @param opts.tolerancePx - 溢出/裁切容差（px），缺省 = 共享阈值。
 * @returns 问题描述列表（空 = 绿）。
 */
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

/**
 * 评估可见交互控件是否被压扁（0–14px）或被遮罩/全屏面板挡死（elementFromPoint 落空）。
 * @param samples - 控件几何 + hit-test 采样。
 * @param thresholds - 覆盖共享阈值的子集。
 * @returns 问题描述列表（空 = 绿）。
 */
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

/** CSS 颜色串的标量读法：字符串直取，数字/布尔按字面量，其余（nullish/对象）→ ''（绝不 `[object Object]`）。 */
function colorText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return ''
}

/**
 * 解析 CSS 数值 / 百分比 / `none` 颜色通道令牌。
 * @param token CSS 通道令牌
 * @param pctScale 百分比 `100%` 对应的基准
 * @param numScale 纯数值通道缩放因子
 */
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

/**
 * 解析 CSS `rgb(...)` / `rgba(...)` 与 CSS Color 4 `color(srgb ...)` 颜色字符串
 * （Chromium 对 `color-mix(in srgb, ...)` 序列化为 `color(srgb r g b [/ a])`）。
 */
export function parseRgbColor(cssColor: unknown): RgbColor | null {
  const raw = colorText(cssColor).trim()
  const rgbMatch = /^rgba?\(\s*([^\s,/]+)\s*[,\s]\s*([^\s,/]+)\s*[,\s]\s*([^\s,/)]+)(?:\s*[,/]\s*([^\s)]+))?\s*\)$/i.exec(raw)
  if (rgbMatch !== null) {
    const r = parseColorToken(rgbMatch[1] ?? '', 255, 1)
    const g = parseColorToken(rgbMatch[2] ?? '', 255, 1)
    const b = parseColorToken(rgbMatch[3] ?? '', 255, 1)
    const aToken: string | undefined = rgbMatch[4]
    const a = aToken === undefined ? 1 : parseColorToken(aToken, 1, 1)
    if (r === null || g === null || b === null || a === null) return null
    return {
      r: Math.max(0, Math.min(255, r)),
      g: Math.max(0, Math.min(255, g)),
      b: Math.max(0, Math.min(255, b)),
      a: Math.max(0, Math.min(1, a)),
    }
  }
  const srgbMatch = /^color\(\s*srgb\s+([^\s/]+)\s+([^\s/]+)\s+([^\s/)]+)(?:\s*\/\s*([^\s)]+))?\s*\)$/i.exec(raw)
  if (srgbMatch !== null) {
    const r = parseColorToken(srgbMatch[1] ?? '', 255, 255)
    const g = parseColorToken(srgbMatch[2] ?? '', 255, 255)
    const b = parseColorToken(srgbMatch[3] ?? '', 255, 255)
    const aToken: string | undefined = srgbMatch[4]
    const a = aToken === undefined ? 1 : parseColorToken(aToken, 1, 1)
    if (r === null || g === null || b === null || a === null) return null
    return {
      r: Math.max(0, Math.min(255, r)),
      g: Math.max(0, Math.min(255, g)),
      b: Math.max(0, Math.min(255, b)),
      a: Math.max(0, Math.min(1, a)),
    }
  }
  return null
}

/**
 * 相对亮度（WCAG；rgb 的 a 通道不参与）。
 */
export function relativeLuminance(rgb: RgbColor): number {
  const chan = (c: number): number => {
    const s = Math.max(0, Math.min(255, c)) / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b)
}

/**
 * 计算前景在背景上的 WCAG 对比度（自动处理前景 alpha 混色）。
 */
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

/**
 * 合成活 DOM 文本节点沿祖先链采集的半透明背景层，并按对比度底线校验（不可解析颜色与空采样 fail-loud）。
 */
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
