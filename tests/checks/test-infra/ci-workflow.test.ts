// ci-workflow.test.ts — GitHub Actions YAML validator & deduplication contract powered by yaml@2.
//
// Replaces the retired 536L hand-rolled bash parser (checks/lib/test-infra/ci-workflow.ts) with
// direct `parse(..., { uniqueKeys: true })` from `yaml@2.9.1`.
//
// Negative controls verify bad YAML, duplicate keys, missing metadata (on/permissions/concurrency/
// timeout-minutes), missing required checks, duplicate commands in one job, redundant lint/docs:check
// alongside verify, redundant build alongside typecheck, swallowed smoke errors, and compile-cache
// regressions all fail loudly.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { isRecord } from '../../../checks/lib/shared/unknown-readers.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const WORKFLOWS_DIR = join(ROOT, '.github', 'workflows')
const ACTIONS_DIR = join(ROOT, '.github', 'actions')
const SETUP_VENDOR_PATH = join(ACTIONS_DIR, 'setup-vendor', 'action.yml')

const COMPILE_CACHE_RE = /NODE_COMPILE_CACHE=\$\{\{\s*runner\.temp\s*\}\}\/node-compile-cache["']?\s*>>\s*["']?\$GITHUB_ENV["']?/
const GATE_TOKEN_RE = new RegExp(
  String.raw`\bpnpm\s+(verify|test(?::(?:mcp|coverage|spec|checks|vendor))?|`
  + String.raw`typecheck|lint(?::type-aware)?|docs:check|release:check|dup|build)(?![\w:-])`,
  'g',
)
const SMOKE_FILE_RE = /checks\/smoke\/([A-Za-z0-9._-]+\.(?:e2e|entry)\.ts)\b/g
const REQUIRED_VENDOR_CACHE_PATHS = [
  'vendor/dsh/vendor/*/lib',
  'vendor/dsh/apps/*/lib',
  'vendor/dsh/native/system/packages/*/bin',
  'vendor/dsh/native/system/packages/*/lib',
] as const

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')
const asSteps = (value: unknown): Record<string, unknown>[] =>
  (Array.isArray(value) ? value.filter(isRecord) : [])

function eventKeysOf(rawOn: unknown): string[] {
  if (typeof rawOn === 'string' && rawOn.trim() !== '') return [rawOn.trim()]
  if (Array.isArray(rawOn)) return rawOn.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  if (isRecord(rawOn)) return Object.keys(rawOn)
  return []
}

function needsOf(rawNeeds: unknown): string[] {
  if (typeof rawNeeds === 'string' && rawNeeds.trim() !== '') return [rawNeeds.trim()]
  if (Array.isArray(rawNeeds)) return rawNeeds.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
  return []
}

function activeShellLines(run: string): string[] {
  return run
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '' && !line.startsWith('#'))
}

function normalizeRun(run: string): string {
  return activeShellLines(run).join('\n').replace(/\s+/g, ' ').trim()
}

function stepInvokesNodeOrPnpm(step: Record<string, unknown>): boolean {
  const uses = textOf(step.uses)
  if (uses.startsWith('pnpm/action-setup@') || uses.startsWith('actions/setup-node@')) return true
  const run = textOf(step.run)
  if (run === '') return false
  return activeShellLines(run).some(line => /(?:^|[;&|]\s*)(?:[A-Za-z_]\w*=\S+\s+)*(?:env\s+)?(?:node|pnpm)(?:\s|$)/.test(line))
}

function isCompileCacheRedirect(step: Record<string, unknown>, requireBash: boolean): boolean {
  if (requireBash && textOf(step.shell) !== 'bash') return false
  return activeShellLines(textOf(step.run)).some(line => COMPILE_CACHE_RE.test(line))
}

