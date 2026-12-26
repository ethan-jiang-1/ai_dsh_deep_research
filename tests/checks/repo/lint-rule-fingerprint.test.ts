// lint-rule-fingerprint.test.ts — 规则集指纹核的规范化正例与语义负控。
// 判据本体住在 `checks/lib/repo/lint-rule-fingerprint.ts`；门禁主体 = `checks/verify/gates/b-pack-lint.ts`
// 的 `runLintRuleFingerprint`（注入反证 = gates.e2e 的三个 lint-rule-fingerprint-* 案例）。
//
// 为什么这些用例是「不变量 + 变异矩阵」而不是例子：
// 指纹的价值全在**区分能力**上——它必须对非语义变化沉默（否则每次格式化都红，人就会去改常量），
// 又必须对每一个语义变化都改口（否则「放宽规则」这条最贵的绕过就免费了）。两侧各一组，缺一侧都不算。
// 负例留证 2026-12-09：规则集指纹——把 `.oxlintrc.json` 任一 `error` 规则改成 `warn` → `pnpm verify`
// `--only=lint-rule-fingerprint` 红（实测报因含「规则集指纹不符」+ 画像 severity 172/1/31）；还原 → 绿。
// 实例化红证 = gates.e2e 的 lint-rule-fingerprint-{downgrade,rule-removed,rule-added} 三案例。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  EXPECTED_LINT_RULE_FINGERPRINT,
  lintConfigProblems,
  lintRuleFingerprintOf,
  lintRuleInventoryOf,
  normalizedLintConfig,
} from '../../../checks/lib/repo/lint-rule-fingerprint.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 读真仓 `.oxlintrc.json`（指纹常量的唯一对象；配置改了而常量没改 = 门禁必红）。 */
function repoConfig(): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(join(ROOT, '.oxlintrc.json'), 'utf8'))
  assert.ok(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed))
  return parsed as Record<string, unknown>
}

test('lint-rule-fingerprint: 常量与真仓 `.oxlintrc.json` 一致（配置改了常量没改 = 门禁红）', () => {
  const config = repoConfig()
  assert.deepEqual(lintConfigProblems(config), [], '真仓配置形状必须合法')
  assert.equal(lintRuleFingerprintOf(config), EXPECTED_LINT_RULE_FINGERPRINT)
})

test('lint-rule-fingerprint: 对非语义变化沉默（键序 / 字符串数组顺序 / 空白）', () => {
  const config = repoConfig()
  const base = lintRuleFingerprintOf(config)

  // 键序：顶层与 rules 都倒序
  const reversed = Object.fromEntries(Object.entries(config).reverse())
  assert.equal(lintRuleFingerprintOf(reversed), base, '顶层键序不得影响指纹')

  const rules = config.rules
  assert.ok(typeof rules === 'object' && rules !== null && !Array.isArray(rules))
  const rulesReversed = Object.fromEntries(Object.entries(rules as Record<string, unknown>).reverse())
  assert.equal(lintRuleFingerprintOf({ ...config, rules: rulesReversed }), base, 'rules 键序不得影响指纹')

  // 纯字符串数组（plugins / ignorePatterns / overrides[].files）顺序无语义
  const plugins = config.plugins
  assert.ok(Array.isArray(plugins))
  const pluginList: unknown[] = plugins
  assert.equal(lintRuleFingerprintOf({ ...config, plugins: [...pluginList].reverse() }), base, 'plugins 顺序不得影响指纹')

  // 空白与 JSON 往返
  assert.equal(lintRuleFingerprintOf(JSON.parse(JSON.stringify(config))), base)
})

