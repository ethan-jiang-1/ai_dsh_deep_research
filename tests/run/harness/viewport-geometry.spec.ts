import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  contrastRatio,
  evaluateContrastIssues,
  evaluateInteractiveReachability,
  evaluateLiveDomContrastSamples,
  evaluateOverflowIssues,
  evaluatePopoverInViewport,
  evaluateSelectorHits,
  parseRgbColor,
} from '../../../checks/lib/harness/viewport-geometry.mjs'

// 典型覆盖缺陷族：右裁切与横向溢出（含 BUG-641 / BUG-642 / BUG-657）。
test('evaluateOverflowIssues：拦截横向溢出与右缘裁切，放行明确可横滚或合法 ellipsis 容器', () => {
  assert.deepEqual(
    evaluateOverflowIssues([
      { label: 'ok-panel', scrollWidth: 320, clientWidth: 320, overflowX: 'visible', rectRight: 318, containerRight: 320 },
      { label: 'intentional-scroller', scrollWidth: 600, clientWidth: 320, overflowX: 'auto' },
      { label: 'intentional-ellipsis', scrollWidth: 260, clientWidth: 115, overflowX: 'hidden', textOverflow: 'ellipsis', rectRight: 200, containerRight: 220 },
    ]),
    [],
  )
  const bad = evaluateOverflowIssues([
    { label: 'hero-options', scrollWidth: 420, clientWidth: 335, overflowX: 'hidden', rectRight: 410, containerRight: 390 },
  ])
  assert.equal(bad.length, 2, '溢出与右缘裁切均应检出（BUG-641 / BUG-642 / BUG-657）')
})

// 典型覆盖缺陷族：压扁输入框、零高度控件与遮挡不可点击（如 BUG-667 / BUG-662 / BUG-673）。
test('evaluateInteractiveReachability：拦截压扁输入框、零高度控件与遮挡不可点', () => {
  assert.deepEqual(
    evaluateInteractiveReachability([
      { label: 'audience-input', tag: 'input', width: 120, height: 32, hitTestOk: true },
      { label: 'submit-btn', tag: 'button', width: 64, height: 28, hitTestOk: true },
      { label: 'disabled-btn', tag: 'button', width: 64, height: 28, hitTestOk: false, disabled: true },
    ]),
    [],
  )
  const bad = evaluateInteractiveReachability([
    { label: 'crushed-audience', tag: 'input', width: 12, height: 28, hitTestOk: true },
    { label: 'collapsed-coach', tag: 'button', width: 240, height: 0, hitTestOk: false, hitTargetDesc: 'div.overlay' },
  ])
  assert.equal(bad.length, 3, '压扁输入框 + 零高按钮 + 遮挡命中均应报错')
})

// 负例留证 2026-12-05：将 selectors 映射计数设为 0（模拟上游 DOM 多包一层致旧选择器失效），evaluateSelectorHits 必报「0 命中」（BUG-657）。
test('evaluateSelectorHits：任意宿主覆盖选择器在实机 DOM 为 0 命中即红（BUG-657）', () => {
  const selectors = ['html[data-dsh-deep-research] :has(> * > [data-slot="conversation.hero.options"])'] as const
  assert.deepEqual(evaluateSelectorHits(selectors, { [selectors[0]]: 1 }), [])
  const zero = evaluateSelectorHits(selectors, { [selectors[0]]: 0 })
  assert.equal(zero.length, 1)
  assert.ok(zero[0] !== undefined)
  assert.match(zero[0], /0 命中/)
})

// 典型覆盖缺陷族：在滚动视口外展开浮层/TOC/菜单（如 BUG-454 / BUG-670）。
test('evaluatePopoverInViewport：拦截在滚动视口外展开的 TOC / 菜单', () => {
  assert.deepEqual(
    evaluatePopoverInViewport({ label: 'final-toc', top: 48, bottom: 260, left: 20, right: 280, width: 260, height: 212 }, { width: 1280, height: 720 }),
    [],
  )
  const offTop = evaluatePopoverInViewport(
    { label: 'final-toc', top: -300, bottom: -20, left: 20, right: 280, width: 260, height: 280 },
    { width: 1280, height: 720 },
  )
  assert.equal(offTop.length, 1)
  assert.ok(offTop[0] !== undefined)
  assert.match(offTop[0], /视口外/)
})