function checkStepsProblems(label: string, steps: Record<string, unknown>[]): string[] {
  const problems: string[] = []
  const seenRuns = new Map<string, string>()
  const seenTokens = new Map<string, string>()
  for (const step of steps) {
    const stepLabel = textOf(step.name) === '' ? label : `${label} / ${textOf(step.name)}`
    const withObj = isRecord(step.with) ? step.with : null
    if (textOf(step.uses).startsWith('actions/cache@') && textOf(withObj?.path).includes('node-compile-cache')) {
      problems.push(`${stepLabel}: must not cache node-compile-cache via actions/cache`)
    }
    const run = textOf(step.run)
    if (run === '') continue
    const lines = activeShellLines(run)
    for (const line of lines) {
      if (line.includes('NODE_COMPILE_CACHE=') && !COMPILE_CACHE_RE.test(line)) {
        problems.push(`${stepLabel}: NODE_COMPILE_CACHE must redirect to \${{ runner.temp }}/node-compile-cache`)
      }
    }
    if (lines.some(line => line.includes('checks/smoke/'))) {
      for (const line of lines) {
        if (/(?:^|\s)set\s+\+e(?:\s|$)/.test(line)) problems.push(`${stepLabel}: smoke step forbids set +e`)
        if (!line.includes('checks/smoke/')) continue
        if (/^!\s/.test(line) || /\|\|\s*(?:true|exit\s+0|:)\b/.test(line) || /;\s*echo\b/.test(line)) {
          problems.push(`${stepLabel}: smoke command must propagate failures: ${line}`)
        }
      }
    }
    const norm = normalizeRun(run)
    if (norm !== '' && !/^echo\s/.test(norm)) {
      const prev = seenRuns.get(norm)
      if (prev !== undefined) problems.push(`${stepLabel}: duplicate run command (same as ${prev})`)
      else seenRuns.set(norm, stepLabel)
    }
    const tokens = new Set<string>()
    for (const match of lines.join('\n').matchAll(GATE_TOKEN_RE)) {
      if (match[1] !== undefined) tokens.add(`pnpm ${match[1]}`)
    }
    for (const match of lines.join('\n').matchAll(SMOKE_FILE_RE)) {
      if (match[1] !== undefined) tokens.add(`checks/smoke/${match[1]}`)
    }
    for (const token of tokens) {
      const prev = seenTokens.get(token)
      if (prev !== undefined) problems.push(`${stepLabel}: duplicate gate/test/smoke "${token}" (already in ${prev})`)
      else seenTokens.set(token, stepLabel)
    }
  }
  if (seenTokens.has('pnpm verify') && seenTokens.has('pnpm lint')) {
    problems.push(`${label}: redundant "pnpm lint" alongside "pnpm verify" (verify already runs pack-lint)`)
  }
  if (seenTokens.has('pnpm verify') && seenTokens.has('pnpm docs:check')) {
    problems.push(`${label}: redundant "pnpm docs:check" alongside "pnpm verify" (verify already runs docs-reference-fresh)`)
  }
  if (seenTokens.has('pnpm typecheck') && seenTokens.has('pnpm build')) {
    problems.push(`${label}: redundant "pnpm build" alongside "pnpm typecheck" (use tsdown on emitted lib/types)`)
  }
  return problems
}

function parseYamlObject(text: string, label: string): { doc: Record<string, unknown> | null; problems: string[] } {
  try {
    const parsed: unknown = parse(text, { uniqueKeys: true })
    if (!isRecord(parsed)) return { doc: null, problems: [`${label}: YAML root must be a mapping`] }
    return { doc: parsed, problems: [] }
  } catch (err) {
    return { doc: null, problems: [`${label}: YAML parse error: ${err instanceof Error ? err.message : String(err)}`] }
  }
}

