// tests/run/probes/probe-status-tab.spec.ts —— cdp-probe 页签选择/打开判据的 keyless 契约
// （checks/lib/shared/probe-status-tab.ts；2026-10-19 run-driver 落地时实测的假阳/假红正修）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { nextStatusPaneAction, pickStatusTab, statusPaneOpened } from '../../../checks/lib/shared/probe-status-tab.ts'
const btn = (
  title: string,
  guideEntry: string | null = null,
  label = '',
  testId: string | null = null,
) => ({ title, guideEntry, label, testId })
test('pickStatusTab：guide-entry 胶囊按标题 span 精确命中（描述串不影响）', () => {
  const r = pickStatusTab({
    buttons: [
      btn('研究配置', 'research-config'),
      btn('研究状态', 'research-status'),
      btn('Workspace files', null),
    ],
    title: '研究状态',
  })
  assert.equal(r.pickedIndex, 1)
  assert.equal(r.reason, 'guide-entry')
})
test('pickStatusTab：拒绝描述串入——标题+描述整串不是标题', () => {
  const r = pickStatusTab({
    buttons: [btn('研究状态研究 run 的步骤、等待与证据状态', 'research-status')],
    title: '研究状态',
  })
  assert.equal(r.pickedIndex, null)
  assert.equal(r.reason, 'not-found')
})
test('pickStatusTab：前缀/后缀近似标题也不命中（防止 "研究状态页" 之类误点）', () => {
  for (const near of ['研究状态页', '旧研究状态', '研究状态 ']) {
    const r = pickStatusTab({ buttons: [btn(near, 'research-status')], title: '研究状态' })
    assert.equal(r.pickedIndex, null, `近似标题「${near}」不该命中`)
  }
})
test('pickStatusTab：无 guide-entry 钩子时退化为 title-span 匹配（页签已渲染在别处）', () => {
  const r = pickStatusTab({
    buttons: [btn('New session'), btn('研究状态')],
    title: '研究状态',
  })
  assert.equal(r.pickedIndex, 1)
  assert.equal(r.reason, 'title-span')
})
test('pickStatusTab：空按钮表 → not-found（防空语料：扫不到不许当命中）', () => {
  assert.equal(pickStatusTab({ buttons: [], title: '研究状态' }).reason, 'not-found')
  assert.equal(pickStatusTab({ buttons: undefined, title: '研究状态' }).reason, 'not-found')
})
test('pickStatusTab：稳定 guide-entry id 优先于本地化标题（英文界面也能选中）', () => {
  const r = pickStatusTab({
    buttons: [btn('Research Config', 'research-config'), btn('Research Status', 'research-status')],
    title: ['研究状态', 'Research Status'],
    entry: 'research-status',
  })
  assert.equal(r.pickedIndex, 1)
  assert.equal(r.reason, 'guide-entry-id')
  assert.equal(r.title, 'Research Status')
})
test('pickStatusTab：entry id 命中同标题的另一个胶囊时按 id 而不是标题选', () => {
  const r = pickStatusTab({
    buttons: [btn('研究状态', 'research-graph'), btn('研究状态', 'research-status')],
    title: '研究状态',
    entry: 'research-status',
  })
  assert.equal(r.pickedIndex, 1)
})
test('pickStatusTab：title 接受多语言候选（英文界面回退命中）', () => {
  const r = pickStatusTab({
    buttons: [btn('Research Status', 'research-status')],
    title: ['研究状态', 'Research Status'],
  })
  assert.equal(r.pickedIndex, 0)
  assert.equal(r.reason, 'guide-entry')
})
test('statusPaneOpened：只认页签体在场，不认会话正文', () => {
  assert.equal(statusPaneOpened({ tabBodies: ['研究状态\n🎯 尚未确认'] }), true)
  assert.equal(statusPaneOpened({ tabBodies: [] }), false)
  assert.equal(statusPaneOpened({ tabBodies: ['', ''] }), false)
  type StatusPaneOpenedAllowEmpty = (dom: { tabBodies?: string[] }) => boolean
  assert.equal((statusPaneOpened as StatusPaneOpenedAllowEmpty)({}), false)
})
// 负例留证 2026-11-27：BUG-441——启动期 ensureProductWorkspace 异步切会话后，新会话右栏恢复折叠态，
test('BUG-441 nextStatusPaneAction：会话在展开后被启动期切换时，必须重新展开并点新会话胶囊', () => {
  const buttons = [
    btn('研究配置', 'research-config'),
    btn('研究状态', 'research-status'),
  ]
  assert.deepEqual(
    nextStatusPaneAction({ expanded: false, currentSession: 's1', clickedSession: null, buttons, tabBodies: [], title: ['研究状态'], entry: 'research-status' }),
    { action: 'expand' },
  )
  const clickS1 = nextStatusPaneAction({ expanded: true, currentSession: 's1', clickedSession: null, buttons, tabBodies: [], title: ['研究状态'], entry: 'research-status' })
  assert.equal(clickS1.action, 'click-tab')
  assert.equal(clickS1.index, 1)
  assert.deepEqual(
    nextStatusPaneAction({ expanded: false, currentSession: 's2', clickedSession: 's1', buttons: [], tabBodies: [], title: ['研究状态'], entry: 'research-status' }),
    { action: 'expand' },
  )
  const clickS2 = nextStatusPaneAction({ expanded: true, currentSession: 's2', clickedSession: 's1', buttons, tabBodies: [], title: ['研究状态'], entry: 'research-status' })
  assert.equal(clickS2.action, 'click-tab')
  assert.deepEqual(
    nextStatusPaneAction({ expanded: true, currentSession: 's2', clickedSession: 's2', buttons, tabBodies: [''], title: ['研究状态'], entry: 'research-status' }),
    { action: 'wait' },
  )
  assert.deepEqual(
    nextStatusPaneAction({ expanded: true, currentSession: 's2', clickedSession: 's2', buttons, tabBodies: ['研究状态\n本会话尚未绑定'], title: ['研究状态', 'Research Status'], entry: 'research-status' }),
    { action: 'done' },
  )
})
test('V5.5 ResearchGuideTab：右栏引导页无 guide-entry 胶囊时，按 testId=guide-open-status 选中主按钮', () => {
  const buttons = [
    btn('新研究', null, '', 'research-sidebar-new'),
    btn('', null, '', 'guide-open-status'),
    btn('', null, '', 'guide-open-files'),
  ]
  const r = pickStatusTab({
    buttons,
    title: ['研究状态', 'Research Status'],
    entry: 'research-status',
    testId: 'guide-open-status',
  })
  assert.equal(r.pickedIndex, 1)
  assert.equal(r.reason, 'guide-testid')
  const step = nextStatusPaneAction({
    expanded: true,
    currentSession: 's1',
    clickedSession: null,
    buttons,
    tabBodies: ['研究导航一场深度研究的三步节奏'],
    title: ['研究状态', 'Research Status'],
    entry: 'research-status',
    testId: 'guide-open-status',
  })
  assert.equal(step.action, 'click-tab')
  assert.equal(step.index, 1)
  assert.equal(step.reason, 'guide-testid')
})
