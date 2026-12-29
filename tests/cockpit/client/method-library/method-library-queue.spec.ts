// 方法库写队列的「失败出口必须解锁」回归（BUG-397 / BUG-401）。
//
// 为什么住 client/：两条缺陷都在 `MethodLibraryView`（组件）与 `useOperationQueue`（hook）的
// 收尾出口上——只有真渲染才能看见按钮 `disabled` 与回执，不变量是「任何失败出口都不得把
// `sending` 留在 true」。
//
// 负例留证 2026-11-23：
//   BUG-397——排队恢复后预检早退（读库 error / 同名重复 / 未确认覆盖 / expected null / hash 抛错 /
//   sessionId 缺失）与 `sendCoach` 抛错，都只写回执不重置 `sending` → 页面全按钮永久禁用。
//   BUG-401——`watchCoach` 在 onReady 前 reject 时没清排队 ref/timeout 与 `sending` → 同一锁死，
//   且 30s 后队列超时把明确错误覆写成「方法编辑不可用」。
// 红配方：删掉 `failOperation`（改回逐个 `setReceipt` 后 return），或删掉 watchCoach `.catch` 里的
// `clearQueuedOperation()`/`setSending(false)` → 下面两个用例必红。
import { onTestFinished, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { MethodLibraryCoachEvent } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-events.ts'
import type { MethodLibraryReadResult } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'
import { loadRtl, makeTranslator, flushUi } from '../../client-dom-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { MethodLibraryView, type MethodLibraryInjected } from '../../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx'

import { makeDomRect } from '../../client-fixture-helpers.ts'
const LIBRARY = '## Alpha（2026-11-23，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'

function wrapTranslator(table: Readonly<Record<string, string>>): (key: string, params?: Record<string, unknown>) => string {
  const base = makeTranslator({ ...table })
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

type MountViewDeps = Pick<MethodLibraryInjected, 'readLibrary' | 'watchCoach' | 'sendCoach' | 'ensureCoach'>

/** 渲染一个只有 Alpha 一条方法的库，并返回 testing-library 句柄与容器。 */
async function mountView({ readLibrary, watchCoach, sendCoach, ensureCoach }: MountViewDeps) {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s1'),
    t,
    readLibrary,
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach,
    watchCoach,
    sendCoach,
  }))
  return { ...rtl, ...utils, t }
}