function validateWorkflow(text: string, label: string): { doc: Record<string, unknown> | null; problems: string[] } {
  const { doc, problems } = parseYamlObject(text, label)
  if (doc === null) return { doc: null, problems }
  if (eventKeysOf(doc.on).length === 0) problems.push(`${label}: missing or empty trigger "on"`)
  if (!isRecord(doc.permissions) || Object.keys(doc.permissions).length === 0) {
    problems.push(`${label}: missing explicit "permissions" mapping`)
  }
  if (!isRecord(doc.concurrency) || textOf(doc.concurrency.group).trim() === '') {
    problems.push(`${label}: missing "concurrency.group"`)
  }
  if (!isRecord(doc.jobs) || Object.keys(doc.jobs).length === 0) {
    problems.push(`${label}: missing or empty "jobs" mapping`)
    return { doc, problems }
  }
  for (const [jobId, rawJob] of Object.entries(doc.jobs)) {
    const jobLabel = `${label} [job=${jobId}]`
    if (!isRecord(rawJob)) { problems.push(`${jobLabel}: job must be a mapping`); continue }
    const steps = asSteps(rawJob.steps)
    if (steps.length === 0) problems.push(`${jobLabel}: missing or empty "steps"`)
    if (jobId !== 'all-checks-passed' && (typeof rawJob['timeout-minutes'] !== 'number' || rawJob['timeout-minutes'] <= 0)) {
      problems.push(`${jobLabel}: missing positive "timeout-minutes"`)
    }
    for (const step of steps) {
      const withObj = isRecord(step.with) ? step.with : null
      if (textOf(step.uses).startsWith('actions/cache@') && textOf(withObj?.path).includes('vendor/dsh/')) {
        problems.push(`${jobLabel}: must not inline vendor actions/cache (use ./.github/actions/setup-vendor)`)
      }
    }
    problems.push(...checkStepsProblems(jobLabel, steps))
    const setupIdx = steps.findIndex(step => textOf(step.uses) === './.github/actions/setup-vendor')
    const redirectIdx = steps.findIndex(step => isCompileCacheRedirect(step, false))
    const firstNodeIdx = steps.findIndex(stepInvokesNodeOrPnpm)
    if (setupIdx !== -1 || firstNodeIdx !== -1) {
      const injectCandidates = [setupIdx, redirectIdx].filter(i => i >= 0)
      const injectIdx = injectCandidates.length === 0 ? -1 : Math.min(...injectCandidates)
      if (injectIdx === -1) problems.push(`${jobLabel}: Node/pnpm job missing setup-vendor or NODE_COMPILE_CACHE redirect`)
      else if (firstNodeIdx !== -1 && firstNodeIdx < injectIdx) {
        problems.push(`${jobLabel}: pnpm/node step precedes NODE_COMPILE_CACHE redirect`)
      }
    }
  }
  return { doc, problems }
}

function validateCompositeAction(text: string, label: string): string[] {
  const { doc, problems } = parseYamlObject(text, label)
  if (doc === null) return problems
  const runs = isRecord(doc.runs) ? doc.runs : null
  if (textOf(runs?.using) !== 'composite') problems.push(`${label}: runs.using must be "composite"`)
  const steps = asSteps(runs?.steps)
  if (steps.length === 0) { problems.push(`${label}: runs.steps must be non-empty`); return problems }
  problems.push(...checkStepsProblems(label, steps))
  if (label.endsWith('setup-vendor/action.yml')) {
    const redirectIdx = steps.findIndex(step => isCompileCacheRedirect(step, true))
    const firstNodeIdx = steps.findIndex(stepInvokesNodeOrPnpm)
    if (redirectIdx === -1) problems.push(`${label}: missing shell: bash NODE_COMPILE_CACHE redirect`)
    else if (firstNodeIdx !== -1 && redirectIdx >= firstNodeIdx) {
      problems.push(`${label}: NODE_COMPILE_CACHE redirect must precede first pnpm/node step`)
    }
    const vendorCaches = steps.filter(step =>
      textOf(step.uses).startsWith('actions/cache@') && textOf(isRecord(step.with) ? step.with.path : null).includes('vendor/dsh/'))
    if (vendorCaches.length !== 1) problems.push(`${label}: expected exactly 1 vendor actions/cache step`)
    else {
      const cacheWith = isRecord(vendorCaches[0]?.with) ? vendorCaches[0].with : null
      const cachePath = textOf(cacheWith?.path)
      const cacheKey = textOf(cacheWith?.key)
      for (const req of REQUIRED_VENDOR_CACHE_PATHS) {
        if (!cachePath.includes(req)) problems.push(`${label}: vendor cache path missing ${req}`)
      }
      if (!cacheKey.includes('runner.arch')) problems.push(`${label}: vendor cache key missing runner.arch`)
      if (!cacheKey.includes('hashFiles(')) problems.push(`${label}: vendor cache key missing hashFiles(`)
    }
    const verifyStep = steps.find(step => textOf(step.run).includes('node checks/lib/harness/vendor-artifacts.ts'))
    if (verifyStep === undefined) problems.push(`${label}: missing vendor-artifacts.ts verification step`)
    else if (verifyStep.if !== undefined) problems.push(`${label}: vendor-artifacts.ts step must run unconditionally`)
  }
  return problems
}

