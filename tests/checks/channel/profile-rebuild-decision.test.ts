// profile-rebuild-decision.test.ts — BUG-850 重建放行决策的回归车道。
//
// 负例留证 2026-12-16：BUG-850——boot-run-body 旧重建分支对「已存在 + 组合损坏」的 profile
// 直接 `rm -rf` + `dsh --profile X --from-default-profile web --dump-config`（破坏性 replace）：
// 沙盒实证 exit 0、用户层 cordis.patch.yml 被清成空模板、node_modules 镜像被删（好组合时
// boot 绿 = 静默自愈吞掉损坏信号）。修复后决策变 reject → boot exit 1 + 用户层原样保留。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bootRunRebuildContractProblems, profileRebuildDecision } from '../../../checks/lib/channel/profile-rebuild-decision.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('BUG-850 决策矩阵：无痕迹 = fresh-install；有痕迹未放行 = reject；显式放行 = rebuild', () => {
  const exists = new Set<string>()
  const probe = (path: string): boolean => exists.has(path)
  assert.equal(profileRebuildDecision('/p', { exists: probe }).action, 'fresh-install')
  for (const rel of ['package.json', 'cordis.patch.yml', 'cordis.yml']) {
    const single = new Set([`/p/${rel}`])
    assert.equal(profileRebuildDecision('/p', { exists: p => single.has(p) }).action, 'reject', `${rel} 单独在场即视为已存在的 profile`)
  }
  exists.add('/p/package.json')
  assert.equal(profileRebuildDecision('/p', { exists: probe }).action, 'reject')
  assert.equal(profileRebuildDecision('/p', { exists: probe, rebuildRequested: true }).action, 'rebuild')
})

test('BUG-850 决策对真实临时目录成立（真 fs，非注入）', () => {
  const dir = mkdtempSync(join(ROOT, 'runtime', 'tmp-profile-rebuild-decision-'))
  try {
    assert.equal(profileRebuildDecision(dir).action, 'fresh-install')
    writeFileSync(join(dir, 'cordis.patch.yml'), '[]\n')
    assert.equal(profileRebuildDecision(dir).action, 'reject')
    assert.equal(profileRebuildDecision(dir, { rebuildRequested: true }).action, 'rebuild')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('boot-run-body.sh 重建契约绿：决策消费 + 逃生口 + 备份恢复 + 破坏性 CLI 在决策之后', () => {
  const text = readFileSync(join(ROOT, 'tools/channel/boot-run-body.sh'), 'utf8')
  assert.deepEqual(bootRunRebuildContractProblems(text), [])
})

test('boot-run-body.sh 重建契约咬人：摘掉决策/逃生口/备份恢复任一即红（变异）', () => {
  const text = readFileSync(join(ROOT, 'tools/channel/boot-run-body.sh'), 'utf8')
  assert.ok(bootRunRebuildContractProblems(text.replace(/DSH_RUN_REBUILD/g, 'DSH_X_REBUILD')).length > 0, '摘逃生口必须红')
  assert.ok(bootRunRebuildContractProblems(text.replace(/restore_user_patch/g, 'restore_x')).length > 0, '摘备份恢复必须红')
  assert.ok(
    bootRunRebuildContractProblems(text.replace(/profile-rebuild-decision/g, 'profile-x-decision')).length > 0,
    '摘决策消费必须红',
  )
  // 复发形态：把破坏性 CLI 挪回决策之前（无守卫检查原语）
  const relapse = `dsh --profile "$PROFILE" --from-default-profile web --dump-config >/dev/null\n${text}`
  assert.ok(bootRunRebuildContractProblems(relapse).some(p => p.includes('复发形态')), '破坏性 CLI 前置必须红')
})

// 负例留证 2026-12-20：BUG-866——run-driver 的 rebuildChannelFromDrift 先 rmSync(profileDir) 再交给
// boot-run-body，用户层已在决策前消失 → fresh-install 跳过 USER_PATCH_BACKUP；且 restore_user_patch
// 未 mkdir -p、cp 失败仍先 rm 备份。修复后 DSH_RUN_REBUILD=1 让 profile_ok 让路、恢复先建目录且失败保备份。
test('BUG-866：boot-run-body 的 rebuild 放行必须在 profile_ok 之前仍走备份重建；restore 先 mkdir 且失败保备份', () => {
  const text = readFileSync(join(ROOT, 'tools/channel/boot-run-body.sh'), 'utf8')
  assert.ok(text.includes('if profile_ok && [ "${DSH_RUN_REBUILD:-0}" != "1" ]; then'), 'DSH_RUN_REBUILD=1 必须让 profile_ok 也让路进入备份重建分支')
  const start = text.indexOf('restore_user_patch()')
  const end = text.indexOf('\n  }', start)
  assert.ok(start >= 0 && end > start, '缺 restore_user_patch 函数')
  const body = text.slice(start, end)
  const mkdirAt = body.indexOf('mkdir -p "$PROFDIR"')
  const cpAt = body.indexOf('if cp "$USER_PATCH_BACKUP"')
  assert.ok(mkdirAt >= 0 && cpAt > mkdirAt, 'rm -rf 后必须 mkdir -p "$PROFDIR" 再 cp')
  assert.ok(body.indexOf('rm -f "$USER_PATCH_BACKUP"') > cpAt, '只能在 cp 成功分支删备份——失败必须保留')
  assert.ok(body.includes('if cp "$USER_PATCH_BACKUP"'), 'cp 带成功判断，不能无条件删备份')
})
