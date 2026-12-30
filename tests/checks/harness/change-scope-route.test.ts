// change-scope-route.test.ts — 验证 pre-commit 改动面路由器覆盖安全不变量、gates 台账一致性与分域窄跑。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSON_RATCHET_ROOTS } from '../../../checks/lib/harness/json-parse-ratchet.ts'
import {
  ALWAYS_VERIFY_GATES,
  CHECK_CONFIG_OWNER_EDGES,
  PRE_COMMIT_DIFF_ARGS,
  parseStagedPaths,
  routePreCommitScope,
} from '../../../checks/lib/harness/change-scope-route.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

test('staged path collection preserves both rename sides and NUL-separated paths', () => {
  assert.deepEqual(PRE_COMMIT_DIFF_ARGS, ['diff', '--cached', '--name-only', '--no-renames', '-z', '--diff-filter=ACMRD'])
  const paths = ['checks/lib/gates/old.ts', 'docs/new.ts', 'checks/run-gates/a\nb\t"\\.ts', 'checks/lib/gates/中.ts', 'checks/lib/gates/trailing .ts']
  assert.deepEqual(parseStagedPaths(`${paths.join('\0')}\0`), paths)
  assert.deepEqual(parseStagedPaths(''), [])
})

interface ScopePlan {
  mode: string
  stagedCount: number
  verifyGates: string[]
  testPatterns: string[]
  unroutedFiles: string[]
}

const planOf = (staged: string[], opts?: { existingFiles?: Set<string> }): ScopePlan => {
  const raw = routePreCommitScope(staged, opts)
  const rawPatterns: ReadonlyArray<unknown> = raw.testPatterns
  const testPatterns = rawPatterns.map((item) => {
    if (typeof item !== 'string') assert.fail(`expected string testPattern, got ${typeof item}`)
    return item
  })
  return {
    mode: raw.mode,
    stagedCount: raw.stagedCount,
    verifyGates: raw.verifyGates,
    testPatterns,
    unroutedFiles: raw.unroutedFiles,
  }
}