function executedSmokes(doc: Record<string, unknown>): Set<string> {
  const jobs = isRecord(doc.jobs) ? doc.jobs : {}
  const agg = isRecord(jobs['all-checks-passed']) ? jobs['all-checks-passed'] : null
  if (agg === null) return new Set()
  const needed = new Set(needsOf(agg.needs))
  const found = new Set<string>()
  for (const [id, rawJob] of Object.entries(jobs)) {
    if (!needed.has(id) || !isRecord(rawJob) || rawJob.if !== undefined || rawJob['continue-on-error'] === true) continue
    for (const step of asSteps(rawJob.steps)) {
      if (step['continue-on-error'] === true || (step.if !== undefined && step.if !== 'always()' && step.if !== true)) continue
      for (const match of activeShellLines(textOf(step.run)).join('\n').matchAll(SMOKE_FILE_RE)) {
        if (match[1] !== undefined) found.add(match[1])
      }
    }
  }
  return found
}

function requiredCommandsPresent(doc: Record<string, unknown>, required: readonly string[]): string[] {
  const jobs = isRecord(doc.jobs) ? doc.jobs : {}
  const agg = isRecord(jobs['all-checks-passed']) ? jobs['all-checks-passed'] : null
  const needed = new Set(agg === null ? [] : needsOf(agg.needs))
  const allRuns = Object.entries(jobs)
    .filter(([id, job]) => needed.has(id) && isRecord(job))
    .flatMap(([, job]) => asSteps(isRecord(job) ? job.steps : []).map(step => activeShellLines(textOf(step.run)).join('\n')))
    .join('\n')
  return required.filter(cmd => !allRuns.includes(cmd))
}

function listActionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(ent => ent.isDirectory())
    .map(ent => join(dir, ent.name, 'action.yml'))
    .sort()
}

test('all .github workflows and composite actions are valid, deduplicated, and cache-safe', () => {
  const workflowFiles = readdirSync(WORKFLOWS_DIR).filter(f => f.endsWith('.yml')).sort()
  const actionFiles = listActionFiles(ACTIONS_DIR)
  assert.ok(workflowFiles.length >= 6, `expected >= 6 workflows, got ${workflowFiles.length}`)
  assert.ok(actionFiles.length >= 1, `expected >= 1 composite action, got ${actionFiles.length}`)

  const problems: string[] = []
  const parsedWorkflows = new Map<string, Record<string, unknown>>()
  for (const file of workflowFiles) {
    const res = validateWorkflow(readFileSync(join(WORKFLOWS_DIR, file), 'utf8'), file)
    problems.push(...res.problems)
    if (res.doc !== null) parsedWorkflows.set(file, res.doc)
  }
  for (const actionFile of actionFiles) {
    const label = actionFile.slice(ROOT.length + 1)
    problems.push(...validateCompositeAction(readFileSync(actionFile, 'utf8'), label))
  }
  assert.deepEqual(problems, [], problems.join('\n'))

  const ciDoc = parsedWorkflows.get('ci.yml')
  const nightlyDoc = parsedWorkflows.get('nightly.yml')
  const clientUiDoc = parsedWorkflows.get('client-ui.yml')
  const mcpDoc = parsedWorkflows.get('mcp.yml')
  assert.ok(ciDoc && nightlyDoc && clientUiDoc && mcpDoc)

  assert.deepEqual(
    requiredCommandsPresent(ciDoc, ['pnpm verify', 'pnpm test', 'pnpm typecheck', 'pnpm lint:type-aware', 'pnpm release:check']),
    [],
    'ci.yml must keep all required checks wired inside all-checks-passed.needs',
  )
  // pnpm lint & pnpm docs:check are satisfied inside pnpm verify (pack-lint & docs-reference-fresh).
  const verifyContext = readFileSync(join(ROOT, 'checks', 'verify', 'context.ts'), 'utf8')
  assert.ok(verifyContext.includes("'pack-lint'"), 'verify must keep pack-lint registered (covers pnpm lint)')
  assert.ok(verifyContext.includes("'docs-reference-fresh'"), 'verify must keep docs-reference-fresh registered')

  const smokes = new Set([...executedSmokes(ciDoc), ...executedSmokes(nightlyDoc)])
  for (const file of ['run-accept.e2e.ts', 'lifecycle.entry.ts', 'client-load.entry.ts', 'snapshot-replay.entry.ts']) {
    assert.ok(smokes.has(file), `ci ∪ nightly must execute ${file}`)
  }
  assert.ok(!smokes.has('l4-lite.e2e.ts'), 'real-model smoke must stay outside keyless ci ∪ nightly')

  const clientUiEvents = eventKeysOf(clientUiDoc.on)
  assert.ok(clientUiEvents.includes('push') && clientUiEvents.includes('pull_request') && clientUiEvents.includes('workflow_dispatch'))
  assert.ok(!clientUiEvents.includes('pull_request_target'), 'client-ui.yml must forbid pull_request_target')
  assert.ok(executedSmokes(clientUiDoc).has('client-load.entry.ts'))

  const mcpJob = isRecord(mcpDoc.jobs) && isRecord(mcpDoc.jobs['mcp-contract']) ? mcpDoc.jobs['mcp-contract'] : null
  const testMcpStep = asSteps(mcpJob?.steps).find(step => textOf(step.run).includes('pnpm test:mcp'))
  assert.equal(textOf(testMcpStep?.if), "github.event_name == 'workflow_dispatch'", 'mcp.yml must not duplicate pnpm test:mcp on push/PR')
})

