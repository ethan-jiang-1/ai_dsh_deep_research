// web-ui-nav 的首屏遮罩判据（keyless：把注入页面里的 evaluate 源码放到假 DOM 上跑）。
//
// 为什么需要：`cdp-probe` 全程 JS 派发点击，绕过 hit-testing——DSH 的 Preview Notice 全屏遮罩
// 在时它照样"点得到"，于是 verdict 可以全绿而人打开 URL 正对着一屏 Continue（2026-10-27 卫生轮
// 实测：run-driver GREEN 同刻截图仍被遮罩盖住）。关遮罩的动作住在
// `PREVIEW_NOTICE_PROBE_JS`（唯一正本，cdp-probe 与冒烟消费方共用选择器策略），
// 本测试在**不启动浏览器**的前提下钉住它的判定与点击语义：
//   ① 无遮罩 → present=false 且零点击（不许误点页面上的 Continue——HITL 卡片的提交按钮同名，
//      见 tools/channel/hitl-answer.ts 的同款教训）；
//   ② 有遮罩 + Continue → present=true、clicked=true，且只点那个按钮；
//   ③ 有遮罩但按钮找不到 → present=true、clicked=false（交给调用方判红，不空转）；
//   ④ 中英三形态文案（Continue / 我知道了 / Got it）都认。
// 负例留证 2026-10-27：BUG-063——把 labels 收窄成只认英文 'Continue' → 第 ④ 双语文案例红；把 present 判定去掉 →
// 第 ① 例红（页面上的 Continue 被误点）。还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { PREVIEW_NOTICE_CONTINUE, PREVIEW_NOTICE_HEADING, PREVIEW_NOTICE_PROBE_JS, anySessionRowVisible, previewDialogOf, waitForSessionRow, type NavLocator } from '../../../checks/lib/shared/web-ui-nav.ts'

interface FakeClick {
  label: string
  type: string
}

interface FakeRect {
  width: number
  height: number
}

interface FakeButton {
  tagName: string
  children: unknown[]
  textContent: string
  offsetParent: Record<string, never>
  getBoundingClientRect: () => FakeRect
  dispatchEvent: (ev: { type?: string }) => boolean
}

interface FakeLeaf {
  tagName: string
  children: unknown[]
  textContent: string
  getAttribute?: (name: string) => string | null
  querySelectorAll?: (selector: string) => Array<FakeButton | FakeLeaf>
  getBoundingClientRect: () => FakeRect
}

interface FakeDom {
  clicks: FakeClick[]
  document: {
    querySelectorAll: (selector: string) => Array<FakeButton | FakeLeaf>
  }
}

interface ProbeResult {
  present: boolean
  clicked: boolean
}

class FakeMouseEvent {
  type: string
  bubbles: boolean | undefined
  constructor(type: string, init?: { bubbles?: boolean }) {
    this.type = type
    this.bubbles = init?.bubbles
  }
}

/** 极简假 DOM：只实现探针用到的 querySelectorAll / children / textContent / dispatchEvent。 */
function fakeDocument({ heading = null, dialogLabel = null, buttons = [], hidden = false }: {
  heading?: string | null
  dialogLabel?: string | null
  buttons?: string[]
  hidden?: boolean
} = {}): FakeDom {
  const clicks: FakeClick[] = []
  const rect: FakeRect = hidden ? { width: 0, height: 0 } : { width: 120, height: 24 }
  const mkButton = (label: string): FakeButton => ({
    tagName: 'BUTTON',
    children: [],
    textContent: label,
    offsetParent: {},
    getBoundingClientRect: () => rect,
    dispatchEvent: (ev: { type?: string }) => { clicks.push({ label, type: ev?.type ?? 'unknown' }); return true },
  })
  const leaves: FakeLeaf[] = heading === null ? [] : [{
    tagName: 'H2', children: [], textContent: heading,
    getBoundingClientRect: () => rect,
  }]
  const els = buttons.map(mkButton)
  const dialog: FakeLeaf[] = dialogLabel === null ? [] : [{
    tagName: 'DIV', children: [], textContent: '',
    getAttribute: (name: string) => name === 'aria-label' ? dialogLabel : null,
    querySelectorAll: (selector: string) => (selector === 'button' ? els : []),
    getBoundingClientRect: () => rect,
  }]
  return {
    clicks,
    document: {
      querySelectorAll: (selector: string) => {
        if (selector === 'button') return els
        if (selector === '[role="dialog"], [aria-modal="true"]') return dialog
        // 探针的叶子候选取并集：返回标题叶 + 按钮（按钮另有 button 查询，这里多给不误伤）
        return selector.includes('button') ? els : leaves
      },
    },
  }
}

