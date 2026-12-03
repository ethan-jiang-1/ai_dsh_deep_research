#!/usr/bin/env node
// write-boundary-check.mjs — pre-commit 写边界守卫 CLI（delegate → checks/lib/harness/write-boundary.mjs）。
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateStagedWriteBoundary, parseNameStatusOutput } from '../../checks/lib/harness/write-boundary.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|INDEX_FILE|WORK_TREE|NAMESPACE)/.test(k)),
);

// 对父仓 git diff --cached 保留 GIT_INDEX_FILE（支撑 git commit -a / 局部路径提交的临时索引），
// 仅对子模块 -C vendor/dsh 剥离 GIT_* 以防污染子模块仓库定位。
const diff = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-status', '-M'], {
  cwd: ROOT,
  encoding: 'utf8',
});
if (diff.status !== 0) {
  console.error(`write-boundary: git diff --cached 失败（${String(diff.stderr).trim()}）`);
  process.exit(1);
}

let vendorDirty = '';
if (existsSync(join(ROOT, 'vendor', 'dsh'))) {
  const v = spawnSync('git', ['-C', 'vendor/dsh', 'status', '--porcelain'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: cleanEnv,
  });
  vendorDirty = v.status === 0 ? v.stdout : 'vendor/dsh status unavailable';
}

const verdict = evaluateStagedWriteBoundary({
  stagedEntries: parseNameStatusOutput(diff.stdout),
  vendorDirty,
  allowVendorPinBump: process.env.ALLOW_VENDOR_PIN_BUMP === '1',
  allowArchivedEdit: process.env.ALLOW_ARCHIVED_EDIT === '1',
});

if (!verdict.ok) {
  for (const r of verdict.reasons) console.error(`pre-commit(write-boundary): ${r}`);
  process.exit(1);
}
