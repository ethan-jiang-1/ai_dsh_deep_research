// change-scope-route.ts — pre-commit 按暂存改动面路由 verify 门禁与测试最小覆盖集合（灵感来自 vendor/dsh/scripts/change-scope.ts）。
// 目标：本地常规提交压到 <15s（跳过数十秒级的全仓 checkJs 扫描 scripts-typecheck，留给全量 pnpm test 与 Push CI；
// 改 pack src/ 时单独带上 semantic-guardrails ~6.8s 防回退），同时绝不绕过安全/卫生/暂存配对守卫。
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isJsonRatchetSource } from './json-parse-ratchet.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

export const ALWAYS_VERIFY_GATES = [
  'vendor-pin',
  'vendor-clean',
  'prereq-sync',
  'secrets-untracked',
  'root-layout',
  'host-paths',
  'no-wide-suppress',
  'staged-change-pairing',
  'hooks-active',
  'test-placement',
  'guard-red-record',
  // 版本身份是仓库级不变量，不属于某一改动面：checks/docs-only 提交同样可能落在已发布
  // tag 之后（e5cc628d 实证），只靠 Push CI 的 release:check 会让本地 pre-commit 绿而
  // CI 红。gate 只读 package.json + refs，纳入 always 的成本 <1s。
  'release-version',
]

const VENDOR_GATES = [
  'vendor-pin',
  'vendor-clean',
  'pin-agreement',
  'align-ledger',
  'discipline-na-trigger',
  'discipline-state-vocab',
  'pack-bundle-compat',
  'gate-ledger-sync',
  'repo-conventions',
  'vendor-links',
]

const DOC_GATES = [
  'md-utf8-newline',
  'md-links',
  'md-anchors',
  'doc-paths',
  'archived-note-pointer',
  'count-free',
  'doc-now-only',
  'doc-budgets',
  'surface-claims',
  'docs-reference-fresh',
  'entry-chain',
  'call-surface',
  'note-owner',
]

const NOTE_GATES = [
  'note-tree',
  'note-format',
  'note-status',
  'note-owner',
  'note-seal',
  'note-graduation-rewrite',
  'dev-skill-format',
  'proposed-pointer-live',
  'backlog-liveness',
]

const PACK_GATES = [
  'preset-structure',
  'pack-bundle-compat',
  'client-half',
  'row-deps',
  'pack-deps',
  'pack-contract-sync',
  'role-list-sync',
  'client-keys',
  'client-effect-wrap',
  'pack-lint',
  'client-tokens',
  'client-vocab',
  'cockpit-doc-registry',
  'run-context-single-source',
  'pack-manifest',
  'market-index',
  'readme-shape',
  'release-vocab',
  'content-shape',
  'overlay-fresh',
  'dist-manual-version',
]

const REPO_TOOL_GATES = [
  'pack-lint',
  'repo-conventions',
  'probe-registry',
  'gate-ledger-sync',
  'dev-parity',
  'port-exclusive',
  'call-surface',
  'docs-reference-fresh',
]

/**
 * checks/*.json owner 配置 → 消费它的门禁与契约测试（BUG-924）。
 * 这些文件既不是 .md（不走 hasDoc）也不是 .ts（不走 hasTests）——只靠 hasChecksOrTools 的
 * 通用门禁集会漏掉真正读它的那一道（doc-budgets / md-links 曾被漏）。新增 checks/*.json
 * 必须在这里登记 owner 边；完整性由 tests/checks/harness/change-scope-route.test.ts 枚举
 * 盘上配置对账。
 */
export const CHECK_CONFIG_OWNER_EDGES: ReadonlyArray<{
  readonly path: string
  readonly gates: readonly string[]
  readonly tests: readonly string[]
}> = [
  { path: 'checks/archived-note-pointers.json', gates: ['archived-note-pointer'], tests: ['tests/checks/harness/verify-gates.test'] },
  { path: 'checks/doc-budgets.json', gates: ['doc-budgets'], tests: ['tests/checks/harness/verify-gates.test'] },
  { path: 'checks/no-unknown-casts-baseline.json', gates: ['pack-lint'], tests: ['tests/checks/repo/no-unknown-casts.test', 'tests/checks/repo/waiver-metadata.test'] },
  { path: 'checks/root-layout.json', gates: ['root-layout'], tests: ['tests/checks/repo/root-layout.test'] },
  {
    path: 'checks/test-path-redirects.json',
    gates: ['md-links', 'doc-paths'],
    tests: [
      'tests/checks/repo/redirect-ledger.test',
      'tests/checks/repo/note-paths.test',
      'tests/checks/harness/verify-gates.test',
      'tests/checks/repo/waiver-metadata.test',
    ],
  },
  { path: 'checks/type-escape-baseline.json', gates: [], tests: ['tests/checks/repo/semantic-guardrails.test', 'tests/checks/repo/type-escape-ledger.test'] },
  { path: 'checks/waiver-metadata.json', gates: [], tests: ['tests/checks/repo/waiver-metadata.test'] },
]

