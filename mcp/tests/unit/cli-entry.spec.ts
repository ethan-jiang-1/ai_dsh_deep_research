// cli-entry.spec.ts — 安装后 symlink bin 必须仍能进入 CLI（N7 的入口前提）。
//
// 负例留证 2026-12-22：pnpm 安装后的 mcp bin 经 node_modules 符号链接进入；
// 旧实现按 resolve(argv[1]) === resolve(import.meta.url) 比较 → 静默 exit 0、无输出。
// 修复 = realpath 归一（src/cli-entry.ts）；本测试用真实 symlink 留红证。
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'vitest'
import { isDirectEntry } from '../../src/cli-entry.ts'

test('isDirectEntry：argv[1] 经 symlink 指向真实入口时仍为 true，其他路径为 false', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-cli-entry-'))
  try {
    const real = join(dir, 'real.js')
    const link = join(dir, 'link.js')
    writeFileSync(real, '')
    symlinkSync(real, link)
    const metaUrl = pathToFileURL(real).href
    assert.equal(isDirectEntry(metaUrl, link), true)
    assert.equal(isDirectEntry(metaUrl, join(dir, 'other.js')), false)
    assert.equal(isDirectEntry(metaUrl, undefined), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
