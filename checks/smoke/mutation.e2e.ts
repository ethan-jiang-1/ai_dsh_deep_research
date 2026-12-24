#!/usr/bin/env node
// mutation.e2e.ts — 确定性策展内存变异器（零 Stryker；Issue 3 / B6 方案 A）。
//
// 对 checks/lib/test-infra/mutation-core.ts#CURATED_MUTANTS 逐个用 Vite `enforce: 'pre'` 内存替换插件
// 注入（绝不改动盘上 src/），运行该变异体负责的测试；要求 100% 击杀、0 存活、0 未注入。
// 退出码：0 = 全部击杀；1 = 有存活/未注入/目录校验失败；2 = 前置缺席（git/vitest 不可用）。
// 用法：node checks/smoke/mutation.e2e.ts [--file <path-or-substr>]... [--id <mutant-id>]...
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CURATED_MUTANTS, validateMutantCatalog } from '../lib/test-infra/mutation-core.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { lowerProcessPriority } from '../lib/test-infra/worker-budget.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const VITEST = join(ROOT, 'node_modules', 'vitest', 'vitest.mjs')

/** 生成一次性的 Vitest 配置：只加内存变异插件，不写盘改动任何仓库源文件。 */
function mutationConfigSource(): string {
  const root = JSON.stringify(ROOT)
  const shared = JSON.stringify(join(ROOT, 'vendor', 'dsh', 'vitest.shared.ts'))
  return [
    "import { createRequire } from 'node:module'",
    "import { readFileSync, writeFileSync } from 'node:fs'",
    "import { dirname, resolve } from 'node:path'",
    "import { defineConfig } from 'vitest/config'",
    `import { standardDecoratorPlugin, vitestExecArgv } from ${shared}`,
    `const REPO_ROOT = ${root}`,
    'const require = createRequire(import.meta.url)',
    "const mutationFile = process.env.MUT_FILE ?? ''",
    "const mutationFind = process.env.MUT_FIND ?? ''",
    "const mutationReplace = process.env.MUT_REPLACE ?? ''",
    "const mutationMarker = process.env.MUT_MARKER ?? ''",
    'const targetAbs = resolve(REPO_ROOT, mutationFile)',
    'function inMemoryMutationPlugin() {',
    '  return {',
    "    name: 'in-memory-mutator',",
    "    enforce: 'pre',",
    '    load(id) {',
    "      if (mutationFile === '') return null",
    "      const clean = id.split('?')[0]",
    '      if (clean !== targetAbs) return null',
    "      const raw = readFileSync(clean, 'utf8')",
    '      const parts = raw.split(mutationFind)',
    "      if (parts.length !== 2) throw new Error('mutant anchor expected one match in ' + mutationFile + ', got ' + String(parts.length - 1))",
    '      if (mutationMarker !== \'\') writeFileSync(mutationMarker, \'applied\\n\', \'utf8\')',
    "      return { code: parts[0] + mutationReplace + parts[1], map: null }",
    '    },',
    '  }',
    '}',
    'const reactDir = dirname(require.resolve(\'react/package.json\', { paths: [REPO_ROOT] }))',
    'const reactDomDir = dirname(require.resolve(\'react-dom/package.json\', { paths: [REPO_ROOT] }))',
    'const reactResolve = { alias: [',
    '  { find: /^react\\/jsx-runtime$/, replacement: require.resolve(\'react/jsx-runtime\', { paths: [REPO_ROOT] }) },',
    '  { find: /^react$/, replacement: require.resolve(\'react\', { paths: [REPO_ROOT] }) },',
    '  { find: /^react-dom\\/client$/, replacement: require.resolve(\'react-dom/client\', { paths: [REPO_ROOT] }) },',
    '  { find: /^react-dom$/, replacement: require.resolve(\'react-dom\', { paths: [REPO_ROOT] }) },',
    '  { find: /^react\\/(.+)$/, replacement: `${reactDir}/$1` },',
    '  { find: /^react-dom\\/(.+)$/, replacement: `${reactDomDir}/$1` },',
    '], dedupe: [\'react\', \'react-dom\'] }',
    'const resolveOpts = { ...reactResolve, tsconfigPaths: true }',
    'const webStorageExecArgv = [',
    "  ...(process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage') ? ['--no-experimental-webstorage'] : []),",
    '  ...vitestExecArgv,',
    ']',
    'const plugins = () => [inMemoryMutationPlugin(), standardDecoratorPlugin()]',
    'const project = (name, include) => ({',
    '  plugins: plugins(),',
    '  resolve: resolveOpts,',
    '  test: { name, root: REPO_ROOT, pool: \'forks\', execArgv: webStorageExecArgv, testTimeout: 30_000, hookTimeout: 30_000, css: { modules: { classNameStrategy: \'non-scoped\' } }, include },',
    '})',
    'export default defineConfig({',
    '  root: REPO_ROOT,',
    '  plugins: plugins(),',
    '  resolve: resolveOpts,',
    '  test: { maxWorkers: 1, projects: [',
    "    project('spec', ['tests/run/**/*.spec.{ts,tsx}', 'tests/cockpit/**/*.spec.{ts,tsx}', 'tests/pack/**/*.spec.{ts,tsx}', 'tests/contracts/**/*.spec.{ts,tsx}']),",
    "    project('checks', ['tests/checks/*/*.test.ts']),",
    '  ] },',
    '})',
  ].join('\n')
}

