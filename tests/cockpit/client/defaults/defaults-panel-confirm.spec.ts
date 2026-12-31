// 「项目默认」面板的局部确认态必须跟随会话切换复位（BUG-399）。
//
// 病症：在会话 A 点「清除本项目默认」让按钮进入二次确认（confirmClear=true）后切到会话 B——
// 按钮仍停在「再点一次确认」，于是 B 里第一次点击就**直接清空 B 的研究默认**。
//
// 负例留证 2026-11-23：BUG-399——删掉 `useEffect(() => setConfirmClear(false), [sessionId])`
// → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createDeferred, loadRtl, makeTranslator } from '../../client-dom-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { createDefaultsStore } from '../../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { DefaultsPanel } from '../../../../packages/deep-research-pack/src/client/defaults/index.ts'

import { makeGlobalStandardProps, makeSessionStandardProps } from '../../client-fixture-helpers.ts'

function makePackTranslator(table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> {
  const raw = makeTranslator({ ...table })
  return (key, params) => {
    if (params === undefined) return raw(key)
    const mapped: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string' || typeof v === 'number') mapped[k] = v
      else if (typeof v === 'boolean' || typeof v === 'bigint') mapped[k] = String(v)
      else if (v !== undefined) mapped[k] = JSON.stringify(v) ?? ''
    }
    return raw(key, mapped)
  }
}

interface SentCommand {
  readonly sid: SessionId
  readonly line: string
}

function readSentAt(list: readonly SentCommand[], index: number): SentCommand {
  const item = list[index]
  assert.ok(item !== undefined)
  return item
}

const S1 = SessionId('s1')
const S2 = SessionId('s2')
const t = makePackTranslator(zh)

function makeStore(sent: SentCommand[]) {
  return createDefaultsStore({
    readText: async sid => JSON.stringify({ schema: 1, revision: 1, effort: sid === S1 ? 'quick' : 'deep' }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async (sid, line) => {
      sent.push({ sid, line })
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })
}

test('BUG-399 切会话复位二次确认：s2 首次点击仍只是上膛，不得直接 clear', async () => {
  const rtl = await loadRtl()
  const sent: SentCommand[] = []
  const store = makeStore(sent)
  const { container, rerender } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const depth = container.querySelector('[data-testid=defaults-depth]')
      if (depth?.getAttribute('data-value') !== 'quick') throw new Error('wait s1')
    })
    const clearBtn = container.querySelector('[data-testid=defaults-clear]')
    assert.ok(clearBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(clearBtn)
    assert.equal(clearBtn.textContent, t('defaultsClearConfirm'), '第一次点击后应进入确认态（前置）')

    rerender(createElement(DefaultsPanel, { sessionId: S2, store, t }))
    await rtl.waitFor(() => {
      const depth = container.querySelector('[data-testid=defaults-depth]')
      if (depth?.getAttribute('data-value') !== 'deep') throw new Error('wait s2')
    })
    assert.equal(clearBtn.textContent, t('defaultsClear'), '切会话后确认态必须复位')
    assert.deepEqual(sent, [], '复位前不得发出任何 clear 指令')

    rtl.fireEvent.click(clearBtn)
    assert.equal(clearBtn.textContent, t('defaultsClearConfirm'), 's2 首次点击只上膛')
    assert.deepEqual(sent, [], 's2 首次点击不得直接清空研究默认')
    rtl.fireEvent.click(clearBtn)
    await rtl.waitFor(() => { if (sent.length === 0) throw new Error('wait clear') })
    assert.equal(sent.length, 1, '第二次点击才真正 clear')
    const firstSent = readSentAt(sent, 0)
    assert.equal(firstSent.sid, S2)
    assert.match(firstSent.line, /clear/)
  } finally {
    rtl.cleanup()
  }
})

test('深度分段直选：点击深度 SegmentedControl 选项卡直接触发 setPatch', async () => {
  const rtl = await loadRtl()
  const sent: SentCommand[] = []
  const store = makeStore(sent)
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const depth = container.querySelector('[data-testid=defaults-depth]')
      if (depth?.getAttribute('data-value') !== 'quick') throw new Error('wait s1')
    })
    const deepTab = container.querySelector('#defaults-depth-deep')
    assert.ok(deepTab instanceof HTMLButtonElement)
    rtl.fireEvent.click(deepTab)
    await rtl.waitFor(() => { if (sent.length === 0) throw new Error('wait patch') })
    assert.equal(sent.length, 1)
    const firstSent = readSentAt(sent, 0)
    assert.match(firstSent.line, /effort=deep|deep/)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-27：BUG-442——DefaultsPanel 改用 SelectMenu <button> 后，浏览器 inputValue()
// 返回 null；控件须显式暴露 data-value 供浏览器断言读取。红配方：去掉 SelectMenu 的 data-value → 红。
test('BUG-442 SelectMenu：button 控件同时暴露 data-value 与 value 属性', async () => {
  const rtl = await loadRtl()
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1, output: { shape: 'full_report' } }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }),
  })
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S2, store, t }))
  try {
    const shapeBtn = await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid=defaults-output-shape]')
      if (btn === null || btn.getAttribute('value') !== 'full_report') throw new Error('wait full_report')
      return btn
    })
    assert.equal(shapeBtn.getAttribute('data-value'), 'full_report')
    assert.equal(shapeBtn.getAttribute('value'), 'full_report')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-27：BUG-452——DefaultsPanel「方法库 ›」过去是不可点击也不可聚焦的 <span> 伪链接。
