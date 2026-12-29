// browser-cache.ts — 浏览器缓存目录判据（平台缺省三态）。
// 从 playwright.ts 拆出的纯件：Linux CI 曾因只认 macOS 路径导致 chromium 回退失效
import { homedir } from 'node:os'
import { join } from 'node:path'
export function browserCacheDirs(home: string = homedir(), envPath: string | undefined = process.env.PLAYWRIGHT_BROWSERS_PATH): string[] {
  if (envPath) return [envPath]
  return [
    join(home, 'Library/Caches/ms-playwright'),      // macOS
    join(home, '.cache/ms-playwright'),              // Linux
    join(home, 'AppData/Local/ms-playwright'),       // Windows
  ]
}
export function sortVersionsDesc(names: readonly string[]): string[] {
  return [...names].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
}
