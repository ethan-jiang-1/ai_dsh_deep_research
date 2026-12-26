// cli-entry 回归 — symlink-safe CLI 入口判定（keyless，纯 fs 临时夹具）。
// 为什么：macOS `/tmp` → `/private/tmp`；字面/`resolve` 比较在 symlink checkout 下
// 会让 `main()` 静默不执行，dev 工具假绿。本测试钉住 realpath 归一判据。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cliArgsOf, isMain } from '../../../checks/lib/shared/cli-entry.ts'

test('isMain：symlink 指向同一文件 → true', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-entry-'))
  try {
    const real = join(dir, 'real.mjs')
    writeFileSync(real, '')
    const link = join(dir, 'link.mjs')
    symlinkSync(real, link)
    assert.equal(isMain(pathToFileURL(real).href, link), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isMain：不同文件 / 缺 argv1 → false', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-entry-'))
  try {
    const real = join(dir, 'real.mjs')
    writeFileSync(real, '')
    assert.equal(isMain(pathToFileURL(real).href, join(dir, 'other.mjs')), false)
    assert.equal(isMain(pathToFileURL(real).href, undefined), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1149 — cliArgsOf 传入 knownFlags 时拒收未知/拼写错误参数。
test('BUG-1149: cliArgsOf rejects unknown/typo flags when knownFlags is supplied', () => {
  const bad = cliArgsOf(['drt_x', '--requrie'], { valueFlags: ['--sessions'], knownFlags: ['--latest', '--require'] })
  assert.match(bad.error ?? '', /未知|unknown/i)
  const badEq = cliArgsOf(['drt_x', '--aal=1'], { knownFlags: ['--all', '--allow-legacy'] })
  assert.match(badEq.error ?? '', /未知|unknown/i)
  const ok = cliArgsOf(['drt_x', '--require'], { valueFlags: ['--sessions'], knownFlags: ['--latest', '--require'] })
  assert.equal(ok.error, null)
  assert.deepEqual(ok.positionals, ['drt_x'])
  const root = join(import.meta.dirname, '../../..')
  for (const cli of ['secret-scan.ts', 'path-hygiene.ts', 'acceptance-check.ts']) {
    assert.match(readFileSync(join(root, 'checks/run-gates', cli), 'utf8'), /未知参数/)
  }
})