/** 在假 DOM 上执行探针源码（源码是 IIFE 表达式；MouseEvent 用最小桩）。 */
function runProbe(dom: FakeDom): ProbeResult {
  const getComputedStyle = () => ({ display: 'block', visibility: 'visible' })
  // 探针源码是 IIFE 字符串，刻意经 vm.runInThisContext 在假 DOM 上求值
  const fn = vm.runInThisContext(
    `(function(document, MouseEvent, getComputedStyle) { return ${PREVIEW_NOTICE_PROBE_JS} })`,
  ) as (
    doc: FakeDom['document'],
    mouseEvent: typeof FakeMouseEvent,
    getStyle: typeof getComputedStyle,
  ) => ProbeResult
  return fn(dom.document, FakeMouseEvent, getComputedStyle)
}

test('遮罩判据：无遮罩时不点页面上的 Continue（HITL 卡片同名字的防误点）', () => {
  for (const label of PREVIEW_NOTICE_CONTINUE) {
    const dom = fakeDocument({ heading: null, buttons: [label] })
    const out = runProbe(dom)
    assert.equal(out.present, false, `无标题时 present 必须 false（按钮「${label}」在场）`)
    assert.equal(out.clicked, false, '不许把页面上的 Continue 当遮罩关闭键')
    assert.equal(dom.clicks.length, 0, '零点击')
  }
})

test('遮罩判据：标题在场 + Continue → 点它一次并报告 clicked', () => {
  const dom = fakeDocument({ heading: PREVIEW_NOTICE_HEADING, buttons: ['取消', 'Continue'] })
  const out = runProbe(dom)
  assert.deepEqual(out, { present: true, clicked: true })
  assert.equal(dom.clicks.length, 1, '只点一次')
  const click0 = dom.clicks[0]
  assert.ok(click0 !== undefined)
  assert.equal(click0.label, 'Continue', '点的是关闭键，不是相邻按钮')
  assert.equal(click0.type, 'click')
})

test('遮罩判据：中英四形态文案都认（Continue / 继续 / 我知道了 / Got it，BUG-063）', () => {
  assert.deepEqual(PREVIEW_NOTICE_CONTINUE, ['Continue', '继续', '我知道了', 'Got it'])
  for (const label of PREVIEW_NOTICE_CONTINUE) {
    const dom = fakeDocument({ heading: PREVIEW_NOTICE_HEADING, buttons: [label] })
    assert.equal(runProbe(dom).clicked, true, `文案「${label}」未命中`)
  }
})

test('遮罩判据：zh 标题（预览版说明）与「继续」也认', () => {
  const dom = fakeDocument({ heading: '预览版说明', buttons: ['继续'] })
  assert.deepEqual(runProbe(dom), { present: true, clicked: true })
})

test('遮罩判据 0.3.0：标题 h2 非叶子时由 role=dialog[aria-label] 兜底（Modal 共享组件）', () => {
  const dom = fakeDocument({ heading: null, dialogLabel: '预览版说明', buttons: ['继续'] })
  assert.deepEqual(runProbe(dom), { present: true, clicked: true })
})

test('遮罩判据：标题节点仍在 DOM 但不可见（display:none / 零尺寸）→ present=false，不假报 stuck', () => {
  const dom = fakeDocument({ heading: PREVIEW_NOTICE_HEADING, buttons: ['Continue'], hidden: true })
  const out = runProbe(dom)
  assert.deepEqual(out, { present: false, clicked: false })
  assert.equal(dom.clicks.length, 0)
})

test('遮罩判据：标题在场但关闭键缺席 → present=true / clicked=false（调用方判红，不空转）', () => {
  const dom = fakeDocument({ heading: PREVIEW_NOTICE_HEADING, buttons: ['取消', '稍后'] })
  const out = runProbe(dom)
  assert.deepEqual(out, { present: true, clicked: false })
  assert.equal(dom.clicks.length, 0, '没有匹配按钮时不许乱点')
})

