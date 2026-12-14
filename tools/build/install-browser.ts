#!/usr/bin/env node
// install-browser.ts — 安装与本仓浏览器 harness 同版本的 Playwright Chromium。
//
// 为什么不是 `pnpm exec playwright`：本仓不直接依赖 playwright；它来自 vendor 全树安装的传递产物，
// 根 node_modules/.bin 没有这个 bin。这里复用 playwright.ts 的候选解析顺序，找到 harness 实际会 import
// 的那份 playwright 包，再调用它的 cli.js。这样安装的浏览器版本与 client-load/product-boot 使用的
// Playwright 一致，也不新增一份依赖。
// 用法：pnpm run browser:install [--dry-run]（先 pnpm install；已有 PLAYWRIGHT_BROWSERS_PATH 时沿用）。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function usage(): void {
  console.log('用法：pnpm run browser:install [--dry-run]')
  console.log('  或：node tools/build/install-browser.ts [--dry-run]')
}

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  usage()
  process.exit(0)
}
const unknown = args.filter(arg => arg !== '--dry-run')
if (unknown.length > 0) {
  console.error(`install-browser: 未知参数 ${unknown.join(' ')}`)
  usage()
  process.exit(2)
}

async function main(): Promise<void> {
  const { playwrightPackageDirs } = await import('../../checks/lib/harness/playwright.ts')
  const packageDir = playwrightPackageDirs(ROOT).find(dir => existsSync(join(dir, 'cli.js')))
  if (packageDir === undefined) {
    console.error('install-browser: 找不到 Playwright（它来自 vendor 全树安装）——先执行 pnpm install；版本解析见 checks/lib/harness/playwright.ts')
    process.exit(2)
  }
  console.log(`install-browser: browser CLI = ${join(packageDir, 'cli.js')}`)
  const cliArgs = ['install', ...(args.includes('--dry-run') ? ['--dry-run'] : []), 'chromium']
  const result = spawnSync(process.execPath, [join(packageDir, 'cli.js'), ...cliArgs], {
    cwd: ROOT,
    stdio: 'inherit',
  })
  if (result.error !== undefined) {
    console.error(`install-browser: 启动 Playwright CLI 失败：${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

await main()
