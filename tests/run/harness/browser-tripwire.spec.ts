// 负例留证 2026-12-09：BUG-757 / BUG-727——页面注入脚本引用 tsx 的 __name；红配方：在 pinnedDateProxyScript 里注入 __name 或删 vm 断言 → 本例红。
// browser-tripwire.spec.ts — DSH 0.2.2 浏览器四重控制台绊线、固定日历时钟与 Electron 拖拽区几何神谕回归（keyless）。
// 负例留证 2026-12-07：收口 DSH 0.2.2 五件套 Batch 1——红配方：
//   ① 从 BROWSER_CONSOLE_TRIPWIRE_RE 去掉 `web boot: warning` → 可选插件静默失活用例红；
//   ② acknowledgeReloadConnectionLoss 放行 `gap repair` → reload 豁免边界用例红；
//   ③ 去掉覆盖在 drag 带上的 no-drag 盒 → isDraggableAt 控件防吞噬用例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createContext, runInContext } from 'node:vm'
import {
  DEFAULT_BROWSER_CLOCK_EPOCH_MS,
  createConsoleTripwire,
  createHttpFailureWatch,
  isBenignBrowserHttpNoise,
  installPinnedDateProxy,
  isConsoleTripwireWarning,
  pinnedDateProxyScript,
} from '../../../checks/lib/harness/browser-tripwire.ts'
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
  const firstPageError = tw.pageErrors[0]
  assert.ok(firstPageError !== undefined)
  assert.match(firstPageError, /uncaught boom/)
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

test('pinnedDateProxyScript：页面注入脚本不得含 tsx keepNames 的 __name，且能在独立上下文安装时间代理（BUG-757）', () => {
  const offset = DEFAULT_BROWSER_CLOCK_EPOCH_MS - Date.now()
  const script = pinnedDateProxyScript(offset)
  assert.doesNotMatch(script, /__name/, '页面字符串脚本不得引用 tsx/esbuild 的 __name helper')
  const context = createContext({})
  runInContext(script, context)
  const now = runInContext('Date.now()', context) as number
  assert.ok(Math.abs(now - DEFAULT_BROWSER_CLOCK_EPOCH_MS) < 5_000, '字符串脚本应把 Date.now() 平移到固定基准')
  const explicit = runInContext('new Date(1700000000000).getTime()', context) as number
  assert.equal(explicit, 1_700_000_000_000, '显式时间戳构造不得被平移')
})

test('window-drag/regions isDraggableAt：拖拽带默认吞点击，显式 no-drag 浮层/控件胜出（DOM 序）', () => {
  const dragBand = { x: 0, y: 0, width: 1280, height: 48, draggable: true }
  const noDragButton = { x: 200, y: 8, width: 100, height: 32, draggable: false }
  assert.equal(isDraggableAt([dragBand], 250, 24), true, '无 no-drag 排除时控件落入 drag 带被吞噬')
  assert.equal(isDraggableAt([dragBand, noDragButton], 250, 24), false, '后声明的 no-drag 盒保护交互控件')
  assert.equal(isDraggableAt([dragBand, noDragButton], 50, 24), true, '空白拖拽带仍可拖拽')
  assert.equal(isDraggableAt([dragBand, noDragButton], 250, 100), false, '拖拽带外默认不可拖拽')
})

