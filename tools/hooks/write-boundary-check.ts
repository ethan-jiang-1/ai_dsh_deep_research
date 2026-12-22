#!/usr/bin/env node
// write-boundary-check.ts — pre-commit 写边界守卫 CLI（delegate → checks/lib/harness/write-boundary.ts）。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateStagedWriteBoundary, parseNameStatusOutput } from '../../checks/lib/harness/write-boundary.ts'
import { gitEnv } from '../../checks/lib/repo/git-env.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// 两态正本 = checks/lib/repo/git-env.ts：父仓索引面保留 GIT_INDEX_FILE（git commit -a /
// 局部路径提交的临时索引），子模块面四者全剥以防父仓 GIT_DIR 污染子模块仓库定位（BUG-793/811）。
const diff = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-status', '-M', '-z'], {
  cwd: ROOT,
  encoding: 'utf8',
  env: gitEnv('index'),
})
if (diff.status !== 0) {
  console.error(`write-boundary: git diff --cached 失败（${(diff.stderr || '').trim()}）`)
  process.exit(1)
}

let vendorDirty = ''
if (existsSync(join(ROOT, 'vendor', 'dsh'))) {
  const v = spawnSync('git', ['-C', 'vendor/dsh', 'status', '--porcelain'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: gitEnv('worktree'),
  })
  vendorDirty = v.status === 0 ? v.stdout : 'vendor/dsh status unavailable'
} else {
  vendorDirty = 'vendor/dsh directory missing (fail-closed)'
}

const verdict = evaluateStagedWriteBoundary({
  stagedEntries: parseNameStatusOutput(diff.stdout),
  vendorDirty,
  allowVendorPinBump: process.env.ALLOW_VENDOR_PIN_BUMP === '1',
  allowArchivedEdit: process.env.ALLOW_ARCHIVED_EDIT === '1',
})

if (!verdict.ok) {
  for (const r of verdict.reasons) console.error(`pre-commit(write-boundary): ${r}`)
  process.exit(1)
}