const problems = validateMutantCatalog(ROOT, CURATED_MUTANTS)
if (problems.length > 0) {
  console.error(`mutation.e2e: 策展目录校验失败（${problems.length} 项）：\n${problems.map(p => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
if (!existsSync(VITEST)) {
  console.error(`mutation.e2e: NOT-RUN — 未找到 Vitest 入口：${VITEST}`)
  process.exit(2)
}
if (CURATED_MUTANTS.length === 0) {
  console.error('mutation.e2e: 策展目录为空（防空跑）')
  process.exit(1)
}

function selectMutants(argv: readonly string[]) {
  const fileFilters: string[] = []
  const idFilters = new Set<string>()
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === undefined) continue
    if (arg === '--file') {
      const value = argv[i + 1]
      if (value === undefined || value === '') {
        console.error('mutation.e2e: --file 缺少值')
        process.exit(2)
      }
      fileFilters.push(value)
      i += 1
    } else if (arg.startsWith('--file=')) {
      const value = arg.slice('--file='.length)
      if (value === '') {
        console.error('mutation.e2e: --file 缺少值')
        process.exit(2)
      }
      fileFilters.push(value)
    } else if (arg === '--id') {
      const value = argv[i + 1]
      if (value === undefined || value === '') {
        console.error('mutation.e2e: --id 缺少值')
        process.exit(2)
      }
      idFilters.add(value)
      i += 1
    } else if (arg.startsWith('--id=')) {
      const value = arg.slice('--id='.length)
      if (value === '') {
        console.error('mutation.e2e: --id 缺少值')
        process.exit(2)
      }
      idFilters.add(value)
    } else {
      console.error(`mutation.e2e: 未知参数 ${arg}（支持 --file <substr> / --id <id>）`)
      process.exit(2)
    }
  }
  const hasFilter = fileFilters.length > 0 || idFilters.size > 0
  if (!hasFilter) return CURATED_MUTANTS
  const selected = CURATED_MUTANTS.filter(mutant => (
    idFilters.has(mutant.id) || fileFilters.some(pattern => mutant.file.includes(pattern))
  ))
  if (selected.length === 0) {
    console.error(`mutation.e2e: 过滤条件未命中任何变异体（file=[${fileFilters.join(', ')}], id=[${[...idFilters].join(', ')}]）`)
    process.exit(1)
  }
  return selected
}

const SELECTED_MUTANTS = selectMutants(process.argv.slice(2))

mkdirSync(join(ROOT, 'runtime', 'smoke-workspace'), { recursive: true })
const workDir = mkdtempSync(join(ROOT, 'runtime', 'smoke-workspace', 'mutation-e2e-'))
const configPath = join(workDir, 'vitest.config.ts')
writeFileSync(configPath, mutationConfigSource(), 'utf8')
lowerProcessPriority()
const startedAt = Date.now()
const survived: string[] = []
const unapplied: string[] = []
let killed = 0
try {
  for (const mutant of SELECTED_MUTANTS) {
    const marker = join(workDir, `${mutant.id}.marker`)
    if (existsSync(marker)) rmSync(marker)
    const t0 = Date.now()
    const run = spawnSync(process.execPath, [
      VITEST, 'run', '--config', configPath, '--reporter=dot', ...mutant.tests,
    ], {
      cwd: ROOT,
      env: scrubbedEnv({
        NO_COLOR: '1',
        MUT_FILE: mutant.file,
        MUT_FIND: mutant.find,
        MUT_REPLACE: mutant.replace,
        MUT_MARKER: marker,
      }),
      encoding: 'utf8',
      timeout: 180_000,
      maxBuffer: 16 * 1024 * 1024,
    })
    const applied = existsSync(marker)
    const ms = Date.now() - t0
    if (!applied) {
      unapplied.push(mutant.id)
      console.error(`UNAPPLIED ${mutant.id} ${mutant.file} (${ms}ms) status=${String(run.status)}`)
      if (unapplied.length === 1) console.error(`${run.stderr}\n${run.stdout}`.slice(-2500))
    } else if (run.status === 0) {
      survived.push(mutant.id)
      console.error(`SURVIVED  ${mutant.id} ${mutant.file} (${ms}ms)`)
    } else {
      killed += 1
      console.log(`KILLED    ${mutant.id} ${mutant.file} (${ms}ms)`)
    }
  }
} finally {
  rmSync(workDir, { recursive: true, force: true })
}

const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1)
if (survived.length > 0 || unapplied.length > 0) {
  console.error(`mutation.e2e: 红 — killed=${killed}/${SELECTED_MUTANTS.length}, survived=${survived.length} [${survived.join(', ')}], unapplied=${unapplied.length} [${unapplied.join(', ')}] (${elapsed}s)`)
  process.exit(1)
}
console.log(`mutation.e2e: PASS — ${killed}/${SELECTED_MUTANTS.length} mutants killed, 0 survived, 0 unapplied (${elapsed}s)`)
