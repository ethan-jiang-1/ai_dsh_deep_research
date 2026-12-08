// b-pack-lint.ts — Domain B · pack `src/` oxlint gate（从 b-pack.ts 拆出以守住 550 行上限）。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROOT, PACK, fail, note } from '../context.ts'

/**
 * ── pack-lint（双速 oxlint 快速无类型档：correctness + react-hooks + sonarjs + @stylistic，覆 pack src + checks + tools + tests）──
 * 反证：在 pack src / tests 任意文件写 shadowed 变量、删 hook 依赖或超出 140 列等 → `pnpm lint` / `pnpm verify --only=pack-lint` 红；
 * 维护脚本面（`checks`/`tools`/`probes`）按 code-discipline R5 关闭 `@stylistic/*`（含 max-len），其反证以 shadowed 变量/删 hook 依赖为准；
 * 删去 .oxlintrc.json 或 .oxlintrc.staged.json → gates.e2e `pack-lint-missing-config` 必红。node_modules 缺席时记 note（gates.e2e 副本不含 node_modules）。
 * 完整 typeAware: true + reportUnusedDisableDirectives: error 由 `pnpm lint:type-aware`（需 vendor-build）及 CI `typecheck` job 承担；
 * 门禁走 `.oxlintrc.staged.json`（keyless），保持 `pnpm verify` 无需构建产物即可在 fresh clone 运行。
 */
export function runPackLint() {
  const gate = 'pack-lint'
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
  const runs = [
    [oxlintBin, '-c', stagedConfigPath, join(PACK, 'src')],
    [
      oxlintBin,
      '-c',
      stagedConfigPath,
      '--report-unused-disable-directives-severity=error',
      join(ROOT, 'checks'),
      join(ROOT, 'tools'),
      join(ROOT, 'probes'),
      join(ROOT, 'tests'),
    ],
  ]
  for (const args of runs) {
    const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' })
    if (r.status !== 0) {
      const detail = `${r.stdout}\n${r.stderr}`.trim().split('\n').slice(0, 12).join('\n')
      fail(gate, `oxlint 检查失败（exit ${String(r.status)}）：\n${detail}`)
      return;
    }
  }
}
