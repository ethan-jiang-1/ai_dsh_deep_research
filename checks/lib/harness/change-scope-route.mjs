// change-scope-route.mjs — pre-commit 按暂存改动面路由 verify 门禁与 node:test 最小覆盖集合（灵感来自 vendor/dsh/scripts/change-scope.ts）。
// 目标：本地常规提交压到 <15s（跳过数十秒级的全仓 checkJs 扫描 scripts-typecheck，留给全量 pnpm test 与 Push CI；
// 改 pack src/ 时单独带上 semantic-guardrails ~6.8s 防回退），同时绝不绕过安全/卫生/暂存配对守卫。

export const ALWAYS_VERIFY_GATES = [
  'vendor-pin',
  'vendor-clean',
  'secrets-untracked',
  'host-paths',
  'no-wide-suppress',
  'staged-change-pairing',
  'hooks-active',
  'test-placement',
  'guard-red-record',
];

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
];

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
];

const NOTE_GATES = [
  'note-tree',
  'note-format',
  'note-status',
  'note-owner',
  'note-seal',
  'note-graduation-rewrite',
  'dev-skill-format',
  'proposed-pointer-live',
];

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
  'cockpit-doc-registry',
  'run-context-single-source',
  'pack-manifest',
  'market-index',
  'readme-shape',
  'release-vocab',
  'content-shape',
  'overlay-fresh',
  'release-version',
  'dist-manual-version',
];

const REPO_TOOL_GATES = [
  'pack-lint',
  'repo-conventions',
  'probe-registry',
  'gate-ledger-sync',
  'dev-parity',
  'port-exclusive',
  'call-surface',
  'docs-reference-fresh',
];

/** 重型全仓 checkJs 守卫（checks/lib|verify + tools/channel 全图），留给全量 pnpm test 与 Push CI。 */
export const HEAVY_TYPECHECKER_TESTS = new Set([
  'tests/checks/repo/scripts-typecheck.test.mjs',
]);

const BASE_SANITY_TESTS = [
  'tests/checks/repo/wide-suppress.test.mjs',
  'tests/checks/test-infra/run-silent-core.test.mjs',
  'tests/checks/harness/change-scope-route.test.mjs',
];

/** @type {ReadonlyArray<readonly [string, readonly string[]]>} */
const FIXTURE_ROUTE_MAP = [
  ['tests/fixtures/escape-ledger/', ['tests/checks/repo/escape-ledger.test.mjs']],
  ['tests/fixtures/agent-eval/', ['tests/run/probes/agent-eval.spec.mjs', 'tests/run/analyze/first-attempt.spec.mjs']],
  ['tests/fixtures/critic-calibration/', ['tests/run/probes/judge-calibration.spec.mjs']],
  ['tests/fixtures/asset-ledger/', ['tests/checks/test-infra/asset-ledger.test.mjs']],
  ['tests/fixtures/guard-ledger/', ['tests/checks/test-infra/guard-ledger.test.mjs']],
  ['tests/fixtures/shipped/', ['tests/checks/repo/shipped-surface.test.mjs', 'tests/pack/contract/package-contract.spec.mjs']],
  ['tests/fixtures/skill-golden/', ['tests/checks/shared/skill-golden.test.mjs']],
];

/**
 * 依据 staged 路径列表规划本地 pre-commit 的最小完备门禁与测试集。
 * @param {string[]} stagedFiles
 * @param {{ existingFiles?: Set<string> }} [opts]
 */
