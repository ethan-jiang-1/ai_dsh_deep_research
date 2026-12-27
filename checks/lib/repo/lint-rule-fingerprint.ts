// lint-rule-fingerprint.ts — `.oxlintrc.json` 规则集指纹核（门禁入口防篡改）。
//
// 为什么（2026-12-09 对标 DSH FAQ 32 的「入口焊死」）：本仓的 L0 网络已有按域拆分的门禁与注入案例自测，
// 但整张网的证明力上限由**规则集本身**决定（门禁数与案例数的正本 = `context.gates` 与 `gates-cases` CASES）。此前只判「配置文件在场 + oxlint 跑过」——把一条规则
// 从 `error` 降成 `warn`、删掉一条规则、或把 `typeAware` 关掉，`pnpm verify` 与 `pnpm lint` 都
// 不会红，只会少报；而少报在本仓没有替代读数（抑制面是零存量，没有「被吞掉的告警数」可看）。
//
// 判据：把配置规范化后算 sha256，与冻结常量比对。规范化只消除**非语义**差异
// （键顺序 / 字符串数组顺序 / 空白），语义面全部入指纹——包括 `off` 条目（删掉一条显式 `off`
// 同样是放宽）、`plugins`、`categories`、`options.typeAware` 与 `ignorePatterns`（缩小覆盖面
// 也是绕过）。
//
// 消费方：`checks/verify/gates/b-pack-lint.ts`（门禁主体）+ `tests/checks/repo/lint-rule-fingerprint.test.ts`（规范化与负控）。
import { createHash } from 'node:crypto'

/**
 * 当前规则集指纹（`.oxlintrc.json` 的规范化 sha256）。
 * 改规则集 → 必须同 diff 改本常量并在交付说明里写清增删原因；本常量是「准入点」，不是「校验和装饰」。
 */
export const EXPECTED_LINT_RULE_FINGERPRINT = '593a59d11d8e7d9de2caaf50b325802845a5b9ea9d6049968f8ca6f2b92c872f'

/** 一条规则在指纹里的归一化严重度（`off`/`warn`/`error` → 0/1/2；数组形态取首元素）。 */
const SEVERITY_TOKENS: ReadonlyMap<string, string> = new Map([
  ['off', '0'],
  ['warn', '1'],
  ['error', '2'],
  ['0', '0'],
  ['1', '1'],
  ['2', '2'],
])

/** 递归排序：对象按键名升序、纯字符串数组按字典序（顺序无语义）；其余数组保序（override 优先级有意义）。 */
function deepSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    if (value.every(item => typeof item === 'string')) {
      return [...value].sort((a, b) => a.localeCompare(b))
    }
    return value.map(deepSort)
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      out[key] = deepSort((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/**
 * 把规则集里的严重度归一到 `0/1/2`（数组形态 `['error', {...}]` 只取首元素——选项属于规则语义，
 * 一并由 deepSort 保序保留）。
 */
function normalizeRules(rules: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [name, raw] of Object.entries(rules)) {
    // `Array.isArray` 收窄成 `any[]`；先落成 `unknown[]` 再取位，避免 any 顺流到 rules 指纹。
    const list: unknown[] | null = Array.isArray(raw) ? raw : null
    const head: unknown = list === null ? raw : list[0]
    const rest: unknown[] = list === null ? [] : list.slice(1)
    const token = typeof head === 'string' || typeof head === 'number' ? SEVERITY_TOKENS.get(String(head)) : undefined
    out[name] = token === undefined ? raw : (rest.length === 0 ? token : [token, ...rest])
  }
  return out
}

/** 配置形状问题（空数组 = 合法）。逐层收窄，任何形状漂移都 fail-loud，不静默跳过一段规则。 */
export function lintConfigProblems(config: unknown): string[] {
  const problems: string[] = []
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    return ['`.oxlintrc.json` 顶层必须是对象']
  }
  const doc = config as Record<string, unknown>
  for (const key of ['rules', 'categories', 'options', 'env']) {
    const value = doc[key]
    if (value === undefined) continue
    if (typeof value !== 'object' || value === null || Array.isArray(value)) problems.push(`\`${key}\` 必须是对象`)
  }
  const plugins = doc.plugins
  if (plugins !== undefined && (!Array.isArray(plugins) || plugins.some(p => typeof p !== 'string'))) {
    problems.push('`plugins` 必须是字符串数组')
  }
  const ignores = doc.ignorePatterns
  if (ignores !== undefined && (!Array.isArray(ignores) || ignores.some(p => typeof p !== 'string'))) {
    problems.push('`ignorePatterns` 必须是字符串数组')
  }
  const overrides = doc.overrides
  if (overrides !== undefined) {
    if (!Array.isArray(overrides)) {
      problems.push('`overrides` 必须是数组')
    } else {
      for (const [index, entry] of overrides.entries()) {
        if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
          problems.push(`\`overrides[${index}]\` 必须是对象`)
          continue
        }
        const row = entry as Record<string, unknown>
        if (!Array.isArray(row.files) || row.files.length === 0 || row.files.some(f => typeof f !== 'string')) {
          problems.push(`\`overrides[${index}].files\` 必须是非空字符串数组`)
        }
        if (row.rules !== undefined && (typeof row.rules !== 'object' || row.rules === null || Array.isArray(row.rules))) {
          problems.push(`\`overrides[${index}].rules\` 必须是对象`)
        }
      }
    }
  }
  return problems
}

