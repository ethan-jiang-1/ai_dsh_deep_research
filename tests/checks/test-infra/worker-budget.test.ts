// worker-budget.test.ts — 多仓同机 CPU worker/线程预算、POSIX 单调 nice 降权与全入口接线契约。
// 负例留证 2026-12-24：接线前首跑 vitest run --project checks tests/checks/test-infra/worker-budget.test.ts
// 报 4 passed / 1 failed（`仓内接线契约` 命中 vitest.config.ts 未引入 worker-budget.ts）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_TEST_NICE,
  LINT_THREADS_ENV,
  MAX_TEST_WORKERS,
  TEST_NICE_ENV,
  TEST_WORKERS_ENV,
  formatWorkerBudgetNotice,
  lowerProcessPriority,
  oxlintThreadBudget,
  resolveTargetNice,
  vitestWorkerBudget,
} from '../../../checks/lib/test-infra/worker-budget.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

test('vitestWorkerBudget：留一半核给宿主且硬顶为 4，非法核数安全兜底为 1', () => {
  assert.equal(MAX_TEST_WORKERS, 4)
  assert.equal(DEFAULT_TEST_NICE, 10)
  assert.equal(vitestWorkerBudget({}, 1), 1)
  assert.equal(vitestWorkerBudget({}, 2), 1)
  assert.equal(vitestWorkerBudget({}, 3), 1)
  assert.equal(vitestWorkerBudget({}, 4), 2)
  assert.equal(vitestWorkerBudget({}, 6), 3)
  assert.equal(vitestWorkerBudget({}, 8), 4)
  assert.equal(vitestWorkerBudget({}, 10), 4)
  assert.equal(vitestWorkerBudget({}, 64), 4)
  for (const badCores of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(vitestWorkerBudget({}, badCores), 1, `bad parallelism: ${String(badCores)}`)
  }
})

test('vitestWorkerBudget：DR_TEST_WORKERS 显式覆盖且垃圾值回落默认预算', () => {
  assert.equal(vitestWorkerBudget({ [TEST_WORKERS_ENV]: '7' }, 10), 7)
  assert.equal(vitestWorkerBudget({ [TEST_WORKERS_ENV]: ' 2 ' }, 10), 2)
  assert.equal(vitestWorkerBudget({ [TEST_WORKERS_ENV]: '1' }, 10), 1)
  for (const raw of ['', '   ', '0', '-1', '1.5', 'lots', 'Infinity', '1e2']) {
    assert.equal(vitestWorkerBudget({ [TEST_WORKERS_ENV]: raw }, 10), 4, `ignored override: ${JSON.stringify(raw)}`)
  }
})

test('oxlintThreadBudget：按并发进程/引擎均分预算，支持 DR_LINT_THREADS 覆盖与 DR_TEST_WORKERS 联动', () => {
  assert.equal(oxlintThreadBudget({}, 10, 1), 4)
  assert.equal(oxlintThreadBudget({}, 10, 2), 2)
  assert.equal(oxlintThreadBudget({}, 4, 2), 1)
  assert.equal(oxlintThreadBudget({}, 10, 4), 1)
  assert.equal(oxlintThreadBudget({}, 2, 2), 1)
  assert.equal(oxlintThreadBudget({ [TEST_WORKERS_ENV]: '6' }, 10, 2), 3)
  assert.equal(oxlintThreadBudget({ [LINT_THREADS_ENV]: '5' }, 10, 2), 5)
  assert.equal(oxlintThreadBudget({ [LINT_THREADS_ENV]: ' 3 ' }, 10, 2), 3)
  for (const raw of ['', '0', '-1', '1.5', 'auto', '1e1']) {
    assert.equal(oxlintThreadBudget({ [LINT_THREADS_ENV]: raw }, 10, 2), 2, `ignored lint override: ${JSON.stringify(raw)}`)
  }
})