export function routePreCommitScope(stagedFiles, opts = {}) {
  const existing = opts.existingFiles ?? null;
  const files = stagedFiles.map((f) => f.trim().replaceAll('\\', '/')).filter(Boolean);
  const gates = new Set(ALWAYS_VERIFY_GATES);
  const tests = new Set();

  let hasDoc = false;
  let hasNoteOrSkill = false;
  let hasSkillGolden = false;
  let hasBacklog = false;
  let hasNoteCode = false;
  let hasBacklogCode = false;
  let hasPack = false;
  let hasPackClient = false;
  let hasPackContent = false;
  let hasPackCode = false;
  let hasPackGuards = false;
  let hasPackSrc = false;
  let hasChecksOrTools = false;
  let hasCiOrRoot = false;
  let hasVendor = false;
  let hasWriteBoundary = false;
  let hasTests = false;
  let hasScriptOrLegacy = false;
  let hasTestTsOrUnknownBaseline = false;
  let hasExportJsdoc = false;

  for (const f of files) {
    if (
      f === 'vendor/dsh'
      || f.startsWith('vendor/dsh/')
      || f === '.gitmodules'
      || f === 'docs/reference/alignment-ledger.json'
      || f === 'docs/reference/discipline-matrix.md'
    ) {
      hasVendor = true;
    }
    if (f.endsWith('.md') || f === '.rgignore') hasDoc = true;
    if (f.startsWith('docs/')) hasDoc = true;
    if (f.startsWith('notes/') || f.startsWith('.agents/skills/')) { hasDoc = true; hasNoteOrSkill = true; }
    if (f.startsWith('.agents/skills/') || /^packages\/deep-research-pack\/presets\/.*\/SKILL\.md$/.test(f)) {
      hasSkillGolden = true;
    }
    if (f.startsWith('_backlog/')) { hasDoc = true; hasBacklog = true; }
    if (f === 'checks/verify/gates/c-notes.mjs' || /^checks\/lib\/repo\/note-.*\.mjs$/.test(f)) {
      hasNoteOrSkill = true;
      hasNoteCode = true;
    }
    if (f === 'checks/lib/repo/backlog-liveness.mjs' || f === 'checks/lib/repo/staged-change-pairing.mjs') {
      hasBacklog = true;
      hasBacklogCode = true;
    }
    if (
      f === 'tools/hooks/pre-commit'
      || f === 'tools/hooks/write-boundary-check.mjs'
      || f === 'checks/lib/harness/write-boundary.mjs'
    ) {
      hasWriteBoundary = true;
    }
    if (f.startsWith('packages/deep-research-pack/')) {
      hasPack = true;
      if (f.startsWith('packages/deep-research-pack/src/')) hasPackSrc = true;
      if (f === 'packages/deep-research-pack/package.json') hasExportJsdoc = true;
      if (f.startsWith('packages/deep-research-pack/src/client/')) hasPackClient = true;
      else if (f.startsWith('packages/deep-research-pack/src/guards/')) hasPackGuards = true;
      else if (f.startsWith('packages/deep-research-pack/presets/') || f.startsWith('packages/deep-research-pack/content/')) hasPackContent = true;
      else hasPackCode = true;
    }
    if (f.startsWith('checks/lib/repo/export-jsdoc')) hasExportJsdoc = true;
    if (f.startsWith('checks/') || f.startsWith('tools/') || f.startsWith('probes/')) {
      hasChecksOrTools = true;
    }
    if (
      f.startsWith('.github/')
      || f === 'package.json'
      || f === '.oxlintrc.json'
      || f === '.oxlintrc.staged.json'
      || f === '.jscpd.json'
      || /^tsconfig.*\.json$/.test(f)
    ) {
      hasCiOrRoot = true;
    }
    if (f.startsWith('tests/fixtures/')) {
      for (const [prefix, mapped] of FIXTURE_ROUTE_MAP) {
        if (f.startsWith(prefix)) {
          for (const t of mapped) tests.add(t);
        }
      }
    }
    if (f.startsWith('tests/') && /\.(?:spec|test)\.mjs$/.test(f)) {
      hasTests = true;
      // tests/vendor/** 跑在**根 tsconfig**（vendor 源面），本车道（spec 用 pack client tsconfig）会把
      // Cordis/Loader 解析成另一份而必红——它们由 `pnpm test:vendor` 与 CI keyless job 拥有。
      // 不在这里直接加：加了等于让 pre-commit 去跑一条它没有正确平面的车道。
      if (!f.startsWith('tests/vendor/') && !HEAVY_TYPECHECKER_TESTS.has(f) && (!existing || existing.has(f))) {
        tests.add(f);
      }
    }
    if (
      (/\.(?:[cm]?js|sh)$/i.test(f) && !f.startsWith('vendor/') && !f.startsWith('packages/deep-research-pack/lib/'))
      || f === 'checks/language-legacy-tests.json'
      || f === 'checks/language-legacy-scripts.json'
    ) {
      hasScriptOrLegacy = true;
    }
    if ((f.startsWith('tests/') && /\.tsx?$/i.test(f)) || f === 'checks/no-unknown-casts-baseline.json') {
      hasTestTsOrUnknownBaseline = true;
    }
  }

  if (hasDoc) {
    for (const g of DOC_GATES) gates.add(g);
    tests.add('tests/checks/repo/docs-consistency.test.mjs');
    tests.add('tests/checks/repo/navigability-contract.test.mjs');
    tests.add('tests/checks/repo/docs-reference.test.mjs');
    tests.add('tests/checks/shared/runtime-layout.test.mjs');
  }
  if (hasNoteOrSkill) {
    for (const g of NOTE_GATES) gates.add(g);
    tests.add('tests/checks/shared/note-scan.test.mjs');
    if (hasNoteCode) {
      tests.add('tests/checks/repo/note-owner.test.mjs');
      tests.add('tests/checks/repo/note-tree.test.mjs');
      tests.add('tests/checks/repo/note-paths.test.mjs');
    }
  }
  if (hasSkillGolden) {
    tests.add('tests/checks/shared/skill-golden.test.mjs');
  }
  if (hasBacklog) {
    gates.add('backlog-liveness');
    tests.add('tests/checks/repo/backlog-liveness.test.mjs');
    if (hasBacklogCode) {
      tests.add('tests/checks/repo/staged-change-pairing.test.mjs');
    }
  }
  if (hasPack) {
    for (const g of PACK_GATES) gates.add(g);
    if (hasPackClient) {
      tests.add('tests/cockpit/client/**/*.spec.mjs');
      tests.add('tests/cockpit/shared/ui-perturbation-contract.spec.mjs');
      tests.add('tests/checks/test-infra/client-surface.test.mjs');
      tests.add('tests/checks/repo/client-domain-graph.test.mjs');
    }
    if (hasPackContent) {
      tests.add('tests/pack/content/*.spec.mjs');
      tests.add('tests/contracts/methodology-mapping.spec.mjs');
    }
    if (hasPackGuards) {
      tests.add('tests/pack/contract/*.spec.mjs');
      tests.add('tests/pack/guards/*.spec.mjs');
    }
    if (hasPackSrc) {
      tests.add('tests/checks/repo/semantic-guardrails.test.mjs');
      tests.add('tests/checks/repo/export-jsdoc.test.mjs');
    }
    if (hasExportJsdoc) {
      tests.add('tests/checks/repo/export-jsdoc.test.mjs');
    }
    if (hasPackCode) {
      tests.add('tests/cockpit/lib/**/*.spec.mjs');
      tests.add('tests/pack/contract/*.spec.mjs');
      tests.add('tests/pack/scripts/*.spec.mjs');
      tests.add('tests/pack/startup/*.spec.mjs');
      tests.add('tests/pack/defaults/*.spec.mjs');
      tests.add('tests/pack/fetch-fallback/*.spec.mjs');
    }
  }
  if (hasChecksOrTools) {
    for (const g of REPO_TOOL_GATES) gates.add(g);
    tests.add('tests/checks/repo/wide-suppress.test.mjs');
    tests.add('tests/checks/test-infra/run-silent-core.test.mjs');
    tests.add('tests/checks/harness/change-scope-route.test.mjs');
    tests.add('tests/checks/harness/verify-gates.test.mjs');
    tests.add('tests/checks/repo/script-file-size.test.mjs');
    tests.add('tests/checks/repo/navigability-contract.test.mjs');
    tests.add('tests/checks/shared/runtime-layout.test.mjs');
    tests.add('tests/checks/repo/language-discipline.test.mjs');
    tests.add('tests/checks/repo/no-unknown-casts.test.mjs');
  }
  if (hasCiOrRoot) {
    for (const g of DOC_GATES) gates.add(g);
    gates.add('pack-lint');
    gates.add('gate-ledger-sync');
    gates.add('pin-agreement');
    tests.add('tests/checks/test-infra/ci-workflow.test.mjs');
    tests.add('tests/checks/test-infra/ci-jobs.test.mjs');
    tests.add('tests/checks/repo/docs-reference.test.mjs');
  }
  if (hasVendor) {
    for (const g of VENDOR_GATES) gates.add(g);
    tests.add('tests/checks/harness/write-boundary.test.mjs');
    tests.add('tests/checks/repo/docs-consistency.test.mjs');
  }
  if (hasWriteBoundary) {
    tests.add('tests/checks/harness/write-boundary.test.mjs');
  }
  if (hasTests) {
    gates.add('pack-lint');
    tests.add('tests/checks/repo/test-placement.test.mjs');
  }
  if (hasScriptOrLegacy) {
    tests.add('tests/checks/repo/language-discipline.test.mjs');
  }
  if (hasTestTsOrUnknownBaseline) {
    gates.add('pack-lint');
    tests.add('tests/checks/repo/no-unknown-casts.test.mjs');
  }
  if (hasExportJsdoc) {
    tests.add('tests/checks/repo/export-jsdoc.test.mjs');
  }

  const needBaseSanity = tests.size === 0 || hasChecksOrTools;
  if (needBaseSanity) {
    for (const base of BASE_SANITY_TESTS) tests.add(base);
  }

  const mode = files.length === 0
    ? 'empty'
    : (hasDoc && !hasPack && !hasChecksOrTools && !hasCiOrRoot && !hasTests ? 'docs-only' : 'scoped');

  return {
    mode,
    stagedCount: files.length,
    verifyGates: [...gates],
    testPatterns: [...tests],
  };
}
