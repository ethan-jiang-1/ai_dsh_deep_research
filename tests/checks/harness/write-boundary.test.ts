// write-boundary.test.ts — 原生 Git pre-commit 写边界守卫单测（无 .claude/ 依赖，先红后绿）。
//
// 反证：未实现 checks/lib/harness/write-boundary.ts 前运行本文件必红（ERR_MODULE_NOT_FOUND）；
// 若放开 dirty vendor/dsh、notes/archived 历史改写、凭据文件或 .claude/CLAUDE.md 入库 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluateStagedWriteBoundary, parseNameStatusOutput, submodulePinnedCommitOf } from '../../../checks/lib/harness/write-boundary.ts'

test('write-boundary 拦截 vendor/dsh 脏修改、历史归档 Note 篡改、凭据与 .claude/CLAUDE.md 入库', () => {
  const dirtyVendor = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'M', path: 'docs/policy.md' }],
    vendorDirty: ' M packages/core/tools/src/index.ts',
  })
  assert.equal(dirtyVendor.ok, false)
  assert.match(dirtyVendor.reasons.join('\n'), /vendor\/dsh/)

  const stagedVendorBump = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'M', path: 'vendor/dsh' }],
    vendorDirty: '',
  })
  assert.equal(stagedVendorBump.ok, false)
  assert.match(stagedVendorBump.reasons.join('\n'), /vendor\/dsh/)

  const modifyArchived = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'M', path: 'notes/archived/process/2026-10-07-runtime-scripts-layout.md' }],
    vendorDirty: '',
  })
  assert.equal(modifyArchived.ok, false)
  assert.match(modifyArchived.reasons.join('\n'), /notes\/archived/)

  const deleteArchived = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'D', path: 'notes/archived/process/2026-10-07-runtime-scripts-layout.md' }],
    vendorDirty: '',
  })
  assert.equal(deleteArchived.ok, false)

  const secretStage = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'A', path: '.env.production' },
      { status: 'A', path: 'secret.credentials.yml' },
      { status: 'A', path: 'deploy.pem' },
    ],
    vendorDirty: '',
  })
  assert.equal(secretStage.ok, false)
  assert.equal(secretStage.reasons.length, 3)
  assert.match(secretStage.reasons.join('\n'), /credentials|\.env/i)

  const claudeArtifacts = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'A', path: '.claude/hooks.json' },
      { status: 'A', path: 'CLAUDE.md' },
    ],
    vendorDirty: '',
  })
  assert.equal(claudeArtifacts.ok, false)
  assert.match(claudeArtifacts.reasons.join('\n'), /\.claude/)
  assert.match(claudeArtifacts.reasons.join('\n'), /CLAUDE\.md/)
})

test('write-boundary 放行正常研发改动、合法归档迁移与 .env.example；parseNameStatusOutput 解析重命名', () => {
  const parsed = parseNameStatusOutput([
    'R100\tnotes/implemented/2026-10-01-foo.md\tnotes/archived/2026-10-01-foo.md',
    'M\tnotes/archived/AGENTS.md',
    'A\t.env.example',
    'M\tpackages/deep-research-pack/src/guards/policy.ts',
  ].join('\n'))

  assert.equal(parsed.length, 4)
  assert.deepEqual(parsed[0], {
    status: 'R',
    oldPath: 'notes/implemented/2026-10-01-foo.md',
    path: 'notes/archived/2026-10-01-foo.md',
  })

  const ok = evaluateStagedWriteBoundary({ stagedEntries: parsed, vendorDirty: '' })
  assert.equal(ok.ok, true, `合法变更不应被拦：${ok.reasons.join('；')}`)

  const allowedBump = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'M', path: 'vendor/dsh' },
      { status: 'M', path: '.gitmodules' },
    ],
    vendorDirty: '',
    allowVendorPinBump: true,
  })
  assert.equal(allowedBump.ok, true)
})

