// smoke-assets 契约（BUG-176）——`checks/smoke` 顶层分类必须看见 symlink / 目录：
//   `Dirent.isFile()/isDirectory()` 对 symlink 均为 false；若只用它们过滤，链接会从 registry/
// 负例留证 2026-11-14：BUG-162 / BUG-176——把 inspectSmokeDir 改回 `readdirSync(dir)` 只看名字或
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inspectSmokeDir, smokeFiles, smokeSurfaceIssues } from '../../../checks/lib/test-infra/smoke-assets.ts'
test('smoke-assets：普通文件 / 目录 / symlink 文件 / symlink 目录分类可见（BUG-162 / BUG-176）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'smoke-assets-'))
  try {
    writeFileSync(join(dir, 'a.e2e.ts'), 'process.exit(0)\n')
    writeFileSync(join(dir, 'notes.txt'), 'not a smoke\n')
    mkdirSync(join(dir, 'nested'))
    symlinkSync('a.e2e.ts', join(dir, 'link.e2e.ts'))
    symlinkSync('nested', join(dir, 'link-dir'), 'dir')
    const inspected = inspectSmokeDir(dir)
    assert.deepEqual(inspected.files, ['a.e2e.ts', 'notes.txt'])
    assert.deepEqual(inspected.dirs, ['nested'])
    assert.deepEqual(inspected.symlinks, ['link-dir', 'link.e2e.ts'])
    assert.deepEqual(inspected.others, [])
    assert.deepEqual(smokeFiles(dir), ['a.e2e.ts'])
    assert.deepEqual(smokeSurfaceIssues(dir).sort(), [
      '子目录 nested/',
      '符号链接 link-dir',
      '符号链接 link.e2e.ts',
    ].sort())
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