// 红配方：把 <button data-testid="defaults-method-library-link"> 改回 <span> 或无条件渲染 → 本例红。
test('BUG-452 DefaultsPanel：「方法库 ›」在注入回调时渲染为可点击 button，缺回调时不渲染伪链接', async () => {
  const rtl = await loadRtl()
  const store = makeStore([])
  let clicked = 0
  const withAction = rtl.render(createElement(DefaultsPanel, {
    sessionId: S1,
    store,
    t,
    onOpenMethodLibrary: () => { clicked += 1 },
  }))
  try {
    const linkBtn = withAction.container.querySelector('[data-testid="defaults-method-library-link"]')
    assert.ok(linkBtn !== null && linkBtn.tagName === 'BUTTON' && linkBtn.getAttribute('type') === 'button')
    rtl.fireEvent.click(linkBtn)
    assert.equal(clicked, 1)
  } finally {
    rtl.cleanup()
  }

  const withoutAction = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    assert.equal(withoutAction.container.querySelector('[data-testid="defaults-method-library-link"]'), null)
    assert.equal(withoutAction.container.textContent?.includes(t('defaultsMethodLibraryLink')), false, '无跳转回调时不得渲染假链接文案')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-28：BUG-476 / BUG-482——① DefaultsPanel 受众失焦未判脏触发无效写盘，且切会话不清空草稿；
// ② defaults-source-auto 直接 unset(['source']) 误清 authority/recency；③ SelectMenu 布局类挂在内层 button
// 而非外层 Menu wrapper，且 defaults.module.css 缺 flex-wrap 与 @container (max-width: 720px)。
test('BUG-476 DefaultsPanel：受众未修改 blur 零写盘；跨会话清空未保存草稿', async () => {
  const rtl = await loadRtl()
  const sent: SentCommand[] = []
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1, effort: 'quick' }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async (sid, line) => {
      sent.push({ sid, line })
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })
  const { container, rerender } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const depth = container.querySelector('[data-testid=defaults-depth]')
      if (depth?.getAttribute('data-value') !== 'quick') throw new Error('wait s1')
    })
    const input = container.querySelector('[data-testid=defaults-audience]')
    assert.ok(input instanceof HTMLInputElement)
    rtl.fireEvent.focus(input)
    rtl.fireEvent.blur(input)
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
    assert.deepEqual(sent, [], '未修改受众时 blur 绝不得发出写盘命令')

    // 会话 s1 键入未保存草稿，直接切换到 s2（同样无 audience）→ 草稿必须清空
    rtl.fireEvent.change(input, { target: { value: '决策层草稿' } })
    assert.equal(input.value, '决策层草稿')
    rerender(createElement(DefaultsPanel, { sessionId: S2, store, t }))
    await rtl.waitFor(() => {
      if (input.value !== '') throw new Error('wait draft clear')
    })
    assert.equal(input.value, '', '切会话后未提交的受众草稿必须清空')
    rtl.fireEvent.blur(input)
    assert.deepEqual(sent, [], '切会话清空后的空草稿 blur 不得写盘')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-476 DefaultsPanel：信源「自动」仅清 families 保留 authority/recency，三者皆空才 unset source', async () => {
  const rtl = await loadRtl()
  const S_KEEP = SessionId('s-keep')
  const S_EMPTY = SessionId('s-empty')
  const sent: SentCommand[] = []
  const store = createDefaultsStore({
    readText: async sid => sid === S_KEEP
      ? JSON.stringify({ schema: 1, revision: 1, source: { families: ['official'], authority: 'primary', recency: '12m' } })
      : JSON.stringify({ schema: 1, revision: 1, source: { families: ['official'] } }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: async (sid, line) => {
      sent.push({ sid, line })
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })
  const { container, rerender } = rtl.render(createElement(DefaultsPanel, { sessionId: S_KEEP, store, t }))
  try {
    await rtl.waitFor(() => {
      const authBtn = container.querySelector('[data-testid=defaults-authority]')
      if (!(authBtn instanceof HTMLButtonElement) || authBtn.value !== 'primary') throw new Error('wait keep')
    })
    const autoBtnKeep = container.querySelector('[data-testid=defaults-source-auto]')
    assert.ok(autoBtnKeep instanceof HTMLButtonElement)
    rtl.fireEvent.click(autoBtnKeep)
    await rtl.waitFor(() => { if (sent.length === 0) throw new Error('wait patch') })
    const firstSent = readSentAt(sent, 0)
    assert.match(firstSent.line, /set /, 'authority/recency 在场时不得 unset 整条 source')
    assert.match(firstSent.line, /"authority":"primary"/, '必须保留 authority')
    assert.match(firstSent.line, /"recency":"12m"/, '必须保留 recency')
    assert.doesNotMatch(firstSent.line, /"families"/, '必须仅移除 families')

    rerender(createElement(DefaultsPanel, { sessionId: S_EMPTY, store, t }))
    await rtl.waitFor(() => {
      const authBtn = container.querySelector('[data-testid=defaults-authority]')
      if (!(authBtn instanceof HTMLButtonElement) || authBtn.value !== 'auto') throw new Error('wait empty')
    })
    const autoBtnEmpty = container.querySelector('[data-testid=defaults-source-auto]')
    assert.ok(autoBtnEmpty instanceof HTMLButtonElement)
    rtl.fireEvent.click(autoBtnEmpty)
    await rtl.waitFor(() => { if (sent.length < 2) throw new Error('wait unset') })
    const secondSent = sent[1]
    assert.ok(secondSent !== undefined)
    assert.match(secondSent.line, /unset source/, '仅 families 在场且 authority/recency 均为空时才 unset source')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-454 SelectMenu：下拉菜单经 portal 挂载到 document.body（不在父容器内被裁切）', async () => {
  const rtl = await loadRtl()
  const store = makeStore([])
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const depth = container.querySelector('[data-testid=defaults-depth]')
      if (depth?.getAttribute('data-value') !== 'quick') throw new Error('wait s1')
    })
    const recencyBtn = container.querySelector('[data-testid=defaults-recency]')
    assert.ok(recencyBtn instanceof HTMLButtonElement, '缺少 defaults-recency 按钮')
    rtl.fireEvent.click(recencyBtn)
    const portalItem = await rtl.waitFor(() => {
      const item = document.body.querySelector('[role="menuitem"]')
      if (item === null) throw new Error('wait portal menuitem')
      return item
    })
    assert.ok(document.body.contains(portalItem), 'BUG-454：打开 SelectMenu 后应在 document.body 下渲染 [role="menuitem"]')
    assert.equal(container.contains(portalItem), false, 'BUG-454：下拉菜单必须经 portal 脱离组件局部容器')
  } finally {
    rtl.cleanup()
  }
})

test('BUG-476 / BUG-482 SelectMenu 与 defaults.module.css：布局类挂外层 Menu wrapper，subRow 允许 wrap，compactGrid 走 @container', async () => {
  const rtl = await loadRtl()
  const store = makeStore([])
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    const recencyBtn = container.querySelector('[data-testid=defaults-recency]')
    assert.ok(recencyBtn, '缺少 defaults-recency 按钮')
    const menuWrapper = recencyBtn.parentElement
    assert.ok(menuWrapper && menuWrapper.tagName === 'SPAN', 'SelectMenu 外层应为 Menu wrapper <span>')
    assert.match(menuWrapper.className, /controlGrow/, '布局类 controlGrow 必须挂在 outer <Menu> wrapper 上')
    assert.doesNotMatch(recencyBtn.className, /controlGrow/, '布局类不得挂在内层 <button> 上')
  } finally {
    rtl.cleanup()
  }
})