test('OBS-01 遮罩判据：中文非叶子 h2 + aria-labelledby 模态（无 aria-label）必须识别并点击/缺按钮判红', () => {
  const makeModalDom = (buttonLabels: string[]) => {
    const clicks: FakeClick[] = []
    const rect: FakeRect = { width: 220, height: 32 }
    const headingEl = {
      tagName: 'H2',
      children: [{ tagName: 'SPAN', textContent: '（0.2 版本）' }],
      textContent: '预览版说明（0.2 版本）',
      getBoundingClientRect: () => rect,
    }
    const btns: FakeButton[] = buttonLabels.map(label => ({
      tagName: 'BUTTON',
      children: [],
      textContent: label,
      offsetParent: {},
      getBoundingClientRect: () => rect,
      dispatchEvent: (ev: { type?: string }) => { clicks.push({ label, type: ev?.type ?? 'unknown' }); return true },
    }))
    const dialog = {
      tagName: 'DIV',
      children: [headingEl, ...btns],
      textContent: '预览版说明（0.2 版本）',
      getAttribute: (name: string) => (name === 'aria-labelledby' ? 'preview-title' : null),
      getBoundingClientRect: () => rect,
      querySelectorAll: (sel: string) => (sel === 'button' ? btns : sel === 'h1,h2,h3' ? [headingEl] : []),
    }
    const doc = {
      getElementById: (id: string) => (id === 'preview-title' ? headingEl : null),
      querySelectorAll: (selector: string) => {
        if (selector === 'button') return btns
        if (selector === 'h1,h2,h3') return [headingEl]
        if (selector === '[role="dialog"], [aria-modal="true"]') return [dialog]
        if (selector === '[role="dialog"][aria-label]') return []
        return [headingEl]
      },
    }
    const fn = vm.runInThisContext(
      `(function(document, MouseEvent, getComputedStyle) { return ${PREVIEW_NOTICE_PROBE_JS} })`,
    ) as (d: typeof doc, me: typeof FakeMouseEvent, gs: () => { display: string; visibility: string }) => ProbeResult
    return { clicks, out: fn(doc, FakeMouseEvent, () => ({ display: 'block', visibility: 'visible' })) }
  }

  const withBtn = makeModalDom(['稍后', '继续'])
  assert.deepEqual(withBtn.out, { present: true, clicked: true })
  assert.equal(withBtn.clicks[0]?.label, '继续')

  const noBtn = makeModalDom(['稍后'])
  assert.deepEqual(noBtn.out, { present: true, clicked: false })
  assert.equal(noBtn.clicks.length, 0)
})

test('OBS-01 遮罩判据：aria-labelledby 含多个且带字母 s 的 ID 时按空白分隔而非字面 s', () => {
  const makeMultiLabelDom = (buttonLabels: string[]) => {
    const clicks: FakeClick[] = []
    const rect: FakeRect = { width: 220, height: 32 }
    const headingEl = {
      tagName: 'DIV',
      children: [],
      textContent: '预览版说明（0.2 版本）',
      getBoundingClientRect: () => rect,
    }
    const subEl = {
      tagName: 'DIV',
      children: [],
      textContent: '请阅读后继续',
      getBoundingClientRect: () => rect,
    }
    const btns: FakeButton[] = buttonLabels.map(label => ({
      tagName: 'BUTTON',
      children: [],
      textContent: label,
      offsetParent: {},
      getBoundingClientRect: () => rect,
      dispatchEvent: (ev: { type?: string }) => { clicks.push({ label, type: ev?.type ?? 'unknown' }); return true },
    }))
    const dialog = {
      tagName: 'DIV',
      children: [headingEl, subEl, ...btns],
      textContent: '预览版说明（0.2 版本） 请阅读后继续',
      getAttribute: (name: string) => (name === 'aria-labelledby' ? 'modal-heading status-sub' : null),
      getBoundingClientRect: () => rect,
      querySelectorAll: (sel: string) => (sel === 'button' ? btns : []),
    }
    const doc = {
      getElementById: (id: string) => (id === 'modal-heading' ? headingEl : id === 'status-sub' ? subEl : null),
      querySelectorAll: (selector: string) => {
        if (selector === 'button') return btns
        if (selector === 'h1,h2,h3') return []
        if (selector === '[role="dialog"], [aria-modal="true"]') return [dialog]
        if (selector === '[role="dialog"][aria-label]') return []
        return []
      },
    }
    const fn = vm.runInThisContext(
      `(function(document, MouseEvent, getComputedStyle) { return ${PREVIEW_NOTICE_PROBE_JS} })`,
    ) as (d: typeof doc, me: typeof FakeMouseEvent, gs: () => { display: string; visibility: string }) => ProbeResult
    return { clicks, out: fn(doc, FakeMouseEvent, () => ({ display: 'block', visibility: 'visible' })) }
  }

  const withBtn = makeMultiLabelDom(['稍后', '继续'])
  assert.deepEqual(withBtn.out, { present: true, clicked: true })
  assert.equal(withBtn.clicks[0]?.label, '继续')

  const noBtn = makeMultiLabelDom(['稍后'])
  assert.deepEqual(noBtn.out, { present: true, clicked: false })
  assert.equal(noBtn.clicks.length, 0)
})

