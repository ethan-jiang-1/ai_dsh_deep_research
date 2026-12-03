// browser-cache.mjs — 浏览器缓存目录判据（平台缺省三态）。
// 从 playwright.mjs 拆出的纯件：Linux CI 曾因只认 macOS 路径导致 chromium 回退失效
// （2026-11-03 client-load 红在 launch）；单测 = tests/run/harness/browser-cache.spec.mjs。
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * 浏览器缓存候选目录（按 Playwright 的平台缺省）：macOS / Linux / Windows。
 * `PLAYWRIGHT_BROWSERS_PATH` 在场时只认它（与 Playwright 自己的优先级一致）。
 */
export function browserCacheDirs(home = homedir(), envPath = process.env.PLAYWRIGHT_BROWSERS_PATH) {
  if (envPath) return [envPath]
  return [
    join(home, 'Library/Caches/ms-playwright'),      // macOS
    join(home, '.cache/ms-playwright'),              // Linux
    join(home, 'AppData/Local/ms-playwright'),       // Windows
  ]
}

/** 按自然版本号降序排列候选包/浏览器目录名（如 `1.63.0` 高于 `1.9.0`，避免字典序反转）。 */
export function sortVersionsDesc(names) {
  return [...names].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
}