test('lint-rule-fingerprint: 每个语义变化都改口（降级 / 删规则 / 关 typeAware / 加显式 off / 缩小覆盖面）', () => {
  const config = repoConfig()
  const base = lintRuleFingerprintOf(config)
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

  const downgrade = clone(config)
  const rootRules = downgrade.rules as Record<string, unknown>
  const errorRule = Object.keys(rootRules).find(name => rootRules[name] === 'error')
  assert.ok(errorRule !== undefined, '真仓顶层必须有 error 规则（否则本用例失效）')
  rootRules[errorRule] = 'warn'
  assert.notEqual(lintRuleFingerprintOf(downgrade), base, 'error → warn 属于放宽，必须改口')

  const removed = clone(config)
  const overrides = removed.overrides
  assert.ok(Array.isArray(overrides))
  const firstOverride = overrides[0] as Record<string, unknown>
  const firstRules = firstOverride.rules as Record<string, unknown>
  const firstRule = Object.keys(firstRules)[0]
  assert.ok(firstRule !== undefined)
  // 静态键约束（no-dynamic-delete）：过滤后重建，而不是动态 delete。
  firstOverride.rules = Object.fromEntries(Object.entries(firstRules).filter(([name]) => name !== firstRule))
  assert.notEqual(lintRuleFingerprintOf(removed), base, '删掉一条规则属于放宽，必须改口')

  const typeAwareOff = clone(config)
  typeAwareOff.options = { ...(typeAwareOff.options as Record<string, unknown>), typeAware: false }
  assert.notEqual(lintRuleFingerprintOf(typeAwareOff), base, '关掉 typeAware 会静默废掉整套类型规则，必须改口')

  // 显式 `off` 条目也是判据面：删掉一条 off 等于把该规则放回默认（可能是开），加一条 off 等于关上它。
  const explicitOff = clone(config)
  ;(explicitOff.rules as Record<string, unknown>)['probe/phantom-off'] = 'off'
  assert.notEqual(lintRuleFingerprintOf(explicitOff), base, '新增显式 off 属于放宽，必须改口')

  const narrowed = clone(config)
  narrowed.ignorePatterns = [((config.ignorePatterns as unknown[])[0] as string), 'packages/deep-research-pack/src/**']
  assert.notEqual(lintRuleFingerprintOf(narrowed), base, '扩大忽略面 = 缩小覆盖面，必须改口')
})

test('lint-rule-fingerprint: 形状漂移一律报问题（不静默跳过整段规则）', () => {
  const cases: ReadonlyArray<[string, unknown]> = [
    ['非对象顶层', ['nope']],
    ['null 顶层', null],
    ['rules 非对象', { rules: ['no-shadow'] }],
    ['overrides 非数组', { overrides: {} }],
    ['override 缺 files', { overrides: [{ rules: { 'no-shadow': 'error' } }] }],
    ['override files 含非字符串', { overrides: [{ files: [1] }] }],
    ['override rules 非对象', { overrides: [{ files: ['src/**'], rules: ['no-shadow'] }] }],
    ['plugins 非字符串数组', { plugins: [1] }],
    ['ignorePatterns 非字符串数组', { ignorePatterns: 'src/**' }],
  ]
  for (const [label, config] of cases) {
    assert.notDeepEqual(lintConfigProblems(config), [], `${label}: 应判形状问题`)
  }
  assert.deepEqual(lintConfigProblems({ rules: {}, overrides: [{ files: ['src/**'] }] }), [])
})

test('lint-rule-fingerprint: 规范化视图给出可读画像（顶层 / 逐 override / 三档严重度）', () => {
  const inv = lintRuleInventoryOf(repoConfig())
  assert.ok(inv.topRules > 0, '真仓顶层规则数应大于 0')
  assert.ok(inv.overrideRules.length > 0, '真仓应至少有一个 override')
  assert.ok(inv.overrideRules.every(count => count > 0), '每个 override 都应带规则')
  assert.equal(inv.error + inv.warn + inv.off, inv.topRules + inv.overrideRules.reduce((a, b) => a + b, 0), '三档计数必须覆盖全部规则')

  const view = normalizedLintConfig(repoConfig()) as Record<string, unknown>
  assert.equal(view.schema, undefined, '$schema 无行为，不入指纹')
  assert.equal(view.extends, undefined, 'extends 不属于根配置语义，不入指纹')
})

// 负例留证 2026-12-25：BUG-1233 — 削弱 override.plugins 列表必改指纹。
test('BUG-1233: weakening an override plugins list changes the lint fingerprint', () => {
  const cfg = repoConfig() as { overrides: Array<{ plugins?: string[] }> }
  assert.equal(lintRuleFingerprintOf(cfg), EXPECTED_LINT_RULE_FINGERPRINT)
  const weak = structuredClone(cfg)
  const first = weak.overrides[0]
  if (first === undefined) return
  first.plugins = ['react']
  assert.notEqual(lintRuleFingerprintOf(weak), EXPECTED_LINT_RULE_FINGERPRINT)
})
