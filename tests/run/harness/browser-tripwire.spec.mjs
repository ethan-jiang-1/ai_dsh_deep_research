// browser-tripwire.spec.mjs — DSH 0.2.2 浏览器四重控制台绊线、固定日历时钟与 Electron 拖拽区几何神谕回归（keyless）。
// 负例留证 2026-12-07：收口 DSH 0.2.2 五件套 Batch 1——红配方：
//   ① 从 BROWSER_CONSOLE_TRIPWIRE_RE 去掉 `web boot: warning` → 可选插件静默失活用例红；
//   ② acknowledgeReloadConnectionLoss 放行 `gap repair` → reload 豁免边界用例红；
//   ③ 去掉覆盖在 drag 带上的 no-drag 盒 → isDraggableAt 控件防吞噬用例红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_BROWSER_CLOCK_EPOCH_MS,
  createConsoleTripwire,
  installPinnedDateProxy,
  isConsoleTripwireWarning,
} from '../../../checks/lib/harness/browser-tripwire.mjs'
import { isDraggableAt } from '../../../vendor/dsh/packages/client/web/src/window-drag/regions.ts'

test('isConsoleTripwireWarning & createConsoleTripwire：精准捕获四重绊线，放行普通日志', () => {
  const tw = createConsoleTripwire()
  const fatalSamples = [
    'web boot: warning — optional plugin foo stayed pending',
    'Remote connection lost, retrying',
    'session stream gap repair triggered at seq 42',
    'event sequence discontinuous (expected 10, got 12)',
  ]
  for (const text of fatalSamples) {
    assert.equal(isConsoleTripwireWarning(text), true, `应命中四重绊线：${text}`)
    tw.recordConsole({ type: () => 'warning', text: () => text })
  }
  tw.recordConsole({ type: () => 'log', text: () => 'ordinary info message' })
  tw.recordConsole({ type: () => 'warning', text: () => 'deprecated css property warning' })
  tw.recordConsole({ type: () => 'error', text: () => 'runtime failure' })
  tw.recordPageError(new Error('uncaught boom'))

  assert.equal(tw.warnings.length, 4)
  assert.deepEqual(tw.consoleErrors, ['runtime failure'])
  assert.equal(tw.pageErrors.length, 1)
  assert.match(tw.pageErrors[0], /uncaught boom/)
})

test('acknowledgeReloadConnectionLoss：仅豁免 reload 窗口的 connection lost，其余三类与早先告警恒致命', () => {
  const tw = createConsoleTripwire()
  tw.recordConsole({ type: 'warning', text: 'connection lost before reload' })
  const reloadStart = tw.warnings.length
  tw.recordConsole({ type: 'warning', text: 'connection lost during page reload' })
  tw.recordConsole({ type: 'warning', text: 'gap repair after reload' })
  tw.recordConsole({ type: 'warning', text: 'web boot: warning — plugin bar inactive' })

  tw.acknowledgeReloadConnectionLoss(reloadStart)
  assert.deepEqual(tw.warnings, [
    'connection lost before reload',
    'gap repair after reload',
    'web boot: warning — plugin bar inactive',
  ])
})

test('installPinnedDateProxy：平移默认日历时间且保留显式时间戳构造与恢复原 Date', () => {
  const OriginalDate = globalThis.Date
  const offset = DEFAULT_BROWSER_CLOCK_EPOCH_MS - OriginalDate.now()
  try {
    installPinnedDateProxy(offset)
    assert.ok(Math.abs(Date.now() - DEFAULT_BROWSER_CLOCK_EPOCH_MS) < 5_000, 'Date.now() 应落在固定基准窗内')
    assert.ok(Math.abs(new Date().getTime() - DEFAULT_BROWSER_CLOCK_EPOCH_MS) < 5_000, 'new Date() 应读固定基准')
    assert.equal(new Date(1_700_000_000_000).getTime(), 1_700_000_000_000, '显式时间戳构造不得被平移')
  } finally {
    globalThis.Date = OriginalDate
  }
})

test('window-drag/regions isDraggableAt：拖拽带默认吞点击，显式 no-drag 浮层/控件胜出（DOM 序）', () => {
  const dragBand = { x: 0, y: 0, width: 1280, height: 48, draggable: true }
  const noDragButton = { x: 200, y: 8, width: 100, height: 32, draggable: false }
  assert.equal(isDraggableAt([dragBand], 250, 24), true, '无 no-drag 排除时控件落入 drag 带被吞噬')
  assert.equal(isDraggableAt([dragBand, noDragButton], 250, 24), false, '后声明的 no-drag 盒保护交互控件')
  assert.equal(isDraggableAt([dragBand, noDragButton], 50, 24), true, '空白拖拽带仍可拖拽')
  assert.equal(isDraggableAt([dragBand, noDragButton], 250, 100), false, '拖拽带外默认不可拖拽')
})