test('createConsoleTripwire + isExpectedNonGitChanges404：默认严格不放行；opt-in 仅过滤 changes.summary 404 且可审计记账', async () => {
  const mod = await import('../../../checks/lib/harness/browser-tripwire.ts')
  assert.equal(typeof mod.isExpectedNonGitChanges404, 'function', '必须导出具名谓词 isExpectedNonGitChanges404')

  const changesMsg = {
    type: () => 'error',
    text: () => 'Failed to load resource: the server responded with a status of 404 (Not Found)',
    location: () => ({ url: 'http://127.0.0.1:3083/api/changes.summary?sessionId=s1&seq=1' }),
  }
  const other404Msg = {
    type: () => 'error',
    text: () => 'Failed to load resource: the server responded with a status of 404 (Not Found)',
    location: () => ({ url: 'http://127.0.0.1:3083/api/plugins/missing.js' }),
  }
  const runtimeErrMsg = {
    type: () => 'error',
    text: () => 'TypeError: boom',
    location: () => ({ url: 'http://127.0.0.1:3083/api/changes.summary?sessionId=s1' }),
  }

  // 1) 默认严格模式：连 changes.summary 404 也进 consoleErrors
  const strictTw = mod.createConsoleTripwire()
  strictTw.recordConsole(changesMsg)
  assert.equal(strictTw.consoleErrors.length, 1, '默认严格模式不得忽略任何 console.error')
  assert.deepEqual(strictTw.ignoredConsoleErrors, [])

  // 2) 显式 opt-in 白名单：仅 changes.summary 404 迁入 ignoredConsoleErrors，其余 404 与运行时错仍留 consoleErrors
  const filteredTw = mod.createConsoleTripwire({ ignoreConsoleError: mod.isExpectedNonGitChanges404 })
  filteredTw.recordConsole(changesMsg)
  filteredTw.recordConsole(other404Msg)
  filteredTw.recordConsole(runtimeErrMsg)
  assert.equal(filteredTw.ignoredConsoleErrors.length, 1, '预期非 git changes.summary 404 应迁入可审计 ignoredConsoleErrors')
  const firstIgnored = filteredTw.ignoredConsoleErrors[0]
  assert.ok(firstIgnored !== undefined)
  assert.match(firstIgnored.url, /\/api\/changes\.summary\?/)
  assert.equal(filteredTw.consoleErrors.length, 2, '其它 404 与非 404 错误绝不得被误过滤')
})


test('createHttpFailureWatch：>=400 与 requestfailed 记账；ignore 命中只进 ignored（可审计）', () => {
  const w = createHttpFailureWatch()
  w.recordResponse({ url: () => 'http://127.0.0.1:3083/api/ok', status: () => 200 })
  w.recordResponse({ url: () => 'http://127.0.0.1:3083/api/bad', status: () => 404 })
  w.recordRequestFailed({ url: () => 'http://127.0.0.1:3083/api/aborted', failure: () => ({ errorText: 'net::ERR_ABORTED' }) })
  w.recordRequestFailed({ url: () => 'http://127.0.0.1:3083/api/nofailure', failure: () => null })
  assert.equal(w.failures.length, 3, '2xx 不进账；>=400 + 两种 requestfailed 都要进账')
  assert.deepEqual(w.failures[0], { status: 404, url: 'http://127.0.0.1:3083/api/bad' })
  assert.equal(w.failures[1]?.status, 'failed')
  assert.equal(w.failures[1]?.error, 'net::ERR_ABORTED')
  assert.equal(w.failures[2]?.error, undefined, '无 errorText 的 requestfailed 仍记 failed 但不得造假 error')

  const wi = createHttpFailureWatch({ ignore: f => f.status === 404 && f.url.includes('/api/changes.summary?') })
  wi.recordResponse({ url: () => 'http://x/api/changes.summary?s=1', status: () => 404 })
  wi.recordResponse({ url: () => 'http://x/api/other', status: () => 404 })
  assert.equal(wi.ignored.length, 1, 'ignore 命中迁入 ignored')
  assert.equal(wi.failures.length, 1, '未命中的 404 仍在 failures')
})


test('isBenignBrowserHttpNoise：只放行 workspaceFiles 读面/deviceHub 的 ERR_ABORTED 与 changes.summary 404', () => {
  assert.equal(isBenignBrowserHttpNoise({ status: 'failed', url: 'http://x/api/workspaceFiles/list', error: 'net::ERR_ABORTED' }), true)
  assert.equal(isBenignBrowserHttpNoise({ status: 'failed', url: 'http://x/api/workspaceFiles/read', error: 'net::ERR_ABORTED' }), true)
  assert.equal(isBenignBrowserHttpNoise({ status: 'failed', url: 'http://x/api/workspaceFiles/stat', error: 'net::ERR_ABORTED' }), true)
  assert.equal(isBenignBrowserHttpNoise({ status: 'failed', url: 'http://x/api/workspaceFiles/write', error: 'net::ERR_ABORTED' }), false)
  assert.equal(isBenignBrowserHttpNoise({ status: 404, url: 'http://x/api/changes.summary?s=1' }), true)
  assert.equal(isBenignBrowserHttpNoise({ status: 404, url: 'http://x/api/other' }), false)
  assert.equal(isBenignBrowserHttpNoise({ status: 'failed', url: 'http://x/api/workspaceFiles/list', error: 'net::ERR_CONNECTION_REFUSED' }), false)
})
