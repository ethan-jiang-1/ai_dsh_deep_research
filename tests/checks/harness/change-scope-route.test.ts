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
  HEAVY_TYPECHECKER_TESTS,
  routePreCommitScope,
} from '../../../checks/lib/harness/change-scope-route.ts'
import { PRE_COMMIT_DIFF_ARGS, parseStagedPaths } from '../../../checks/lib/harness/pre-commit-paths.ts'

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
  assert.ok(gateSet.size >= 50, 'gates-ledger.generated.md 解析到的门禁数过少')
  const scenarios = [
    ['docs/policy.md'],
    ['notes/rejected/architecture/2026-09-30-workflow-adoption.md'],
    ['.agents/skills/archiving-a-note/SKILL.md'],
    ['packages/deep-research-pack/src/client/index.ts'],
    ['packages/deep-research-pack/presets/lead.patch.yml'],
    ['checks/verify/gates/f-repo.ts'],
    ['checks/verify/gates/c-notes.ts'],
    ['checks/lib/repo/note-owner.ts'],
    ['checks/lib/repo/backlog-liveness.ts'],
    ['checks/lib/repo/staged-change-pairing.ts'],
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
  assert.ok(!plan.testPatterns.some(p => HEAVY_TYPECHECKER_TESTS.has(p)), '本地 pre-commit 不应直接拉起重型 TS Compiler')
})

test('change-scope-route: checks/tools 改动带回门禁与脚本守卫，跳过重型全仓 AST 扫描', () => {
  const plan = planOf(['checks/verify/gates/f-repo.ts', 'tests/checks/repo/scripts-typecheck.test.ts'])
  assert.equal(plan.mode, 'scoped')
  assert.ok(plan.verifyGates.includes('gate-ledger-sync'))
  assert.ok(plan.verifyGates.includes('pack-lint'))
  assert.ok(plan.testPatterns.includes('tests/checks/harness/verify-gates.test.ts'))
  assert.ok(!plan.testPatterns.includes('tests/checks/repo/scripts-typecheck.test.ts'))
})