test('resolveTargetNice 与 lowerProcessPriority：单调降权、win32/关闭跳过、受限环境 fail-soft 与诊断文案', () => {
  assert.equal(resolveTargetNice({}), 10)
  assert.equal(resolveTargetNice({ [TEST_NICE_ENV]: '0' }), null)
  assert.equal(resolveTargetNice({ [TEST_NICE_ENV]: '1' }), 1)
  assert.equal(resolveTargetNice({ [TEST_NICE_ENV]: ' 19 ' }), 19)
  assert.equal(resolveTargetNice({ [TEST_NICE_ENV]: '15' }), 15)
  for (const raw of ['', '-5', '20', '1.5', 'high']) {
    assert.equal(resolveTargetNice({ [TEST_NICE_ENV]: raw }), 10, `ignored nice override: ${JSON.stringify(raw)}`)
  }

  const calls: Array<[number, number]> = []
  const applied = lowerProcessPriority({
    platform: 'darwin',
    env: {},
    getPriority: () => 0,
    setPriority: (pid, prio) => { calls.push([pid, prio]) },
  })
  assert.deepEqual(applied, { applied: true, priority: 10, target: 10 })
  assert.deepEqual(calls, [[0, 10]])

  const linuxApplied = lowerProcessPriority({
    platform: 'linux',
    env: { [TEST_NICE_ENV]: '15' },
    getPriority: () => 0,
    setPriority: (pid, prio) => { calls.push([pid, prio]) },
  })
  assert.deepEqual(linuxApplied, { applied: true, priority: 15, target: 15 })
  assert.deepEqual(calls, [[0, 10], [0, 15]])

  for (const existing of [10, 15]) {
    const noRaiseCalls: Array<[number, number]> = []
    const res = lowerProcessPriority({
      platform: 'darwin',
      env: {},
      getPriority: () => existing,
      setPriority: (pid, prio) => { noRaiseCalls.push([pid, prio]) },
    })
    assert.deepEqual(res, { applied: false, priority: existing, target: 10 })
    assert.deepEqual(noRaiseCalls, [], `must never attempt to raise priority from ${existing}`)
  }

  let winTouched = false
  const winRes = lowerProcessPriority({
    platform: 'win32',
    env: {},
    getPriority: () => { winTouched = true; return 0 },
    setPriority: () => { winTouched = true },
  })
  assert.deepEqual(winRes, { applied: false, priority: null, target: null })
  assert.equal(winTouched, false)

  const optOutCalls: Array<[number, number]> = []
  const optOutRes = lowerProcessPriority({
    platform: 'linux',
    env: { [TEST_NICE_ENV]: '0' },
    getPriority: () => 0,
    setPriority: (pid, prio) => { optOutCalls.push([pid, prio]) },
  })
  assert.deepEqual(optOutRes, { applied: false, priority: null, target: null })
  assert.deepEqual(optOutCalls, [])

  const epermRes = lowerProcessPriority({
    platform: 'linux',
    env: {},
    getPriority: () => 0,
    setPriority: () => { throw new Error('EPERM') },
  })
  assert.deepEqual(epermRes, { applied: false, priority: 0, target: 10 })

  const readFailRes = lowerProcessPriority({
    platform: 'linux',
    env: {},
    getPriority: () => { throw new Error('EPERM') },
    setPriority: () => {},
  })
  assert.deepEqual(readFailRes, { applied: false, priority: null, target: 10 })

  assert.equal(
    formatWorkerBudgetNotice(4, 10, 10),
    'test: vitest maxWorkers=4 (availableParallelism=10; DR_TEST_WORKERS overrides; nice=10)',
  )
  assert.equal(
    formatWorkerBudgetNotice(2, 4, null),
    'test: vitest maxWorkers=2 (availableParallelism=4; DR_TEST_WORKERS overrides)',
  )
})