/**
 * 规范化后的规则集视图（键 = `x` 供指纹，也供人读的差异定位）。
 * 语义面入指纹：`plugins` / `categories` / `options` / `env` / `ignorePatterns` / `rules` / `overrides`。
 * 非语义面剔除：`$schema`（无行为）与 `extends`（本仓为 `.oxlintrc.staged.json` 的继承声明，
 * 不改变根配置语义；根配置自身不含 `extends` 时该项缺席）。
 */
export function normalizedLintConfig(config: unknown): unknown {
  const doc = (typeof config === 'object' && config !== null && !Array.isArray(config))
    ? config as Record<string, unknown>
    : {}
  const overrides = Array.isArray(doc.overrides) ? doc.overrides : []
  const normalizedOverrides = overrides.map((entry) => {
    const row = (typeof entry === 'object' && entry !== null && !Array.isArray(entry))
      ? entry as Record<string, unknown>
      : {}
    const rules = (typeof row.rules === 'object' && row.rules !== null && !Array.isArray(row.rules))
      ? normalizeRules(row.rules as Record<string, unknown>)
      : {}
    // BUG-1233：override 的语义面不止 files/rules——plugins/jsPlugins 等字段丢掉就会
    // 让「关掉 typescript/unicorn 规则集」的弱化在指纹上不可见。整行入指纹（rules 规范化）。
    return deepSort({ ...row, rules })
  })
  const rootRules = (typeof doc.rules === 'object' && doc.rules !== null && !Array.isArray(doc.rules))
    ? normalizeRules(doc.rules as Record<string, unknown>)
    : {}
  return deepSort({
    plugins: doc.plugins ?? [],
    categories: doc.categories ?? {},
    options: doc.options ?? {},
    env: doc.env ?? {},
    ignorePatterns: doc.ignorePatterns ?? [],
    rules: rootRules,
    overrides: normalizedOverrides,
  })
}

/**
 * 规则集指纹（规范化视图的 sha256 hex）。
 * @param config - 已解析的 `.oxlintrc.json`（未知形状；调用方先跑 `lintConfigProblems`）
 * @returns 64 位十六进制摘要
 */
export function lintRuleFingerprintOf(config: unknown): string {
  return createHash('sha256').update(JSON.stringify(normalizedLintConfig(config))).digest('hex')
}

/** 规则集规模画像（失败信息用：让人一眼看出「哪一档变了」，但不泄露整份规则表）。 */
export interface LintRuleInventory {
  topRules: number
  overrideRules: number[]
  error: number
  warn: number
  off: number
}

/**
 * 从规范化视图数出规则集画像（纯派生，不读盘）。
 * @param config - 已解析的 `.oxlintrc.json`
 * @returns 顶层规则数 / 每个 override 的规则数 / 三档严重度计数
 */
export function lintRuleInventoryOf(config: unknown): LintRuleInventory {
  const view: unknown = normalizedLintConfig(config)
  const tally = { error: 0, warn: 0, off: 0 }
  const count = (rules: unknown): number => {
    if (typeof rules !== 'object' || rules === null || Array.isArray(rules)) return 0
    for (const value of Object.values(rules)) {
      const list: unknown[] | null = Array.isArray(value) ? value : null
      const token: unknown = list === null ? value : list[0]
      if (token === '2') tally.error++
      else if (token === '1') tally.warn++
      else if (token === '0') tally.off++
    }
    return Object.keys(rules).length
  }
  const topRules = typeof view === 'object' && view !== null && !Array.isArray(view)
    ? count(Reflect.get(view, 'rules'))
    : 0
  const rawOverrides: unknown = typeof view === 'object' && view !== null && !Array.isArray(view)
    ? Reflect.get(view, 'overrides')
    : undefined
  const overrideRules = Array.isArray(rawOverrides)
    ? rawOverrides.map(row => (typeof row === 'object' && row !== null && !Array.isArray(row) ? count(Reflect.get(row, 'rules')) : 0))
    : []
  return { topRules, overrideRules, ...tally }
}
