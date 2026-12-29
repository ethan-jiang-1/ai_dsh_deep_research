// ci-workflow 契约（BUG-172）——GitHub Actions 的**执行面**子集：
//   - `jobs:` 键用完整 job id 字符集（下划线/大写可见）；
//   - step 的 `if: false` / `continue-on-error: true` 不算执行；
//   - job 不在 `all-checks-passed.needs` 不算 CI 证据；
//   - 注释 / echo / heredoc 里的路径不算；`run: |` 块里的 node 才算。
//
// 反证：把 `executedSmokeFiles` 的 step 条件判断删掉 → if:false 例红；把 needs 过滤删掉 →
// not-in-needs 例红；把 heredoc 跳过删掉 → heredoc 例红。
// 负例留证 2026-11-14：BUG-172 / BUG-177——删掉 step `if: false` / `continue-on-error` 过滤或
//   不剥离 `${{ }}` 外壳 → skipped/continued 例假绿或 `${{ always() }}` 例假红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ciWorkflowRunProblems,
  compileCacheRedirectProblems,
  eventKeys,
  executedSmokeFiles,
  jobIds,
  parseWorkflow,
} from '../../../checks/lib/test-infra/ci-workflow.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const SYNTHETIC = `
on:
  workflow_dispatch:
  pull_request_target:

jobs:
  keyless:
    steps:
      - name: commented
        run: "echo 'probe: disabled'" # node checks/smoke/commented.e2e.ts
      - name: skipped
        if: false
        run: node checks/smoke/skipped.e2e.ts
      - name: continued
        continue-on-error: true
        run: node checks/smoke/continued.e2e.ts
      - name: real
        run: |
          echo start
          node --import tsx/esm checks/smoke/real.e2e.ts
      - name: heredoc
        run: |
          cat > /tmp/probe <<EOF
          node checks/smoke/heredoc.e2e.ts
          EOF
  deploy:
    steps:
      - run: source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/second.e2e.ts
  orphan:
    steps:
      - run: node checks/smoke/orphan.e2e.ts
      - run: node checks/smoke/orphan.e2e.mjs
  all-checks-passed:
    if: always()
    needs: [keyless, deploy]
    steps:
      - run: echo done