/** 重型全仓 checkJs 守卫（checks/lib|verify + tools/channel 全图），留给全量 pnpm test 与 Push CI。 */
export const HEAVY_TYPECHECKER_TESTS = new Set([
  'tests/checks/repo/scripts-typecheck.test.ts',
])

const BASE_SANITY_STEMS = [
  'tests/checks/repo/wide-suppress.test',
  'tests/checks/test-infra/run-silent-core.test',
  'tests/checks/harness/change-scope-route.test',
]

/** fixture 前缀 → 该 fixture 的消费测试；`[prefix, mapped stems]` 元组（前缀匹配按顺序生效）。 */
const FIXTURE_ROUTE_MAP: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['tests/fixtures/escape-ledger/', ['tests/checks/repo/escape-ledger.test']],
  ['tests/fixtures/agent-eval/', ['tests/run/probes/agent-eval.spec', 'tests/run/analyze/first-attempt.spec']],
  ['tests/fixtures/critic-calibration/', ['tests/run/probes/judge-calibration.spec']],
  ['tests/fixtures/asset-ledger/', ['tests/checks/test-infra/asset-ledger.test']],
  ['tests/fixtures/guard-ledger/', ['tests/checks/test-infra/guard-ledger.test']],
  ['tests/fixtures/shipped/', ['tests/checks/repo/shipped-surface.test', 'tests/pack/contract/package-contract.spec']],
  ['tests/fixtures/skill-golden/', ['tests/checks/shared/skill-golden.test']],
  ['tests/fixtures/vendor-artifacts/', ['tests/run/harness/vendor-artifacts.spec']],
]

/**
 * 解析现有测试文件落点（`.ts` / `.tsx`；ts-02 起 tests/ 已零 `.mjs`）。
 * @param stem 不含扩展名的测试路径前缀。
 * @param existing 盘上现有测试文件集（null = 走 existsSync）。
 */
function pickTest(stem: string, existing: Set<string> | null): string {
  for (const ext of ['.ts', '.tsx']) {
    const candidate = `${stem}${ext}`
    if (existing ? existing.has(candidate) : existsSync(join(ROOT, candidate))) {
      return candidate
    }
  }
  return `${stem}.ts`
}

/**
 * 依据 staged 路径列表规划本地 pre-commit 的最小完备门禁与测试集。
 * @param stagedFiles - staged 的相对路径（逐个 trim / 统一反斜杠）。
 * @param opts.existingFiles - 盘上现有测试文件集；给了就用它判存在性，缺省走 `existsSync`。
 */
