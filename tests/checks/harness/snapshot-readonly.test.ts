// 快照只读模式契约（W1-1）——回放与「写期望」必须在权限上分家：
//   `--read-only` / `DSH_SNAPSHOT=replay` 与 `--update-expected` / `--update-workspace-expected` 互斥；
//   `DSH_SNAPSHOT` 只认 `replay`（record/refresh 不走本脚本）；
//   两种 update 都必须带 `--why <载体>`。
//   `--update-workspace-expected`（2026-11-30，vendor workspace.final 落地）是**独立 oracle** 的唯一写入口：
//   `--update-expected` 只刷 ui 渲染金标准、**不碰** workspace.expected（vendor：record/refresh 不重写它）。
//
// 判据核 = `checks/lib/harness/snapshot-mode.mjs`（纯函数）；本文件直测它，smoke 壳只消费。
// CLI 行为已实测：双 flag → exit 2；`DSH_SNAPSHOT=record` → exit 2；
// `DSH_SNAPSHOT=replay --update-expected` → exit 2。真跑一次不改盘留给 W1-2 的 CI job。
//
// 反证：去掉 `resolveSnapshotMode` 的 `updateExpected && readOnly` 分支 → 本文件红；还原 → 绿。
// 负例留证 2026-11-14：BUG-164——去掉 resolveSnapshotMode 对 `--why` 后紧跟 flag 的拦截 →
//   `['--update-expected', '--why', '--port', '3110']` 把 `--port` 当载体放行；还原 → 绿。
// 负例留证 2026-11-30：去掉 `updateWorkspaceExpected && whyMissing` 分支 → 「独立 oracle 无理由不得重写」用例红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { resolveSnapshotMode } from '../../../checks/lib/harness/snapshot-mode.mjs'

const mode = (argv: string[], env: Record<string, string | undefined> = {}) => resolveSnapshotMode({ argv, env })
const NONE = { updateExpected: false, updateWorkspaceExpected: false, refreshSidecars: false }

test('快照回放：默认只读语义；只读 / update-expected 互斥；DSH_SNAPSHOT 只认 replay；刷新必须带非 flag 的 --why（BUG-164）', () => {
  assert.deepEqual(mode([]), { readOnly: false, ...NONE, why: null })
  assert.deepEqual(mode(['--read-only']), { readOnly: true, ...NONE, why: null })
  assert.deepEqual(mode(['--update-expected', '--why', 'issue/x']), {
    readOnly: false,
    updateExpected: true,
    updateWorkspaceExpected: false,
    refreshSidecars: false,
    why: 'issue/x',
  })
  assert.deepEqual(mode([], { DSH_SNAPSHOT: 'replay' }), { readOnly: true, ...NONE, why: null })

  assert.throws(
    () => mode(['--read-only', '--update-expected', '--why', 'x']),
    /互斥/,
  )
  assert.throws(
    () => mode(['--update-expected', '--why', 'x'], { DSH_SNAPSHOT: 'replay' }),
    /互斥/,
  )
  assert.throws(
    () => mode([], { DSH_SNAPSHOT: 'record' }),
    /不支持/,
  )
  assert.throws(
    () => mode(['--update-expected']),
    /--why/,
  )
  assert.throws(
    () => mode(['--update-expected', '--why', '  ']),
    /--why/,
  )
  // BUG-164 红证：缺失值时后面的 flag 不得被当成载体。
  for (const argv of [
    ['--update-expected', '--why', '--port', '3110'],
    ['--update-expected', '--why', '--case'],
    ['--update-expected', '--why'],
  ]) {
    assert.throws(() => mode(argv), /--why/, `必须拒绝 flag/缺值：${JSON.stringify(argv)}`)
  }
  assert.deepEqual(mode(['--update-expected', '--why', 'none']), {
    readOnly: false,
    updateExpected: true,
    updateWorkspaceExpected: false,
    refreshSidecars: false,
    why: 'none',
  })
})

test('workspace.expected 是独立 oracle：--update-workspace-expected 与 --update-expected 分家、同样必须带 --why、与只读互斥', () => {
  assert.deepEqual(mode(['--update-workspace-expected', '--why', 'notes/implemented/x.md']), {
    readOnly: false,
    updateExpected: false,
    updateWorkspaceExpected: true,
    refreshSidecars: false,
    why: 'notes/implemented/x.md',
  })
  // 两者可同 diff 并用（同一次人审、同一理由）。
  assert.deepEqual(mode(['--update-expected', '--update-workspace-expected', '--why', 'none']), {
    readOnly: false,
    updateExpected: true,
    updateWorkspaceExpected: true,
    refreshSidecars: false,
    why: 'none',
  })
  // 独立 oracle 无理由不得重写（vendor：record/refresh 不重写 workspace.expected）。
  assert.throws(() => mode(['--update-workspace-expected']), /独立 oracle/)
  assert.throws(() => mode(['--update-workspace-expected', '--why', '--layers']), /--why/)
  assert.throws(() => mode(['--read-only', '--update-workspace-expected', '--why', 'x']), /互斥/)
  assert.throws(() => mode(['--update-workspace-expected', '--why', 'x'], { DSH_SNAPSHOT: 'replay' }), /互斥/)
})

test('--refresh-sidecars（vendor refresh 落地）：必须带 --why、与只读互斥、与另两种写模式可并用', () => {
  assert.deepEqual(mode(['--refresh-sidecars', '--why', 'notes/implemented/x.md']), {
    readOnly: false, updateExpected: false, updateWorkspaceExpected: false, refreshSidecars: true, why: 'notes/implemented/x.md',
  })
  assert.throws(() => mode(['--refresh-sidecars']), /--why/)
  assert.throws(() => mode(['--refresh-sidecars', '--why', '--scenario']), /--why/)
  assert.throws(() => mode(['--read-only', '--refresh-sidecars', '--why', 'x']), /互斥/)
  assert.throws(() => mode(['--refresh-sidecars', '--why', 'x'], { DSH_SNAPSHOT: 'replay' }), /互斥/)
  assert.deepEqual(mode(['--refresh-sidecars', '--update-expected', '--why', 'none']), {
    readOnly: false, updateExpected: true, updateWorkspaceExpected: false, refreshSidecars: true, why: 'none',
  })
})
