// browser-cache — 浏览器缓存目录判据（2026-11-03 CI 实测：Linux 上只认 macOS 路径，
// chromium 回退失效 → client-load 在 CI 红在 launch）。纯函数，不启动浏览器。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { browserCacheDirs, sortVersionsDesc } from '../../../checks/lib/harness/browser-cache.ts'
import * as pwHarness from '../../../checks/lib/harness/playwright.ts'

const isPrereq = (err: unknown): boolean =>
  'isBrowserPrerequisiteError' in pwHarness
  && typeof pwHarness.isBrowserPrerequisiteError === 'function'
  && pwHarness.isBrowserPrerequisiteError(err)

test('缓存候选跨平台：macOS / Linux / Windows 三个缺省目录都在', () => {
  assert.deepEqual(browserCacheDirs('/home/u', undefined), [
    '/home/u/Library/Caches/ms-playwright',
    '/home/u/.cache/ms-playwright',
    '/home/u/AppData/Local/ms-playwright',
  ])
})

test('PLAYWRIGHT_BROWSERS_PATH 在场时只认它（与 Playwright 优先级一致）', () => {
  assert.deepEqual(browserCacheDirs('/home/u', '/opt/pw'), ['/opt/pw'])
})

test('EXP-070 sortVersionsDesc：自然版本号降序排列，1.63.0/chromium-1208 不被 1.9.0/chromium-999 反超', () => {
  assert.deepEqual(sortVersionsDesc(['playwright@1.9.0', 'playwright@1.63.0', 'playwright@1.5.0']), ['playwright@1.63.0', 'playwright@1.9.0', 'playwright@1.5.0'])
  assert.deepEqual(sortVersionsDesc(['chromium-999', 'chromium-1208']), ['chromium-1208', 'chromium-999'])
})

// 负例留证 2026-12-13：BUG-788——loadChromium / launchChromium 缺 playwright 或 Chromium 时仅抛普通 Error，
// 浏览器入口无法区分「前置缺席 (exit 2)」与「断言失败 (exit 1)」。
// 红配方：去掉 BrowserPrerequisiteError 或让 loadChromium / launchChromium 改回 throw new Error(...) → 下方断言全红。
test('BUG-788 loadChromium / launchChromium 缺前置时抛 BrowserPrerequisiteError；非缺席错误原样透传', async () => {

  // 1) loadChromium 找不到 playwright → BrowserPrerequisiteError
  const emptyRoot = mkdtempSync(join(tmpdir(), 'pw-missing-mod-'))
  try {
    await assert.rejects(
      async () => await pwHarness.loadChromium(emptyRoot),
      (err: unknown) => isPrereq(err),
      '缺少 playwright 包必须抛出 BrowserPrerequisiteError',
    )
  } finally {
    rmSync(emptyRoot, { recursive: true, force: true })
  }

  // 2) launchChromium 在 Executable doesn't exist 且缓存目录全空时 → BrowserPrerequisiteError
  const emptyCache = mkdtempSync(join(tmpdir(), 'pw-empty-cache-'))
  const prevCache = process.env.PLAYWRIGHT_BROWSERS_PATH
  process.env.PLAYWRIGHT_BROWSERS_PATH = emptyCache
  try {
    await assert.rejects(
      async () => await pwHarness.launchChromium({
        launch: async () => { throw new Error("browserType.launch: Executable doesn't exist at /tmp/none/chrome-headless-shell") },
      }),
      (err: unknown) => isPrereq(err),
      '缓存缺 Chromium 可执行文件必须抛出 BrowserPrerequisiteError',
    )

    // 3) 负控：非缺失类错误（如沙箱拒绝 / 普通异常）不得被吞成前置缺席
    await assert.rejects(
      async () => await pwHarness.launchChromium({
        launch: async () => { throw new Error('boom: sandbox permission denied') },
      }),
      (err: unknown) => !isPrereq(err) && err instanceof Error && /sandbox permission denied/.test(err.message),
      '非浏览器缺失错误不得误分类为 BrowserPrerequisiteError',
    )
  } finally {
    if (prevCache === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH
    else process.env.PLAYWRIGHT_BROWSERS_PATH = prevCache
    rmSync(emptyCache, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：BUG-812——PLAYWRIGHT_BROWSERS_PATH 下的普通文件 `chromium-9999` 被当作
// 候选目录，`readdirSync` 抛裸 ENOTDIR，击穿 BUG-788 的 `BrowserPrerequisiteError` / exit 2 契约。
// 红配方：把 launchChromium 的缓存根过滤退回只按名字前缀（不判 isDirectory）→ 本测试退化为 ENOTDIR 红。
test('BUG-812：缓存里的普通文件不得击穿 ENOTDIR→BrowserPrerequisiteError；混合时回退有效目录', async () => {
  const cache = mkdtempSync(join(tmpdir(), 'pw-broken-cache-'))
  const prevCache = process.env.PLAYWRIGHT_BROWSERS_PATH
  process.env.PLAYWRIGHT_BROWSERS_PATH = cache
  try {
    writeFileSync(join(cache, 'chromium-9999'), 'broken download placeholder')
    await assert.rejects(
      async () => await pwHarness.launchChromium({
        launch: async () => { throw new Error("browserType.launch: Executable doesn't exist at /tmp/none/chromium-9999") },
      }),
      (err: unknown) => isPrereq(err),
      '普通文件占位必须被过滤，最终抛 BrowserPrerequisiteError 而不是裸 ENOTDIR',
    )

    mkdirSync(join(cache, 'chromium-1208'), { recursive: true })
    writeFileSync(join(cache, 'chromium-1208', 'chrome-headless-shell'), '#!/bin/sh\n')
    let used: string | undefined
    const launched = await pwHarness.launchChromium({
      launch: async (options?: { executablePath?: string }) => {
        if (options?.executablePath === undefined) {
          throw new Error("browserType.launch: Executable doesn't exist at /tmp/none/chrome")
        }
        used = options.executablePath
        return { ok: true }
      },
    })
    assert.deepEqual(launched, { ok: true })
    assert.ok(used?.includes('chromium-1208'), `必须回退到有效目录，实际 ${String(used)}`)
  } finally {
    if (prevCache === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH
    else process.env.PLAYWRIGHT_BROWSERS_PATH = prevCache
    rmSync(cache, { recursive: true, force: true })
  }
})
