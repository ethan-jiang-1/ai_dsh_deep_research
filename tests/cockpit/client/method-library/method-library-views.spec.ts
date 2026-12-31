// method-library-views.spec.ts — 方法库展示组件的直测（react-dom/server 静态渲染，keyless）。
//
// 为什么能 keyless：`views.tsx` 只依赖 primitives + 纯折算；静态渲染不需要浏览器/DOM。
// JSX 运行时由 `pnpm test` 的 TSX_TSCONFIG_PATH（pack client tsconfig，jsx=react-jsx）钉住。
// 覆盖边界：文案/字段/按钮接线；交互与状态机归 client-load 真机档。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { BuiltinView, EditorView, MethodSummaryView, ReadMineView } from '../../../../packages/deep-research-pack/src/client/method-library/index.ts'
import { SECTION_LABELS, type LibraryEntry } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import type { DraftField } from '../../../../packages/deep-research-pack/src/lib/method-library/method-draft.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { BUILTIN_PREFERENCES } from '../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts'

const S1 = SessionId('s1')
const zhTable: Readonly<Record<string, string>> = zh
const enTable: Readonly<Record<string, string>> = en

/** 中文 locale 的 t 桩（组件文案迁到字典后，断言仍按产品中文口径）。 */
const tZh = (key: string, params: Record<string, unknown> = {}): string =>
  String(zhTable[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

const tEn = (key: string, params: Record<string, unknown> = {}): string =>
  String(enTable[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))

const entry: LibraryEntry = {
  name: '事实核查', provenance: '我的库', isDefault: false, legacyText: null,
  sections: { source: '官方优先', verify: '两源交叉', report: '六段结论先行', limit: '中文' },
}

test('ReadMineView：条目名/四字段标签与值/操作按钮接线', () => {
  const html = renderToStaticMarkup(createElement(ReadMineView, {
    entry, pendingDelete: null, sending: false,
    t: tZh, onEdit() {}, onPendingDelete() {}, onRemove() {}, onSetDefault() {}, onClearDefault() {},
  }))
  assert.match(html, /事实核查/)
  assert.match(html, /我的库/)
  for (const { label } of SECTION_LABELS) assert.ok(html.includes(label), `缺字段标签 ${label}`)
  assert.ok(html.includes('官方优先'))
  assert.ok(html.includes(zh.continueInterview), '编辑按钮文案应走 t()')
  assert.ok(html.includes(zh.setDefault))
  assert.ok(html.includes('删除…'), '删除入口文案在场')
})

test('EditorView：编辑态名称只读，改名走新建', () => {
  const html = renderToStaticMarkup(createElement(EditorView, {
    mode: 'edit',
    sending: false,
    t: tZh,
    draft: {
      name: '事实核查',
      currentName: '事实核查',
      provenance: null,
      legacyText: null,
      sections: { source: '官方优先', verify: '两源交叉', report: '六段结论先行', limit: '中文' },
    },
    onNameChange() {},
    onSectionChange() {},
    onSave() {},
    onCancel() {},
  }))
  const nameInput = (html.match(/<input[^>]*>/g) ?? [])[0] ?? ''
  assert.match(nameInput, /\sreadonly(?:="")?/i, '编辑态名称 input 必须只读，避免“改名变另存”')
  assert.match(html, /编辑态名称固定/)
})

test('BuiltinView：只读内置条目的名字/摘要/使用按钮（canonical 真值 + 显示投影）', () => {
  // BUG-069 后内置详情按 canonical 名称取显示投影：这里直接用真实内置条目（zh 投影 = canonical）。
  const landscape = BUILTIN_PREFERENCES[1]
  assert.ok(landscape !== undefined)
  assert.equal(landscape.name, '领域地图')
  const html = renderToStaticMarkup(createElement(BuiltinView, {
    entry: { name: landscape.name, summary: landscape.summary, sections: landscape.sections },
    useLabel: '用于本次研究', t: tZh, onUse() {},
  }))
  assert.ok(html.includes(landscape.name), '内置显示名在场')
  assert.ok(html.includes(landscape.summary), '内置摘要在场')
  assert.ok(landscape.sections.source !== null)
  assert.ok(html.includes(landscape.sections.source), '内置四字段值在场')
  assert.match(html, /用于本次研究/)
})

// 负例留证 2026-11-27：BUG-456——MethodSummaryView 禁用保存时渲染空后缀「还需补齐：」，
// EditorView 未校验 methodNameIssue 放行前导 #，且缺少新建重名警告。
test('BUG-456 MethodSummaryView / EditorView：命名错误显示具体原因（不留空还需补齐：），并支持新建重名提示', () => {
  const baseSections = { source: '官方优先', verify: '两源交叉', report: '六段结论先行', limit: '中文' }
  const summaryHtml = renderToStaticMarkup(createElement(MethodSummaryView, {
    draft: { name: '测试 (v1)', provenance: null, legacyText: null, sections: baseSections },
    mode: 'new',
    existingNames: ['事实核查'],
    stage: 'form-check',
    manualFields: new Set<DraftField>(),
    coachFields: new Set<DraftField>(),
    sourceFields: new Set<DraftField>(),
    onStageChange() {},
    onFocusField() {},
    onRestartSource() {},
    canSave: false,
    sending: false,
    onSave() {},
    t: tZh,
  }))
  assert.doesNotMatch(summaryHtml, /还需补齐：<\/div>/, '名称错误且四项已填时不得渲染空后缀 还需补齐：')
  assert.match(summaryHtml, /括号|（）|\(\)/, '摘要条必须提示名称含括号的原因')

  const dupHtml = renderToStaticMarkup(createElement(MethodSummaryView, {
    draft: { name: '事实核查', provenance: null, legacyText: null, sections: baseSections },
    mode: 'new',
    existingNames: ['事实核查'],
    stage: 'form-check',
    manualFields: new Set<DraftField>(),
    coachFields: new Set<DraftField>(),
    sourceFields: new Set<DraftField>(),
    onStageChange() {},
    onFocusField() {},
    onRestartSource() {},
    canSave: true,
    sending: false,
    onSave() {},
    t: tZh,
  }))
  assert.match(dupHtml, /已存在同名方法|覆盖/, '新建模式下输入已存在方法名应提示覆盖风险')

  const editorHtml = renderToStaticMarkup(createElement(EditorView, {
    mode: 'new',
    existingNames: ['事实核查'],
    sending: false,
    t: tZh,
    draft: { name: '# 非法标题', provenance: null, legacyText: null, sections: baseSections },
    onNameChange() {},
    onSectionChange() {},
    onSave() {},
    onCancel() {},
  }))
  assert.match(editorHtml, /<button[^>]*disabled[^>]*>保存/, '名称含前导 # 时保存按钮必须禁用')
  assert.match(editorHtml, /#/, 'EditorView 必须显示前导 # 命名错误说明')
})

// 负例留证 2026-11-28：BUG-481——MethodSummaryView 缺少取消按钮与 Escape 监听，且 edit 态仍渲染「重新选择来源」。
// 红配方：去掉 MethodSummaryView 的 onCancel 按钮/Escape 监听或恢复 edit 态渲染 restartSource。
test('BUG-481 MethodSummaryView：访谈态提供取消按钮与 Escape 退出（输入焦点忽略），edit 态隐藏重新选择来源', async () => {
  const baseSections = { source: '官方优先', verify: '两源交叉', report: '六段结论先行', limit: '中文' }
  const editHtml = renderToStaticMarkup(createElement(MethodSummaryView, {
    draft: { name: '事实核查', currentName: '事实核查', provenance: null, legacyText: null, sections: baseSections },
    mode: 'edit',
    stage: 'interview',
    manualFields: new Set<DraftField>(),
    coachFields: new Set<DraftField>(),
    sourceFields: new Set<DraftField>(),
    onStageChange() {},
    onFocusField() {},
    onRestartSource() {},
    onCancel() {},
    canSave: true,
    sending: false,
    onSave() {},
    t: tZh,
  }))
  assert.ok(editHtml.includes(zh.cancel), 'MethodSummaryView 必须提供取消按钮')
  assert.ok(!editHtml.includes(zh.restartSource), 'edit 态下不得显示「重新选择来源」')

  const newHtml = renderToStaticMarkup(createElement(MethodSummaryView, {
    draft: { name: '新方法', provenance: null, legacyText: null, sections: baseSections },
    mode: 'new',
    stage: 'interview',
    manualFields: new Set<DraftField>(),
    coachFields: new Set<DraftField>(),
    sourceFields: new Set<DraftField>(),
    onStageChange() {},
    onFocusField() {},
    onRestartSource() {},
    onCancel() {},
    canSave: true,
    sending: false,
    onSave() {},
    t: tZh,
  }))
  assert.ok(newHtml.includes(zh.restartSource), 'new 态保留「重新选择来源」')
  assert.ok(newHtml.includes(zh.cancel), 'new 态同样提供取消按钮')

  const { loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  let cancels = 0
  const { container } = rtl.render(createElement('div', null,
    createElement('input', { 'data-testid': 'other-input' }),
    createElement(MethodSummaryView, {
      draft: { name: '事实核查', currentName: '事实核查', provenance: null, legacyText: null, sections: baseSections },
      mode: 'edit',
      stage: 'interview',
      manualFields: new Set<DraftField>(),
      coachFields: new Set<DraftField>(),
      sourceFields: new Set<DraftField>(),
      onStageChange() {},
      onFocusField() {},
      onRestartSource() {},
      onCancel: () => { cancels += 1 },
      canSave: true,
      sending: false,
      onSave() {},
      t: tZh,
    }),
  ))
  try {
    const input = container.querySelector('input')
    assert.ok(input !== null)
    rtl.fireEvent.keyDown(input, { key: 'Escape' })
    assert.equal(cancels, 0, '焦点在 input 内时 Escape 不得误触发取消')
    rtl.fireEvent.keyDown(window, { key: 'Escape' })
    assert.equal(cancels, 1, '非输入焦点下按 Escape 应触发 onCancel')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-556——MethodLibraryView 我的库以 entry.name 作 key 与 selected 比较键导致同名冲突、双高亮与无法点选第二条；
// 红配方：改回 key={entry.name} 或 selected={selectedName === entry.name} → BUG-556 用例红。
test('BUG-556 MethodLibraryView：我的库存在重复条目名时不报 key 冲突，仅单一高亮且点击第二条切到第二条详情', async () => {
  const { MethodLibraryView } = await import('../../../../packages/deep-research-pack/src/client/method-library/index.ts')
  const { flushUi, loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const dupLib = [
    '## 重复法（2026-11-23，用户）',
    '- 找来源: 第一条来源口径',
    '- 怎么核实: v1',
    '- 报告怎么写: r1',
    '- 不承诺: l1',
    '',
    '## 重复法（2026-11-23，用户）',
    '- 找来源: 第二条来源口径',
    '- 怎么核实: v2',
    '- 报告怎么写: r2',
    '- 不承诺: l2',
  ].join('\n')

  const errors: string[] = []
  const origError = console.error
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(' ')) }
  try {
    const view = rtl.render(createElement(MethodLibraryView, {
      sessionId: S1,
      t: tZh,
      readLibrary: async () => ({ kind: 'ok' as const, text: dupLib }),
      ensureCoach: async () => ({ id: SessionId('c1'), reference: { release() {} } }),
      sendCoach: async () => ({ ok: true }),
      watchCoach: async () => {},
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act)
    await flushUi(rtl.act)

    assert.equal(errors.some(m => /same key|unique "key"/i.test(m)), false, `BUG-556：重复方法名不得触发 React key 警告: ${errors.join(' | ')}`)
    const rows = [...view.container.querySelectorAll('#method-library-library-pane button')].filter(b => b.textContent?.includes('重复法'))
    assert.equal(rows.length, 2, '左栏应渲染两条重复方法行')
    assert.equal(rows.filter(b => b.getAttribute('aria-current') === 'true').length, 1, 'BUG-556：不能同时高亮两行')

    const [row0, row1] = rows
    assert.ok(row0 !== undefined && row1 !== undefined)
    rtl.fireEvent.click(row1)
    await flushUi(rtl.act)
    assert.equal(row0.getAttribute('aria-current'), null, 'BUG-556：点选第二条后第一条不应高亮')
    assert.equal(row1.getAttribute('aria-current'), 'true', 'BUG-556：第二条必须成为唯一选中行')
    assert.ok(view.container.querySelector('#method-library-workbench-pane')?.textContent?.includes('第二条来源口径'), 'BUG-556：右侧工作台必须显示第二条详情而非第一条')
  } finally {
    console.error = origError
    rtl.cleanup()
  }
})

// 负例留证 2026-12-04：BUG-557——selectMine 被 confirmDiscard()=false 拦截后仍无条件 setSelectedKey，
// 导致左栏高亮跳到条目 B、取消编辑后回落错条目。
// 红配方：把 MethodLibraryView 里 `if (selectMine(entry)) setSelectedKey(...)` 改回无条件调用。
test('BUG-557 MethodLibraryView：有未保存草稿时 confirmDiscard()=false 不得切走左栏 selectedKey', async () => {
  const { MethodLibraryView } = await import('../../../../packages/deep-research-pack/src/client/method-library/index.ts')
  const { flushUi, loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const twoEntries = [
    '## 条目甲（2026-12-01，用户）',
    '- 找来源: 甲来源',
    '- 怎么核实: v1',
    '- 报告怎么写: r1',
    '- 不承诺: l1',
    '',
    '## 条目乙（2026-12-01，用户）',
    '- 找来源: 乙来源',
    '- 怎么核实: v2',
    '- 报告怎么写: r2',
    '- 不承诺: l2',
  ].join('\n')

  const origConfirm = window.confirm
  let confirmCalls = 0
  window.confirm = () => { confirmCalls += 1; return false }
  try {
    const view = rtl.render(createElement(MethodLibraryView, {
      sessionId: S1,
      t: tZh,
      readLibrary: async () => ({ kind: 'ok' as const, text: twoEntries }),
      ensureCoach: async () => ({ id: SessionId('c1'), reference: { release() {} } }),
      sendCoach: async () => ({ ok: true }),
      watchCoach: async () => {},
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act)
    await flushUi(rtl.act)

    const editBtn = [...view.container.querySelectorAll('button')].find(b => b.textContent === zh.continueInterview)
    assert.ok(editBtn, '应有编辑入口按钮')
    rtl.fireEvent.click(editBtn)
    await flushUi(rtl.act)

    const formBtn = [...view.container.querySelectorAll('button')].find(b => b.textContent === zh.formCheck)
    assert.ok(formBtn, '应有检查表单按钮')
    rtl.fireEvent.click(formBtn)
    await flushUi(rtl.act)
    const textarea = view.container.querySelector('textarea')
    assert.ok(textarea, '表单区应有 textarea 以制造脏草稿')
    rtl.fireEvent.change(textarea, { target: { value: '甲来源（已修改未保存）' } })
    await flushUi(rtl.act)

    const rowB = [...view.container.querySelectorAll('#method-library-library-pane button')].find(b => b.textContent?.includes('条目乙'))
    assert.ok(rowB, '左栏应有条目乙')
    rtl.fireEvent.click(rowB)
    await flushUi(rtl.act)

    assert.equal(confirmCalls, 1, '有脏草稿切行时必须触发 confirmDiscard')
    const rowAAfter = [...view.container.querySelectorAll('#method-library-library-pane button')].find(b => b.textContent?.includes('条目甲'))
    const rowBAfter = [...view.container.querySelectorAll('#method-library-library-pane button')].find(b => b.textContent?.includes('条目乙'))
    assert.ok(rowAAfter !== undefined && rowBAfter !== undefined)
    assert.equal(rowAAfter.getAttribute('aria-current'), 'true', 'BUG-557：取消放弃后左栏高亮必须留在条目甲')
    assert.equal(rowBAfter.getAttribute('aria-current'), null, 'BUG-557：取消放弃后条目乙不得被误标为选中')
  } finally {
    window.confirm = origConfirm
    rtl.cleanup()
  }
})

test('V7 MethodLibraryView：传入 onOpenLensesReference 时在顶栏渲染「查看 8 种分析视角参考」并可触发，缺省则不渲染', async () => {
  const { MethodLibraryView } = await import('../../../../packages/deep-research-pack/src/client/method-library/index.ts')
  const { flushUi, loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  let opened = 0
  try {
    const withoutBtn = rtl.render(createElement(MethodLibraryView, {
      sessionId: S1,
      t: tZh,
      readLibrary: async () => ({ kind: 'absent' as const }),
      ensureCoach: async () => ({ id: SessionId('c1'), reference: { release() {} } }),
      sendCoach: async () => ({ ok: true }),
      watchCoach: async () => {},
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
    }))
    await flushUi(rtl.act)
    assert.equal(withoutBtn.container.querySelector('[data-testid="methods-open-lenses-ref"]'), null)
    withoutBtn.unmount()

    const withBtn = rtl.render(createElement(MethodLibraryView, {
      sessionId: S1,
      t: tZh,
      readLibrary: async () => ({ kind: 'absent' as const }),
      ensureCoach: async () => ({ id: SessionId('c1'), reference: { release() {} } }),
      sendCoach: async () => ({ ok: true }),
      watchCoach: async () => {},
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
      onOpenLensesReference: () => { opened += 1 },
    }))
    await flushUi(rtl.act)
    const btn = withBtn.container.querySelector('[data-testid="methods-open-lenses-ref"]')
    assert.ok(btn !== null)
    assert.equal(btn.textContent, zh.methodsOpenLensesRef)
    rtl.fireEvent.click(btn)
    assert.equal(opened, 1)
  } finally {
    rtl.cleanup()
  }
})

test('UI-05 / UI-24 ReadMineView 剥离行内 Markdown，EditorView 已填字段不标待定', () => {
  const mdEntry: LibraryEntry = {
    name: '核查方法',
    provenance: '我的库',
    isDefault: false,
    legacyText: null,
    sections: { source: '**官方**一手与 `年报`', verify: '交叉核验', report: '结论先行', limit: '中文' },
  }
  const readHtml = renderToStaticMarkup(createElement(ReadMineView, {
    entry: mdEntry,
    pendingDelete: null,
    sending: false,
    t: tZh,
    onEdit() {},
    onPendingDelete() {},
    onRemove() {},
    onSetDefault() {},
    onClearDefault() {},
  }))
  assert.doesNotMatch(readHtml, /\*\*官方\*\*/)
  assert.match(readHtml, /官方一手与 年报/)

  const editHtml = renderToStaticMarkup(createElement(EditorView, {
    mode: 'edit',
    sending: false,
    t: tZh,
    sourceFields: new Set<DraftField>(),
    draft: {
      name: '核查方法',
      currentName: '核查方法',
      provenance: null,
      legacyText: null,
      sections: { source: '已填来源', verify: '已填核验', report: '', limit: '' },
    },
    onNameChange() {},
    onSectionChange() {},
    onSave() {},
    onCancel() {},
  }))
  assert.match(editHtml, /已填/)
  assert.doesNotMatch(editHtml, /已填来源[\s\S]{0,80}待定/)
})

test('v3 UX 调优：编辑直达表单、旧条目「补填摘要 →」聚焦 summary、「用此方法起题」传 canonical 名称、左栏 ↑/↓ 键盘漫游', async () => {
  const { MethodLibraryView } = await import('../../../../packages/deep-research-pack/src/client/method-library/index.ts')
  const { flushUi, loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const twoEntries = [
    '# 方法库',
    '',
    '## 格局调研',
    '- 找来源: 官方域优先；先广度再收口。',
    '- 怎么核实: 多源交叉核验',
    '- 报告怎么写: 分档地图',
    '- 不承诺: 不做绝对排名',
    '',
    '## 第二条目',
    '- 一句话: 完整摘要条目',
    '- 何时用: 多维对比',
    '- 找来源: 官方文档',
    '- 怎么核实: 交叉核验',
    '- 报告怎么写: 表格',
    '- 不承诺: 不预测',
  ].join('\n')
  const startedWith: string[] = []
  try {
    const view = rtl.render(createElement(MethodLibraryView, {
      sessionId: S1,
      t: tZh,
      readLibrary: async () => ({ kind: 'ok' as const, text: twoEntries }),
      ensureCoach: async () => ({ id: SessionId('c-v3'), reference: { release() {} } }),
      sendCoach: async () => ({ ok: true }),
      watchCoach: async () => {},
      listDir: async () => [],
      readPreview: async () => ({ kind: 'absent' as const }),
      onStartWithMethod: (name) => { startedWith.push(name) },
    }))
    await flushUi(rtl.act, 2)

    // 1. 缺摘要旧条目在左栏标「缺摘要」，右栏展示「补填摘要 →」，四字段分号折为要点列表
    assert.ok(view.container.textContent?.includes(zh.methodsMissingSummaryTag))
    assert.equal(view.container.querySelectorAll('ul li').length, 2, '顶层分号应折为 2 条列表项')

    // 2. 点击「用此方法起题」透传 canonical 方法名
    const startBtn = view.container.querySelector('[data-testid="method-start-research"]')
    assert.ok(startBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(startBtn)
    assert.deepEqual(startedWith, ['格局调研'])

    // 3. 左栏键盘 ↓ 漫游切到「第二条目」
    const listRegion = view.container.querySelector('[role="region"]')
    assert.ok(listRegion !== null)
    rtl.fireEvent.keyDown(listRegion, { key: 'ArrowDown' })
    await flushUi(rtl.act)
    assert.equal(
      view.container.querySelector('[data-method-library-row][aria-current="true"]')?.textContent?.includes('第二条目'),
      true,
      '按 ↓ 应切到下一条方法',
    )

    // 4. 切回「格局调研」并点「补填摘要 →」：直入表单检查态且 summary 字段高亮激活
    rtl.fireEvent.keyDown(listRegion, { key: 'ArrowUp' })
    await flushUi(rtl.act)
    const fillBtn = view.container.querySelector('[data-testid="method-fill-summary"]')
    assert.ok(fillBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(fillBtn)
    await flushUi(rtl.act)
    const summaryInput = view.container.querySelector('[data-field="summary"] input')
    assert.ok(summaryInput instanceof HTMLInputElement, '补填摘要应直入表单且可见一句话输入框')
    assert.equal(document.activeElement, summaryInput, '补填摘要应自动聚焦到一句话输入框')
  } finally {
    rtl.cleanup()
  }
})

test('v3 负控与边界：编辑直达表单且访谈可切、编辑态 ↓ 不退编辑、英文 BuiltinView 起题传 canonical、半缺摘要聚焦缺失栏、新建首帧预选取消零 confirm', async () => {
  const { MethodLibraryView } = await import('../../../../packages/deep-research-pack/src/client/method-library/index.ts')
  const { flushUi, loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()

  // 1. 英文 locale 下 BuiltinView 点击「用此方法起题」必须透传 canonical 中文方法名
  const builtinStarted: string[] = []
  const firstBuiltin = BUILTIN_PREFERENCES[0]
  assert.ok(firstBuiltin !== undefined)
  const builtinView = rtl.render(createElement(BuiltinView, {
    entry: firstBuiltin,
    t: tEn,
    onUse() {},
    onStartWithMethod: (name) => { builtinStarted.push(name) },
  }))
  try {
    const startBtn = builtinView.container.querySelector('[data-testid="method-start-research"]')
    assert.ok(startBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(startBtn)
    assert.deepEqual(builtinStarted, [firstBuiltin.name], '英文界面用内置方法起题仍须透传 canonical 中文名')
  } finally {
    builtinView.unmount()
  }

  // 2. 半缺摘要条目（有一句话、缺何时用）展示补填摘要入口并直达聚焦 whenToUse；常规编辑直达表单检查态且可切访谈；编辑态按 ↓ 不切走
  const partialMetaLib = [
    '# 方法库',
    '',
    '## 半缺摘要法',
    '- 一句话: 已有简介',
    '- 找来源: 官方文档',
    '- 怎么核实: 交叉核验',
    '- 报告怎么写: 分段结论',
    '- 不承诺: 不预测',
    '',
    '## 完整条目',
    '- 一句话: 简介',
    '- 何时用: 对比分析',
    '- 找来源: 官方文档',
    '- 怎么核实: 交叉核验',
    '- 报告怎么写: 表格',
    '- 不承诺: 不预测',
  ].join('\n')
  const view = rtl.render(createElement(MethodLibraryView, {
    sessionId: S1,
    t: tZh,
    readLibrary: async () => ({ kind: 'ok' as const, text: partialMetaLib }),
    ensureCoach: async () => ({ id: SessionId('c-v3-edge'), reference: { release() {} } }),
    sendCoach: async () => ({ ok: true }),
    watchCoach: async () => {},
    listDir: async () => [],
    readPreview: async () => ({ kind: 'absent' as const }),
  }))
  let confirmCalls = 0
  const origConfirm = globalThis.window.confirm
  globalThis.window.confirm = () => { confirmCalls += 1; return true }
  try {
    await flushUi(rtl.act, 2)
    // 半缺摘要应出补填按钮并聚焦缺失的 whenToUse
    const fillBtn = view.container.querySelector('[data-testid="method-fill-summary"]')
    assert.ok(fillBtn instanceof HTMLButtonElement, '缺何时用时应展示补填摘要入口')
    rtl.fireEvent.click(fillBtn)
    await flushUi(rtl.act)
    const whenInput = view.container.querySelector('[data-field="whenToUse"] input, [data-field="whenToUse"] textarea')
    assert.ok(whenInput instanceof HTMLElement, '补填摘要应直入表单检查态且 whenToUse 可见')
    assert.equal(document.activeElement, whenInput, '半缺摘要应聚焦到实际缺失的 whenToUse 输入框')

    // 编辑态在左栏列表按 ↓ 绝不能退出编辑态
    const listRegion = view.container.querySelector('[role="region"]')
    assert.ok(listRegion !== null)
    rtl.fireEvent.keyDown(listRegion, { key: 'ArrowDown' })
    await flushUi(rtl.act)
    assert.ok(view.container.querySelector('[data-field="whenToUse"]') !== null, '编辑态按 ↓ 不得离开编辑表单')

    // 切到「访谈」标签应可进入教练面板
    const interviewBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent === zh.interview)
    assert.ok(interviewBtn instanceof HTMLButtonElement, '编辑直达表单后访谈页签仍应可切换')
    rtl.fireEvent.click(interviewBtn)
    await flushUi(rtl.act)
    assert.equal(view.container.querySelector('[data-field="whenToUse"]'), null, '切到访谈后应隐藏表单检查面板')

    // 取消编辑回到阅读态，再点「编辑方法」应默认直入表单检查态
    const cancelBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent === zh.cancel)
    assert.ok(cancelBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(cancelBtn)
    await flushUi(rtl.act)
    const editBtn = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent === zh.continueInterview)
    assert.ok(editBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(editBtn)
    await flushUi(rtl.act)
    assert.ok(view.container.querySelector('[data-field="source"]') !== null, '点「编辑方法」应默认直入表单检查态')

    // 取消编辑，点「新建」进入 SourceSelectionView：应自动预选首条内置模板且取消时零 confirm
    const cancelBtn2 = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent === zh.cancel)
    assert.ok(cancelBtn2 instanceof HTMLButtonElement)
    rtl.fireEvent.click(cancelBtn2)
    await flushUi(rtl.act)
    const newBtn = view.container.querySelector('[data-method-new]')
    assert.ok(newBtn instanceof HTMLButtonElement)
    rtl.fireEvent.click(newBtn)
    await flushUi(rtl.act)
    const firstSource = firstBuiltin.sections.source
    assert.ok(firstSource !== null)
    assert.ok((view.container.textContent ?? '').includes(firstSource), '新建来源选择首帧应展示首条内置参考预览')
    const cancelNew = Array.from(view.container.querySelectorAll('button')).find(b => b.textContent === zh.cancel)
    assert.ok(cancelNew instanceof HTMLButtonElement)
    rtl.fireEvent.click(cancelNew)
    await flushUi(rtl.act)
    assert.equal(confirmCalls, 0, '未做任何修改点取消不得弹 confirm')
  } finally {
    globalThis.window.confirm = origConfirm
    rtl.cleanup()
  }
})