`

test('parseWorkflow：jobs 键含下划线/大写，needs 与 on: 键集合可见', () => {
  const workflow = parseWorkflow(SYNTHETIC)
  assert.deepEqual(jobIds(workflow), ['keyless', 'deploy', 'orphan', 'all-checks-passed'])
  assert.deepEqual(eventKeys(workflow), ['workflow_dispatch', 'pull_request_target'])
  const aggregate = workflow.jobs.find(job => job.id === 'all-checks-passed')
  assert.ok(aggregate !== undefined)
  assert.deepEqual(aggregate.needs, ['keyless', 'deploy'])
  assert.deepEqual(eventKeys(parseWorkflow('on: [push, workflow_dispatch]\n')), ['push', 'workflow_dispatch'])
  assert.deepEqual(eventKeys(parseWorkflow('on: workflow_dispatch\n')), ['workflow_dispatch'])
})

test('executedSmokeFiles：只计 needs 内、无跳过条件、run 里真实 node 执行的文件（BUG-172）', () => {
  assert.deepEqual(
    [...executedSmokeFiles(SYNTHETIC)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    ['real.e2e.ts', 'second.e2e.ts'],
  )
  assert.deepEqual([...executedSmokeFiles('jobs:\n  keyless:\n    steps:\n      - run: node checks/smoke/x.e2e.ts\n')], [],
    '无 all-checks-passed = 没有 CI 证据（fail-closed）')
  assert.deepEqual([...executedSmokeFiles('nonsense')], [], '解析不出 jobs = 空集，不猜')
})

test('真实工作流：ci ∪ nightly 覆盖必需 smoke；重冒烟必须在某个工作流执行（不许无声消失）', () => {
  const ciText = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  const nightlyText = readFileSync(join(ROOT, '.github', 'workflows', 'nightly.yml'), 'utf8')
  const executed = new Set([...executedSmokeFiles(ciText), ...executedSmokeFiles(nightlyText)])
  assert.ok(executed.size >= 6, `防空语料：CI 执行面过少（${executed.size}）`)
  for (const file of ['run-accept.e2e.ts', 'lifecycle.entry.ts', 'client-load.entry.ts', 'snapshot-replay.entry.ts']) {
    assert.ok(executed.has(file), `CI 执行面（ci ∪ nightly）应含 ${file}`)
  }
  assert.ok(!executed.has('l4-lite.e2e.ts'), '真模型档不在 keyless CI 执行面')
  // 2026-11-16 频率分层：慢证据进 nightly（每日 + 手动），push 门禁只留 keyless；
  // 但两条重冒烟必须在某个 CI 工作流里执行，且 registry 标 ci——不许无声消失。
  const registryRaw: unknown = JSON.parse(readFileSync(join(ROOT, 'checks', 'smoke', 'registry.json'), 'utf8'))
  if (typeof registryRaw !== 'object' || registryRaw === null || Array.isArray(registryRaw)) {
    assert.fail('checks/smoke/registry.json must be an object')
  }
  const clientLoadEntry = 'client-load.entry.ts' in registryRaw ? registryRaw['client-load.entry.ts'] : undefined
  const snapshotReplayEntry = 'snapshot-replay.entry.ts' in registryRaw ? registryRaw['snapshot-replay.entry.ts'] : undefined
  for (const [file, entry] of [
    ['client-load.entry.ts', clientLoadEntry],
    ['snapshot-replay.entry.ts', snapshotReplayEntry],
  ] as const) {
    const tier = typeof entry === 'object' && entry !== null && 'tier' in entry ? entry.tier : undefined
    assert.equal(tier, 'nightly', `${file} 在 nightly 执行面时必须 registry 标 nightly（push 面与夜间面可区分）`)
  }
})
test('表达式归一：${{ }} 外壳不改变 always/true/false 语义（step / continue-on-error / job，BUG-177）', () => {
  const wf = (ifExpr = '', coe = '') => `on:\n  workflow_dispatch:\njobs:\n  smoke:\n    steps:\n      - name: s\n${ifExpr === '' ? '' : `        if: ${ifExpr}\n`}${coe === '' ? '' : `        continue-on-error: ${coe}\n`}        run: node checks/smoke/foo.e2e.ts\n  all-checks-passed:\n    needs: [smoke]\n`
  for (const expr of ['always()', '${{ always() }}', 'true', '${{ true }}']) {
    assert.deepEqual([...executedSmokeFiles(wf(expr))], ['foo.e2e.ts'], `step if ${expr}`)
  }
  for (const expr of ['false', '${{ false }}', 'failure()']) {
    assert.deepEqual([...executedSmokeFiles(wf(expr))], [], `step if ${expr}`)
  }
  for (const coe of ['true', '${{ true }}']) assert.deepEqual([...executedSmokeFiles(wf('', coe))], [], `coe ${coe}`)
  for (const coe of ['false', '${{ false }}']) assert.deepEqual([...executedSmokeFiles(wf('', coe))], ['foo.e2e.ts'], `coe ${coe}`)

  const job = (cond: string): string => `jobs:\n  smoke:\n    if: ${cond}\n    steps:\n      - run: node checks/smoke/foo.e2e.ts\n  all-checks-passed:\n    needs: [smoke]\n`
  for (const cond of ['always()', '${{ always() }}', 'true']) assert.deepEqual([...executedSmokeFiles(job(cond))], ['foo.e2e.ts'], `job if ${cond}`)
  for (const cond of ['false', '${{ false }}', 'failure()']) assert.deepEqual([...executedSmokeFiles(job(cond))], [], `job if ${cond}`)
})

test('parseEvents：空映射 / 带 inputs 的 mapping / 行尾注释都算事件', () => {
  for (const text of [
    'on:\n  workflow_dispatch: {}\n',
    'on:\n  workflow_dispatch: { inputs: { x: { type: string } } }\n',
    'on:\n  workflow_dispatch: # manual\n',
  ]) {
    assert.deepEqual(eventKeys(parseWorkflow(text)), ['workflow_dispatch'], text)
  }
  assert.deepEqual(eventKeys(parseWorkflow('on:\n  push:\n  workflow_dispatch: {}\n')), ['push', 'workflow_dispatch'])
})

// 负例留证 2026-11-14：BUG-184——normalizeExpression 先剥 ${{ }} 再 unquote/注释，quoted/注释
// 表达式漏判；红配方 = 把顺序退回旧实现 → 本组红。
// 负例留证 2026-11-14：BUG-187——splitCommands 丢运算符、逐段认 node，短路段假绿；
// 红配方 = 退回字符串数组 → 短路矩阵红。
// 负例留证 2026-11-14：BUG-190——parseEvents 不展开 inline flow mapping，合法 on: 假红；
// 红配方 = 删 flowKeys 分支 → flow matrix 红。
test('表达式外层：引号 / YAML 行尾注释 / ${{ }} 组合都要归一（BUG-184）', () => {
  const wf = (ifExpr = '', coe = '') => `on:\n  workflow_dispatch:\njobs:\n  smoke:\n    steps:\n      - name: s\n${ifExpr === '' ? '' : `        if: ${ifExpr}\n`}${coe === '' ? '' : `        continue-on-error: ${coe}\n`}        run: node checks/smoke/foo.e2e.ts\n  all-checks-passed:\n    needs: [smoke]\n`
  for (const expr of ['"${{ always() }}"', 'always() # comment', '${{ true }} # c']) {
    assert.deepEqual([...executedSmokeFiles(wf(expr))], ['foo.e2e.ts'], `if ${expr}`)
  }
  for (const coe of ['"${{ true }}"', 'true # comment']) {
    assert.deepEqual([...executedSmokeFiles(wf('', coe))], [], `coe ${coe}`)
  }
  for (const expr of ['"${{ false }}"', 'false # c']) assert.deepEqual([...executedSmokeFiles(wf(expr))], [], `if ${expr}`)
  assert.deepEqual([...executedSmokeFiles(wf('', 'false # c'))], ['foo.e2e.ts'], 'coe false # c')
})

test('shell 短路 / 多位数退出码 / 取反 / 多行 pipefail 失败后不计执行（BUG-187）', () => {
  const wf = (run: string): string => `on:\n  workflow_dispatch:\njobs:\n  smoke:\n    steps:\n      - name: s\n        run: ${run}\n  all-checks-passed:\n    needs: [smoke]\n`
  for (const run of [
    'false && node checks/smoke/foo.e2e.ts',
    'exit 10 && node checks/smoke/foo.e2e.ts',
    '"! node checks/smoke/foo.e2e.ts"',
    '! node checks/smoke/foo.e2e.ts',
    'true || node checks/smoke/foo.e2e.ts',
    'node checks/smoke/foo.e2e.ts || true',
    'node checks/smoke/foo.e2e.ts &',
    '|\n          false\n          node checks/smoke/foo.e2e.ts',
  ]) {
    assert.deepEqual([...executedSmokeFiles(wf(run))], [], run)
  }
  for (const run of ['node checks/smoke/foo.e2e.ts', 'node checks/smoke/foo.e2e.ts && echo ok', 'echo start && node checks/smoke/foo.e2e.ts']) {
    assert.deepEqual([...executedSmokeFiles(wf(run))], ['foo.e2e.ts'], run)
  }
})

test('YAML 畸形或重复键 fail-closed（不静默取一个 job 凑绿）', () => {
  const dup = 'on: push\njobs:\n  smoke:\n    steps:\n      - run: node checks/smoke/foo.e2e.ts\n  smoke:\n    if: false\n    steps:\n      - run: echo noop\n  all-checks-passed:\n    needs: [smoke]\n'
  assert.deepEqual([...executedSmokeFiles(dup)], [])
})

test('写入侧规范 run: 门：真实 ci.yml 与 model-smoke.yml 零违规，歧义 shell 包装判红', () => {
  for (const file of ['ci.yml', 'model-smoke.yml', 'client-ui.yml']) {
    const content = readFileSync(join(ROOT, '.github', 'workflows', file), 'utf8')
    assert.deepEqual(ciWorkflowRunProblems(content, file), [], `${file} 必须满足规范 smoke run: 形状`)
  }
  const clientUiText = readFileSync(join(ROOT, '.github', 'workflows', 'client-ui.yml'), 'utf8')
  const clientUiWorkflow = parseWorkflow(clientUiText)
  assert.deepEqual(eventKeys(clientUiWorkflow), clientUiWorkflow.events)
  const clientUiKeys = clientUiWorkflow.events
  assert.ok(clientUiKeys.includes('push') && clientUiKeys.includes('pull_request') && clientUiKeys.includes('workflow_dispatch'),
    `client-ui.yml 必须由 push/pull_request/workflow_dispatch 触发：${clientUiKeys.join(', ')}`)
  assert.ok(!clientUiKeys.includes('pull_request_target'), 'client-ui.yml 禁止 pull_request_target')
  assert.ok(clientUiText.includes('packages/deep-research-pack/src/client/**'), 'client-ui.yml 必须按 client 路径条件触发')
  assert.ok(executedSmokeFiles(clientUiText).has('client-load.entry.ts'), 'client-ui.yml 必须真实执行 client-load.entry.ts 并进 all-checks-passed')
  const badCases = [
    ['or-swallow', 'jobs:\n  k:\n    steps:\n      - run: node checks/smoke/a.e2e.ts || true\n'],
    ['semicolon-chain', 'jobs:\n  k:\n    steps:\n      - run: node checks/smoke/a.e2e.ts; echo ok\n'],
    ['negated', 'jobs:\n  k:\n    steps:\n      - run: "! node checks/smoke/a.e2e.ts"\n'],
    ['subshell', 'jobs:\n  k:\n    steps:\n      - run: (node checks/smoke/a.e2e.ts)\n'],
    ['set-plus-e', 'jobs:\n  k:\n    steps:\n      - run: |\n          set +e\n          node checks/smoke/a.e2e.ts\n'],
    ['arbitrary-prefix-and', 'jobs:\n  k:\n    steps:\n      - run: echo hi && node checks/smoke/a.e2e.ts\n'],
  ]
  for (const [name, yml] of badCases) {
    assert.ok(ciWorkflowRunProblems(yml, name).length > 0, `非规范 smoke run 应判红：${name}`)
  }
})

test('on: flow mapping / key 前空格（BUG-190）', () => {
  for (const text of [
    'on: { workflow_dispatch: {} }\n',
    'on: { workflow_dispatch: { inputs: { x: { type: string } } } }\n',
    'on: { workflow_dispatch: {}, pull_request_target: {} }\n',
    'on:\n  workflow_dispatch : {}\n',
  ]) {
    const expected = text.includes('pull_request_target') ? ['workflow_dispatch', 'pull_request_target'] : ['workflow_dispatch']
    assert.deepEqual(eventKeys(parseWorkflow(text)), expected, text)
  }
})

// 负例留证 2026-12-07：共享同一 actions/cache key 的工作流若 path 集合不同（实测 ci.yml 漏 vendor/*/lib，
// nightly/client-ui 漏 apps/*/lib 且共用 vendor-v2-<sha>），先跑的工作流会污染缓存键导致后跑工作流缺件。
// 红配方：删掉任一工作流里的 vendor/dsh/vendor/*/lib 或 vendor/dsh/apps/*/lib → 本用例红。
function extractVendorCaches(ymlText: string): Array<{ key: string; paths: string[] }> {
  const caches: Array<{ key: string; paths: string[] }> = []
  const lines = ymlText.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const startLine = lines[i]
    if (startLine === undefined || !/uses:\s*actions\/cache@/.test(startLine)) continue
    const indent = (startLine.match(/^(\s*)/)?.[1] ?? '').length
    let key: string | null = null
    const paths: string[] = []
    let inPath = false
    let pathIndent = -1
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j]
      if (line === undefined) break
      if (line.trim() === '' || line.trim().startsWith('#')) continue
      const curIndent = (line.match(/^(\s*)/)?.[1] ?? '').length
      if (curIndent <= indent && /^\s*-\s/.test(line)) break
      if (curIndent < indent) break
      if (/^\s*path:\s*\|/.test(line)) {
        inPath = true
        pathIndent = curIndent
        continue
      }
      if (inPath) {
        if (curIndent > pathIndent) {
          paths.push(line.trim())
          continue
        }
        inPath = false
      }
      const keyMatch = /^\s*key:\s*(.+?)\s*$/.exec(line)
      if (keyMatch !== null && keyMatch[1] !== undefined) key = keyMatch[1]
    }
    if (key !== null && paths.some(p => p.startsWith('vendor/dsh/'))) {
      caches.push({ key, paths: [...paths].sort() })
    }
  }
  return caches
}

test('CI vendor 缓存键路径与后置完整性校验：单一 composite action 覆盖全部工作流（含 native/lib、arch/脚本哈希与无条件检验）', () => {
  const actionPath = join(ROOT, '.github', 'actions', 'setup-vendor', 'action.yml')
  const actionText = readFileSync(actionPath, 'utf8')
  const actionCaches = extractVendorCaches(actionText)
  assert.equal(actionCaches.length, 1, `setup-vendor/action.yml 应只含 1 处 vendor cache，实际：${actionCaches.length}`)
  const cache = actionCaches[0]
  assert.ok(cache !== undefined)
  for (const requiredPath of [
    'vendor/dsh/vendor/*/lib',
    'vendor/dsh/apps/*/lib',
    'vendor/dsh/native/system/packages/*/bin',
    'vendor/dsh/native/system/packages/*/lib',
  ]) {
    assert.ok(cache.paths.includes(requiredPath), `setup-vendor vendor 缓存缺少 ${requiredPath}`)
  }
  assert.match(cache.key, /runner\.arch/, 'vendor 缓存键必须包含 runner.arch')
  assert.match(cache.key, /hashFiles\(/, 'vendor 缓存键必须包含构建脚本 hashFiles')

  const verifyStep = actionText.match(/- name: Verify vendor artifacts[\s\S]*?(?=\n {4}- |\n$|$)/)?.[0] ?? ''
  assert.match(verifyStep, /node checks\/lib\/harness\/vendor-artifacts\.ts/, 'setup-vendor 必须包含产物终验步骤')
  assert.doesNotMatch(verifyStep, /\n\s*if:/, 'Verify vendor artifacts 必须无条件执行（缓存命中时也要校验）')

  const workflowsDir = join(ROOT, '.github', 'workflows')
  const files = readdirSync(workflowsDir).filter(f => f.endsWith('.yml')).sort()
  let setupActionRefs = 0
  const workflowsUsingSetupAction = new Set<string>()
  for (const file of files) {
    const text = readFileSync(join(workflowsDir, file), 'utf8')
    const rawCaches = extractVendorCaches(text)
    assert.equal(rawCaches.length, 0, `${file} 不应再重复内联 vendor actions/cache 块，必须收口到 setup-vendor`)
    const matches = [...text.matchAll(/uses:\s*\.\/\.github\/actions\/setup-vendor\b/g)]
    if (matches.length > 0) workflowsUsingSetupAction.add(file)
    setupActionRefs += matches.length
  }
  for (const expectedWorkflow of ['ci.yml', 'client-ui.yml', 'model-smoke.yml', 'nightly.yml']) {
    assert.ok(workflowsUsingSetupAction.has(expectedWorkflow), `${expectedWorkflow} 必须使用 ./.github/actions/setup-vendor`)
  }
  assert.ok(setupActionRefs >= 7, `防空语料：只扫描到 ${setupActionRefs} 处 setup-vendor 引用（预期 >= 7）`)
})

test('CI NODE_COMPILE_CACHE 契约：setup-vendor 与全部 Node workflow 在首个 pnpm/node 前重定向到 runner.temp 且禁 actions/cache', () => {
  const setupActionText = readFileSync(join(ROOT, '.github', 'actions', 'setup-vendor', 'action.yml'), 'utf8')
  const workflowsDir = join(ROOT, '.github', 'workflows')
  const workflows = readdirSync(workflowsDir)
    .filter(f => f.endsWith('.yml'))
    .sort()
    .map(file => ({ file, text: readFileSync(join(workflowsDir, file), 'utf8') }))
  const result = compileCacheRedirectProblems({ setupActionText, workflows })
  assert.ok(result.checkedNodeJobs >= 10, `防空语料：扫描到的 Node/pnpm job 过少（${result.checkedNodeJobs}）`)
  assert.deepEqual(result.problems, [], result.problems.join('\n'))
})

test('CI NODE_COMPILE_CACHE 变异矩阵：缺失/缺 shell/顺序错/错目标/actions-cache 均判红，纯 shell job 放行', () => {
  const validAction = `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Redirect Node compile cache to runner temp
      shell: bash
      run: echo "NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache" >> "$GITHUB_ENV"
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`
  const pureShellWorkflow = `on: push