// 典型覆盖缺陷族：深浅色主题与 @media print 导出高反差失败（如 BUG-671 / BUG-439）。
test('evaluateContrastIssues：拦截深色导出白底浅字与浅色黑底暗字', () => {
  assert.equal(parseRgbColor('rgb(15, 23, 42)')?.r, 15)
  const darkOnWhite = contrastRatio({ r: 15, g: 23, b: 42, a: 1 }, { r: 255, g: 255, b: 255, a: 1 })
  assert.ok(darkOnWhite > 10)

  assert.deepEqual(
    evaluateContrastIssues([{ label: 'print-h1', color: 'rgb(15, 23, 42)', backgroundColor: 'rgb(255, 255, 255)' }]),
    [],
  )
  const whiteOnWhite = evaluateContrastIssues([
    { label: 'print-body', color: 'rgb(241, 245, 249)', backgroundColor: 'rgb(255, 255, 255)' },
  ])
  assert.equal(whiteOnWhite.length, 1)
  assert.ok(whiteOnWhite[0] !== undefined)
  assert.match(whiteOnWhite[0], /对比度不足/)
})

// 负例留证 2026-12-07：Blocker 2 修复——Chromium 对 color-mix(in srgb, ...) 序列化为 CSS Color 4
// `color(srgb r g b [/ a])`；未支持前 parseRgbColor 返回 null 且 evaluateContrastIssues 静默 continue 放行。
test('parseRgbColor 与 evaluateContrastIssues：支持 color(srgb ...) 且对不可解析颜色 fail-loud', () => {
  const mixed = parseRgbColor('color(srgb 0.0960784 0.419608 0.22549)')
  assert.ok(mixed !== null)
  assert.ok(Math.abs(mixed.r - 24.5) < 0.05)
  assert.ok(Math.abs(mixed.g - 107) < 0.05)
  assert.ok(Math.abs(mixed.b - 57.5) < 0.05)
  assert.equal(mixed.a, 1)

  const withAlpha = parseRgbColor('color(srgb 0.5 0.5 0.5 / 0.25)')
  assert.ok(withAlpha !== null)
  assert.equal(withAlpha.a, 0.25)

  const withPct = parseRgbColor('color(srgb 50% 0% 100% / 50%)')
  assert.ok(withPct !== null)
  assert.ok(Math.abs(withPct.r - 127.5) < 0.01)
  assert.equal(withPct.g, 0)
  assert.equal(withPct.b, 255)
  assert.equal(withPct.a, 0.5)

  // 可读深绿（styles.ts --drp-text-success 实混色）在白底上必须放行
  assert.deepEqual(
    evaluateContrastIssues([{ label: 'tag-success', color: 'color(srgb 0.096 0.42 0.225)', backgroundColor: 'rgb(255, 255, 255)' }]),
    [],
  )

  // 负控 ①：高亮度低对比度 color(srgb ...) 在白底上必须被拦截，不得静默跳过
  const paleMix = evaluateContrastIssues([
    { label: 'pale-color-mix', color: 'color(srgb 0.95 0.95 0.95)', backgroundColor: 'rgb(255, 255, 255)' },
  ])
  assert.equal(paleMix.length, 1)
  assert.ok(paleMix[0] !== undefined)
  assert.match(paleMix[0], /对比度不足/)

  // 负控 ②：未知颜色空间或损坏颜色字符串必须显性报错（禁止 continue 假绿）
  const unparseable = evaluateContrastIssues([
    { label: 'unknown-space', color: 'oklch(0.7 0.1 120)', backgroundColor: 'rgb(255, 255, 255)' },
    { label: 'broken', color: 'bogus', backgroundColor: 'rgb(255, 255, 255)' },
  ])
  assert.equal(unparseable.length, 2)
  assert.ok(unparseable.every(m => m.includes('颜色无法解析')))

  // 负控 ③：活 DOM 背景合成遇到不可解析背景层必须 fail-loud，可解析半透明层正常叠算
  const liveOk = evaluateLiveDomContrastSamples([
    { label: 'tag', color: 'color(srgb 0.096 0.42 0.225)', bgLayers: ['color(srgb 0.1 0.8 0.4 / 0.12)'], bodyBg: 'rgb(255, 255, 255)' },
  ])
  assert.equal(liveOk.sampleCount, 1)
  assert.deepEqual(liveOk.issues, [])

  const liveBadLayer = evaluateLiveDomContrastSamples([
    { label: 'tag-bad-bg', color: 'rgb(15, 23, 42)', bgLayers: ['oklch(0.7 0.1 120)'], bodyBg: 'rgb(255, 255, 255)' },
  ])
  assert.equal(liveBadLayer.issues.length, 1)
  assert.ok(liveBadLayer.issues[0] !== undefined)
  assert.match(liveBadLayer.issues[0], /背景层无法解析/)
})