test('仓内接线契约：Vitest、Lint、verify、smoke runner 与 pre-push 统一消费 worker-budget 与 POSIX nice', () => {
  const vitestCfg = read('vitest.config.ts')
  assert.match(vitestCfg, /from '\.\/checks\/lib\/test-infra\/worker-budget\.ts'/)
  assert.match(vitestCfg, /vitestWorkerBudget\(\)/)
  assert.match(vitestCfg, /lowerProcessPriority\(\)/)
  assert.doesNotMatch(vitestCfg, /process\.env\.CI === 'true'/)
  assert.doesNotMatch(vitestCfg, /Math\.min\(availableParallelism\(\),\s*6\)/)
  const projectsIdx = vitestCfg.indexOf('projects: [')
  assert.ok(projectsIdx >= 0, 'vitest.config.ts must define projects')
  const projectsBlock = vitestCfg.slice(projectsIdx, vitestCfg.indexOf('coverage: {', projectsIdx))
  assert.doesNotMatch(projectsBlock, /\bmaxWorkers\b/, 'per-project maxWorkers must stay unified at root')

  const runSilent = read('tools/test/run-silent.ts')
  assert.match(runSilent, /worker-budget\.ts/)
  assert.match(runSilent, /lowerProcessPriority\(\)/)
  assert.match(runSilent, /vitestWorkerBudget\(\)/)
  assert.match(runSilent, /--maxWorkers=/)

  const srcCoverage = read('tools/test/src-coverage.ts')
  assert.match(srcCoverage, /worker-budget\.ts/)
  assert.match(srcCoverage, /lowerProcessPriority\(\)/)
  assert.match(srcCoverage, /vitestWorkerBudget\(\)/)
  assert.match(srcCoverage, /--maxWorkers=/)

  const runLint = read('tools/test/run-lint.ts')
  assert.match(runLint, /worker-budget\.ts/)
  assert.match(runLint, /lowerProcessPriority\(\)/)
  assert.match(runLint, /oxlintThreadBudget/)
  assert.match(runLint, /--threads=/)
  assert.match(runLint, /GOMAXPROCS/)

  const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> }
  assert.equal(pkg.scripts?.['lint:staged'], 'node tools/test/run-lint.ts staged')
  assert.equal(pkg.scripts?.['lint:type-aware'], 'node tools/test/run-lint.ts type-aware')

  const verify = read('checks/verify/verify.ts')
  assert.match(verify, /worker-budget\.ts/)
  assert.match(verify, /lowerProcessPriority\(\)/)

  const bPackLint = read('checks/verify/gates/b-pack-lint.ts')
  assert.match(bPackLint, /oxlintThreadBudget/)
  assert.match(bPackLint, /--threads=/)

  const gatesE2e = read('checks/smoke/gates.e2e.ts')
  assert.match(gatesE2e, /worker-budget\.ts/)
  assert.match(gatesE2e, /vitestWorkerBudget\(\)/)
  assert.match(gatesE2e, /lowerProcessPriority\(\)/)

  const mutationE2e = read('checks/smoke/mutation.e2e.ts')
  assert.match(mutationE2e, /worker-budget\.ts/)
  assert.match(mutationE2e, /lowerProcessPriority\(\)/)

  const runLane = read('checks/test/run-lane.ts')
  assert.match(runLane, /worker-budget\.ts/)
  assert.match(runLane, /lowerProcessPriority\(\)/)

  const prePush = read('tools/hooks/pre-push')
  const reniceIdx = prePush.indexOf('renice')
  const typecheckIdx = prePush.indexOf('pnpm typecheck')
  assert.ok(prePush.includes('DR_TEST_NICE'), 'pre-push must honor DR_TEST_NICE')
  assert.ok(reniceIdx >= 0 && typecheckIdx > reniceIdx, 'pre-push must renice before pnpm typecheck')
})

// 负例留证 2026-12-25：BUG-1202 / BUG-1203 — GOMAXPROCS 预算夹取与 pre-push 同源 nice 解析。
test('BUG-1202: run-lint caps inherited GOMAXPROCS (invalid/high) to the thread budget', async () => {
  const { gomaxprocsBudgetOf, threadsFlagValueOf } = await import('../../../checks/lib/test-infra/worker-budget.ts')
  const budget = oxlintThreadBudget(process.env, undefined, 2)
  assert.equal(gomaxprocsBudgetOf({ GOMAXPROCS: 'abc' }, budget), budget)
  assert.equal(gomaxprocsBudgetOf({ GOMAXPROCS: '64' }, budget), budget)
  assert.equal(gomaxprocsBudgetOf({ GOMAXPROCS: '1' }, budget), 1)
  assert.equal(gomaxprocsBudgetOf({}, budget), budget)
  assert.equal(threadsFlagValueOf(['--threads', '2']), 2)
  assert.equal(threadsFlagValueOf(['--threads=1']), 1)
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const src = readFileSync(join(root, 'tools/test/run-lint.ts'), 'utf8')
  assert.equal(src.includes('process.env.GOMAXPROCS ||'), false)
  assert.equal(src.includes('gomaxprocsBudgetOf(process.env, effectiveThreads)'), true)
})

test('BUG-1203: pre-push parses DR_TEST_NICE with the same fallback as resolveTargetNice', () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const src = readFileSync(join(root, 'tools/hooks/pre-push'), 'utf8')
  assert.equal(src.includes('worker-budget.ts'), true)
  assert.equal(src.includes('resolveTargetNice'), true)
  assert.equal(src.includes('renice "${DR_TEST_NICE:-10}"'), false)
  const cases: Array<[string | undefined, number | null]> = [['abc', 10], [' 10 ', 10], ['-5', 10], ['20', 10], ['15', 15], ['0', null], [undefined, 10]]
  for (const [value, expected] of cases) {
    const env: NodeJS.ProcessEnv = value === undefined ? {} : { DR_TEST_NICE: value }
    assert.equal(resolveTargetNice(env), expected, String(value))
  }
})