test('change-scope-route: 改根规则集配置必须路由 lint-rule-fingerprint（不误拉 md-links）；改 CI 工作流只路由 CI 契约与 call-surface', () => {
  for (const file of ['.oxlintrc.json', '.oxlintrc.staged.json']) {
    const plan = planOf([file])
    assert.ok(plan.verifyGates.includes('pack-lint'), `${file}: 必须仍路由 pack-lint`)
    assert.ok(plan.verifyGates.includes('lint-rule-fingerprint'), `${file}: 规则集改动必须路由指纹门禁（否则放宽规则只在 CI 才现形）`)
    assert.ok(!plan.verifyGates.includes('md-links'), `${file}: 规则集改动不应误拉 DOC_GATES（md-links）`)
    assert.ok(plan.testPatterns.includes('tests/checks/repo/lint-rule-fingerprint.test.ts'), `${file}: 必须带上指纹核的直测`)
  }
  for (const ciFile of ['.github/workflows/ci.yml', '.github/actions/setup-vendor/action.yml']) {
    const ciPlan = planOf([ciFile])
    assert.ok(ciPlan.verifyGates.includes('call-surface'), `${ciFile}: 必须路由 call-surface`)
    assert.ok(!ciPlan.verifyGates.includes('md-links'), `${ciFile}: 不应误拉 DOC_GATES`)
    assert.ok(!ciPlan.verifyGates.includes('pack-lint'), `${ciFile}: 不应误拉 pack-lint`)
    assert.ok(ciPlan.testPatterns.includes('tests/checks/test-infra/ci-workflow.test.ts'))
    assert.ok(ciPlan.testPatterns.includes('tests/checks/test-infra/model-workflow.test.ts'))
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

  const ledgerPlan = planOf(['tests/fixtures/escape-ledger/ledger.json'])
  assert.ok(ledgerPlan.testPatterns.includes('tests/checks/repo/escape-ledger.test.ts'))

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

test('EXP-003 change-scope-route: notes/** 带齐 note-owner 与 note-seal；pack scripts/** 路由 tests/pack/scripts/*.spec.mjs', () => {
  const notePlan = planOf(['notes/implemented/process/2026-11-30-foo.md', 'notes/archived/manifest.json'])
  assert.ok(notePlan.verifyGates.includes('note-owner'), 'notes/** 改动须触发 note-owner')
  assert.ok(notePlan.verifyGates.includes('note-seal'), 'notes/** 改动须触发 note-seal')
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

test('change-scope-route: 随包 SKILL.md 路由 skill-golden，.agents/skills/ 仅路由 dev-skill-format/docs；c-notes / note-owner / backlog-liveness / staged-change-pairing 路由各自门禁与单测', () => {
  const runtimeSkillPlan = planOf(['packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md'])
  assert.ok(runtimeSkillPlan.testPatterns.includes('tests/checks/shared/skill-golden.test.ts'), '随包 SKILL.md 必须路由 skill-golden')

  const devSkillPlan = planOf(['.agents/skills/archiving-a-note/SKILL.md'])
  assert.equal(devSkillPlan.testPatterns.includes('tests/checks/shared/skill-golden.test.ts'), false, '.agents/skills/ 不再路由 skill-golden')
  assert.ok(devSkillPlan.verifyGates.includes('dev-skill-format'), '.agents/skills/ 仍须路由 dev-skill-format')
  assert.ok(devSkillPlan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'), '.agents/skills/ 仍须路由 docs-consistency')

  for (const noteCode of ['checks/lib/repo/note-owner.ts', 'checks/verify/gates/c-notes.ts']) {
    const p = planOf([noteCode])
    assert.ok(p.verifyGates.includes('note-owner'), `${noteCode} 必须路由 note-owner 门禁`)
    assert.ok(p.testPatterns.includes('tests/checks/repo/note-owner.test.ts'), `${noteCode} 必须路由 note-owner.test.mjs`)
    assert.ok(p.testPatterns.includes('tests/checks/shared/note-scan.test.ts'), `${noteCode} 必须路由 shared/note-scan.test.mjs`)
  }

  for (const backlogCode of ['checks/lib/repo/backlog-liveness.ts', 'checks/lib/repo/staged-change-pairing.ts']) {
    const p = planOf([backlogCode])
    assert.ok(p.verifyGates.includes('backlog-liveness'), `${backlogCode} 必须路由 backlog-liveness 门禁`)
    assert.ok(p.testPatterns.includes('tests/checks/repo/backlog-liveness.test.ts'), `${backlogCode} 必须路由 backlog-liveness.test.mjs`)
    assert.ok(p.testPatterns.includes('tests/checks/repo/staged-change-pairing.test.ts'), `${backlogCode} 必须路由 staged-change-pairing.test.mjs`)
  }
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
    for (const gate of ['vendor-pin', 'vendor-clean', 'pin-agreement', 'align-ledger', 'discipline-na-trigger', 'discipline-state-vocab', 'pack-bundle-compat', 'gate-ledger-sync']) {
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
  assert.ok(plan.testPatterns.includes('tests/checks/test-infra/test-surface.test.ts'), 'client 改动必须路由 test-surface')
  assert.equal(plan.testPatterns.includes('tests/checks/test-infra/client-surface.test.ts'), false, '不得再路由已退役的 client-surface')
})

test('change-scope-route: 过渡期 existingFiles 含 .ts/.tsx 时自动解析到 TS 测试且保留排除逻辑', () => {
  const existing = new Set([
    'tests/checks/repo/docs-consistency.test.ts',
    'tests/checks/repo/navigability-contract.test.ts',
    'tests/checks/repo/docs-reference.test.ts',
    'tests/checks/shared/runtime-layout.test.ts',
    'tests/pack/doctor.spec.ts',
    'tests/vendor/export-shape.vendor.spec.ts',
    'tests/checks/repo/test-placement.test.ts',
    'tests/checks/repo/no-unknown-casts.test.ts',
  ])
  const docPlan = planOf(['docs/policy.md'], { existingFiles: existing })
  assert.ok(docPlan.testPatterns.includes('tests/checks/repo/docs-consistency.test.ts'))
  const mixed = planOf(['tests/pack/doctor.spec.ts', 'tests/vendor/export-shape.vendor.spec.ts'], { existingFiles: existing })
  assert.ok(mixed.testPatterns.includes('tests/pack/doctor.spec.ts'))
  assert.ok(mixed.testPatterns.includes('tests/vendor/export-shape.vendor.spec.ts'))
})

test('change-scope-route: 改非 TS 脚本/停血清单路由 language-discipline；改 tests/** 或基线路由 no-unknown-casts 与 pack-lint；改 src/** 路由 export-jsdoc', () => {
  for (const file of ['checks/language-legacy-scripts.json', 'tools/env.sh', 'tests/foo/new-script.mjs']) {
    const plan = planOf([file])
    assert.ok(plan.testPatterns.includes('tests/checks/repo/language-discipline.test.ts'), `${file} 必须路由 language-discipline`)
  }
  for (const file of ['tests/pack/dsh-host-bench-helpers.ts', 'checks/no-unknown-casts-baseline.json']) {
    const plan = planOf([file])
    assert.ok(plan.testPatterns.includes('tests/checks/repo/no-unknown-casts.test.ts'), `${file} 必须路由 no-unknown-casts`)
    assert.ok(plan.verifyGates.includes('pack-lint'), `${file} 必须路由 pack-lint`)
  }
  const testOnly = planOf(['tests/pack/doctor.spec.mjs'])
  assert.ok(testOnly.verifyGates.includes('pack-lint'), 'tests/** 改动必须路由 pack-lint')
  assert.ok(testOnly.verifyGates.includes('backlog-liveness'), '删改测试文件必须路由 backlog-liveness 以防误删永久守卫')
  const srcPlan = planOf(['packages/deep-research-pack/src/index.ts'])
  assert.ok(srcPlan.testPatterns.includes('tests/checks/repo/export-jsdoc.test.ts'), 'pack src/** 改动必须路由 export-jsdoc')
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

  const notePlan = planOf(['notes/implemented/process/2026-12-13-backlog-archive-metabolism.md'])
  assert.ok(notePlan.verifyGates.includes('backlog-liveness'), 'notes/ 改动必须路由 backlog-liveness 校验冷指针')

  for (const target of [
    'checks/lib/repo/backlog-archive-ledger.ts',
    'checks/lib/repo/backlog-gc-core.ts',
    'tools/clean/backlog-gc.ts',
    'probes/analyze/backlog-history.ts',
    '_backlog/_archived/ledger.json',
  ]) {
    const p = planOf([target])
    assert.ok(p.verifyGates.includes('backlog-liveness'), `${target} 必须路由 backlog-liveness`)
    assert.ok(p.testPatterns.includes('tests/checks/repo/backlog-archive-ledger.test.ts'), `${target} 必须带冷账本单测`)
  }
})

// 负例留证 2026-12-21：BUG-924——修前暂存 checks/doc-budgets.json 只走 hasChecksOrTools 的通用门禁集
// （不含 doc-budgets）→ 路由 verifyGates 缺 doc-budgets；checks/test-path-redirects.json 同漏 md-links。
// 修后两者由 checks/*.json owner 边入列，盘上每个配置都必须有 owner 登记。
test('BUG-924 checks/*.json owner 配置改动必须路由到消费它的门禁（doc-budgets / md-links）', () => {
  const budget = planOf(['checks/doc-budgets.json'])
  assert.ok(budget.verifyGates.includes('doc-budgets'), '改 checks/doc-budgets.json 必须路由 doc-budgets 门禁')
  const redirects = planOf(['checks/test-path-redirects.json'])
  assert.ok(redirects.verifyGates.includes('md-links'), '改 checks/test-path-redirects.json 必须路由 md-links')
  assert.ok(redirects.testPatterns.includes('tests/checks/repo/redirect-ledger.test.ts'), '改重定向账本必须带 redirect-ledger 直测')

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
  assert.ok(mcpSrc.testPatterns.includes('tests/checks/test-infra/test-surface.test.ts'), 'mcp/src 改动必须路由 test-surface')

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

// 负例留证 2026-12-25：BUG-1219 — 三本豁免/重定向台账在 scoped pre-commit 中路由其消费测试。
test('BUG-1219: the waiver-metadata ledgers route their consumer tests in scoped pre-commit', () => {
  for (const path of ['checks/no-unknown-casts-baseline.json', 'checks/test-path-redirects.json']) {
    assert.ok(routePreCommitScope([path]).testPatterns.includes('tests/checks/repo/waiver-metadata.test.ts'), path)
  }
  assert.ok(routePreCommitScope(['checks/type-escape-baseline.json']).testPatterns.includes('tests/checks/repo/type-escape-ledger.test.ts'))
})