test('negative controls: rejects bad YAML, duplicate keys, missing checks/metadata, duplicates, and swallowed smokes', () => {
  const validPrefix = 'on:\n  push:\npermissions:\n  contents: read\nconcurrency:\n  group: g\n'
  assert.ok(validateWorkflow('jobs: [unclosed', 'bad-syntax.yml').problems.length > 0)
  assert.ok(validateWorkflow(`${validPrefix}jobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: echo ok\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: echo dup\n`, 'dup-key.yml').problems.length > 0)
  assert.ok(validateWorkflow('permissions:\n  contents: read\nconcurrency:\n  group: g\njobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: echo ok\n', 'no-on.yml').problems.length > 0)
  assert.ok(validateWorkflow('on: push\njobs:\n  a:\n    steps:\n      - run: echo ok\n', 'no-meta.yml').problems.length > 0)

  const dupCmd = `${validPrefix}jobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: pnpm test\n      - run: source tools/env.sh && pnpm test\n`
  assert.ok(validateWorkflow(dupCmd, 'dup-cmd.yml').problems.some(p => p.includes('duplicate gate/test/smoke')))

  const dupLint = `${validPrefix}jobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: pnpm verify\n      - run: pnpm lint\n`
  assert.ok(validateWorkflow(dupLint, 'dup-lint.yml').problems.some(p => p.includes('redundant "pnpm lint"')))

  const dupBuild = `${validPrefix}jobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: pnpm typecheck\n      - run: pnpm build\n`
  assert.ok(validateWorkflow(dupBuild, 'dup-build.yml').problems.some(p => p.includes('redundant "pnpm build"')))

  const swallowed = `${validPrefix}jobs:\n  a:\n    timeout-minutes: 5\n    steps:\n      - run: node checks/smoke/foo.e2e.ts || true\n      - run: |\n          set +e\n          node checks/smoke/bar.e2e.ts\n`
  const swallowedProblems = validateWorkflow(swallowed, 'swallow.yml').problems
  assert.ok(swallowedProblems.some(p => p.includes('must propagate failures')))
  assert.ok(swallowedProblems.some(p => p.includes('forbids set +e')))

  const missingCheckDoc = parseYamlObject(`${validPrefix}jobs:\n  k:\n    timeout-minutes: 5\n    steps:\n      - run: pnpm test\n  all-checks-passed:\n    needs: [k]\n    steps:\n      - run: echo ok\n`, 'missing.yml').doc
  assert.ok(missingCheckDoc !== null)
  assert.deepEqual(requiredCommandsPresent(missingCheckDoc, ['pnpm verify', 'pnpm test']), ['pnpm verify'])

  assert.ok(validateCompositeAction(readFileSync(SETUP_VENDOR_PATH, 'utf8').replace('shell: bash\n', ''), '.github/actions/setup-vendor/action.yml').length > 0)
})