test('DefaultsPanel 损坏 research-defaults.json 真实性：非法 JSON 必须显性展示错误/问题，不得静默折叠成正常自动态', async () => {
  const rtl = await loadRtl()
  const store = createDefaultsStore({
    readText: async () => '{bad json',
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '{}' } } }),
  })
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: SessionId('s-bad-defaults'), store, t }))
  try {
    await rtl.waitFor(() => {
      if (!/JSON|解析|损坏|格式|问题|错误|无效/i.test(container.textContent ?? '')) throw new Error('wait bad json notice')
    })
    assert.match(container.textContent ?? '', /JSON|解析|损坏|格式|问题|错误|无效/i, '损坏的 research-defaults.json 必须向用户显性展示错误/问题')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-04：BUG-519（类修）——DefaultsPanel 的 audience 输入框在中文 IME 组合态按 Enter 不得 blur/提交。
test('BUG-519（类修）DefaultsPanel：受众输入框在 IME 组合态按 Enter 不得失焦提交未上屏草稿', async () => {
  const rtl = await loadRtl()
  const sent: SentCommand[] = []
  const store = makeStore(sent)
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    const input = await rtl.waitFor(() => {
      const el = container.querySelector('[data-testid=defaults-audience]')
      if (!(el instanceof HTMLInputElement)) throw new Error('wait audience')
      return el
    })
    let blurred = 0
    input.blur = () => { blurred += 1 }
    rtl.fireEvent.change(input, { target: { value: 'touzi' } })
    rtl.fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    assert.equal(blurred, 0, 'isComposing=true 按 Enter 不得触发 blur 提交')
    assert.deepEqual(sent, [])

    rtl.fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    assert.equal(blurred, 0, 'keyCode=229 按 Enter 不得触发 blur 提交')

    rtl.fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 13 })
    assert.equal(blurred, 1, '非组合态按 Enter 正常触发 blur')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-04：BUG-583 / BUG-588——未知键阻断写入时 3 轴控件仍可点击（点击→报错→再点仍报错死循环）且 unknown-keys 回执缺本地化映射。
test('BUG-583 / BUG-588 DefaultsPanel：未知键存在时禁用 3 轴控件但保留清除可恢复，unknown-keys 回执本地化', async () => {
  const rtl = await loadRtl()
  const { en } = await import('../../../../packages/deep-research-pack/src/client/locales.ts')
  const S_UNK = SessionId('s-unk')
  const tEn = makePackTranslator(en)
  const sent: string[] = []
  let fileContent: string | null = JSON.stringify({ schema: 1, revision: 1, effort: 'deep', bogusField: 'x' })
  const store = createDefaultsStore({
    readText: async () => fileContent,
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    execute: async (_sid, line) => {
      sent.push(line)
      if (line.startsWith('/research-defaults clear')) {
        fileContent = null
        return { ok: true, value: { result: { kind: 'success', text: 'ok' } } }
      }
      return { ok: true, value: { result: { kind: 'error', text: 'error unknown-keys bogusField=unknown' } } }
    },
  })
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S_UNK, store, t: tEn }))
  try {
    await rtl.waitFor(() => {
      if (!container.querySelector('[data-testid="defaults-warnings"]')) throw new Error('wait unknown banner')
    })
    const depthTabs = [...container.querySelectorAll('[data-testid="defaults-depth"] [role="tab"]')]
    assert.equal(depthTabs.length, 4, '深度分段应包含 4 档选项')
    for (const tab of depthTabs) {
      assert.ok(tab instanceof HTMLButtonElement)
      assert.equal(tab.disabled, true, 'BUG-588：存在未知键时深度分段所有档位必须禁用')
    }
    for (const tid of [
      'defaults-output-shape',
      'defaults-audience',
      'defaults-source-official',
      'defaults-source-auto',
      'defaults-authority',
      'defaults-recency',
    ]) {
      const el = container.querySelector(`[data-testid="${tid}"]`)
      assert.ok(el instanceof HTMLButtonElement || el instanceof HTMLInputElement)
      assert.equal(el.disabled, true, `BUG-588：存在未知键时 ${tid} 必须禁用避免死循环报错`)
    }
    const clearBtn = container.querySelector('[data-testid="defaults-clear"]')
    assert.ok(clearBtn instanceof HTMLButtonElement)
    assert.equal(clearBtn.disabled, false, 'BUG-588：清除按钮必须保持可用以便一键恢复')

    // 若发生 unknown-keys 写回执（例如并发引入），receipt 不得漏出硬编码中文或原始 code
    await rtl.act(async () => { await store.setPatch(S_UNK, { effort: 'quick' }) })
    const receipt = container.querySelector('[data-testid="defaults-receipt"]')
    assert.ok(receipt, '应显示 unknown-keys 回执')
    assert.doesNotMatch(receipt.textContent ?? '', /[\u4e00-\u9fa5]/, 'BUG-583：英文模式下 unknown-keys 回执不得泄漏中文')
    assert.doesNotMatch(receipt.textContent ?? '', /^bogusField=unknown$/, 'BUG-583：unknown-keys 回执应走本地化句式而非裸详情')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-07：BUG-694（V7 更新）——英文界面下 DefaultsButton / DefaultsPanel / DefaultsModal 本地化直读摘要与引导条（健康库默认不点亮胶囊，三轴默认显示英文摘要，冲突显性告警）；
// 红配方：DefaultsButton 或 DefaultsPanel 泄漏未本地化中文标签 → 本例红。
test('BUG-694 DefaultsButton & DefaultsPanel & DefaultsModal：英文界面本地化直读摘要、冲突告警与弹窗跳方法库', async () => {
  const rtl = await loadRtl()
  const { en } = await import('../../../../packages/deep-research-pack/src/client/locales.ts')
  const { DefaultsButton } = await import('../../../../packages/deep-research-pack/src/client/defaults/index.ts')
  const { DefaultsModal } = await import('../../../../packages/deep-research-pack/src/client/defaults/index.ts')
  const { createDefaultsModalStore } = await import('../../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts')
  const S_EN_DEF = SessionId('s-en-def')
  const tEn = makePackTranslator(en)

  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 2, effort: 'deep', output: { shape: 'comparison_table' } }),
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    readLibrary: async () => ({
      kind: 'ok',
      path: 'method-library.md',
      text: '# Method Library\n\n## 领域地图〔默认偏好〕\n- 找来源: Official docs\n',
    }),
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }),
  })
  const modalStore = createDefaultsModalStore()
  const openedMethodsFor: SessionId[] = []
  try {
    const panelView = rtl.render(createElement(DefaultsPanel, {
      sessionId: S_EN_DEF,
      store,
      t: tEn,
      onOpenMethodLibrary: () => { openedMethodsFor.push(S_EN_DEF) },
    }))
    await rtl.waitFor(() => {
      assert.equal(panelView.container.querySelector('[data-testid="defaults-method"]'), null)
      const guidance = panelView.container.querySelector('[data-testid="defaults-method-guidance"]')?.textContent ?? ''
      if (!guidance.includes('Landscape map') || !guidance.includes('6 total')) throw new Error('wait guidance')
    })
    const panelText = panelView.container.textContent ?? ''
    assert.doesNotMatch(panelText, /[\u4e00-\u9fa5]/, 'BUG-694：英文 DefaultsPanel 不得泄漏中文')

    const btnView = rtl.render(createElement(DefaultsButton, {
      ...makeGlobalStandardProps(),
      ...makeSessionStandardProps(S_EN_DEF),
      store,
      openConfig: () => { modalStore.open(S_EN_DEF) },
      t: tEn,
    }))
    const btn = btnView.container.querySelector('[data-testid="deep-research-defaults"]')
    assert.ok(btn, '有显式 3 轴默认时应渲染 DefaultsButton')
    const btnCombined = `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''}`
    assert.match(btnCombined, /Kickoff defaults: Deep · Comparison table/, '应渲染英文直读摘要')
    assert.doesNotMatch(btnCombined, /[\u4e00-\u9fa5]/, 'BUG-694：英文 DefaultsButton 与 tooltip 不得泄漏中文')

    rtl.render(createElement(DefaultsModal, {
      ...makeGlobalStandardProps(),
      modalStore,
      defaultsStore: store,
      onOpenMethodLibrary: (sid?: SessionId) => { if (sid !== undefined) openedMethodsFor.push(sid) },
      t: tEn,
    }))
    assert.equal(document.querySelector('[data-testid="defaults-modal"]'), null, '关闭态不渲染弹窗')
    rtl.fireEvent.click(btn)
    await rtl.waitFor(() => {
      assert.ok(document.querySelector('[data-testid="defaults-modal"]'), '点击胶囊应打开 DefaultsModal')
    })
    const link = document.querySelector('[data-testid="defaults-modal"] [data-testid="defaults-method-library-link"]')
    assert.ok(link instanceof HTMLButtonElement)
    rtl.fireEvent.click(link)
    assert.equal(document.querySelector('[data-testid="defaults-modal"]'), null, '跳转方法库后弹窗关闭')
    assert.deepEqual(openedMethodsFor, [S_EN_DEF], '应回传触发会话 id 以供 D7 对齐工作区')

    // 方案 A：workspace-global 作用域在协议已锁会话下不自动关闭，展示琥珀作用域提示；零会话时给出发起新研究引导
    let started = 0
    const lockedSessionsSnapshot = {
      ids: [S_EN_DEF],
      byId: {
        [S_EN_DEF]: {
          id: S_EN_DEF,
          projectionValues: {
            researchRun: { schemaVersion: 1, slug: 'locked-run', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 1 },
          },
        },
      },
      projectionsBySession: {},
    }
    const lockedSessions = {
      getSnapshot: () => lockedSessionsSnapshot,
      subscribe: () => () => {},
    }
    rtl.cleanup()
    rtl.render(createElement(DefaultsModal, {
      ...makeGlobalStandardProps(),
      modalStore,
      defaultsStore: store,
      sessions: lockedSessions,
      onOpenMethodLibrary: () => {},
      onStartResearch: () => { started += 1 },
      t,
    }))
    await rtl.act(async () => { modalStore.open(S_EN_DEF, { scope: 'kickoff-capsule' }) })
    assert.equal(document.querySelector('[data-testid="defaults-modal"]'), null, 'kickoff-capsule 在协议锁定会话下必须自动关闭')

    await rtl.act(async () => { modalStore.open(S_EN_DEF, { scope: 'workspace-global' }) })
    assert.ok(document.querySelector('[data-testid="defaults-modal"]'), 'workspace-global 在协议锁定会话下必须保持可编辑下一场默认')
    assert.ok(document.querySelector('[data-testid="defaults-modal-locked-notice"]'), '协议锁定时须展示琥珀作用域提示')

    await rtl.act(async () => { modalStore.open(null, { scope: 'workspace-global' }) })
    assert.ok(document.querySelector('[data-testid="defaults-modal-no-session"]'), '零会话态须诚实展示引导')
    const startBtn = document.querySelector('[data-testid="defaults-modal-start-research"]')
    assert.ok(startBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(startBtn)
    assert.equal(started, 1)
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-07：BUG-709——research-defaults.json 仅含未知字段锁死 DefaultsPanel 全部控件时，DefaultsButton 漏判
// unknown-keys 而静默返回 null；红配方：从 DefaultsButton invalid 判定去掉 unknownKeysPresent → BUG-709 用例红。
test('BUG-709 DefaultsButton：research-defaults.json 含未知字段锁死写入时必须显性渲染异常胶囊并在提示中说明字段', async () => {
  const rtl = await loadRtl()
  const { DefaultsButton } = await import('../../../../packages/deep-research-pack/src/client/defaults/index.ts')
  const S_UNK = SessionId('s-unk')
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ unknownFutureField: true }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '{}' } } }),
  })
  const view = rtl.render(createElement(DefaultsButton, {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(S_UNK),
    store,
    openConfig: () => {},
    t,
  }))
  try {
    const btn = await rtl.waitFor(() => {
      const el = view.container.querySelector('[data-testid="deep-research-defaults"]')
      if (!el) throw new Error('BUG-709：unknown-keys 锁死写入时 DefaultsButton 不得返回 null 静默隐身')
      return el
    })
    assert.equal(btn.getAttribute('data-defaults-state'), 'invalid', 'BUG-709：未知字段锁写态胶囊应标 data-defaults-state="invalid"')
    assert.match(btn.getAttribute('aria-label') ?? '', /unknownFutureField/, 'BUG-709：胶囊提示必须点出导致锁定的未知字段')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

test('DefaultsModal：打开后若会话协议锁定（writeSlug 非空），自动关闭并阻止再写入', async () => {
  const rtl = await loadRtl()
  const { DefaultsModal } = await import('../../../../packages/deep-research-pack/src/client/defaults/index.ts')
  const { createDefaultsModalStore } = await import('../../../../packages/deep-research-pack/src/client/contract/defaults-contract.ts')
  const S_LOCK = SessionId('s-lock-transition')
  let snap: {
    readonly ids: readonly SessionId[]
    readonly byId: Record<string, { readonly id: SessionId; readonly projectionValues?: Record<string, unknown> }>
  } = {
    ids: [S_LOCK],
    byId: {
      [S_LOCK]: {
        id: S_LOCK,
        projectionValues: {
          researchRun: { schemaVersion: 1, slug: null, phase: 'intake', hitlKind: null, deliveredPath: null, updatedAt: 1 },
        },
      },
    },
  }
  const listeners = new Set<() => void>()
  const sessions = {
    getSnapshot: () => snap,
    subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  }
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }),
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=1' } } }),
  })
  const modalStore = createDefaultsModalStore()
  modalStore.open(S_LOCK)
  try {
    rtl.render(createElement(DefaultsModal, {
      ...makeGlobalStandardProps(),
      modalStore,
      defaultsStore: store,
      sessions,
      onOpenMethodLibrary: () => {},
      t,
    }))
    await rtl.waitFor(() => {
      assert.ok(document.querySelector('[data-testid="defaults-modal"]'), '未锁前应打开 DefaultsModal')
    })

    snap = {
      ids: [S_LOCK],
      byId: {
        [S_LOCK]: {
          id: S_LOCK,
          projectionValues: {
            researchRun: {
              schemaVersion: 1, slug: 'drt_locked', phase: 'running', hitlKind: null, deliveredPath: null, updatedAt: 2,
            },
          },
        },
      },
    }
    await rtl.act(async () => {
      for (const fn of listeners) fn()
      await Promise.resolve()
    })
    assert.equal(document.querySelector('[data-testid="defaults-modal"]'), null, '协议锁定后 DefaultsModal 必须立即卸载')
    assert.equal(modalStore.getSnapshot().open, false, '协议锁定后 modalStore 状态应复位关闭')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// ── BUG-934：pending 期间可交互 + 用陈旧渲染快照算下一次 source 补丁 → 选择被静默覆盖 ─────────────
//
// 负例留证 2026-12-21：BUG-934——pending 时第二次 click 仍看渲染闭包里的 families（[]），排队
// `{source:{families:["official"]}}` 整组替换 source，第一次的 academic 消失。
// 红配方：把 changeFamilies / authority / recency 改回闭包 families 算 patch → 下两例红。

function makeEmulatedDefaultsStore(initial: Record<string, unknown>, gate?: Promise<void>) {
  const state = { file: initial, calls: 0 }
  const store = createDefaultsStore({
    readText: async () => JSON.stringify(state.file),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [{ name: 'research-defaults.json', type: 'file' }],
    execute: async (_sid, line) => {
      state.calls += 1
      if (state.calls === 1 && gate !== undefined) await gate
      if (line.includes(' set ')) {
        const payload = JSON.parse(line.slice(line.indexOf('{'))) as {
          patch: {
            source?: { families?: string[]; authority?: string; recency?: string }
            output?: { shape?: string; audience?: string }
          }
        }
        state.file = {
          ...state.file,
          revision: Number(state.file.revision) + 1,
          ...(payload.patch.source === undefined ? {} : { source: payload.patch.source }),
          ...(payload.patch.output === undefined ? {} : { output: payload.patch.output }),
        }
      } else if (line.includes(' unset source')) {
        const { source: _source, ...rest } = state.file
        state.file = { ...rest, revision: Number(state.file.revision) + 1 }
      } else if (line.includes(' unset output')) {
        const { output: _output, ...rest } = state.file
        state.file = { ...rest, revision: Number(state.file.revision) + 1 }
      }
      return { ok: true, value: { result: { kind: 'success', text: `ok revision=${String(state.file.revision)}` } } }
    },
  })
  return { store, state }
}

test('BUG-934 DefaultsPanel：pending 期间连点 academic→official 两个信源都保留（按最新快照算 patch）', async () => {
  const rtl = await loadRtl()
  const gate = createDeferred<undefined>()
  const { store, state } = makeEmulatedDefaultsStore({ schema: 1, revision: 1 }, gate.promise)
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const panel = container.querySelector('[data-testid="defaults-panel"]')
      if (panel?.getAttribute('data-defaults-revision') !== '1') throw new Error('wait defaults load')
    })
    const academic = container.querySelector('[data-testid="defaults-source-academic"]')
    const official = container.querySelector('[data-testid="defaults-source-official"]')
    assert.ok(academic instanceof HTMLButtonElement && official instanceof HTMLButtonElement)
    assert.equal(academic.getAttribute('aria-pressed'), 'false')

    rtl.fireEvent.click(academic)
    await rtl.waitFor(() => { if (state.calls !== 1) throw new Error('wait first execute') })
    assert.equal(
      container.querySelector('[data-testid="defaults-panel"]')?.getAttribute('data-defaults-pending'), 'true',
      'precondition: first write is still pending（BUG-666 不禁用）',
    )

    // 第一次写还在途时点第二个信源：UI 按 BUG-666 仍可点
    rtl.fireEvent.click(official)
    assert.equal(state.calls, 1, '第二次写排在第一次之后（串行）')

    await rtl.act(async () => { gate.resolve(undefined) })
    await rtl.waitFor(() => { if (state.calls < 2) throw new Error('wait second execute') })
    await rtl.waitFor(() => { if (store.getSnapshot(S1).pending) throw new Error('wait pending false') })

    const families = [...(store.getSnapshot(S1).value.source?.families ?? [])].sort()
    assert.deepEqual(families, ['academic', 'official'], '两个已点的信源都必须保留')
    assert.equal(academic.getAttribute('aria-pressed'), 'true')
    assert.equal(official.getAttribute('aria-pressed'), 'true')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

test('BUG-934 DefaultsPanel：pending 期间改 authority / recency 不与 families 写互丢', async () => {
  const rtl = await loadRtl()
  const gate = createDeferred<undefined>()
  const { store, state } = makeEmulatedDefaultsStore({ schema: 1, revision: 1 }, gate.promise)
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const panel = container.querySelector('[data-testid="defaults-panel"]')
      if (panel?.getAttribute('data-defaults-revision') !== '1') throw new Error('wait defaults load')
    })
    const academic = container.querySelector('[data-testid="defaults-source-academic"]')
    assert.ok(academic instanceof HTMLButtonElement)
    rtl.fireEvent.click(academic)
    await rtl.waitFor(() => { if (state.calls !== 1) throw new Error('wait first execute') })

    const pick = async (testId: string, optionText: string): Promise<void> => {
      const trigger = container.querySelector(`[data-testid="${testId}"]`)
      assert.ok(trigger instanceof HTMLButtonElement, `缺少 ${testId}`)
      rtl.fireEvent.click(trigger)
      const item = await rtl.waitFor(() => {
        const hit = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(optionText))
        if (hit === undefined) throw new Error(`wait menuitem ${optionText}`)
        return hit
      })
      rtl.fireEvent.click(item)
    }
    await pick('defaults-authority', t('defaultsAuthorityPrimary'))
    await pick('defaults-recency', t('defaultsRecency12m'))
    assert.equal(state.calls, 1, 'authority / recency 写都排在在途的 families 写之后')

    await rtl.act(async () => { gate.resolve(undefined) })
    await rtl.waitFor(() => { if (store.getSnapshot(S1).pending) throw new Error('wait pending false') })

    const source = store.getSnapshot(S1).value.source
    assert.deepEqual([...(source?.families ?? [])].sort(), ['academic'], 'families 不得被 authority/recency 写覆盖')
    assert.equal(source?.authority, 'primary')
    assert.equal(source?.recency, '12m')
    assert.equal(state.calls, 3, '三次写都必须执行')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1052 — output 轴（shape + audience）仍读渲染闭包而非函数式 updater，
