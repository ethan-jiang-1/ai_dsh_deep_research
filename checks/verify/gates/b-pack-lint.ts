// b-pack-lint.ts — Domain B · pack `src/` oxlint gate（从 b-pack.ts 拆出以守住 550 行上限）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { ROOT, PACK, fail, note, isGateActive } from '../context.ts'
import {
  EXPECTED_LINT_RULE_FINGERPRINT,
  lintConfigProblems,
  lintRuleFingerprintOf,
  lintRuleInventoryOf,
} from '../../lib/repo/lint-rule-fingerprint.ts'
import { oxlintThreadBudget } from '../../lib/test-infra/worker-budget.ts'

/**
 * ── pack-lint（双速 oxlint 快速无类型档：correctness + react-hooks + sonarjs + @stylistic，覆 pack src + checks + tools + tests）──
 * 反证：在 pack src / tests 任意文件写 shadowed 变量、删 hook 依赖或超出 140 列等 → `pnpm lint` / `pnpm verify --only=pack-lint` 红；
 * 维护脚本面（`checks`/`tools`/`probes`）按 code-discipline R5 关闭 `@stylistic/*`（含 max-len），其反证以 shadowed 变量/删 hook 依赖为准；
 * 删去 .oxlintrc.json 或 .oxlintrc.staged.json → gates.e2e `pack-lint-missing-config` 必红。node_modules 缺席时记 note（gates.e2e 副本不含 node_modules）。
 * 完整 typeAware: true + reportUnusedDisableDirectives: error 由 `pnpm lint:type-aware`（需 vendor-build）及 CI `typecheck` job 承担；
 * 门禁走 `.oxlintrc.staged.json`（keyless），保持 `pnpm verify` 无需构建产物即可在 fresh clone 运行。
 */
interface LintRunResult {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
}

function spawnOxlintAsync(args: readonly string[]): Promise<LintRunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (result: LintRunResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.once('error', error => { finish({ status: 1, stdout, stderr: `${stderr}\n${error.message}`.trim() }) })
    child.once('close', code => { finish({ status: code, stdout, stderr }) })
  })
}

export async function runPackLint(): Promise<void> {
  const gate = 'pack-lint'
  if (!isGateActive(gate)) return
  const configPath = join(ROOT, '.oxlintrc.json')
  const stagedConfigPath = join(ROOT, '.oxlintrc.staged.json')
  if (!existsSync(configPath)) {
    fail(gate, '.oxlintrc.json 缺席（pack oxlint 配置正本）')
    return;
  }
  if (!existsSync(stagedConfigPath)) {
    fail(gate, '.oxlintrc.staged.json 缺席（keyless 快速 oxlint 配置）')
    return;
  }
  const oxlintBin = join(ROOT, 'node_modules', 'oxlint', 'bin', 'oxlint')
  if (!existsSync(oxlintBin)) {
    note(gate, 'node_modules/oxlint 缺席（未装依赖或隔离副本）——跳过 live lint')
    return;
  }
  const lintThreads = oxlintThreadBudget(process.env, undefined, 2)
  const threadFlag = `--threads=${lintThreads}`
  const runs = [
    [oxlintBin, threadFlag, '-c', stagedConfigPath, join(PACK, 'src')],
    [
      oxlintBin,
      threadFlag,
      '-c',
      stagedConfigPath,
      '--report-unused-disable-directives-severity=error',
      join(ROOT, 'checks'),
      join(ROOT, 'tools'),
      join(ROOT, 'probes'),
      join(ROOT, 'tests'),
      join(ROOT, 'mcp', 'src'),
      join(ROOT, 'mcp', 'tests'),
    ],
  ]
  const results = await Promise.all(runs.map(spawnOxlintAsync))
  for (const r of results) {
    if (r.status !== 0) {
      const detail = `${r.stdout}\n${r.stderr}`.trim().split('\n').slice(0, 12).join('\n')
      fail(gate, `oxlint 检查失败（exit ${String(r.status)}）：\n${detail}`)
      return;
    }
  }
}

/**
 * ── lint-rule-fingerprint（规则集指纹：L0 网络的证明力上限焊在入口）──
 * 为什么：本门禁此前只判「配置在场 + oxlint 跑过」。把一条规则从 `error` 降成 `warn`、删掉一条规则、
 * 或关掉 `options.typeAware`，`pack-lint` 只会少报——而整张 L0 网络仍全绿、抑制面零存量，**没有任何替代读数会因此变红**。指纹把「改规则集」变成一次显式变更（同 diff 改常量 + 在交付里说明增删原因），
 * 也就是 DSH FAQ 32 所说的「入口焊死」在本仓的等价物。
 * 反证（gates.e2e）：`lint-rule-fingerprint-downgrade` / `-rule-removed` / `-rule-added` 三个注入案例；
 * 规范化不咬非语义变化（键序 / 字符串数组顺序 / 空白）由 `lint-rule-fingerprint.test.ts` 正例钉住。
 */
export function runLintRuleFingerprint() {
  const gate = 'lint-rule-fingerprint'
  if (!isGateActive(gate)) return
  const configPath = join(ROOT, '.oxlintrc.json')
  if (!existsSync(configPath)) {
    fail(gate, '`.oxlintrc.json` 缺席——规则集指纹失去对象（配置正本在此，不许静默跳过）')
    return;
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(configPath, 'utf8'))
  } catch (error) {
    fail(gate, `\`.oxlintrc.json\` 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`)
    return;
  }
  const problems = lintConfigProblems(parsed)
  if (problems.length > 0) {
    fail(gate, `\`.oxlintrc.json\` 形状非法（规则可能被整段静默跳过）：${problems.join('；')}`)
    return;
  }
  const actual = lintRuleFingerprintOf(parsed)
  if (actual === EXPECTED_LINT_RULE_FINGERPRINT) return;
  const inv = lintRuleInventoryOf(parsed)
  fail(
    gate,
    `规则集指纹不符：期望 ${EXPECTED_LINT_RULE_FINGERPRINT.slice(0, 12)}…，实得 ${actual.slice(0, 12)}…；`
    + `当前画像 = 顶层 ${inv.topRules} 条 + overrides [${inv.overrideRules.join(',')}]，severity error/warn/off = ${inv.error}/${inv.warn}/${inv.off}。`
    + '若这是有意的规则集变更：同 diff 更新 `EXPECTED_LINT_RULE_FINGERPRINT` 并在交付里说明为什么收紧/放宽；'
    + '若非有意，回退 `.oxlintrc.json`（规则集被放宽 = 全部门禁的证明力上限被放宽）',
  )
}