test('vendor/dsh 绝对只读守卫：dirty 子模块、子路径文件与未授权 .gitmodules 即使带 ALLOW_VENDOR_PIN_BUMP=1 也受约束', () => {
  const dirtyEvenWithBump = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'M', path: 'vendor/dsh' }],
    vendorDirty: ' M apps/cli/src/bin.ts',
    allowVendorPinBump: true,
  })
  assert.equal(dirtyEvenWithBump.ok, false, 'ALLOW_VENDOR_PIN_BUMP=1 绝不能豁免 vendor/dsh 工作树未提交改动')
  assert.match(dirtyEvenWithBump.reasons.join('\n'), /只读铁律/)

  const subpathEvenWithBump = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'A', path: 'vendor/dsh/README.md' }],
    vendorDirty: '',
    allowVendorPinBump: true,
  })
  assert.equal(subpathEvenWithBump.ok, false, '绝不允许向 vendor/dsh/ 子路径直接暂存文件')
  assert.match(subpathEvenWithBump.reasons.join('\n'), /vendor\/dsh\//)

  const gitmodulesWithoutBump = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'M', path: '.gitmodules' }],
    vendorDirty: '',
  })
  assert.equal(gitmodulesWithoutBump.ok, false, '未经 ALLOW_VENDOR_PIN_BUMP=1 不得暂存 .gitmodules 改动')
  assert.match(gitmodulesWithoutBump.reasons.join('\n'), /\.gitmodules/)
})

test('EXP-002 write-boundary 拦截把冻结 Note 用 git mv 移出 notes/archived/', () => {
  const movedOut = evaluateStagedWriteBoundary({
    stagedEntries: parseNameStatusOutput('R100\tnotes/archived/process/2026-10-07-x.md\tnotes/implemented/process/2026-10-07-x.md'),
    vendorDirty: '',
  })
  assert.equal(movedOut.ok, false, '未经 ALLOW_ARCHIVED_EDIT=1 不得将 archived Note 移出归档区')
  assert.match(movedOut.reasons.join('\n'), /notes\/archived\//)
})


// 负例留证 2026-12-20：BUG-865——修复前 `git mv .gitmodules .gitmodules.bak` / `git mv vendor/dsh vendor/dsh2`
// 的 R100 oldPath 完全不被写边界检查 → ok:true；修复后 oldPath 也触发 vendor/dsh 只读铁律。
test('BUG-865：rename/copy 的 oldPath 为 vendor/dsh 或 .gitmodules 同样拦（无 ALLOW 不可绕过）', () => {
  for (const entry of [
    { status: 'R100', oldPath: '.gitmodules', path: '.gitmodules.bak' },
    { status: 'R100', oldPath: 'vendor/dsh', path: 'vendor/dsh2' },
    { status: 'C100', oldPath: 'vendor/dsh', path: 'vendor/dsh-copy' },
  ]) {
    const r = evaluateStagedWriteBoundary({ stagedEntries: [entry], vendorDirty: '' })
    assert.equal(r.ok, false, `oldPath ${entry.oldPath} → ${entry.path} 必须拦`)
    assert.match(r.reasons.join('\n'), /只读铁律/)
  }
  const allowed = evaluateStagedWriteBoundary({
    stagedEntries: [{ status: 'R100', oldPath: 'vendor/dsh', path: 'vendor/dsh2' }],
    vendorDirty: '',
    allowVendorPinBump: true,
  })
  assert.equal(allowed.ok, true, '显式 ALLOW_VENDOR_PIN_BUMP=1 是唯一授权口')
})

// 负例留证 2026-12-20：BUG-865——`git submodule status` 不加 --cached 时 `+` 表示 index 与
// worktree 不一致；旧正则 /^[-+ ]?/ 把 `+` 剥掉只看 SHA → index gitlink 篡改三连门全绿。
test('BUG-865：submodule pin 取 --cached index，且 + / - / U 前缀一律视为不可信', () => {
  const pin = '22a53e17f6b4c38096bfa655da76c46f2f9887b3'
  assert.equal(submodulePinnedCommitOf(` ${pin} vendor/dsh (tag)\n`), pin)
  assert.equal(submodulePinnedCommitOf(`+${pin} vendor/dsh (tag)\n`), null)
  assert.equal(submodulePinnedCommitOf(`-${pin} vendor/dsh (tag)\n`), null)
  assert.equal(submodulePinnedCommitOf(`U${pin} vendor/dsh (tag)\n`), null)
  assert.equal(submodulePinnedCommitOf(''), null)
  const source = readFileSync(join(process.cwd(), 'checks/verify/gates/d-vendor.ts'), 'utf8')
  const cachedCalls = source.match(/\['submodule', 'status', '--cached', 'vendor\/dsh'\]/g) ?? []
  assert.equal(cachedCalls.length, 1, 'vendor-pin 必须走 --cached index gitlink（pin-agreement 已于 Wave 1 退役）')
})

// 负例留证 2026-12-22：BUG-1061 — write-boundary 拦截大小写变体、私钥 .env.example 后缀与直接 A 进 notes/archived/。
test('BUG-1061 evaluateStagedWriteBoundary：拦截 claude.md、.ENVRC、prod.key.env.example 与无 oldPath 直接 A 进 notes/archived/', () => {
  const res = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'A', path: 'claude.md' },
      { status: 'A', path: '.ENVRC' },
      { status: 'A', path: 'prod.key.env.example' },
      { status: 'A', path: 'notes/archived/decisions/2026-12-22-fake.md' },
    ],
    vendorDirty: '',
    allowVendorPinBump: false,
  })
  assert.equal(res.ok, false)
  assert.equal(res.reasons.length, 4, `四条绕过必须全部拦截：${JSON.stringify(res.reasons)}`)

  // 正控：.env.example 模板与合法 git mv 归档仍放行
  const ok = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'A', path: '.env.example' },
      { status: 'R', oldPath: 'notes/implemented/decisions/2026-12-22-real.md', path: 'notes/archived/decisions/2026-12-22-real.md' },
    ],
    vendorDirty: '',
    allowVendorPinBump: false,
  })
  assert.equal(ok.ok, true, JSON.stringify(ok.reasons))
})