jobs:
  all-checks-passed:
    runs-on: ubuntu-latest
    steps:
      - name: All checks passed
        run: echo "ok"
`
  const pureResult = compileCacheRedirectProblems({
    setupActionText: validAction,
    workflows: [{ file: 'pure.yml', text: pureShellWorkflow }],
  })
  assert.equal(pureResult.checkedNodeJobs, 0)
  assert.deepEqual(pureResult.problems, [])

  const badActionCases: ReadonlyArray<[string, string]> = [
    ['missing-redirect', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`],
    ['missing-shell-bash', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Redirect Node compile cache to runner temp
      run: echo "NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache" >> "$GITHUB_ENV"
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`],
    ['after-pnpm-setup', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
    - name: Redirect Node compile cache to runner temp
      shell: bash
      run: echo "NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache" >> "$GITHUB_ENV"
`],
    ['wrong-target-tmp', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Redirect
      shell: bash
      run: echo "NODE_COMPILE_CACHE=/tmp/node-compile-cache" >> "$GITHUB_ENV"
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`],
    ['wrong-target-workspace-runtime', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Redirect
      shell: bash
      run: echo "NODE_COMPILE_CACHE=\${{ github.workspace }}/runtime/node-compile-cache" >> "$GITHUB_ENV"
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`],
    ['cached-via-actions-cache', `name: setup-vendor
runs:
  using: composite
  steps:
    - name: Redirect
      shell: bash
      run: echo "NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache" >> "$GITHUB_ENV"
    - name: Bad cache
      uses: actions/cache@v4
      with:
        path: \${{ runner.temp }}/node-compile-cache
        key: bad
    - name: Set up pnpm
      uses: pnpm/action-setup@v6
`],
  ]
  for (const [label, actionText] of badActionCases) {
    const res = compileCacheRedirectProblems({ setupActionText: actionText, workflows: [] })
    assert.ok(res.problems.length > 0, `action 变异 ${label} 应判红`)
  }

  const badWorkflowCases: ReadonlyArray<[string, string]> = [
    ['node-before-setup-vendor', `jobs:
  build:
    steps:
      - run: node checks/release/release-check.ts
      - uses: ./.github/actions/setup-vendor
`],
    ['standalone-missing-redirect', `jobs:
  anchor:
    steps:
      - uses: pnpm/action-setup@v6
      - run: node checks/release/release-check.ts
`],
    ['workflow-wrong-target', `jobs:
  anchor:
    steps:
      - run: echo "NODE_COMPILE_CACHE=/tmp/node-compile-cache" >> "$GITHUB_ENV"
      - uses: pnpm/action-setup@v6
`],
    ['workflow-actions-cache', `jobs:
  anchor:
    steps:
      - run: echo "NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache" >> "$GITHUB_ENV"
      - uses: actions/cache@v4
        with:
          path: |
            /tmp/node-compile-cache
          key: bad
      - uses: pnpm/action-setup@v6
`],
  ]
  for (const [label, wfText] of badWorkflowCases) {
    const res = compileCacheRedirectProblems({
      setupActionText: validAction,
      workflows: [{ file: `${label}.yml`, text: wfText }],
    })
    assert.ok(res.problems.length > 0, `workflow 变异 ${label} 应判红`)
  }
})