test('OBS-01 遮罩判据：非模态 h2 不触发遮罩；命中模态缺关闭钮时绝不越界点击外部 Continue', () => {
  const rect: FakeRect = { width: 220, height: 32 }
  const nonModalHeading = {
    tagName: 'H2',
    children: [{ tagName: 'SPAN', textContent: '（0.2 版本）' }],
    textContent: '预览版说明（0.2 版本）',
    getBoundingClientRect: () => rect,
  }
  let outsideClicks = 0
  const outsideBtn: FakeButton = {
    tagName: 'BUTTON',
    children: [],
    textContent: 'Continue',
    offsetParent: {},
    getBoundingClientRect: () => rect,
    dispatchEvent: () => { outsideClicks += 1; return true },
  }
  const runWith = (doc: Record<string, unknown>): ProbeResult => {
    const fn = vm.runInThisContext(
      `(function(document, MouseEvent, getComputedStyle) { return ${PREVIEW_NOTICE_PROBE_JS} })`,
    ) as (d: Record<string, unknown>, me: typeof FakeMouseEvent, gs: () => { display: string; visibility: string }) => ProbeResult
    return fn(doc, FakeMouseEvent, () => ({ display: 'block', visibility: 'visible' }))
  }
  const nonModalOut = runWith({
    querySelectorAll: (selector: string) => {
      if (selector === 'div,span,h1,h2,strong') return [nonModalHeading]
      if (selector === 'button') return [outsideBtn]
      return []
    },
  })
  assert.deepEqual(nonModalOut, { present: false, clicked: false })
  assert.equal(outsideClicks, 0)

  const modalWithoutClose = {
    tagName: 'DIV',
    children: [],
    textContent: '预览版说明',
    getAttribute: (name: string) => (name === 'aria-label' ? '预览版说明' : null),
    getBoundingClientRect: () => rect,
    querySelectorAll: () => [],
  }
  const scopedOut = runWith({
    querySelectorAll: (selector: string) => {
      if (selector === '[role="dialog"], [aria-modal="true"]') return [modalWithoutClose]
      if (selector === 'button') return [outsideBtn]
      return []
    },
  })
  assert.deepEqual(scopedOut, { present: true, clicked: false })
  assert.equal(outsideClicks, 0, '命中模态但模态内无关闭钮时绝不得越界点击页面外部 Continue')
})