const buttonWithText = (container: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(b => (b.textContent ?? '').trim() === text)

test('BUG-397 排队恢复后预检失败：回执如实，按钮立即解锁（不锁死 sending）', async () => {
  const coachGate: { resolve: (() => void) | null } = { resolve: null }
  let reads = 0
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => (++reads === 1
      ? { kind: 'ok' as const, text: LIBRARY }
      : { kind: 'error' as const, detail: 'read fail' }),
    ensureCoach: async () => new Promise((resolve) => {
      coachGate.resolve = () =>{  resolve({ id: SessionId('coach-1'), reference: { ready: Promise.resolve(), release: () => {} } }) }
    }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async () => ({ ok: true }),
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    fireEvent.click(alphaBtn)
    await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const setDefaultBtn = buttonWithText(container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    fireEvent.click(setDefaultBtn)
    await flushUi(act)
    await act(async () => {
      assert.ok(coachGate.resolve !== null)
      coachGate.resolve()
      await new Promise(resolve => setTimeout(resolve, 80))
    })
    const receipt = container.querySelector('[role=status]')?.textContent ?? ''
    assert.match(receipt, /完整加载方法库/, '预检失败要如实回执')
    const newBtn = container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    assert.equal(newBtn.disabled, false, '预检失败后新建按钮必须恢复可用')
  } finally {
    cleanup()
  }
})

test('BUG-397 sendCoach 抛错：立即恢复可用 + 失败回执（无 unhandledRejection）', async () => {
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown): void => { unhandled.push(reason) }
  process.on('unhandledRejection', onUnhandled)
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-2'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async () => { throw new Error('transport boom') },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    fireEvent.click(alphaBtn)
    await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const setDefaultBtn = buttonWithText(container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    await act(async () => {
      fireEvent.click(setDefaultBtn)
      await new Promise(resolve => setTimeout(resolve, 80))
    })
    const newBtn = container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    assert.equal(newBtn.disabled, false, 'sendCoach 抛错后必须解锁')
    assert.match(container.querySelector('[role=status]')?.textContent ?? '', /transport boom/)
    assert.deepEqual(unhandled, [], 'sendCoach 抛错不得变成未处理拒绝')
  } finally {
    process.off('unhandledRejection', onUnhandled)
    cleanup()
  }
})

test('BUG-401 watchCoach 先 reject：清排队超时与 sending，30s 后不得覆写成「不可用」', async () => {
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-err'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async () => { throw new Error('ws follow failed') },
    sendCoach: async () => ({ ok: true }),
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    fireEvent.click(alphaBtn)
    await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const setDefaultBtn = buttonWithText(container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    await act(async () => {
      fireEvent.click(setDefaultBtn)
      await new Promise(resolve => setTimeout(resolve, 80))
    })
    const receipt = container.querySelector('[role=status]')?.textContent ?? ''
    assert.match(receipt, /ws follow failed/, '建连失败要如实回执')
    assert.doesNotMatch(receipt, /方法编辑不可用/, '不得被队列超时覆写成不可用')
    const newBtn = container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    assert.equal(newBtn.disabled, false, '建连失败后必须解锁')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-11-28：BUG-480——未点「开始访谈」前修改表单，900ms 防抖静默发送 sendCoach；
// 写盘期间也未阻断 manualEditPrompt；启动访谈返回 uncertain 时错误把 operationUnknown 写进顶部回执。
// 红配方：去掉 manualEditPrompt 副作用里的 interviewStarted/sending 门禁或恢复 startInterview 写 operationUnknown。
test('BUG-480 未启动访谈手改表单 >1000ms 零 sendCoach；访谈 uncertain 失败不写 operationUnknown 且可重试；保存期间不发 manualEditPrompt', async () => {
  type SendResult = Awaited<ReturnType<MethodLibraryInjected['sendCoach']>>
  const sent: string[] = []
  let interviewAttempt = 0
  const saveGate: { resolve: ((result: SendResult) => void) | null } = { resolve: null }
  const { container, fireEvent, cleanup, act, waitFor, t: tr } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-480'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_id, text) => {
      sent.push(text)
      if (text.includes('method_library_upsert')) {
        return await new Promise<SendResult>((resolve) => { saveGate.resolve = resolve })
      }
      interviewAttempt += 1
      if (interviewAttempt === 1) return { ok: false, detail: 'blip', uncertain: true }
      return { ok: true }
    },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    const newBtn = container.querySelector('[data-method-new]')
    assert.ok(newBtn !== null)
    fireEvent.click(newBtn)
    await waitFor(() => { if (buttonWithText(container, tr('startFromScratch')) === undefined) throw new Error('wait source') })
    const scratchBtn = buttonWithText(container, tr('startFromScratch'))
    assert.ok(scratchBtn !== undefined)
    fireEvent.click(scratchBtn)
    await waitFor(() => { if (container.querySelector('[data-method-coach-start]') === null) throw new Error('wait coach') })

    // 未点开始访谈，切到检查表单并编辑名称与四字段，用假时钟推进 1050ms：sendCoach 必须 0 次！
    const formCheckBtn = buttonWithText(container, tr('formCheck'))
    assert.ok(formCheckBtn !== undefined)
    fireEvent.click(formCheckBtn)
    await waitFor(() => { if (container.querySelector('[data-field="name"] input') === null) throw new Error('wait form') })
    onTestFinished(() => { vi.useRealTimers() })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const nameInput = container.querySelector('[data-field="name"] input')
    assert.ok(nameInput !== null)
    fireEvent.change(nameInput, { target: { value: 'Beta' } })
    for (const key of ['source', 'verify', 'report', 'limit']) {
      const area = container.querySelector(`[data-field="${key}"] textarea`)
      assert.ok(area !== null)
      fireEvent.change(area, { target: { value: `val-${key}` } })
    }
    await act(async () => { vi.advanceTimersByTime(1050); await Promise.resolve() })
    vi.useRealTimers()
    await flushUi(act)
    assert.equal(sent.length, 0, `未启动访谈时修改表单不得静默发送 sendCoach（实发 ${sent.length} 次）`)

    // 切回访谈点开始访谈：第 1 次 uncertain 失败，不得写 operationUnknown 且按钮可重试；第 2 次成功。
    const interviewBtn = buttonWithText(container, tr('interview'))
    assert.ok(interviewBtn !== undefined)
    fireEvent.click(interviewBtn)
    const startBtn = (): HTMLButtonElement => {
      const btn = container.querySelector('[data-method-coach-start]')
      assert.ok(btn instanceof HTMLButtonElement)
      return btn
    }
    fireEvent.click(startBtn())
    await waitFor(() => { if (!container.textContent?.includes('blip')) throw new Error('wait blip') })
    assert.equal(startBtn().disabled, false, '访谈启动 uncertain 失败后按钮必须保持可重试')
    assert.doesNotMatch(container.textContent ?? '', new RegExp(tr('operationUnknown').slice(0, 8)), '不得展示写盘 operationUnknown')

    fireEvent.click(startBtn())
    await waitFor(() => { if (startBtn().textContent !== tr('interviewStarted')) throw new Error('wait started') })
    const sentAfterStart = sent.length

    // 访谈开始后改表单，在 900ms 内立刻点保存：假时钟推进 1050ms，保存中不得夹带 manualEditPrompt！
    const formCheckBtn2 = buttonWithText(container, tr('formCheck'))
    assert.ok(formCheckBtn2 !== undefined)
    fireEvent.click(formCheckBtn2)
    await waitFor(() => { if (container.querySelector('[data-field="source"] textarea') === null) throw new Error('wait form2') })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sourceArea = container.querySelector('[data-field="source"] textarea')
    assert.ok(sourceArea !== null)
    fireEvent.change(sourceArea, { target: { value: 'updated-source' } })
    const saveBtn = buttonWithText(container, tr('save'))
    assert.ok(saveBtn !== undefined)
    fireEvent.click(saveBtn)
    // 等 save() 内的 pre-write readLibrary + SHA-256 真进入 sendCoach（holdSave 就位 → sending=true），
    // 用 setImmediate 让出事件循环而不动被 mock 的 setTimeout，再推进 1050ms 防抖窗。
    for (let i = 0; i < 100 && saveGate.resolve === null; i += 1) {
      await act(async () => { await new Promise(resolve => setImmediate(resolve)) })
    }
    assert.ok(saveGate.resolve !== null, 'save() 必须已进入 sendCoach 写盘挂起态')
    await act(async () => { vi.advanceTimersByTime(1050); await Promise.resolve() })
    vi.useRealTimers()
    await flushUi(act)
    const extraSent = sent.slice(sentAfterStart)
    const spuriousManual = extraSent.filter(msg => !msg.includes('method_library_upsert'))
    assert.deepEqual(spuriousManual, [], '写盘期间不得发送 manualEditPrompt')
    saveGate.resolve?.({ ok: false, detail: 'cleanup' })
  } finally {
    vi.useRealTimers()
    cleanup()
  }
})

// 负例留证 2026-11-28：BUG-481——取消读取已完成研究时 abortRunRead 清空 ref 导致永远卡死 loading；
// 新建方法时 useLibraryData 立刻把 selectedName 抢回 entries[0].name。
// 红配方：把 onCancelRunRead 改回 abortRunRead，或去掉 useLibraryData 的 preserveEmptySelection。
test('BUG-481 取消读取研究列表/预览立刻退出 loading；新建方法时左侧列表不抢选旧条目', async () => {
  type DirList = NonNullable<Awaited<ReturnType<MethodLibraryInjected['listDir']>>>
  let listCalls = 0
  const runListGate: { resolve: ((entries: DirList) => void) | null } = { resolve: null }
  const rtl = await loadRtl()
  const tZh = wrapTranslator(zh)
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-481'),
    t: tZh,
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async (_sid, path, signal) => {
      listCalls += 1
      if (listCalls <= 2) {
        return await new Promise<DirList>((resolve) => {
          signal.addEventListener('abort', () =>{  resolve([]) }, { once: true })
          runListGate.resolve = resolve
        })
      }
      if (listCalls <= 4) {
        return path === '.' ? [{ type: 'directory', name: 'drt_demo' }] : []
      }
      return await new Promise<DirList>((resolve) => {
        signal.addEventListener('abort', () =>{  resolve([]) }, { once: true })
      })
    },
    ensureCoach: async () => ({ id: SessionId('coach-481b'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async () => {},
    sendCoach: async () => ({ ok: true }),
  }))
  try {
    await rtl.waitFor(() => {
      if (utils.container.querySelector('[data-method-library-row][aria-current="true"]') === null) throw new Error('wait init')
    })

    // 点新建：左侧不得抢选 Alpha！
    const newBtn = utils.container.querySelector('[data-method-new]')
    assert.ok(newBtn !== null)
    rtl.fireEvent.click(newBtn)
    await flushUi(rtl.act)
    assert.equal(utils.container.querySelector('[data-method-library-row][aria-current="true"]') === null, true, '新建方法时左侧列表不得抢选第一条已有方法')

    // 读取已完成研究并点击取消 -> 必须立刻进入 cancelled 且按钮重新可用
    const loadRunsBtn = (): HTMLButtonElement => {
      const btn = utils.container.querySelector('[data-method-source-load-runs]')
      assert.ok(btn instanceof HTMLButtonElement)
      return btn
    }
    rtl.fireEvent.click(loadRunsBtn())
    await rtl.waitFor(() => { if (!loadRunsBtn().disabled) throw new Error('wait loading') })
    const runCancelBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent === tZh('cancel') && b.getAttribute('data-method-source-cancel') === null)
    assert.ok(runCancelBtn !== undefined, 'loading 态应有取消按钮')
    rtl.fireEvent.click(runCancelBtn)
    await flushUi(rtl.act)
    assert.equal(loadRunsBtn().disabled, false, '取消读取研究列表后按钮必须立刻恢复可用')
    assert.match(utils.container.textContent ?? '', new RegExp(tZh('sourceCancelled').slice(0, 6)), '取消后应显示已取消提示')

    // 再次读取列表成功，点选 drt_demo 进入预览加载，点预览取消 -> 必须立刻退出 selectedRunLoading
    rtl.fireEvent.click(loadRunsBtn())
    await rtl.waitFor(() => { if (utils.container.querySelector('[data-method-source-run]') === null) throw new Error('wait run item') })
    const runItem = utils.container.querySelector('[data-method-source-run]')
    assert.ok(runItem !== null)
    rtl.fireEvent.click(runItem)
    await rtl.waitFor(() => {
      if (!(utils.container.querySelector('[data-method-source-preview]:last-of-type')?.textContent ?? '').includes(tZh('sourceLoading'))) {
        const previews = [...utils.container.querySelectorAll('[data-method-source-preview]')]
        if (!previews.some(p => (p.textContent ?? '').includes(tZh('sourceLoading')))) throw new Error('wait preview loading')
      }
    })
    const previewCancelBtn = [...utils.container.querySelectorAll('[data-method-source-preview] button')].find(b => b.textContent === tZh('cancel'))
    assert.ok(previewCancelBtn !== undefined, '预览读取中应有取消按钮')
    rtl.fireEvent.click(previewCancelBtn)
    await flushUi(rtl.act)
    const previews = [...utils.container.querySelectorAll('[data-method-source-preview]')]
    assert.equal(previews.some(p => (p.textContent ?? '').includes(tZh('sourceLoading'))), false, '取消预览读取后不得卡死在读取中')
    runListGate.resolve?.([])
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-28：BUG-482——MethodLibraryView 用 window.matchMedia 视口宽切窄屏（忽略左栏占位）
// 且 ColumnHandle 最大宽未钳制到容器宽 38%；ResearchEvidenceTab.module.css 缺 minmax(0,1fr) 与 md-table-wide 规则。
// 红配方：把 useContainerWidth 改回 matchMedia 或恢复 ColumnHandle max=420。
test('BUG-482 MethodLibraryView 按容器宽(<640px)切单列并钳制 ColumnHandle 至 38%', async () => {
  const origRO = globalThis.ResizeObserver
  const observers: Array<{ readonly cb: ResizeObserverCallback; readonly observer: ResizeObserver }> = []
  class MockResizeObserver implements ResizeObserver {
    constructor(cb: ResizeObserverCallback) { observers.push({ cb, observer: this }) }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = MockResizeObserver
  const rtl = await loadRtl()
  try {
    const utils = rtl.render(createElement(MethodLibraryView, {
      sessionId: SessionId('s-482'),
      t: wrapTranslator(zh),
      readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
      readPreview: async () => ({ kind: 'absent' as const }),
      listDir: async () => [],
      ensureCoach: async () => ({ id: SessionId('coach-482'), reference: { ready: Promise.resolve(), release: () => {} } }),
      watchCoach: async () => {},
      sendCoach: async () => ({ ok: true }),
    }))
    await flushUi(rtl.act)

    assert.ok(observers.length > 0, 'MethodLibraryView 必须通过 ResizeObserver 追踪自身容器宽度')
    await rtl.act(async () => {
      const target = document.createElement('div')
      const rect = makeDomRect({ width: 520 })
      const entry: ResizeObserverEntry = {
        target,
        contentRect: rect,
        borderBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
        contentBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
        devicePixelContentBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
      }
      for (const { cb, observer } of observers) {
        cb([entry], observer)
      }
    })
    assert.ok(utils.container.querySelector('[data-method-library-toggle]') !== null, '容器宽 520px(<640px) 必须切窄屏单列并显示切换钮')
    assert.equal(utils.container.querySelector('[role="separator"]') === null, true, '窄屏单列不渲染列分隔条')

    await rtl.act(async () => {
      const target = document.createElement('div')
      const rect = makeDomRect({ width: 700 })
      const entry: ResizeObserverEntry = {
        target,
        contentRect: rect,
        borderBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
        contentBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
        devicePixelContentBoxSize: [{ blockSize: rect.height, inlineSize: rect.width }],
      }
      for (const { cb, observer } of observers) {
        cb([entry], observer)
      }
    })
    assert.equal(utils.container.querySelector('[data-method-library-toggle]') === null, true, '容器宽 700px(>=640px) 恢复双列')
    const sep = utils.container.querySelector('[role="separator"]')
    assert.ok(sep !== null)
    assert.equal(sep.getAttribute('aria-valuemax'), String(Math.floor(700 * 0.38)), 'ColumnHandle 最大宽必须钳制在容器宽 38%')
  } finally {
    rtl.cleanup()
    globalThis.ResizeObserver = origRO
  }
})

test('EXP-074 useOperationQueue：readLibrary 预检在途期间双击保存不得并发入队或锁死队列', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const readGate: { release: (() => void) | null } = { release: null }
  let readCalls = 0
  let sendCalls = 0
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-74'),
    t,
    readLibrary: async (): Promise<MethodLibraryReadResult> => {
      readCalls += 1
      if (readCalls === 1) return { kind: 'ok', text: LIBRARY }
      return await new Promise<MethodLibraryReadResult>((resolve) => {
        readGate.release = () =>{  resolve({ kind: 'ok', text: LIBRARY }) }
      })
    },
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async () => ({ id: SessionId('coach-74'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async () => {
      sendCalls += 1
      return { ok: true }
    },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const btn = buttonWithText(utils.container, t('setDefault'))
    assert.ok(btn !== undefined)
    rtl.fireEvent.click(btn)
    await flushUi(rtl.act)
    // coach ready + 触发队列后，setDefault 进入 readLibrary 阻塞，此时双击同一操作不得发起第 3 次 readLibrary 或第 2 次 sendCoach
    await rtl.waitFor(() => { if (readCalls < 2) throw new Error('wait second readLibrary') })
    rtl.fireEvent.click(btn)
    await flushUi(rtl.act)
    assert.equal(readCalls, 2, 'readLibrary 预检在途期间双击不得重入并发 readLibrary')
    assert.ok(readGate.release !== null)
    readGate.release()
    await rtl.waitFor(() => { if (sendCalls < 1) throw new Error('wait sendCoach') })
    assert.equal(sendCalls, 1, '一次只允许发出 1 条写指令')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-595——tool-result 后紧随 turn-end 二次调 settleOperation，
// nextQueueSignal() 中止第一次 readLibrary 并落进 operationUnknown 锁死 UI。
// 红配方：去掉 settleOperation 对同操作 tool-result 的在途去重/合并或中止时不忽略 abort → 本例红。
test('BUG-595 MethodLibraryView：tool-result 回读在途期间到达 turn-end 不得中止回读或锁死 UI', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  const settleGate: { resolve: (() => void) | null } = { resolve: null }
  let readCount = 0
  const UPDATED = '## Alpha（2026-11-23，用户）〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-595'),
    t,
    readLibrary: async (_sid, _path, signal): Promise<MethodLibraryReadResult> => {
      readCount += 1
      if (readCount <= 2) return { kind: 'ok', text: LIBRARY }
      return await new Promise<MethodLibraryReadResult>((resolve, reject) => {
        signal.addEventListener('abort', () =>{  reject(new Error('read cancelled')) }, { once: true })
        settleGate.resolve = () =>{  resolve({ kind: 'ok', text: UPDATED }) }
      })
    },
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async () => ({ id: SessionId('coach-595'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_cid, envelope, requestId) => {
      const opId = /"operationId":"([^"]+)"/.exec(envelope)?.[1] ?? ''
      const reqId = requestId ?? ''
      queueMicrotask(() => {
        eventSink.emit?.({ kind: 'turn-start', turn: 1 })
        eventSink.emit?.({ kind: 'user-rpc', requestId: reqId })
        eventSink.emit?.({ kind: 'tool-call', turn: 1, name: 'method_library_set_default', callId: 'c1', args: { operationId: opId } })
        eventSink.emit?.({ kind: 'tool-result', callId: 'c1', failed: false, result: { operationId: opId, action: 'set', name: 'Alpha', changed: true, defaults: ['Alpha'] } })
        eventSink.emit?.({ kind: 'turn-end', turn: 1 })
      })
      return { ok: true }
    },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const setDefaultBtn = buttonWithText(utils.container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    rtl.fireEvent.click(setDefaultBtn)
    await rtl.waitFor(() => { if (settleGate.resolve === null) throw new Error('wait settle readLibrary') })
    // 即使在 readLibrary 完成后，也必须以 verified 正常解锁，不能被 turn-end 抢占成 operationUnknown
    assert.ok(settleGate.resolve !== null)
    settleGate.resolve()
    await flushUi(rtl.act)
    const statusText = utils.container.querySelector('[role="status"]')?.textContent ?? ''
    assert.ok(statusText.includes('Alpha'), `应成功回执已设默认: ${statusText}`)
    assert.equal(statusText.includes(t('operationUnknown')), false, `不得落入 operationUnknown: ${statusText}`)
    assert.equal(buttonWithText(utils.container, t('clearDefault'))?.disabled, false, '操作完成后写按钮必须解锁')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-596——edit 模式保存失败后 releaseCoachIfIdle() 清空 coachId/coachReady，
// 但 MethodCoachPanel 未卸载重挂载，重试永久卡死 30s 超时。
// 红配方：在 edit/form-check 态失败时清空 coachId/coachReady 且不重挂载 MethodCoachPanel → 本例红。
test('BUG-596 MethodLibraryView：edit 态保存失败后立即重试 Save 不得卡死在 Waiting for Method Editor', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  let sendCalls = 0
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-596'),
    t,
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async (_sid, dk) => ({ id: SessionId(`coach-${dk}`), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_cid, envelope, requestId) => {
      sendCalls += 1
      if (sendCalls === 1) return { ok: false, detail: 'transient' }
      const opId = /"operationId":"([^"]+)"/.exec(envelope)?.[1] ?? ''
      const reqId = requestId ?? ''
      queueMicrotask(() => {
        eventSink.emit?.({ kind: 'turn-start', turn: 2 })
        eventSink.emit?.({ kind: 'user-rpc', requestId: reqId })
        eventSink.emit?.({ kind: 'tool-call', turn: 2, name: 'method_library_upsert', callId: 'c2', args: { operationId: opId } })
        eventSink.emit?.({ kind: 'tool-result', callId: 'c2', failed: false, result: { operationId: opId, name: 'Alpha', action: 'updated', isDefault: false, defaults: [] } })
      })
      return { ok: true }
    },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    const continueBtn = buttonWithText(utils.container, t('continueInterview'))
    assert.ok(continueBtn !== undefined)
    rtl.fireEvent.click(continueBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('save')) === undefined) throw new Error('wait save') })
    const firstSaveBtn = buttonWithText(utils.container, t('save'))
    assert.ok(firstSaveBtn !== undefined)
    rtl.fireEvent.click(firstSaveBtn)
    await rtl.waitFor(() => { if (sendCalls < 1) throw new Error('wait send 1') })
    await flushUi(rtl.act)
    const saveBtn = buttonWithText(utils.container, t('save'))
    assert.ok(saveBtn !== undefined && ! saveBtn.disabled, '首次失败后 Save 按钮立即可点')
    rtl.fireEvent.click(saveBtn)
    await rtl.waitFor(() => { if (sendCalls < 2) throw new Error('wait send 2') })
    assert.equal(sendCalls, 2, '重试 Save 必须立即直发第二次 sendCoach，不能重新排队等 30s 超时')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-618——sendCoach 成功进入 pendingOperation 后若 watchCoach 断流 reject，
// .catch 只在 hadQueued 时 setSending(false)，写按钮卡死 120s 且 coachReady 不复位。
// 红配方：watchCoach .catch 保持 if (hadQueued) setSending(false) 且不清理在途 pending/coachReady → 本例红。
test('BUG-618 MethodLibraryView：在途 pending 期间 watchCoach 断流报错必须立即解锁按钮并允许重连重试', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const watchGate: { reject: ((reason?: unknown) => void) | null } = { reject: null }
  let watchCount = 0
  let sendCalls = 0
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-618'),
    t,
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async (_sid, dk) => ({ id: SessionId(`coach-${dk}-${watchCount}`), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      watchCount += 1
      onReady()
      if (watchCount === 1) {
        await new Promise<void>((_resolve, reject) => { watchGate.reject = reject })
      } else {
        await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
      }
    },
    sendCoach: async () => {
      sendCalls += 1
      return { ok: true }
    },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    const continueBtn = buttonWithText(utils.container, t('continueInterview'))
    assert.ok(continueBtn !== undefined)
    rtl.fireEvent.click(continueBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('save')) === undefined) throw new Error('wait save') })
    const firstSaveBtn = buttonWithText(utils.container, t('save'))
    assert.ok(firstSaveBtn !== undefined)
    rtl.fireEvent.click(firstSaveBtn)
    await rtl.waitFor(() => { if (sendCalls < 1 || watchGate.reject === null) throw new Error('wait pending') })
    await rtl.act(async () => {
      assert.ok(watchGate.reject !== null)
      watchGate.reject(new Error('SSE stream disconnected'))
    })
    await flushUi(rtl.act)
    // BUG-1027 协同：在途写断流报错必须先进入 operationUnknown 锁定并发写并展示解锁按钮，
    // 人工确认解锁后再恢复 Save/New 并允许重连重试。
    const unlockBtn = utils.container.querySelector<HTMLButtonElement>('[data-method-unlock-unknown]')
    assert.ok(unlockBtn !== null, '断流报错后应进入 operationUnknown 并显示解锁确认按钮')
    const newBtn = utils.container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    assert.equal(newBtn.disabled, true, '未确认解锁前 New 按钮必须保持锁定防并发双写')
    rtl.fireEvent.click(unlockBtn)
    await flushUi(rtl.act)
    const saveBtn = buttonWithText(utils.container, t('save'))
    assert.ok(saveBtn !== undefined, '确认解锁后 Save 按钮应退出 saving 文案')
    assert.equal(saveBtn.disabled, false, '确认解锁后 Save 按钮必须立即可用')
    assert.equal(newBtn.disabled, false, '确认解锁后 New 按钮必须解锁')
    rtl.fireEvent.click(saveBtn)
    await rtl.waitFor(() => { if (sendCalls < 2) throw new Error('wait reconnect send') })
    assert.equal(sendCalls, 2, '断流解锁后重试 Save 应能触发重连并完成发送')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-598——edit 模式下 coach 输出含改名 method-draft，mergeCoachDraft 覆写 readOnly 的 draft.name。
// 红配方：去掉 mergeCoachDraft 的 lockName 保护 → 本例红。
test('BUG-598 MethodLibraryView：edit 模式下 coach 输出改名 method-draft 不得覆盖只读方法名并阻断保存', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  const sentEnvelopeBox: { value: string | null } = { value: null }
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-598'),
    t,
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async () => ({ id: SessionId('coach-598'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_cid, envelope) => {
      sentEnvelopeBox.value = envelope
      return { ok: true }
    },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    const continueBtn = buttonWithText(utils.container, t('continueInterview'))
    assert.ok(continueBtn !== undefined)
    rtl.fireEvent.click(continueBtn)
    await rtl.waitFor(() => { if (eventSink.emit === null) throw new Error('wait coach') })
    await rtl.act(async () => {
      assert.ok(eventSink.emit !== null)
      eventSink.emit({ kind: 'turn-start', turn: 1 })
      eventSink.emit({
        kind: 'assistant-text',
        turn: 1,
        seq: 1,
        text: '```method-draft\n## Alpha v2\n- 找来源: a-updated\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n```',
      })
    })
    const saveBtn = buttonWithText(utils.container, t('save'))
    assert.ok(saveBtn !== undefined)
    rtl.fireEvent.click(saveBtn)
    await flushUi(rtl.act)
    const sentEnvelope = sentEnvelopeBox.value
    assert.ok(sentEnvelope !== null, 'edit 模式下方法名保持 Alpha 不变，Save 不得被 renameInEdit 拦截')
    assert.ok(sentEnvelope.includes('"name":"Alpha"'), `保存载荷名必须仍是 Alpha: ${sentEnvelope}`)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-13：BUG-781——useOperationQueue 在 settlement === 'verified' 时未回调 onLibraryMutated，
// 导致 Method Editor UI 设默认/保存/删除成功后 DefaultsButton/DefaultsPanel 仍显示旧默认方法。
// 红配方：去掉 useOperationQueue verified 分支里的 onLibraryMutated?.(operation.sourceSessionId) → 本用例红。
test('BUG-781 MethodLibraryView：verified 落盘结算调用 onLibraryMutated；失败退出绝不误调', async () => {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  const mutatedSessions: SessionId[] = []
  let libText = LIBRARY
  let opCount = 0
  const sentOps: Array<{ requestId?: string | undefined; opId?: string | undefined }> = []
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s-781'),
    t,
    readLibrary: async () => ({ kind: 'ok' as const, text: libText }),
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach: async () => ({ id: SessionId('coach-781'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_cid, envelope, requestId) => {
      opCount += 1
      const match = /"operationId":"([^"]+)"/.exec(envelope)
      sentOps.push({ requestId, opId: match?.[1] })
      return { ok: true }
    },
    onLibraryMutated: (sid: SessionId) => { mutatedSessions.push(sid) },
  }))
  try {
    await rtl.waitFor(() => { if (!utils.container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...utils.container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    rtl.fireEvent.click(alphaBtn)
    await rtl.waitFor(() => { if (buttonWithText(utils.container, t('setDefault')) === undefined) throw new Error('wait setDefault') })
    const setDefaultBtn = buttonWithText(utils.container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    rtl.fireEvent.click(setDefaultBtn)
    await rtl.waitFor(() => { if (sentOps.length < 1 || eventSink.emit === null) throw new Error('wait op 1') })

    const first = sentOps[0]!
    // 1) tool failed → 不得调用 onLibraryMutated
    await rtl.act(async () => {
      assert.ok(eventSink.emit !== null && first.requestId !== undefined && first.opId !== undefined)
      eventSink.emit({ kind: 'turn-start', turn: 1 })
      eventSink.emit({ kind: 'user-rpc', requestId: first.requestId })
      eventSink.emit({ kind: 'tool-call', turn: 1, callId: 'call-fail', name: 'method_library_set_default', args: { operationId: first.opId, action: 'set', name: 'Alpha' } })
      eventSink.emit({ kind: 'tool-result', callId: 'call-fail', failed: true, result: undefined })
    })
    await flushUi(rtl.act)
    assert.deepEqual(mutatedSessions, [], '失败操作不得误调 onLibraryMutated')

    // 2) verified settlement → 调用 onLibraryMutated(SessionId('s-781'))
    const retryBtn = buttonWithText(utils.container, t('setDefault'))
    assert.ok(retryBtn !== undefined)
    rtl.fireEvent.click(retryBtn)
    await rtl.waitFor(() => { if (sentOps.length < 2) throw new Error('wait op 2') })
    const second = sentOps[1]!
    libText = '## Alpha（2026-11-23，用户）〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
    await rtl.act(async () => {
      assert.ok(eventSink.emit !== null && second.requestId !== undefined && second.opId !== undefined)
      eventSink.emit({ kind: 'turn-start', turn: 2 })
      eventSink.emit({ kind: 'user-rpc', requestId: second.requestId })
      eventSink.emit({ kind: 'tool-call', turn: 2, callId: 'call-ok', name: 'method_library_set_default', args: { operationId: second.opId, action: 'set', name: 'Alpha' } })
      eventSink.emit({
        kind: 'tool-result',
        callId: 'call-ok',
        failed: false,
        result: { operationId: second.opId, action: 'set', name: 'Alpha', changed: true, defaults: ['Alpha'] },
      })
    })
    await flushUi(rtl.act)
    assert.equal(opCount, 2)
    assert.deepEqual(mutatedSessions, [SessionId('s-781')], 'verified 落盘结算必须通知 onLibraryMutated')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-16：BUG-822——MethodLibraryView 的 watchCoach effect 只挂 .catch 没有完成分支，
// 流正常 return（clean end）时不做复位：在途 pending 悬挂至 120s unknown，且按钮锁死/无失败回执（红）；还原 → 绿。
test('BUG-822：watchCoach 流优雅关闭（clean end）后立即复位句柄并给出失败回执，不悬挂 pending', async () => {
  let endStream: (() => void) | null = null
  let releases = 0
  let watchCount = 0
  let sentCount = 0
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({
      id: SessionId('coach-822'),
      reference: { ready: Promise.resolve(), release: () => { releases += 1 } },
    }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      watchCount += 1
      onReady()
      await new Promise<void>((resolve) => {
        endStream = resolve
        signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
    },
    sendCoach: async () => {
      sentCount += 1
      return { ok: true }
    },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    const alphaBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))
    assert.ok(alphaBtn !== undefined)
    fireEvent.click(alphaBtn)
    await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait btn') })
    const setDefaultBtn = buttonWithText(container, t('setDefault'))
    assert.ok(setDefaultBtn !== undefined)
    fireEvent.click(setDefaultBtn)
    await waitFor(() => { if (sentCount < 1 || endStream === null) throw new Error('wait send') })

    await act(async () => {
      endStream?.()
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    await flushUi(act)
    const receipt = container.querySelector('[role=status]')?.textContent ?? ''
    assert.ok(receipt.includes('✕'), `BUG-822：clean end 后在途写操作必须立即给出明确失败回执（实际：${JSON.stringify(receipt)}）`)
    const newBtn = container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    // BUG-1027 协同：在途写 clean end 必须先转入 operationUnknown，不得静默解锁放行双写；确认解锁后立即可用并重连。
    const unlockBtn = container.querySelector<HTMLButtonElement>('[data-method-unlock-unknown]')
    assert.ok(unlockBtn !== null, 'BUG-822/BUG-1027：clean end 后应进入 operationUnknown 并显示解锁按钮')
    assert.equal(newBtn.disabled, true, 'BUG-1027：未确认解锁前不得放行并发写')
    assert.equal(watchCount, 1)
    assert.ok(releases >= 1, 'clean end 后应能正常重置或释放会话引用')
    fireEvent.click(unlockBtn)
    await flushUi(act)
    assert.equal(newBtn.disabled, false, 'BUG-822：确认解锁后按钮必须立即解锁')

    // 邻接变体：重新操作后流再次 clean end → 自动重新 ensureCoach + 重订（不聋化）
    await act(async () => {
      fireEvent.click(setDefaultBtn)
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    assert.equal(watchCount, 2, 'BUG-822 邻接：clean end 复位后再次操作必须能重建 coach 流')
    await act(async () => {
      endStream?.()
      await new Promise(resolve => setTimeout(resolve, 30))
    })
    await flushUi(act)
    const unlockBtn2 = container.querySelector<HTMLButtonElement>('[data-method-unlock-unknown]')
    assert.ok(unlockBtn2 !== null, '第二次 clean end 后仍进入 operationUnknown')
    fireEvent.click(unlockBtn2)
    await flushUi(act)
    assert.equal(newBtn.disabled, false, '第二次 clean end 确认解锁后仍立即解锁')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-21：BUG-930——保存预检（readLibrary 在途）期间 operationLocked 只认 pending/queued，
// 用户点另一条确认丢弃草稿后，预检返回仍把旧草稿的保存指令发给方法编辑。
// 红配方：去掉 useOperationQueue.runOperation 预检 await 之后的草稿上下文复核 → 本用例红（sendCalls=1）。
test('BUG-930 MethodLibraryView：保存预检在途时点另一条（确认丢弃草稿）不得再派发旧草稿的保存', async () => {
  const library = [
    '## Alpha（2026-11-23，用户）',
    '- 找来源: a',
    '- 怎么核实: b',
    '- 报告怎么写: c',
    '- 不承诺: d',
    '',
    '## Beta（2026-11-23，用户）',
    '- 找来源: x',
    '- 怎么核实: y',
    '- 报告怎么写: z',
    '- 不承诺: w',
    '',
  ].join('\n')
  let reads = 0
  let holdPreflight = true
  const baselineGate: { release: (() => void) | null } = { release: null }
  let sendCalls = 0
  let sentText = ''
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => {
      reads += 1
      if (reads > 1 && holdPreflight) {
        await new Promise<void>((resolve) => { baselineGate.release = resolve })
      }
      return { kind: 'ok' as const, text: library }
    },
    ensureCoach: async () => ({ id: SessionId('coach-930'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_id, text) => { sendCalls += 1; sentText = text; return { ok: true } },
  })
  const rowOf = (name: string): HTMLButtonElement => {
    const row = [...container.querySelectorAll<HTMLButtonElement>('[data-method-library-row]')].find(b => b.textContent?.includes(name))
    assert.ok(row !== undefined, `应渲染 ${name} 行`)
    return row
  }
  const openEditorAndSave = async (): Promise<void> => {
    fireEvent.click(rowOf('Alpha'))
    await waitFor(() => { if (buttonWithText(container, t('continueInterview')) === undefined) throw new Error('wait continue') })
    fireEvent.click(buttonWithText(container, t('continueInterview'))!)
    await flushUi(act)
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-summary-field="source"]')!)
    await flushUi(act)
    const saveBtn = buttonWithText(container, t('save'))
    assert.ok(saveBtn !== undefined)
    fireEvent.click(saveBtn)
  }
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait Alpha') })
    await openEditorAndSave()
    await waitFor(() => { if (baselineGate.release === null) throw new Error('wait preflight read') })
    // 预检在途：用户点 Beta 确认丢弃草稿（草稿无未保存改动，不弹 confirm）。
    fireEvent.click(rowOf('Beta'))
    await flushUi(act)
    assert.equal(container.querySelector('[data-method-library-row][aria-current="true"]')?.textContent?.includes('Beta'), true, '点 Beta 后应选中 Beta（草稿已丢弃）')
    assert.equal(container.querySelector('[data-method-summary]'), null, '草稿已清空回到 read 视图')
    const release = baselineGate.release
    assert.ok(release !== null)
    release()
    await flushUi(act)
    assert.equal(sendCalls, 0, `丢弃的草稿不得再派发保存（实发 ${sendCalls} 次：${sentText.split('\n')[0] ?? ''}）`)

    // 负控：不切条目、预检正常返回的保存仍须发出一次。
    holdPreflight = false
    await openEditorAndSave()
    await waitFor(() => { if (sendCalls < 1) throw new Error('wait normal save dispatch') })
    assert.equal(sendCalls, 1, '正常保存路径仍须派发一次')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-21：BUG-931——保存 pending 期间 EditorView 输入仍可编辑，verified 结算 setDraft(null)
// 静默吞掉这段编辑。
// 红配方：EditorView 的 input/textarea 去掉 disabled={sending}，或 verified save 分支恢复无条件
// setDraft(null) → 本用例红。
test('BUG-931 MethodLibraryView：保存 pending 期间表单只读，verified 结算保留 pending 期间的草稿改动', async () => {
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  let sentText = ''
  let sentRequestId = ''
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-931'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_id, text, requestId) => { sentText = text; sentRequestId = requestId ?? ''; return { ok: true } },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    fireEvent.click([...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))!)
    await waitFor(() => { if (buttonWithText(container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    fireEvent.click(buttonWithText(container, t('continueInterview'))!)
    await flushUi(act)
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-summary-field="source"]')!)
    await flushUi(act)
    await waitFor(() => { if (buttonWithText(container, t('save')) === undefined) throw new Error('wait save') })
    fireEvent.click(buttonWithText(container, t('save'))!)
    await waitFor(() => { if (sentText === '') throw new Error('wait sendCoach') })

    const sourceField = (): HTMLTextAreaElement | null => container.querySelector('[data-field="source"] textarea')
    const pendingTextarea = sourceField()
    assert.ok(pendingTextarea !== null, 'pending 期间编辑器仍在')
    assert.equal(pendingTextarea.disabled, true, 'BUG-931：保存 pending 期间输入必须只读（disabled）')
    assert.equal(container.querySelector<HTMLInputElement>('[data-field="summary"] input')?.disabled, true, 'BUG-931：meta 输入同样只读')

    const operationId = (JSON.parse(sentText.split('\n')[0]!.slice('【方法库操作】'.length)) as { operationId: string }).operationId
    await act(async () => {
      eventSink.emit?.({ kind: 'turn-start', turn: 1 })
      eventSink.emit?.({ kind: 'user-rpc', requestId: sentRequestId })
      eventSink.emit?.({ kind: 'tool-call', turn: 1, callId: 'call-931', name: 'method_library_upsert', args: { operationId } })
      eventSink.emit?.({
        kind: 'assistant-text', turn: 1, seq: 1,
        text: '```method-draft\n## Alpha\n- 找来源: a-updated\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n```',
      })
    })
    await flushUi(act)
    assert.equal(sourceField()?.value, 'a-updated', 'pending 期间 coach 回填把草稿改成了 a-updated')

    await act(async () => {
      eventSink.emit?.({
        kind: 'tool-result', callId: 'call-931', failed: false,
        result: { operationId, name: 'Alpha', action: 'updated', isDefault: false, defaults: [] },
      })
    })
    await flushUi(act)
    assert.ok(sourceField() !== null, 'BUG-931：verified 结算不得卸载仍含 pending 期间改动的编辑器')
    assert.equal(sourceField()?.value, 'a-updated', 'BUG-931：pending 期间的新改动必须保留')
    assert.match(container.querySelector('[role="status"]')?.textContent ?? '', /当前草稿另有修改/, '应提示已保存但草稿另有修改')
    assert.equal(sourceField()?.disabled, false, '结算后表单恢复可编辑')
  } finally {
    cleanup()
  }
})

test('BUG-931 负控：pending 期间无新改动时 verified 结算仍正常回 read 视图', async () => {
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  let sentText = ''
  let sentRequestId = ''
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-931b'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async (_id, text, requestId) => { sentText = text; sentRequestId = requestId ?? ''; return { ok: true } },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait') })
    fireEvent.click([...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))!)
    await waitFor(() => { if (buttonWithText(container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    fireEvent.click(buttonWithText(container, t('continueInterview'))!)
    await flushUi(act)
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-summary-field="source"]')!)
    await flushUi(act)
    await waitFor(() => { if (buttonWithText(container, t('save')) === undefined) throw new Error('wait save') })
    fireEvent.click(buttonWithText(container, t('save'))!)
    await waitFor(() => { if (sentText === '') throw new Error('wait sendCoach') })
    const operationId = (JSON.parse(sentText.split('\n')[0]!.slice('【方法库操作】'.length)) as { operationId: string }).operationId
    await act(async () => {
      eventSink.emit?.({ kind: 'turn-start', turn: 1 })
      eventSink.emit?.({ kind: 'user-rpc', requestId: sentRequestId })
      eventSink.emit?.({ kind: 'tool-call', turn: 1, callId: 'call-931b', name: 'method_library_upsert', args: { operationId } })
      eventSink.emit?.({
        kind: 'tool-result', callId: 'call-931b', failed: false,
        result: { operationId, name: 'Alpha', action: 'updated', isDefault: false, defaults: [] },
      })
    })
    await flushUi(act)
    await waitFor(() => { if (container.querySelector('[data-method-summary]') !== null) throw new Error('wait read view') })
    assert.equal(container.querySelector('[data-field="source"] textarea'), null, '无新改动时 verified 正常回 read 视图')
    assert.ok(buttonWithText(container, t('continueInterview')) !== undefined, 'read 视图应有编辑入口')
    assert.match(container.querySelector('[role="status"]')?.textContent ?? '', /已落盘核对通过/, '应落 saved 回执')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-22：BUG-1027 — watchCoach 断流时若写操作在途（pendingOperationRef !== null），
// 不得静默清空 pending 并解锁冲突写按钮，必须转入 operationUnknown 并触发 readLibrary 回读磁盘。
test('BUG-1027 MethodLibraryView：在途写操作期间 watchCoach 断流必须进 operationUnknown 并回读磁盘，确认前锁定写按钮', async () => {
  let endStream: (() => void) | null = null
  let readCalls = 0
  let sentCount = 0
  const UPDATED = '## Alpha（2026-11-23，用户）\n- 找来源: updated-on-disk\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  let diskText = LIBRARY
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => {
      readCalls += 1
      return { kind: 'ok' as const, text: diskText }
    },
    ensureCoach: async () => ({ id: SessionId('coach-1027'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => {
        endStream = resolve
        signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
    },
    sendCoach: async () => {
      sentCount += 1
      return { ok: true }
    },
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait Alpha') })
    fireEvent.click([...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))!)
    await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait btn') })
    fireEvent.click(buttonWithText(container, t('setDefault'))!)
    await waitFor(() => { if (sentCount < 1 || endStream === null) throw new Error('wait send') })
    const readsBeforeDrop = readCalls
    // 模拟 Host 已落盘后 SSE/follow 流断开
    diskText = UPDATED
    await act(async () => {
      endStream?.()
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    await flushUi(act)
    const unlockBtn = container.querySelector<HTMLButtonElement>('[data-method-unlock-unknown]')
    assert.ok(unlockBtn !== null, 'BUG-1027：在途写断流后必须进入 operationUnknown 并显示解锁按钮')
    const newBtn = container.querySelector<HTMLButtonElement>('[data-method-new]')
    assert.ok(newBtn !== null)
    assert.equal(newBtn.disabled, true, 'BUG-1027：未确认未知结果前不得解锁并发写按钮')
    assert.ok(readCalls > readsBeforeDrop, 'BUG-1027：断流后必须触发 readLibrary 回读磁盘')
    // 人工确认解锁后恢复可用
    fireEvent.click(unlockBtn)
    await flushUi(act)
    assert.equal(newBtn.disabled, false, '人工确认解锁后按钮恢复可用')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-22：BUG-1034 — 编辑态下 coach 输出 method-draft 不得覆盖锁定 provenance 或注入只读 legacyText。
test('BUG-1034 MethodLibraryView：编辑态 coach method-draft 保留原 provenance 且拒绝注入 legacyText', async () => {
  const LIB_WITH_PROVENANCE = '## Alpha（2026-11-23，原来源）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const eventSink: { emit: ((event: MethodLibraryCoachEvent) => void) | null } = { emit: null }
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIB_WITH_PROVENANCE }),
    ensureCoach: async () => ({ id: SessionId('coach-1034'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, onEvent, onReady) => {
      eventSink.emit = onEvent
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async () => ({ ok: true }),
  })
  try {
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait Alpha') })
    fireEvent.click([...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))!)
    await waitFor(() => { if (buttonWithText(container, t('continueInterview')) === undefined) throw new Error('wait edit') })
    fireEvent.click(buttonWithText(container, t('continueInterview'))!)
    await flushUi(act)
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-summary-field="source"]')!)
    await flushUi(act)
    await act(async () => {
      eventSink.emit?.({ kind: 'turn-start', turn: 1 })
      eventSink.emit?.({
        kind: 'assistant-text',
        turn: 1,
        seq: 1,
        text: '```method-draft\n## Alpha（2026-12-22，被篡改来源）\n- 找来源: a2\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n- 调查要求: 注入的只读字段\n```',
      })
    })
    await flushUi(act)
    const sourceArea = container.querySelector<HTMLTextAreaElement>('[data-field="source"] textarea')
    assert.equal(sourceArea?.value, 'a2', '正控：普通字段仍正常回填')
    const fullText = container.textContent ?? ''
    assert.doesNotMatch(fullText, /被篡改来源/, 'BUG-1034：编辑态不得被 coach 覆写 provenance')
    assert.match(fullText, /原来源/, 'BUG-1034：编辑态必须保留原 provenance')
    assert.doesNotMatch(fullText, /注入的只读字段/, 'BUG-1034：不得从 coach 注入只读 legacyText')
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-23：BUG-1165 — useOperationQueue 在 sendCoach 抛错或 !sent.ok 时校验 pendingOperationRef，过期失败不得覆写新回执。
test('BUG-1165: stale sendCoach failure (!sent.ok / throw) after unlock and new op does not overwrite newer receipt', async () => {
  for (const mode of ['reject-payload', 'throw'] as const) {
    let endStream: (() => void) | null = null
    let sendCount = 0
    let settleStale: ((v: { ok: boolean; detail?: string }) => void) | null = null
    let rejectStale: ((e: unknown) => void) | null = null
    const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
      readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
      ensureCoach: async () => ({ id: SessionId(`coach-1165-${mode}`), reference: { ready: Promise.resolve(), release: () => {} } }),
      watchCoach: async (_id, signal, _onEvent, onReady) => {
        onReady()
        await new Promise<void>((resolve) => {
          endStream = resolve
          signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
      },
      sendCoach: async () => {
        sendCount += 1
        if (sendCount === 1) {
          return await new Promise<{ ok: boolean; detail?: string }>((resolve, reject) => {
            settleStale = resolve
            rejectStale = reject
          })
        }
        return { ok: true }
      },
    })
    try {
      await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait Alpha') })
      fireEvent.click([...container.querySelectorAll('button')].find(b => b.textContent?.includes('Alpha'))!)
      await waitFor(() => { if (buttonWithText(container, t('setDefault')) === undefined) throw new Error('wait setDefault') })
      fireEvent.click(buttonWithText(container, t('setDefault'))!)
      await waitFor(() => { if (sendCount < 1 || endStream === null) throw new Error('wait op1') })
      // 断流 -> operationUnknown -> 人工解锁 -> 发起 op2
      await act(async () => {
        endStream?.()
        await new Promise(resolve => setTimeout(resolve, 30))
      })
      await waitFor(() => { if (container.querySelector('[data-method-unlock-unknown]') === null) throw new Error('wait unlock') })
      fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-unlock-unknown]')!)
      await flushUi(act)
      fireEvent.click(buttonWithText(container, t('setDefault'))!)
      await waitFor(() => { if (sendCount < 2) throw new Error('wait op2') })
      await flushUi(act)
      // 此时 op1 过期失败返回，不得覆写 op2 的「已发送」回执
      await act(async () => {
        if (mode === 'reject-payload') settleStale?.({ ok: false, detail: 'stale-err-1165' })
        else rejectStale?.(new Error('stale-err-1165'))
        await new Promise(resolve => setTimeout(resolve, 30))
      })
      await flushUi(act)
      assert.doesNotMatch(container.textContent ?? '', /stale-err-1165/, `${mode}: 过期失败不得覆写新回执`)
      assert.ok((container.textContent ?? '').includes(t('operationSent')), `${mode}: 应保留新操作的已发送回执`)
    } finally {
      cleanup()
    }
  }
})

// 负例留证 2026-12-09：BUG-742 / BUG-768 — Escape 走脏草稿守卫且内置方法「以此为基础开始」直进访谈。
test('BUG-742 / BUG-768 MethodLibraryView：Escape 捕获期过脏草稿守卫且内置方法直接进编辑态', async () => {
  const { container, fireEvent, cleanup, act, waitFor, t } = await mountView({
    readLibrary: async () => ({ kind: 'ok' as const, text: LIBRARY }),
    ensureCoach: async () => ({ id: SessionId('coach-742'), reference: { ready: Promise.resolve(), release: () => {} } }),
    watchCoach: async (_id, signal, _onEvent, onReady) => {
      onReady()
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
    sendCoach: async () => ({ ok: true }),
  })
  const origConfirm = window.confirm
  let confirmCalls = 0
  let confirmResult = false
  window.confirm = () => {
    confirmCalls += 1
    return confirmResult
  }
  try {
    // BUG-768：切到「内置参考」→ 选第一条 → 点击「以此为基础」直接跳过 source 选择进入摘要/访谈
    await waitFor(() => { if (!container.textContent?.includes('Alpha')) throw new Error('wait Alpha') })
    fireEvent.click(buttonWithText(container, t('segmentBuiltin'))!)
    await flushUi(act)
    const firstBuiltin = container.querySelector<HTMLButtonElement>('[data-method-library-row]')
    assert.ok(firstBuiltin !== null, '内置参考应渲染至少一条方法')
    fireEvent.click(firstBuiltin)
    await waitFor(() => { if (container.querySelector('[data-method-builtin-use]') === null) throw new Error('wait use builtin') })
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-method-builtin-use]')!)
    await flushUi(act)
    assert.equal(container.querySelector('[data-method-source-selection]'), null, 'BUG-768：内置方法直进访谈，不应停在 source 选择页')
    assert.ok(container.querySelector('[data-method-summary]') !== null, 'BUG-768：应进入摘要/编辑态')

    // BUG-742：改脏草稿后按 Escape，捕获期触发 confirm 守卫（false 拦住并 stopPropagation；true 放行退出）
    const nameFieldBtn = container.querySelector<HTMLButtonElement>('[data-method-summary-field="name"]')
    assert.ok(nameFieldBtn !== null)
    fireEvent.click(nameFieldBtn)
    await flushUi(act)
    const input = container.querySelector<HTMLInputElement>('input')
    assert.ok(input !== null)
    fireEvent.change(input, { target: { value: '脏草稿名称' } })
    await flushUi(act)
    confirmResult = false
    const escBlocked = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    let bubbled = false
    const bubbleListener = (): void => { bubbled = true }
    window.addEventListener('keydown', bubbleListener)
    try {
      container.dispatchEvent(escBlocked)
    } finally {
      window.removeEventListener('keydown', bubbleListener)
    }
    await flushUi(act)
    assert.equal(confirmCalls, 1, 'BUG-742：脏草稿按 Escape 必须触发确认守卫')
    assert.equal(bubbled, false, 'BUG-742：拒绝离开时应 stopPropagation 不关闭父弹窗')
    assert.ok(container.querySelector('[data-method-summary]') !== null, '拒绝离开时草稿仍留在屏上')

    confirmResult = true
    container.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushUi(act)
    assert.equal(confirmCalls, 2)
    assert.equal(container.querySelector('[data-method-summary]'), null, '确认放弃后应退出草稿态')
  } finally {
    window.confirm = origConfirm
    cleanup()
  }
})

// 负例留证 2026-12-06：BUG-658 / BUG-659 — 切语言不藏访谈/不重启 watchCoach，operationUnknown 不锁死 Hub 离场门控。
test('BUG-658 MethodCoachPanel & watchCoach：切换界面语言（t 引用变化）不隐藏正在进行的访谈且不重启流', async () => {
  const { MethodCoachPanel } = await import('../../../../packages/deep-research-pack/src/client/method-library/coach.tsx')
  const { en } = await import('../../../../packages/deep-research-pack/src/client/locales.ts')
  const rtl = await loadRtl()
  let ensureCalls = 0
  const ensure = async (_sid: SessionId, draftKey: string) => {
    ensureCalls += 1
    return { id: SessionId(`method-coach-${draftKey}`), reference: { release: () => {}, ready: Promise.resolve(), binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } } }
  }
  const tZh = makeTranslator(zh); const tEn = makeTranslator(en)
  try {
    const base = { sessionId: SessionId('s-1'), draftKey: 'd-1', visible: true, ensure, onStartInterview: async () => ({ ok: true }), title: '方法编辑', startLabel: '开始访谈', readyLabel: '就绪', pendingLabel: '开始中', startedLabel: '访谈已开始' }
    const view = rtl.render(createElement(MethodCoachPanel, { ...base, t: tZh as never }))
    await flushUi(rtl.act, 4); assert.equal(ensureCalls, 1)
    await rtl.act(async () => { rtl.fireEvent.click(view.container.querySelector('[data-method-coach-start]')!) })
    await flushUi(rtl.act, 3)
    const host = view.container.querySelector('[data-method-coach-host]') as HTMLElement
    assert.equal(host.style.display, 'flex')
    view.rerender(createElement(MethodCoachPanel, { ...base, title: 'Method Editor', startLabel: 'Start', startedLabel: 'Started', t: tEn as never }))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 1); assert.equal(host.style.display, 'flex')
    view.rerender(createElement(MethodCoachPanel, { ...base, draftKey: 'd-2', t: tEn as never }))
    await flushUi(rtl.act, 4)
    assert.equal(ensureCalls, 2); assert.equal(host.style.display, 'none')
    rtl.cleanup()

    let watchCalls = 0
    const watchCoach = (_cid: SessionId, signal: AbortSignal, _onEvent: unknown, onReady: () => void) => {
      watchCalls += 1; onReady()
      return new Promise<void>((r) => { signal.addEventListener('abort', () => { r() }, { once: true }) })
    }
    const lib = rtl.render(createElement(MethodLibraryView, {
      sessionId: SessionId('s-1'), t: tZh as never,
      readLibrary: async () => ({ kind: 'ok' as const, text: '' }),
      ensureCoach: ensure, sendCoach: async () => ({ ok: true }), watchCoach,
      listDir: async () => [], readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act, 3)
    rtl.fireEvent.click(lib.container.querySelector('[data-method-new]')!)
    await flushUi(rtl.act, 2)
    await rtl.act(async () => { rtl.fireEvent.click([...lib.container.querySelectorAll('[data-method-source-selection] button')].find(b => /从零开始/.test(b.textContent ?? ''))!) })
    await flushUi(rtl.act, 4)
    const before = watchCalls; assert.ok(before >= 1)
    lib.rerender(createElement(MethodLibraryView, {
      sessionId: SessionId('s-1'), t: tEn as never,
      readLibrary: async () => ({ kind: 'ok' as const, text: '' }),
      ensureCoach: ensure, sendCoach: async () => ({ ok: true }), watchCoach,
      listDir: async () => [], readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act, 4)
    assert.equal(watchCalls, before)
  } finally { rtl.cleanup() }
})