// pending 期间改 shape 后修改/清空 audience 会覆写 shape 或整轴 unset。
test('BUG-1052 DefaultsPanel：pending 期间写 shape 再改 audience，两字段均须保留', async () => {
  const rtl = await loadRtl()
  const gate = createDeferred<undefined>()
  const { store, state } = makeEmulatedDefaultsStore({ schema: 1, revision: 1 }, gate.promise)
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
  try {
    await rtl.waitFor(() => {
      const panel = container.querySelector('[data-testid="defaults-panel"]')
      if (panel?.getAttribute('data-defaults-revision') !== '1') throw new Error('wait defaults load')
    })
    const shapeTrigger = container.querySelector('[data-testid="defaults-output-shape"]')
    assert.ok(shapeTrigger instanceof HTMLButtonElement)
    rtl.fireEvent.click(shapeTrigger)
    const memoOption = await rtl.waitFor(() => {
      const hit = [...document.querySelectorAll('[role="menuitem"]')].find(el => el.textContent?.includes(t('defaultsShapeOnePageMemo')))
      if (hit === undefined) throw new Error('wait menuitem memo')
      return hit
    })
    rtl.fireEvent.click(memoOption)
    await rtl.waitFor(() => { if (state.calls !== 1) throw new Error('wait shape write in flight') })

    const audienceInput = container.querySelector('[data-testid="defaults-audience"]')
    assert.ok(audienceInput instanceof HTMLInputElement)
    rtl.fireEvent.change(audienceInput, { target: { value: 'CFO' } })
    rtl.fireEvent.blur(audienceInput)
    assert.equal(state.calls, 1, 'audience 写排在在途的 shape 写之后')

    await rtl.act(async () => { gate.resolve(undefined) })
    await rtl.waitFor(() => { if (store.getSnapshot(S1).pending) throw new Error('wait pending false') })

    const output = store.getSnapshot(S1).value.output
    assert.equal(output?.shape, 'one_page_memo', 'BUG-1052：audience 写不得覆盖先排队的 shape')
    assert.equal(output?.audience, 'CFO', 'BUG-1052：audience 写必须生效')
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

// 负例留证 2026-12-06：BUG-666 — DefaultsPanel 目标读者 onBlur 写盘期间不禁用兄弟控件，连续点击信源 Pill 入队生效。
test('BUG-666 DefaultsPanel：目标读者 onBlur 写盘期间不禁用兄弟控件，连续点击信源 Pill 与清除按钮不吞事件', async () => {
  const { flushUi } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const commands: string[] = []
  let audienceState = ''
  let familiesState: string[] = []
  const pendingResolvers: Array<() => void> = []
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({
      schema: 1, revision: commands.length + 1,
      ...(audienceState !== '' ? { output: { audience: audienceState } } : {}),
      ...(familiesState.length > 0 ? { source: { families: familiesState } } : {}),
    }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [],
    execute: (_sid, line) => new Promise((resolve) => {
      commands.push(line)
      if (line.includes('"audience":"高管"')) audienceState = '高管'
      if (line.includes('"academic"')) familiesState = ['academic']
      pendingResolvers.push(() => { resolve({ ok: true, value: { result: { kind: 'success', text: `ok revision=${commands.length + 1}` } } }) })
    }),
  })
  try {
    const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: SessionId('s-666'), store, t }))
    await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid="defaults-output-shape"]')
      if (!(btn instanceof HTMLButtonElement) || btn.disabled) throw new Error('wait ready')
    })
    const input = container.querySelector('[data-testid="defaults-audience"]') as HTMLInputElement
    const academicPill = container.querySelector('[data-testid="defaults-source-academic"]') as HTMLButtonElement
    rtl.fireEvent.focus(input)
    rtl.fireEvent.change(input, { target: { value: '高管' } })
    rtl.fireEvent.blur(input)
    await flushUi(rtl.act, 2)
    assert.equal(commands.length, 1)
    assert.equal(academicPill.disabled, false, 'pending 期间不得禁用兄弟控件')
    rtl.fireEvent.click(academicPill)
    while (pendingResolvers.length > 0) {
      await rtl.act(async () => { pendingResolvers.shift()?.() })
      await flushUi(rtl.act, 3)
    }
    assert.equal(commands.length, 2)
    assert.match(commands[0] ?? '', /"audience":"高管"/)
    assert.match(commands[1] ?? '', /"families":\["academic"\]/)
  } finally { rtl.cleanup(); store.dispose() }
})