// 负例留证 2027-01-01：hitl-answer 只固定等 6s 就扫行，慢页面被误报 not-in-scope。
// 行谓词等待必须在行延迟出现时继续等；超时才返回 null，交给既有展开/搜索兜底。
test('waitForSessionRow：延迟出现的行会等到，超时返回 null（不把未就绪当不在范围）', async () => {
  class FakeRow implements NavLocator {
    constructor(private readonly visibleAfter: number, private readonly state: { polls: number }) {}
    first(): NavLocator { return this }
    nth(): NavLocator { return this }
    locator(): NavLocator { return this }
    count(): Promise<number> { return Promise.resolve(1) }
    isVisible(): Promise<boolean> { this.state.polls += 1; return Promise.resolve(this.state.polls >= this.visibleAfter) }
    getAttribute(): Promise<string | null> { return Promise.resolve(null) }
    boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> { return Promise.resolve(null) }
    click(): Promise<void> { return Promise.resolve() }
    textContent(): Promise<string | null> { return Promise.resolve('') }
    filter(): NavLocator { return this }
  }
  const state = { polls: 0 }
  const page = { locator: () => new FakeRow(3, state), waitForTimeout: async () => {} }
  const found = await waitForSessionRow(page, 'session-x', { timeoutMs: 1_000, pollMs: 1 })
  assert.notEqual(found, null, '第 3 次轮询可见时必须等到')
  assert.equal(state.polls >= 3, true)

  const never = { polls: 0 }
  const missing = await waitForSessionRow({ locator: () => new FakeRow(99, never), waitForTimeout: async () => {} }, 'session-x', { timeoutMs: 0, pollMs: 1 })
  assert.equal(missing, null, '超时后返回 null，由调用方继续走展开/搜索兜底')
})

test('anySessionRowVisible：首个隐藏但后续可见 → true；全隐藏 → false', async () => {
  class FakeList implements NavLocator {
    constructor(private readonly opts: { items?: FakeList[]; visible?: boolean } = {}) {}
    private list(): FakeList[] { return this.opts.items ?? [this] }
    first(): NavLocator { return this.list()[0] ?? this }
    nth(index: number): NavLocator { return this.list()[index] ?? this }
    locator(): NavLocator { return new FakeList({ items: [] }) }
    count(): Promise<number> { return Promise.resolve(this.list().length) }
    isVisible(): Promise<boolean> { return Promise.resolve(this.opts.visible ?? true) }
    getAttribute(): Promise<string | null> { return Promise.resolve(null) }
    boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> { return Promise.resolve(null) }
    click(): Promise<void> { return Promise.resolve() }
    textContent(): Promise<string | null> { return Promise.resolve('') }
    filter(): NavLocator { return this }
  }
  const hidden = new FakeList({ visible: false })
  const visible = new FakeList({ visible: true })
  assert.equal(await anySessionRowVisible({ locator: () => new FakeList({ items: [hidden, visible] }) }), true)
  assert.equal(await anySessionRowVisible({ locator: () => new FakeList({ items: [hidden] }) }), false)
})

// 负例留证 2027-01-01：共享关闭器旧版用页面级 getByRole 找「继续」，标题在场时可能点到
// 对话流/HITL 卡的同名按钮。容器选择必须限定含标题的 dialog/mask；页面级按钮不作容器。
test('previewDialogOf：只返回含标题的 dialog，不把页面级同名按钮当容器', async () => {
  class FakeLocator implements NavLocator {
    constructor(private readonly opts: { items?: FakeLocator[]; visible?: boolean; buttons?: FakeLocator[]; onClick?: () => void } = {}) {}
    private list(): FakeLocator[] { return this.opts.items ?? [this] }
    first(): NavLocator { return this.list()[0] ?? this }
    nth(index: number): NavLocator { return this.list()[index] ?? this }
    locator(selector: string): NavLocator { return selector === 'button' ? new FakeLocator({ items: this.opts.buttons ?? [] }) : new FakeLocator({ items: [] }) }
    count(): Promise<number> { return Promise.resolve(this.list().length) }
    isVisible(): Promise<boolean> { return Promise.resolve(this.opts.visible ?? true) }
    getAttribute(): Promise<string | null> { return Promise.resolve(null) }
    boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null> { return Promise.resolve(null) }
    click(): Promise<void> { this.opts.onClick?.(); return Promise.resolve() }
    textContent(): Promise<string | null> { return Promise.resolve('') }
    filter(): NavLocator { return this }
  }
  const dialog = new FakeLocator({ visible: true })
  const page = {
    locator: (selector: string) => selector === '[role="dialog"]'
      ? new FakeLocator({ items: [dialog] })
      : new FakeLocator({ items: [] }),
  }
  const found = await previewDialogOf(page)
  assert.equal(found, dialog, '含标题的 dialog 才是容器')
})