// 负例留证 2026-12-23：BUG-1120 — -z NUL 解析、收紧 isSafeEnvExample、扩展私钥模式、vendor/dsh 大小写无关。
test('BUG-1120 write-boundary：解析 -z NUL 路径，拦截 prod-secrets.env.example/.npmrc/id_rsa/Vendor/dsh', () => {
  const res = evaluateStagedWriteBoundary({
    stagedEntries: [
      { status: 'A', path: 'prod-secrets.env.example' },
      { status: 'A', path: '.npmrc' },
      { status: 'A', path: 'id_rsa' },
      { status: 'A', path: 'Vendor/dsh/evil.ts' },
      { status: 'A', path: 'dir/"evil\t.env' },
    ],
    vendorDirty: '',
    allowVendorPinBump: false,
  })
  assert.equal(res.ok, false)
  assert.equal(res.reasons.length, 5, `五类绕过必须全部拦截：${JSON.stringify(res.reasons)}`)

  const nulParsed = parseNameStatusOutput('A\0dir/"quote\t.env\0R100\0old name.md\0new name.md\0')
  assert.deepEqual(nulParsed, [
    { status: 'A', path: 'dir/"quote\t.env' },
    { status: 'R', oldPath: 'old name.md', path: 'new name.md' },
  ])
})

// 负例留证 2026-12-23：BUG-1196 — ARCHIVED_NOTE_RE 对 macOS APFS 大小写不敏感。
test('BUG-1196: write-boundary ARCHIVED_NOTE_RE is case-insensitive for macOS APFS', () => {
  const r = evaluateStagedWriteBoundary({ stagedEntries: [{ status: 'M', path: 'Notes/Archived/process/2026-01-01-foo.md' }] })
  assert.equal(r.ok, false)
})