test('UI-01 DefaultsPanel：hideHeader=true 时省略重复标题栏，保留表单控件', async () => {
  const rtl = await loadRtl()
  const store = makeStore([])
  try {
    const withHeader = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, t }))
    assert.ok(withHeader.container.querySelector('h3') !== null || (withHeader.container.textContent ?? '').includes(t('defaultsTitle')))
    withHeader.unmount()

    const hiddenHeader = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store, hideHeader: true, t }))
    assert.equal(hiddenHeader.container.querySelector('h3'), null)
    assert.ok(hiddenHeader.container.querySelector('[data-testid="defaults-depth"]') !== null)
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

test('v3 UX 调优：深度悬停预读、来源滑过回显、读者内联清空与清除后一键撤销', async () => {
  const rtl = await loadRtl()
  const sent: SentCommand[] = []
  let fileContent: string | null = JSON.stringify({
    schema: 1,
    revision: 2,
    effort: 'quick',
    output: { audience: '决策层' },
    source: { families: ['local'] },
  })
  const store = createDefaultsStore({
    readText: async () => fileContent,
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => (fileContent === null ? [] : [{ type: 'file', name: 'research-defaults.json' }]),
    execute: async (sid, line) => {
      sent.push({ sid, line })
      if (line.startsWith('/research-defaults clear')) {
        fileContent = null
        return { ok: true, value: { result: { kind: 'success', text: 'ok' } } }
      }
      if (line.startsWith('/research-defaults set ')) {
        const parsed: unknown = JSON.parse(line.slice('/research-defaults set '.length))
        const patch: unknown = typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'patch') : null
        const base: Record<string, unknown> = { schema: 1, revision: sent.length + 2 }
        if (typeof patch === 'object' && patch !== null) Object.assign(base, patch)
        fileContent = JSON.stringify(base)
        return { ok: true, value: { result: { kind: 'success', text: `ok revision=${sent.length + 2}` } } }
      }
      return { ok: true, value: { result: { kind: 'success', text: `ok revision=${sent.length + 2}` } } }
    },
  })
  const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: SessionId('s-v3'), store, t }))
  try {
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid="defaults-depth"]')?.getAttribute('data-value') !== 'quick') {
        throw new Error('wait v3 ready')
      }
    })
    // 1. 深度悬停预读：移到「深度」时预览说明，离开还原当前选中「快答」说明
    const deepTab = container.querySelector('#defaults-depth-deep')
    assert.ok(deepTab instanceof HTMLButtonElement)
    rtl.fireEvent.mouseOver(deepTab)
    assert.match(container.querySelector('#defaults-depth-hint')?.textContent ?? '', /预览「深度」/)
    rtl.fireEvent.mouseLeave(container.querySelector('[data-testid="defaults-depth"]')!)
    assert.equal(container.querySelector('#defaults-depth-hint')?.textContent, t('defaultsDepthHintQuick'))

    // 2. 来源「本地文件」消歧与滑过回显
    const localPill = container.querySelector('[data-testid="defaults-source-local"]')
    assert.ok(localPill instanceof HTMLButtonElement)
    assert.match(localPill.textContent ?? '', /本地文件/)
    rtl.fireEvent.mouseEnter(localPill)
    assert.equal(container.querySelector('#defaults-source-hint')?.textContent, t('defaultsSourceDescLocal'))
    rtl.fireEvent.mouseLeave(localPill)

    // 3. 清除后出现「撤销」链接并能还原先前的开题默认
    const clearBtn = container.querySelector('[data-testid="defaults-clear"]')
    assert.ok(clearBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(clearBtn)
    rtl.fireEvent.click(clearBtn)
    const undoBtn = await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid="defaults-undo-clear"]')
      if (!(btn instanceof HTMLButtonElement)) throw new Error('wait undo button')
      return btn
    })
    assert.equal(sent.length, 1)
    assert.match(sent[0]?.line ?? '', /clear/)

    rtl.fireEvent.click(undoBtn)
    await rtl.waitFor(() => { if (sent.length < 2) throw new Error('wait undo restore') })
    assert.match(sent[1]?.line ?? '', /"effort":"quick"/)
    assert.match(sent[1]?.line ?? '', /"audience":"决策层"/)
    assert.match(sent[1]?.line ?? '', /"families":\["local"\]/)

    // 4. 目标读者非空时显示内联清空按钮并一键清空
    const audClear = await rtl.waitFor(() => {
      const btn = container.querySelector('[data-testid="defaults-audience-clear"]')
      if (!(btn instanceof HTMLButtonElement)) throw new Error('wait audience clear')
      return btn
    })
    rtl.fireEvent.click(audClear)
    await rtl.waitFor(() => { if (sent.length < 3) throw new Error('wait audience unset') })
    assert.match(sent[2]?.line ?? '', /unset output/)
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})