test('change-scope-route: 路由器声明的所有 verify 门禁均真实登记于 gates 台账且测试文件存在', () => {
  const ledgerText = readFileSync(join(ROOT, 'docs', 'reference', 'gates-ledger.generated.md'), 'utf8')
  const gateSet = new Set(
    [...ledgerText.matchAll(/^\|\s*`([^`]+)`\s*\|/gm)].map(m => m[1]),
  )
  assert.ok(gateSet.size >= 35, `gates-ledger.generated.md 解析到的门禁数过少（${gateSet.size}）`)
  const scenarios = [
    ['docs/policy.md'],
    ['notes/rejected/architecture/2026-09-30-workflow-adoption.md'],
    ['.agents/skills/archiving-a-note/SKILL.md'],
    ['packages/deep-research-pack/src/client/index.ts'],
    ['packages/deep-research-pack/presets/lead.patch.yml'],
    ['checks/verify/gates/f-repo.ts'],
    ['checks/verify/gates/c-notes.ts'],
    ['checks/lib/repo/note-tree.ts'],
    ['package.json'],
  ]
  for (const staged of scenarios) {
    const plan = planOf(staged)
    for (const g of plan.verifyGates) {
      assert.ok(gateSet.has(g), `${staged.join(',')} 路由到未登记门禁 ${g}`)
    }
    for (const pat of plan.testPatterns) {
      if (!pat.includes('*')) {
        assert.ok(existsSync(join(ROOT, pat)), `${staged.join(',')} 路由到不存在测试路径 ${pat}`)
      }
    }
  }
})

test('change-scope-route: 任何改动面均保留必跑安全门，纯文档改动仅触发文档域与文档测试', () => {
  const plan = planOf(['docs/policy.md', 'docs/guides/dev-loop.md'])
  assert.equal(plan.mode, 'docs-only')
  for (const gate of ALWAYS_VERIFY_GATES) {
    assert.ok(plan.verifyGates.includes(gate), `缺少核心安全门：${gate}`)
  }
  assert.ok(plan.verifyGates.includes('md-links'))
  assert.ok(!plan.verifyGates.includes('client-tokens'), '纯文档改动不应拉起 client CSS tokens')
  assert.ok(plan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'))
})

test('change-scope-route: checks/tools 改动带回门禁与守卫测试', () => {
  const plan = planOf(['checks/verify/gates/f-repo.ts'])
  assert.equal(plan.mode, 'scoped')
  assert.ok(plan.verifyGates.includes('docs-reference-fresh'))
  assert.ok(plan.verifyGates.includes('pack-lint'))
  assert.ok(plan.testPatterns.includes('tests/checks/harness/change-scope-route.test.ts'))
})

test('change-scope-route: 改根规则集配置路由 pack-lint（不误拉 md-links）；改 CI 工作流只路由 CI 契约', () => {
  for (const file of ['.oxlintrc.json', '.oxlintrc.staged.json']) {
    const plan = planOf([file])
    assert.ok(plan.verifyGates.includes('pack-lint'), `${file}: 必须仍路由 pack-lint`)
    assert.ok(!plan.verifyGates.includes('md-links'), `${file}: 规则集改动不应误拉 DOC_GATES（md-links）`)
  }
  for (const ciFile of ['.github/workflows/ci.yml', '.github/actions/setup-vendor/action.yml']) {
    const ciPlan = planOf([ciFile])
    assert.ok(ciPlan.verifyGates.includes('docs-reference-fresh'), `${ciFile}: 必须路由 docs-reference-fresh`)
    assert.ok(!ciPlan.verifyGates.includes('md-links'), `${ciFile}: 不应误拉 DOC_GATES`)
    assert.ok(!ciPlan.verifyGates.includes('pack-lint'), `${ciFile}: 不应误拉 pack-lint`)
    assert.ok(ciPlan.testPatterns.includes('tests/checks/test-infra/ci-workflow.test.ts'))
  }
})

test('change-scope-route: 空暂存区或未知路径回退仍保有完整 BASE_SANITY_TESTS，且 write-boundary 与 fixtures 精准路由', () => {
  for (const input of [[], ['unknown-unrouted-asset.bin']]) {
    const plan = planOf(input)
    assert.ok(plan.testPatterns.includes('tests/checks/repo/wide-suppress.test.ts'))
    assert.ok(plan.testPatterns.includes('tests/checks/test-infra/run-silent-core.test.ts'))
    assert.ok(plan.testPatterns.includes('tests/checks/harness/change-scope-route.test.ts'))
    assert.ok(plan.verifyGates.includes('no-wide-suppress'))
    assert.ok(plan.verifyGates.includes('secrets-untracked'))
  }
  const emptyPlan = planOf([])
  assert.equal(emptyPlan.mode, 'empty')

  const hookPlan = planOf(['tools/hooks/write-boundary-check.ts'])
  assert.ok(hookPlan.testPatterns.includes('tests/checks/harness/write-boundary.test.ts'))

  const evalPlan = planOf(['tests/fixtures/agent-eval/cases.json'])
  assert.ok(evalPlan.testPatterns.includes('tests/run/probes/agent-eval.spec.ts'))

  const vendorFixPlan = planOf(['tests/fixtures/vendor-artifacts/ok/vendor/dsh/apps/web/dist/index.html'])
  assert.ok(vendorFixPlan.testPatterns.includes('tests/run/harness/vendor-artifacts.spec.ts'))
})

test('change-scope-route: staged tests/vendor/** 与 subdomain 生产源码精准路由入 pre-commit（Issue 1）', () => {
  const plan = planOf(['tests/vendor/bundle-composition.vendor.spec.ts'])
  assert.ok(
    plan.testPatterns.includes('tests/vendor/bundle-composition.vendor.spec.ts'),
    'vitest.config.ts 已共享 tsconfigPaths，staged tests/vendor/** 必须进 pre-commit 实跑',
  )
  const mixed = planOf(['tests/run/harness/replay-request.spec.ts', 'tests/vendor/export-shape.vendor.spec.ts'])
  assert.ok(mixed.testPatterns.includes('tests/run/harness/replay-request.spec.ts'), '普通 spec 不被影响')
  assert.ok(mixed.testPatterns.includes('tests/vendor/export-shape.vendor.spec.ts'), 'vendor spec 同步入列')

  const guardsPlan = planOf(['packages/deep-research-pack/src/guards/policy.ts'])
  assert.ok(guardsPlan.testPatterns.includes('tests/pack/guards/*.spec.{mjs,ts,tsx}'))
  assert.ok(guardsPlan.testPatterns.includes('tests/run/gates/verdict-audit.spec.ts'))
  assert.ok(guardsPlan.testPatterns.includes('tests/vendor/patch-targets-parity.vendor.spec.ts'))
  assert.ok(guardsPlan.testPatterns.includes('tests/pack/contract/host-tool-pipeline.spec.ts'))

  const gatesPlan = planOf(['checks/lib/gates/verdict-audit-core.ts'])
  assert.ok(gatesPlan.testPatterns.includes('tests/run/gates/*.spec.{mjs,ts,tsx}'))

  const channelPlan = planOf(['checks/lib/channel/run-driver-core.ts'])
  assert.ok(channelPlan.testPatterns.includes('tests/run/channel/*.spec.{mjs,ts,tsx}'))

  const presetPlan = planOf(['packages/deep-research-pack/presets/lead.patch.yml'])
  assert.ok(presetPlan.testPatterns.includes('tests/vendor/*.vendor.spec.{mjs,ts}'))
})

test('EXP-003 change-scope-route: notes/** 路由 note-integrity；pack scripts/** 路由 tests/pack/scripts/*.spec.mjs', () => {
  const notePlan = planOf(['notes/implemented/process/2026-11-30-foo.md', 'notes/archived/manifest.json'])
  assert.ok(notePlan.verifyGates.includes('note-integrity'), 'notes/** 改动须触发 note-integrity')
  const scriptPlan = planOf(['packages/deep-research-pack/scripts/doctor.mjs'])
  assert.ok(
    scriptPlan.testPatterns.some(p => p.startsWith('tests/pack/scripts/*.spec.')),
    'pack scripts/** 须路由 tests/pack/scripts/*.spec.*',
  )
})

test('change-scope-route: 改 packages/deep-research-pack/src/** 在 pre-commit 自动带 semantic-guardrails，其他面不误拉', () => {
  for (const srcFile of [
    'packages/deep-research-pack/src/index.ts',
    'packages/deep-research-pack/src/client/index.ts',
    'packages/deep-research-pack/src/guards/index.ts',
  ]) {
    const plan = planOf([srcFile])
    assert.ok(plan.testPatterns.includes('tests/checks/repo/semantic-guardrails.test.ts'), `${srcFile} 必须路由 semantic-guardrails`)
  }
  for (const nonSrcFile of [
    'packages/deep-research-pack/presets/lead.patch.yml',
    'packages/deep-research-pack/content/manual.md',
    'docs/policy.md',
    'checks/verify/gates/c-notes.ts',
    'tools/env.sh',
  ]) {
    const plan = planOf([nonSrcFile])
    assert.equal(plan.testPatterns.includes('tests/checks/repo/semantic-guardrails.test.ts'), false, `${nonSrcFile} 不应拉起 semantic-guardrails`)
  }
})

for (const root of JSON_RATCHET_ROOTS) {
  test(`change-scope-route: 棘轮扫描域 ${root} 路由轻量守卫`, () => {
    const file = `${root}/nested/example.ts`
    assert.ok(planOf([file]).testPatterns.includes('tests/checks/harness/no-raw-json-parse.test.ts'), `${file} 必须路由 JSON 棘轮`)
  })
}

test('change-scope-route: 棘轮扫描域之外的 shared 与相似前缀不触发 semantic-guardrails', () => {
  for (const file of ['checks/lib/shared/frontmatter.ts', 'checks/lib/gates-extra/example.ts', 'checks/run-gates-extra/example.ts']) {
    assert.equal(planOf([file]).testPatterns.includes('tests/checks/repo/semantic-guardrails.test.ts'), false, `${file} 不应因棘轮路由触发`)
    assert.equal(planOf([file]).testPatterns.includes('tests/checks/harness/no-raw-json-parse.test.ts'), false, `${file} 不应路由 JSON 棘轮`)
  }
})

test('change-scope-route: 棘轮本体改动也运行其快速回归', () => {
  assert.ok(planOf(['checks/lib/harness/json-parse-ratchet.ts']).testPatterns.includes('tests/checks/harness/no-raw-json-parse.test.ts'))
})

test('change-scope-route: 单改 .rgignore 或 docs/testing.md 路由 docs-consistency 且不再路由已退役的 decisions-now/doc-drefs', () => {
  for (const file of ['.rgignore', 'docs/testing.md']) {
    const plan = planOf([file])
    assert.ok(
      plan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'),
      `${file} 改动必须路由 docs-consistency`,
    )
    assert.equal(plan.testPatterns.includes('tests/checks/repo/decisions-now.test.mjs'), false)
    assert.equal(plan.verifyGates.includes('doc-drefs'), false)
  }
})

test('change-scope-route: notes/** 与 c-notes / note-tree 路由 note-integrity 与单测', () => {
  for (const noteCode of ['checks/lib/repo/note-tree.ts', 'checks/verify/gates/c-notes.ts']) {
    const p = planOf([noteCode])
    assert.ok(p.verifyGates.includes('note-integrity'), `${noteCode} 必须路由 note-integrity 门禁`)
    assert.ok(p.testPatterns.includes('tests/checks/repo/note-tree.test.ts'), `${noteCode} 必须路由 note-tree.test.ts`)
  }
  const devSkillPlan = planOf(['.agents/skills/archiving-a-note/SKILL.md'])
  assert.ok(devSkillPlan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'), '.agents/skills/ 仍须路由 docs-consistency')
})

test('change-scope-route: release-version 常驻（post-tag 的 checks/docs-only 提交也拦）', () => {
  assert.ok(ALWAYS_VERIFY_GATES.includes('release-version'), 'ALWAYS_VERIFY_GATES 必须常驻 release-version')
  for (const staged of [
    ['checks/lib/harness/change-scope-route.ts'],
    ['docs/policy.md'],
    ['tests/checks/harness/change-scope-route.test.ts'],
  ]) {
    const plan = planOf(staged)
    assert.ok(plan.verifyGates.includes('release-version'), `${staged.join(',')} 必须路由 release-version`)
  }
})

test('change-scope-route: ALWAYS_VERIFY_GATES 常驻包含 vendor-pin 与 vendor-clean；改 vendor/dsh 或 .gitmodules 路由全套 vendor 对齐门', () => {
  assert.ok(ALWAYS_VERIFY_GATES.includes('vendor-pin'), 'ALWAYS_VERIFY_GATES 必须常驻 vendor-pin')
  assert.ok(ALWAYS_VERIFY_GATES.includes('vendor-clean'), 'ALWAYS_VERIFY_GATES 必须常驻 vendor-clean')

  for (const target of ['vendor/dsh', '.gitmodules']) {
    const plan = planOf([target])
    for (const gate of ['vendor-pin', 'vendor-clean', 'pack-bundle-compat', 'docs-reference-fresh', 'repo-conventions', 'vendor-links']) {
      assert.ok(plan.verifyGates.includes(gate), `${target} 改动必须路由 ${gate}`)
    }
  }
})

test('change-scope-route: 根目录白名单常驻（任意新增根条目都可能出现），改登记簿/判据拉起负控单测', () => {
  assert.ok(ALWAYS_VERIFY_GATES.includes('root-layout'), 'ALWAYS_VERIFY_GATES 必须常驻 root-layout')
  for (const target of ['checks/root-layout.json', 'checks/lib/repo/root-layout.ts']) {
    const plan = planOf([target])
    assert.ok(plan.verifyGates.includes('root-layout'), `${target} 改动必须路由 root-layout`)
    assert.ok(plan.testPatterns.includes('tests/checks/repo/root-layout.test.ts'), `${target} 改动必须路由 root-layout.test.ts`)
  }
})

test('change-scope-route: 改 src/client/** 必须路由嵌套子目录 tests/cockpit/client/**/*.spec.{mjs,ts,tsx} 与 pack-deps 门禁', () => {
  const plan = planOf(['packages/deep-research-pack/src/client/research-final/BriefView.tsx'])
  assert.ok(plan.verifyGates.includes('pack-deps'), 'pack 改动必须路由 pack-deps 门禁')
  assert.ok(
    plan.testPatterns.includes('tests/cockpit/client/**/*.spec.{mjs,ts,tsx}'),
    `client 改动必须路由嵌套子目录 glob，当前=${JSON.stringify(plan.testPatterns)}`,
  )
  assert.equal(plan.testPatterns.includes('tests/cockpit/client/*.spec.mjs'), false, '禁止单星 glob 漏跑子目录测试')
  assert.equal(plan.testPatterns.includes('tests/cockpit/client/*.spec.{mjs,ts,tsx}'), false, '禁止单星 glob 漏跑子目录测试')
  assert.equal(plan.testPatterns.includes('tests/checks/test-infra/client-surface.test.ts'), false, '不得再路由已退役的 client-surface')
})

test('change-scope-route: 过渡期 existingFiles 含 .ts/.tsx 时自动解析到 TS 测试且保留排除逻辑', () => {
  const existing = new Set([
    'tests/checks/repo/docs-consistency.test.ts',
    'tests/checks/repo/docs-reference.test.ts',
    'tests/checks/shared/runtime-layout.test.ts',
    'tests/pack/doctor.spec.ts',
    'tests/vendor/export-shape.vendor.spec.ts',
  ])
  const docPlan = planOf(['docs/policy.md'], { existingFiles: existing })
  assert.ok(docPlan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'))
  const mixed = planOf(['tests/pack/doctor.spec.ts', 'tests/vendor/export-shape.vendor.spec.ts'], { existingFiles: existing })
  assert.ok(mixed.testPatterns.includes('tests/pack/doctor.spec.ts'))
  assert.ok(mixed.testPatterns.includes('tests/vendor/export-shape.vendor.spec.ts'))
})

test('change-scope-route: 改 tests/** 路由 pack-lint；改 src/** 路由 module-entrypoint-graph', () => {
  const testOnly = planOf(['tests/pack/doctor.spec.mjs'])
  assert.ok(testOnly.verifyGates.includes('pack-lint'), 'tests/** 改动必须路由 pack-lint')
  const srcPlan = planOf(['packages/deep-research-pack/src/index.ts'])
  assert.ok(srcPlan.testPatterns.includes('tests/checks/repo/module-entrypoint-graph.test.ts'), 'pack src/** 改动必须路由 module-entrypoint-graph')
  for (const scanned of [
    'mcp/src/service.ts',
    'checks/verify/gates/f-repo.ts',
    'tests/pack/doctor.spec.ts',
  ]) {
    assert.ok(
      planOf([scanned]).testPatterns.includes('tests/checks/repo/module-entrypoint-graph.test.ts'),
      `${scanned} 改动必须路由 module-entrypoint-graph`,
    )
  }
})

test('checks/*.json owner 配置改动与盘面穷举一致', () => {
  // owner 边穷举：盘上每个 checks/*.json 都必须登记 owner 门禁/直测（新增配置不登记 = 红）。
  const onDisk = readdirSync(join(ROOT, 'checks')).filter(f => f.endsWith('.json')).map(f => `checks/${f}`).sort()
  assert.deepEqual(
    CHECK_CONFIG_OWNER_EDGES.map(edge => edge.path).sort(),
    onDisk,
    'checks/*.json 与 owner 边表不一致——新增/删除 owner 配置必须同步登记',
  )
  for (const edge of CHECK_CONFIG_OWNER_EDGES) {
    const plan = planOf([edge.path])
    for (const gate of edge.gates) {
      assert.ok(plan.verifyGates.includes(gate), `${edge.path} 改动必须路由 ${gate}`)
    }
    for (const stem of edge.tests) {
      assert.ok(plan.testPatterns.includes(`${stem}.ts`), `${edge.path} 改动必须带契约测试 ${stem}.ts`)
    }
  }
})

// 负例留证 2026-12-21：mcp/ 刚合入时不在 change-scope-route 中，改 mcp/src/service.ts 掉入未知桶；
// 全仓遍历零未知桶守卫确保任意新增目录/包/配置脱离 commit 路由即红。
test('mcp/** 精准路由 + 全仓零未知兜底桶完整性（含未知文件负控）', () => {
  const mcpSrc = planOf(['mcp/src/service.ts'])
  assert.equal(mcpSrc.mode, 'scoped')
  assert.deepEqual(mcpSrc.unroutedFiles, [])
  assert.ok(mcpSrc.verifyGates.includes('pack-lint'), 'mcp/src 改动必须路由 pack-lint')
  assert.ok(mcpSrc.testPatterns.includes('mcp/tests/unit/*.spec.ts'), 'mcp/src 改动必须路由 mcp 单元测试')
  assert.ok(mcpSrc.testPatterns.includes('tests/checks/repo/semantic-guardrails.test.ts'), 'mcp/src 改动必须路由 semantic-guardrails')

  const mcpTest = planOf(['mcp/tests/unit/hitl-resolver.spec.ts'])
  assert.ok(mcpTest.testPatterns.includes('mcp/tests/unit/hitl-resolver.spec.ts'))
  assert.deepEqual(mcpTest.unroutedFiles, [])

  const mcpPkg = planOf(['mcp/package.json'])
  assert.ok(mcpPkg.verifyGates.includes('pack-lint'))
  assert.deepEqual(mcpPkg.unroutedFiles, [])

  // 负控：未知路径必须进入 unroutedFiles
  assert.deepEqual(planOf(['unknown-unrouted-asset.bin']).unroutedFiles, ['unknown-unrouted-asset.bin'])

  // 全仓零未知桶（跳过运行态/生成产物/submodule/node_modules）
  const skipDirs = new Set(['.git', '.pi', '.pnpm-store', 'node_modules', 'vendor', 'runtime', 'research-workspace', '_tmp'])
  const skipPrefixes = ['packages/deep-research-pack/lib/', 'mcp/lib/', 'tests/fixtures/_tmp/']
  const allFiles: string[] = []
  const walk = (absDir: string, relDir: string): void => {
    for (const ent of readdirSync(absDir, { withFileTypes: true })) {
      if (skipDirs.has(ent.name)) continue
      const rel = relDir === '' ? ent.name : `${relDir}/${ent.name}`
      if (skipPrefixes.some(prefix => rel.startsWith(prefix))) continue
      if (rel === '_dist/build-manifest.json') continue
      const abs = join(absDir, ent.name)
      if (ent.isDirectory()) walk(abs, rel)
      else if (ent.isFile() && ent.name !== '.DS_Store' && !ent.name.endsWith('.tgz')) allFiles.push(rel)
    }
  }
  walk(ROOT, '')
  assert.ok(allFiles.length >= 200, `防空语料：扫描文件数过少（${allFiles.length}）`)
  const unrouted = planOf(allFiles).unroutedFiles
  assert.deepEqual(unrouted, [], `以下仓内文件掉入 change-scope-route 未知兜底桶：\n${unrouted.join('\n')}`)
})

test('type-escape-baseline routes its consumer tests in scoped pre-commit', () => {
  assert.ok(routePreCommitScope(['checks/type-escape-baseline.json']).testPatterns.includes('tests/checks/repo/type-escape-ledger.test.ts'))
})

// 负例留证 2026-12-30：破壁 #2 — 全部 7 个类型逃逸扫描根改动必须路由 type-escape-ledger.test.ts，排除非源码与 fixtures。
test('change-scope-route: 全部 7 个类型逃逸扫描根均路由 type-escape-ledger.test.ts', () => {
  const scannedSamples = [
    'packages/deep-research-pack/src/foo.ts',
    'mcp/src/foo.ts',
    'mcp/tests/unit/foo.spec.ts',
    'checks/lib/gates/foo.ts',
    'probes/behavior/foo.ts',
    'tools/test/foo.ts',
    'tests/pack/foo.spec.ts',
    'tests/pack/foo.spec.tsx',
    'checks/lib/repo/type-escape-ledger.ts',
  ]
  for (const file of scannedSamples) {
    assert.ok(
      planOf([file]).testPatterns.includes('tests/checks/repo/type-escape-ledger.test.ts'),
      `${file} 必须路由 type-escape-ledger.test.ts`,
    )
  }
  for (const excluded of [
    'docs/policy.md',
    'tests/fixtures/foo.ts',
    'packages/deep-research-pack/src/types.d.ts',
    'packages/deep-research-pack/lib/index.js',
  ]) {
    assert.equal(
      planOf([excluded]).testPatterns.includes('tests/checks/repo/type-escape-ledger.test.ts'),
      false,
      `${excluded} 不应误拉 type-escape-ledger.test.ts`,
    )
  }
})