export function routePreCommitScope(
  stagedFiles: string[],
  opts: { existingFiles?: Set<string> | null } = {},
) {
  const existing = opts.existingFiles ?? null
  const files = stagedFiles.map(f => f.trim().replaceAll('\\', '/')).filter(Boolean)
  const gates = new Set(ALWAYS_VERIFY_GATES)
  const tests = new Set()

  let hasDoc = false
  let hasNoteOrSkill = false
  let hasSkillGolden = false
  let hasBacklog = false
  let hasNoteCode = false
  let hasBacklogCode = false
  let hasArchiveLedgerCode = false
  let hasGcCode = false
  let hasEscapeLedgerCode = false
  let hasPack = false
  let hasPackClient = false
  let hasPackContent = false
  let hasPackWorkers = false
  let hasPackCode = false
  let hasPackGuards = false
  let hasPackLib = false
  let hasPackLibRunGates = false
  let hasPackLibEvents = false
  let hasPackLibShared = false
  let hasPackVendor = false
  let hasPackSrc = false
  let hasChecksOrTools = false
  let hasGatesLib = false
  let hasJsonRatchetSource = false
  let hasChannelCode = false
  let hasAnalyzeCode = false
  let hasProbeCode = false
  let hasHarnessLib = false
  let hasSharedLib = false
  let hasTestInfraLib = false
  let hasIsolationEnv = false
  let hasCiWorkflow = false
  let hasLintConfig = false
  let hasRootConfig = false
  let hasVendor = false
  let hasWriteBoundary = false
  let hasTests = false
  let hasMcp = false
  let hasMcpSrc = false
  let hasSnapshots = false
  let hasDist = false
  let hasRepoMeta = false
  let hasScriptOrLegacy = false
  let hasTestTsOrUnknownBaseline = false
  let hasExportJsdoc = false
  const unroutedFiles: string[] = []

  for (const f of files) {
    let matched = false
    if (isJsonRatchetSource(f) || f === 'checks/lib/harness/json-parse-ratchet.ts') hasJsonRatchetSource = true
    if (
      f === 'vendor/dsh'
      || f.startsWith('vendor/dsh/')
      || f === '.gitmodules'
      || f === 'docs/reference/alignment-ledger.json'
      || f === 'docs/reference/discipline-matrix.md'
    ) {
      hasVendor = true
      matched = true
    }
    if (f.endsWith('.md') || f === '.rgignore') { hasDoc = true; matched = true }
    if (f.startsWith('docs/')) { hasDoc = true; matched = true }
    if (f.startsWith('notes/') || f.startsWith('.agents/skills/')) { hasDoc = true; hasNoteOrSkill = true; matched = true }
    if (/^packages\/deep-research-pack\/presets\/.*\/SKILL\.md$/.test(f)) {
      hasSkillGolden = true
      matched = true
    }
    if (f.startsWith('_backlog/')) { hasDoc = true; hasBacklog = true; matched = true }
    if (f === 'checks/verify/gates/c-notes.ts' || /^checks\/lib\/repo\/note-.*\.ts$/.test(f)) {
      hasNoteOrSkill = true
      hasNoteCode = true
      matched = true
    }
    if (f === 'checks/lib/repo/backlog-liveness.ts' || f === 'checks/lib/repo/staged-change-pairing.ts') {
      hasBacklog = true
      hasBacklogCode = true
      matched = true
    }
    if (f === 'checks/lib/repo/backlog-archive-ledger.ts') {
      hasBacklog = true
      hasBacklogCode = true
      hasArchiveLedgerCode = true
      matched = true
    }
    if (f === 'checks/lib/repo/backlog-gc-core.ts' || f === 'tools/clean/backlog-gc.ts' || f === 'probes/analyze/backlog-history.ts') {
      hasBacklog = true
      hasGcCode = true
      matched = true
    }
    if (f === 'checks/lib/repo/escape-ledger.ts') {
      hasBacklog = true
      hasEscapeLedgerCode = true
      matched = true
    }
    // 根目录白名单（2026-12-09）：改登记簿或判据本体的负控测试要一起跑。
    if (f === 'checks/lib/repo/root-layout.ts' || f === 'checks/root-layout.json') {
      tests.add(pickTest('tests/checks/repo/root-layout.test', existing))
      matched = true
    }
    if (
      f === 'tools/hooks/pre-commit'
      || f === 'tools/hooks/write-boundary-check.ts'
      || f === 'checks/lib/harness/write-boundary.ts'
    ) {
      hasWriteBoundary = true
      matched = true
    }
    if (f.startsWith('packages/deep-research-pack/')) {
      hasPack = true
      matched = true
      if (f.startsWith('packages/deep-research-pack/src/')) hasPackSrc = true
      if (
        f === 'packages/deep-research-pack/package.json'
        || f === 'packages/deep-research-pack/cordis.patch.yml'
        || f.startsWith('packages/deep-research-pack/presets/')
        || f.startsWith('packages/deep-research-pack/workers/')
        || f === 'packages/deep-research-pack/src/index.ts'
        || f.startsWith('packages/deep-research-pack/src/host/')
      ) {
        hasPackVendor = true
      }
      if (f === 'packages/deep-research-pack/package.json') hasExportJsdoc = true
      if (f.startsWith('packages/deep-research-pack/src/client/')) hasPackClient = true
      if (f.startsWith('packages/deep-research-pack/src/guards/')) hasPackGuards = true
      if (f.startsWith('packages/deep-research-pack/presets/') || f.startsWith('packages/deep-research-pack/content/')) {
        hasPackContent = true
      }
      if (f.startsWith('packages/deep-research-pack/workers/')) hasPackWorkers = true
      if (f.startsWith('packages/deep-research-pack/src/lib/')) hasPackLib = true
      if (
        f.startsWith('packages/deep-research-pack/src/lib/run/')
        || f.startsWith('packages/deep-research-pack/src/lib/review/')
        || f.startsWith('packages/deep-research-pack/src/lib/plan/')
        || f.startsWith('packages/deep-research-pack/src/lib/events/')
      ) {
        hasPackLibRunGates = true
      }
      if (f.startsWith('packages/deep-research-pack/src/lib/events/')) hasPackLibEvents = true
      if (f.startsWith('packages/deep-research-pack/src/lib/shared/')) hasPackLibShared = true
      if (
        !f.startsWith('packages/deep-research-pack/src/client/')
        && !f.startsWith('packages/deep-research-pack/src/guards/')
        && !f.startsWith('packages/deep-research-pack/presets/')
        && !f.startsWith('packages/deep-research-pack/content/')
      ) {
        hasPackCode = true
      }
    }
    if (f.startsWith('mcp/')) {
      hasMcp = true
      matched = true
      if (f.startsWith('mcp/src/')) hasMcpSrc = true
      if (f.startsWith('mcp/tests/') && f.endsWith('.spec.ts')) {
        if (!existing || existing.has(f)) tests.add(f)
      }
    }
    if (f.startsWith('checks/lib/repo/export-jsdoc')) { hasExportJsdoc = true; matched = true }
    if (f.startsWith('checks/') || f.startsWith('tools/') || f.startsWith('probes/')) {
      hasChecksOrTools = true
      matched = true
      if (f.startsWith('checks/lib/gates/')) hasGatesLib = true
      if (f.startsWith('checks/lib/channel/') || f.startsWith('tools/channel/')) hasChannelCode = true
      if (f.startsWith('checks/lib/analyze/') || f.startsWith('probes/analyze/')) hasAnalyzeCode = true
      if (f.startsWith('checks/lib/probes/') || f.startsWith('probes/behavior/')) hasProbeCode = true
      if (f.startsWith('checks/lib/harness/')) hasHarnessLib = true
      if (f.startsWith('checks/lib/shared/')) hasSharedLib = true
      if (f.startsWith('checks/lib/test-infra/')) hasTestInfraLib = true
      if (f.startsWith('checks/verify/') || f === 'tools/env.sh' || f.startsWith('tools/hooks/')) hasIsolationEnv = true
    }
    for (const edge of CHECK_CONFIG_OWNER_EDGES) {
      if (f !== edge.path) continue
      matched = true
      for (const g of edge.gates) gates.add(g)
      for (const stem of edge.tests) tests.add(pickTest(stem, existing))
    }
    if (f.startsWith('.github/workflows/') || f.startsWith('.github/actions/')) {
      hasCiWorkflow = true
      matched = true
    } else if (f === '.oxlintrc.json' || f === '.oxlintrc.staged.json') {
      hasLintConfig = true
      matched = true
    } else if (
      f.startsWith('.github/')
      || f === 'package.json'
      || f === 'pnpm-workspace.yaml'
      || f === 'pnpm-lock.yaml'
      || f === 'vitest.config.ts'
      || f === '.jscpd.json'
      || /^tsconfig.*\.json$/.test(f)
    ) {
      hasRootConfig = true
      matched = true
    }
    if (f.startsWith('snapshots/')) {
      hasSnapshots = true
      matched = true
    }
    if (f.startsWith('_dist/')) {
      hasDist = true
      matched = true
    }
    if (
      f === '.editorconfig'
      || f === '.git-blame-ignore-revs'
      || f === '.gitattributes'
      || f === '.gitignore'
      || f === '.nvmrc'
      || f === 'LICENSE'
    ) {
      hasRepoMeta = true
      matched = true
    }
    if (f.startsWith('tests/fixtures/')) {
      matched = true
      for (const [prefix, mapped] of FIXTURE_ROUTE_MAP) {
        if (f.startsWith(prefix)) {
          for (const stem of mapped) tests.add(pickTest(stem, existing))
        }
      }
    }
    if (f.startsWith('tests/')) {
      matched = true
      if (/\.(?:spec\.(?:mjs|ts|tsx)|test\.(?:mjs|ts))$/.test(f)) {
        hasTests = true
        // vitest.config.ts 已让 spec/checks/vendor 共享 resolve.tsconfigPaths，staged tests/vendor/** 直接入列 pre-commit 跑真源契约；
        // 仅跳过 HEAVY_TYPECHECKER_TESTS（几十秒级全仓 checkJs 扫描留给 Push CI）。
        if (!HEAVY_TYPECHECKER_TESTS.has(f) && (!existing || existing.has(f))) {
          tests.add(f)
        }
      }
    }
    if (
      (/\.(?:[cm]?js|sh)$/i.test(f) && !f.startsWith('vendor/') && !f.startsWith('packages/deep-research-pack/lib/') && !f.startsWith('mcp/lib/'))
      || f === 'checks/language-legacy-scripts.json'
    ) {
      hasScriptOrLegacy = true
    }
    if ((f.startsWith('tests/') && /\.tsx?$/i.test(f)) || f === 'checks/no-unknown-casts-baseline.json') {
      hasTestTsOrUnknownBaseline = true
    }
    if (!matched) {
      unroutedFiles.push(f)
    }
  }

  if (hasDoc) {
    for (const g of DOC_GATES) gates.add(g)
    tests.add(pickTest('tests/checks/repo/docs-consistency.test', existing))
    tests.add(pickTest('tests/checks/repo/navigability-contract.test', existing))
    tests.add(pickTest('tests/checks/repo/docs-reference.test', existing))
    tests.add(pickTest('tests/checks/shared/runtime-layout.test', existing))
  }
  if (hasNoteOrSkill) {
    for (const g of NOTE_GATES) gates.add(g)
    tests.add(pickTest('tests/checks/shared/note-scan.test', existing))
    if (hasNoteCode) {
      tests.add(pickTest('tests/checks/repo/note-owner.test', existing))
      tests.add(pickTest('tests/checks/repo/note-tree.test', existing))
      tests.add(pickTest('tests/checks/repo/note-paths.test', existing))
    }
  }
  if (hasSkillGolden) {
    tests.add(pickTest('tests/checks/shared/skill-golden.test', existing))
  }
  if (hasBacklog) {
    gates.add('backlog-liveness')
    tests.add(pickTest('tests/checks/repo/backlog-liveness.test', existing))
    tests.add(pickTest('tests/checks/repo/backlog-archive-ledger.test', existing))
    tests.add(pickTest('tests/checks/repo/escape-ledger.test', existing))
    if (hasBacklogCode) {
      tests.add(pickTest('tests/checks/repo/staged-change-pairing.test', existing))
    }
    if (hasArchiveLedgerCode) {
      gates.add('md-links')
      gates.add('note-owner')
      tests.add(pickTest('tests/checks/repo/note-owner.test', existing))
      tests.add(pickTest('tests/checks/repo/backlog-gc-core.test', existing))
    }
    if (hasGcCode) {
      gates.add('md-links')
      tests.add(pickTest('tests/checks/repo/backlog-gc-core.test', existing))
    }
    if (hasEscapeLedgerCode) {
      tests.add(pickTest('tests/checks/repo/escape-ledger.test', existing))
    }
  }
  if (hasPack) {
    for (const g of PACK_GATES) gates.add(g)
    tests.add(pickTest('tests/checks/repo/module-entrypoint-graph.test', existing))
    if (hasPackClient) {
      tests.add('tests/cockpit/client/**/*.spec.{mjs,ts,tsx}')
      tests.add(pickTest('tests/cockpit/shared/ui-perturbation-contract.spec', existing))
      tests.add(pickTest('tests/checks/test-infra/test-surface.test', existing))
      tests.add(pickTest('tests/checks/repo/client-domain-graph.test', existing))
    }
    if (hasPackContent) {
      tests.add('tests/pack/content/*.spec.{mjs,ts,tsx}')
      tests.add(pickTest('tests/contracts/methodology-mapping.spec', existing))
    }
    if (hasPackGuards) {
      tests.add('tests/pack/guards/*.spec.{mjs,ts,tsx}')
      tests.add(pickTest('tests/pack/contract/host-tool-pipeline.spec', existing))
      tests.add(pickTest('tests/pack/contract/subagent-team-orchestration.spec', existing))
      tests.add(pickTest('tests/pack/contract/permission-surface.spec', existing))
      tests.add(pickTest('tests/run/gates/verdict-audit.spec', existing))
      tests.add(pickTest('tests/run/gates/readiness-declaration.spec', existing))
      tests.add(pickTest('tests/run/gates/final-target.spec', existing))
      tests.add(pickTest('tests/vendor/patch-targets-parity.vendor.spec', existing))
      const pathParityVendor = 'tests/vendor/path-parity.vendor.spec.ts'
      if (existing ? existing.has(pathParityVendor) : existsSync(join(ROOT, pathParityVendor))) {
        tests.add(pathParityVendor)
      }
    }
    if (hasPackWorkers) {
      tests.add('tests/pack/contract/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/content/*.spec.{mjs,ts,tsx}')
    }
    if (hasPackVendor) {
      tests.add('tests/vendor/*.vendor.spec.{mjs,ts}')
    }
    if (hasPackLib) {
      tests.add('tests/cockpit/lib/**/*.spec.{mjs,ts,tsx}')
      tests.add('tests/contracts/*.spec.{mjs,ts,tsx}')
    }
    if (hasPackLibRunGates) {
      tests.add('tests/run/gates/*.spec.{mjs,ts,tsx}')
    }
    if (hasPackLibEvents) {
      tests.add('tests/run/channel/*.spec.{mjs,ts,tsx}')
    }
    if (hasPackLibShared) {
      tests.add('tests/run/shared/*.spec.{mjs,ts,tsx}')
    }
    if (hasPackSrc) {
      tests.add(pickTest('tests/checks/repo/semantic-guardrails.test', existing))
      tests.add(pickTest('tests/checks/repo/export-jsdoc.test', existing))
    }
    if (hasExportJsdoc) {
      tests.add(pickTest('tests/checks/repo/export-jsdoc.test', existing))
    }
    if (hasPackCode) {
      tests.add('tests/cockpit/lib/**/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/contract/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/scripts/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/startup/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/defaults/*.spec.{mjs,ts,tsx}')
      tests.add('tests/pack/fetch-fallback/*.spec.{mjs,ts,tsx}')
    }
  }
  if (hasChecksOrTools) {
    for (const g of REPO_TOOL_GATES) gates.add(g)
    tests.add(pickTest('tests/checks/repo/wide-suppress.test', existing))
    tests.add(pickTest('tests/checks/test-infra/run-silent-core.test', existing))
    tests.add(pickTest('tests/checks/harness/change-scope-route.test', existing))
    tests.add(pickTest('tests/checks/harness/verify-gates.test', existing))
    tests.add(pickTest('tests/checks/repo/navigability-contract.test', existing))
    tests.add(pickTest('tests/checks/shared/runtime-layout.test', existing))
    tests.add(pickTest('tests/checks/repo/language-discipline.test', existing))
    tests.add(pickTest('tests/checks/repo/no-unknown-casts.test', existing))
    tests.add(pickTest('tests/checks/repo/module-entrypoint-graph.test', existing))
    if (hasGatesLib) {
      tests.add('tests/run/gates/*.spec.{mjs,ts,tsx}')
      tests.add('tests/contracts/*.spec.{mjs,ts,tsx}')
    }
    if (hasChannelCode) {
      tests.add('tests/run/channel/*.spec.{mjs,ts,tsx}')
      tests.add('tests/checks/channel/*.test.{mjs,ts}')
    }
    if (hasAnalyzeCode) {
      tests.add('tests/run/analyze/*.spec.{mjs,ts,tsx}')
      tests.add('tests/checks/analyze/*.test.{mjs,ts}')
    }
    if (hasProbeCode) {
      tests.add('tests/run/probes/*.spec.{mjs,ts,tsx}')
    }
    if (hasHarnessLib) {
      tests.add('tests/run/harness/*.spec.{mjs,ts,tsx}')
      tests.add('tests/checks/harness/*.test.{mjs,ts}')
    }
    if (hasSharedLib) {
      tests.add('tests/run/shared/*.spec.{mjs,ts,tsx}')
      tests.add('tests/checks/shared/*.test.{mjs,ts}')
    }
    if (hasTestInfraLib) {
      tests.add('tests/checks/test-infra/*.test.{mjs,ts}')
    }
    if (hasIsolationEnv) {
      tests.add(pickTest('tests/checks/repo/isolation-preload.test', existing))
    }
  }
  if (hasCiWorkflow) {
    gates.add('call-surface')
    gates.add('gate-ledger-sync')
    tests.add(pickTest('tests/checks/test-infra/ci-workflow.test', existing))
    tests.add(pickTest('tests/checks/test-infra/ci-jobs.test', existing))
    tests.add(pickTest('tests/checks/test-infra/ci-routing.test', existing))
    tests.add(pickTest('tests/checks/test-infra/model-workflow.test', existing))
    tests.add(pickTest('tests/checks/test-infra/smoke-registry.test', existing))
    tests.add(pickTest('tests/checks/test-infra/ci-workflow-oracle.test', existing))
  }
  if (hasLintConfig) {
    gates.add('pack-lint')
    // 规则集配置改动 = 规则集改动 → 指纹门禁必须在 pre-commit 就在场（否则「改规则集」只在 CI 才现形）。
    gates.add('lint-rule-fingerprint')
    tests.add(pickTest('tests/checks/repo/lint-rule-fingerprint.test', existing))
  }
  if (hasRootConfig) {
    gates.add('pack-lint')
    gates.add('lint-rule-fingerprint')
    gates.add('gate-ledger-sync')
    gates.add('pin-agreement')
    gates.add('docs-reference-fresh')
    tests.add(pickTest('tests/checks/repo/lint-rule-fingerprint.test', existing))
    tests.add(pickTest('tests/checks/test-infra/ci-jobs.test', existing))
    tests.add(pickTest('tests/checks/repo/docs-reference.test', existing))
  }
  if (hasVendor) {
    for (const g of VENDOR_GATES) gates.add(g)
    tests.add(pickTest('tests/checks/harness/write-boundary.test', existing))
    tests.add(pickTest('tests/checks/repo/docs-consistency.test', existing))
  }
  if (hasWriteBoundary) {
    tests.add(pickTest('tests/checks/harness/write-boundary.test', existing))
  }
  if (hasTests) {
    gates.add('pack-lint')
    gates.add('backlog-liveness')
    tests.add(pickTest('tests/checks/repo/test-placement.test', existing))
    tests.add(pickTest('tests/checks/repo/module-entrypoint-graph.test', existing))
  }
  if (hasScriptOrLegacy) {
    tests.add(pickTest('tests/checks/repo/language-discipline.test', existing))
  }
  if (hasTestTsOrUnknownBaseline) {
    gates.add('pack-lint')
    tests.add(pickTest('tests/checks/repo/no-unknown-casts.test', existing))
  }
  if (hasMcp) {
    gates.add('pack-lint')
    tests.add('mcp/tests/unit/*.spec.ts')
    if (hasMcpSrc) {
      tests.add(pickTest('tests/checks/repo/semantic-guardrails.test', existing))
      tests.add(pickTest('tests/checks/test-infra/test-surface.test', existing))
      tests.add(pickTest('tests/checks/repo/module-entrypoint-graph.test', existing))
    }
  }
  if (hasJsonRatchetSource) {
    tests.add(pickTest('tests/checks/harness/no-raw-json-parse.test', existing))
  }
  if (hasSnapshots) {
    tests.add(pickTest('tests/checks/shared/runtime-layout.test', existing))
  }
  if (hasDist) {
    gates.add('market-index')
    gates.add('dist-manual-version')
  }
  if (hasRepoMeta) {
    for (const baseStem of BASE_SANITY_STEMS) tests.add(pickTest(baseStem, existing))
  }
  if (hasExportJsdoc) {
    tests.add(pickTest('tests/checks/repo/export-jsdoc.test', existing))
  }

  const needBaseSanity = tests.size === 0 || hasChecksOrTools
  if (needBaseSanity) {
    for (const baseStem of BASE_SANITY_STEMS) tests.add(pickTest(baseStem, existing))
  }

  const mode = files.length === 0
    ? 'empty'
    : (hasDoc && !hasPack && !hasMcp && !hasChecksOrTools && !hasCiWorkflow && !hasLintConfig && !hasRootConfig && !hasTests ? 'docs-only' : 'scoped')

  return {
    mode,
    stagedCount: files.length,
    verifyGates: [...gates],
    testPatterns: [...tests],
    unroutedFiles,
  }
}