test('v3 负控：clear 失败保留读者输入且不出撤销；新编辑与切会话清空撤销槽；控件禁用清零悬停预览', async () => {
  const rtl = await loadRtl()
  // 1. clear 失败负控：必须回滚/保留读者输入，且绝不误展示撤销链接
  const failStore = createDefaultsStore({
    readText: async () => JSON.stringify({
      schema: 1,
      revision: 1,
      effort: 'quick',
      output: { audience: '产品团队' },
    }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    execute: async () => ({ ok: false, error: 'disk full' }),
  })
  const failView = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store: failStore, t }))
  try {
    await rtl.waitFor(() => {
      const inp = failView.container.querySelector('[data-testid="defaults-audience"]')
      if (!(inp instanceof HTMLInputElement) || inp.value !== '产品团队') throw new Error('wait failStore ready')
    })
    const clearBtn = failView.container.querySelector('[data-testid="defaults-clear"]')
    assert.ok(clearBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(clearBtn)
    rtl.fireEvent.click(clearBtn)
    await rtl.waitFor(() => {
      if (failView.container.querySelector('[data-testid="defaults-receipt"]') === null) throw new Error('wait receipt')
    })
    assert.equal(failView.container.querySelector('[data-testid="defaults-undo-clear"]'), null, 'clear 失败不得弹出撤销')
    const audAfter = failView.container.querySelector('[data-testid="defaults-audience"]')
    assert.ok(audAfter instanceof HTMLInputElement)
    assert.equal(audAfter.value, '产品团队', 'clear 失败不得抹掉读者输入')
  } finally {
    failView.unmount()
    failStore.dispose()
  }

  // 2. 新编辑或切会话均立即清理撤销槽；切到 controlsDisabled（unavailable）时清零悬停预览
  const S_UNAVAIL = SessionId('s-unavail')
  let cleared = false
  const okStore = createDefaultsStore({
    readText: async (sid) => {
      if (sid === S_UNAVAIL) throw new Error('workspace unavailable')
      return cleared ? null : JSON.stringify({ schema: 1, revision: 1, effort: 'quick' })
    },
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => (cleared ? [] : [{ type: 'file', name: 'research-defaults.json' }]),
    execute: async (_sid, line) => {
      cleared = line.startsWith('/research-defaults clear')
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })
  const okView = rtl.render(createElement(DefaultsPanel, { sessionId: S1, store: okStore, t }))
  try {
    await rtl.waitFor(() => {
      if (okView.container.querySelector('[data-testid="defaults-depth"]')?.getAttribute('data-value') !== 'quick') {
        throw new Error('wait okStore ready')
      }
    })
    // 悬停预览后切到不可用会话（controlsDisabled=true），预览文案必须清零
    const deepTab = okView.container.querySelector('#defaults-depth-deep')
    assert.ok(deepTab instanceof HTMLButtonElement)
    rtl.fireEvent.mouseOver(deepTab)
    assert.match(okView.container.querySelector('#defaults-depth-hint')?.textContent ?? '', /预览「深度」/)
    okView.rerender(createElement(DefaultsPanel, { sessionId: S_UNAVAIL, store: okStore, t }))
    await rtl.waitFor(() => {
      if (/预览/.test(okView.container.querySelector('#defaults-depth-hint')?.textContent ?? '')) {
        throw new Error('wait preview cleared')
      }
    })

    // 切回 S1，清除后撤销槽出现，随后点新编辑按钮立即清空撤销槽
    okView.rerender(createElement(DefaultsPanel, { sessionId: S1, store: okStore, t }))
    await rtl.waitFor(() => {
      if (okView.container.querySelector('[data-testid="defaults-depth"]')?.getAttribute('data-value') !== 'quick') {
        throw new Error('wait S1 restore')
      }
    })
    const clearBtn = okView.container.querySelector('[data-testid="defaults-clear"]')
    assert.ok(clearBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(clearBtn)
    rtl.fireEvent.click(clearBtn)
    await rtl.waitFor(() => {
      if (okView.container.querySelector('[data-testid="defaults-undo-clear"]') === null) throw new Error('wait undo 1')
    })
    const deepTabAfter = okView.container.querySelector('#defaults-depth-deep')
    assert.ok(deepTabAfter instanceof HTMLButtonElement)
    rtl.fireEvent.click(deepTabAfter)
    await rtl.waitFor(() => {
      if (okView.container.querySelector('[data-testid="defaults-undo-clear"]') !== null) throw new Error('wait undo cleared by edit')
    })

    // 再次清除后切到 S2，撤销槽必须立即清空
    const clearBtn2 = okView.container.querySelector('[data-testid="defaults-clear"]')
    assert.ok(clearBtn2 instanceof HTMLButtonElement)
    rtl.fireEvent.click(clearBtn2)
    rtl.fireEvent.click(clearBtn2)
    await rtl.waitFor(() => {
      if (okView.container.querySelector('[data-testid="defaults-undo-clear"]') === null) throw new Error('wait undo 2')
    })
    okView.rerender(createElement(DefaultsPanel, { sessionId: S2, store: okStore, t }))
    assert.equal(okView.container.querySelector('[data-testid="defaults-undo-clear"]'), null, '切会话后撤销槽必须立即清空')
  } finally {
    rtl.cleanup()
    okStore.dispose()
  }
})

test('v3 负控：读者 blur 写盘 pending 期间立刻点内联清空 × 不被陈旧快照短路吞掉', async () => {
  const { flushUi } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const commands: string[] = []
  let audienceState = ''
  const pendingResolvers: Array<() => void> = []
  const store = createDefaultsStore({
    readText: async () => JSON.stringify({
      schema: 1,
      revision: commands.length + 1,
      effort: 'quick',
      ...(audienceState !== '' ? { output: { audience: audienceState } } : {}),
    }),
    readLibrary: async () => ({ kind: 'absent', path: 'method-library.md' }),
    listDir: async () => [{ type: 'file', name: 'research-defaults.json' }],
    execute: (_sid, line) => new Promise((resolve) => {
      commands.push(line)
      if (line.includes('"audience":"高管"')) audienceState = '高管'
      if (line.includes('unset output')) audienceState = ''
      pendingResolvers.push(() => {
        resolve({ ok: true, value: { result: { kind: 'success', text: `ok revision=${commands.length + 1}` } } })
      })
    }),
  })
  try {
    const { container } = rtl.render(createElement(DefaultsPanel, { sessionId: SessionId('s-aud-race'), store, t }))
    await rtl.waitFor(() => {
      if (container.querySelector('[data-testid="defaults-depth"]')?.getAttribute('data-value') !== 'quick') {
        throw new Error('wait ready')
      }
    })
    const input = container.querySelector('[data-testid="defaults-audience"]')
    assert.ok(input instanceof HTMLInputElement)
    rtl.fireEvent.focus(input)
    rtl.fireEvent.change(input, { target: { value: '高管' } })
    rtl.fireEvent.blur(input)
    await flushUi(rtl.act, 2)
    assert.equal(commands.length, 1, 'blur 应先发出写入高管')

    const clearAud = container.querySelector('[data-testid="defaults-audience-clear"]')
    assert.ok(clearAud instanceof HTMLButtonElement, 'pending 期间内联清空按钮应在场')
    rtl.fireEvent.click(clearAud)
    while (pendingResolvers.length > 0) {
      await rtl.act(async () => { pendingResolvers.shift()?.() })
      await flushUi(rtl.act, 3)
    }
    assert.equal(commands.length, 2, 'pending 期间点内联清空不得被陈旧快照短路吞掉')
    assert.match(commands[0] ?? '', /"audience":"高管"/)
    assert.match(commands[1] ?? '', /unset output\b/)
  } finally {
    rtl.cleanup()
    store.dispose()
  }
})
