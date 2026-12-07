// viewport-geometry.mjs — 真浏览器通用物理几何、可达性与样式命中率纯判据（v3）。
//
// 为什么存在（BUG-642 → BUG-657 / BUG-662 / BUG-667 / BUG-670 / BUG-671 / BUG-673 复盘）：
//   用 readFileSync 正则测 CSS 选择器会在上游 DOM 多一层包裹时 100% 假绿（BUG-657）。
//   本模块把「横向溢出/右缘裁切」「交互控件压扁/遮挡不可点」「宿主覆盖选择器 0 命中」
//   「弹层/目录在视口外」与「暗/打印模式对比度坍塌」抽为无 DOM/无 Playwright 依赖的纯判据，
//   由 client-load.entry.mjs 在真 Chromium 采集坐标/计算样式后统一裁决，并在 tests/run/harness/ 直测。

export const GEOMETRY_THRESHOLDS = Object.freeze({
  overflowTolerancePx: 2,
  minInteractiveWidthPx: 18,
  minInteractiveHeightPx: 18,
  minInputWidthPx: 44,
  minContrastRatio: 3.0,
})

/**
 * 评估容器/控件是否存在意外横向溢出或右缘裁切。
 * @param {ReadonlyArray<{ label: string, scrollWidth: number, clientWidth: number, overflowX?: string, textOverflow?: string, rectRight?: number, containerRight?: number }>} samples
 * @param {{ tolerancePx?: number }} [opts]
 * @returns {string[]}
 */
export function evaluateOverflowIssues(samples, opts = {}) {
  const tol = opts.tolerancePx ?? GEOMETRY_THRESHOLDS.overflowTolerancePx
  /** @type {string[]} */
  const issues = []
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
 * @param {ReadonlyArray<{ label: string, tag: string, role?: string, width: number, height: number, hitTestOk: boolean, hitTargetDesc?: string, disabled?: boolean }>} samples
 * @param {Partial<typeof GEOMETRY_THRESHOLDS>} [thresholds]
 * @returns {string[]}
 */
export function evaluateInteractiveReachability(samples, thresholds = {}) {
  const minW = thresholds.minInteractiveWidthPx ?? GEOMETRY_THRESHOLDS.minInteractiveWidthPx
  const minH = thresholds.minInteractiveHeightPx ?? GEOMETRY_THRESHOLDS.minInteractiveHeightPx
  const minInputW = thresholds.minInputWidthPx ?? GEOMETRY_THRESHOLDS.minInputWidthPx
  /** @type {string[]} */
  const issues = []
  for (const s of samples) {
    const tag = String(s.tag || '').toLowerCase()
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
 * @param {ReadonlyArray<string>} expectedSelectors
 * @param {Readonly<Record<string, number>>} hitCounts
 * @returns {string[]}
 */
export function evaluateSelectorHits(expectedSelectors, hitCounts) {
  /** @type {string[]} */
  const issues = []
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
 * @param {{ label: string, top: number, bottom: number, left: number, right: number, width: number, height: number }} rect
 * @param {{ width: number, height: number }} viewport
 * @returns {string[]}
 */
export function evaluatePopoverInViewport(rect, viewport) {
  /** @type {string[]} */
  const issues = []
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

/**
 * 解析 CSS 数值 / 百分比 / `none` 颜色通道令牌。
 * @param {string} token
 * @param {number} pctScale 百分比 `100%` 对应的基准
 * @param {number} numScale 纯数值通道缩放因子
 * @returns {number | null}
 */
function parseColorToken(token, pctScale, numScale) {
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
 * @param {string} cssColor
 * @returns {{ r: number, g: number, b: number, a: number } | null}
 */
export function parseRgbColor(cssColor) {
  const raw = String(cssColor || '').trim()
  const rgbMatch = /^rgba?\(\s*([^\s,/]+)\s*[,\s]\s*([^\s,/]+)\s*[,\s]\s*([^\s,/)]+)(?:\s*[,/]\s*([^\s)]+))?\s*\)$/i.exec(raw)
  if (rgbMatch !== null) {
    const r = parseColorToken(rgbMatch[1], 255, 1)
    const g = parseColorToken(rgbMatch[2], 255, 1)
    const b = parseColorToken(rgbMatch[3], 255, 1)
    const a = rgbMatch[4] !== undefined ? parseColorToken(rgbMatch[4], 1, 1) : 1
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
    const r = parseColorToken(srgbMatch[1], 255, 255)
    const g = parseColorToken(srgbMatch[2], 255, 255)
    const b = parseColorToken(srgbMatch[3], 255, 255)
    const a = srgbMatch[4] !== undefined ? parseColorToken(srgbMatch[4], 1, 1) : 1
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
 * @param {{ r: number, g: number, b: number }} rgb
 * @returns {number}
 */
export function relativeLuminance(rgb) {
  const chan = (c) => {
    const s = Math.max(0, Math.min(255, c)) / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b)
}

/**
 * 计算前景在背景上的 WCAG 对比度（自动处理前景 alpha 混色）。
 * @param {{ r: number, g: number, b: number, a: number }} fg
 * @param {{ r: number, g: number, b: number, a: number }} bg
 * @returns {number}
 */
export function contrastRatio(fg, bg) {
  const bgOpaque = bg.a < 1
    ? {
        r: bg.r * bg.a + 255 * (1 - bg.a),
        g: bg.g * bg.a + 255 * (1 - bg.a),
        b: bg.b * bg.a + 255 * (1 - bg.a),
      }
    : bg
  const fgBlended = fg.a < 1
    ? {
        r: fg.r * fg.a + bgOpaque.r * (1 - fg.a),
        g: fg.g * fg.a + bgOpaque.g * (1 - fg.a),
        b: fg.b * fg.a + bgOpaque.b * (1 - fg.a),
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
 * @param {ReadonlyArray<{ label: string, color: string, backgroundColor: string }>} samples
 * @param {number} [minRatio]
 * @returns {string[]}
 */
export function evaluateContrastIssues(samples, minRatio = GEOMETRY_THRESHOLDS.minContrastRatio) {
  /** @type {string[]} */
  const issues = []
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
 * @param {ReadonlyArray<{ label: string, color: string, bgLayers: ReadonlyArray<string>, bodyBg: string }>} raw
 * @param {number} [minRatio]
 * @returns {{ sampleCount: number, issues: string[] }}
 */
export function evaluateLiveDomContrastSamples(raw, minRatio = GEOMETRY_THRESHOLDS.minContrastRatio) {
  /** @type {string[]} */
  const unparseableIssues = []
  /** @type {Array<{ label: string, color: string, backgroundColor: string }>} */
  const resolved = []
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
    /** @type {string | null} */
    let badLayer = null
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
