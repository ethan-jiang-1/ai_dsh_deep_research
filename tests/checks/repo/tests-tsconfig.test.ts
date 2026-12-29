// tests-tsconfig-guard.test.ts — 测试类型面的防空跑/严格度钉子（ts-02 退役 tests-typecheck 后的等价守卫）。
//
// 背景（负例留证 2026-12-08 审计）：ts-02 把 tests/ 全量收敛到严格双面 tsconfig，但删除旧
// `tests-typecheck`（含 fileCount>=200 与 INCLUDE_ROOTS 断言）后没有等价钉子——把某个测试目录从
// `include` 里删掉、把 `strict` 降级、或把 `allowJs` 加回来，`pnpm typecheck` 仍 0 诊断、`pnpm test`
// 仍全绿，「全测试树 0 诊断」可被静默缩圈。本文件只解析配置（不起 tsc），把三件事钉死：
//   ① include 覆盖 tests/ 全部测试根 + 维护脚本面；② 严格三开关与 allowJs/checkJs 关闭；③ 防空语料下限。
// 反证：临时根目录写坏配置（缺根 / strict=false / allowJs=true / 空 include）→ 审计函数必须点名违例。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 测试面必须覆盖的根（少一个即静默失去类型检查）。 */
const REQUIRED_HOST_TEST_ROOTS = ['run', 'pack', 'contracts', 'checks', 'vendor', 'fixtures'] as const

/** 配置审计结果：空数组 = 合规。 */
interface TestsConfigAudit {
  violations: string[]
  fileCount: number
}

function readJsonConfig(root: string, file: string): { config: ts.ParsedCommandLine | undefined; violations: string[] } {
  const abs = join(root, file)
  const read = ts.readConfigFile(abs, ts.sys.readFile.bind(ts.sys))
  if (read.error !== undefined) {
    return {
      config: undefined,
      violations: [`${file}: 读取失败（${ts.flattenDiagnosticMessageText(read.error.messageText, ' ')}）`],
    }
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root)
  const errors = parsed.errors.map(err => ts.flattenDiagnosticMessageText(err.messageText, ' '))
  return { config: parsed, violations: errors.map(msg => `${file}: 解析失败（${msg}）`) }
}

/**
 * 审计一份测试面 tsconfig：include 覆盖面、严格开关、allowJs/checkJs、防空语料下限。
 * @param root 仓库根或临时测试根。
 * @param file 配置文件名（相对 root）。
 * @param requiredRoots 必须出现在 include 里的 `tests/<root>` 列表。
 * @param minFiles fileNames 下限（防空语料）。
 */
function auditTestsConfig(root: string, file: string, requiredRoots: readonly string[], minFiles: number): TestsConfigAudit {
  const { config, violations } = readJsonConfig(root, file)
  if (config === undefined) return { violations, fileCount: 0 }
  const includeText = readFileSync(join(root, file), 'utf8')

  for (const dir of requiredRoots) {
    if (!includeText.includes(`"tests/${dir}/`)) {
      violations.push(`${file}: include 缺少 tests/${dir}/（该目录会静默失去类型检查）`)
    }
  }
  if (config.options.strict !== true) violations.push(`${file}: 必须开启 strict（当前 ${String(config.options.strict)}）`)
  if (config.options.noUncheckedIndexedAccess !== true) violations.push(`${file}: 必须开启 noUncheckedIndexedAccess`)
  if (config.options.exactOptionalPropertyTypes !== true) violations.push(`${file}: 必须开启 exactOptionalPropertyTypes`)
  if (config.options.allowJs === true) violations.push(`${file}: allowJs 必须关闭（.js 回流不经类型面）`)
  if (config.options.checkJs === true) violations.push(`${file}: checkJs 必须关闭（.js 回流不经类型面）`)
  if (config.fileNames.length < minFiles) {
    violations.push(`${file}: 仅匹配 ${config.fileNames.length} 个文件（下限 ${minFiles}，防空语料假绿）`)
  }
  return { violations, fileCount: config.fileNames.length }
}

/** 负控正控共用的 include 形态（与真实配置同构，便于临时根下也满足解析）。 */
const REPO_INCLUDE_PATTERNS = [
  'tests/run/**/*.ts',
  'tests/cockpit/**/*.ts',
  'tests/cockpit/**/*.tsx',
  'tests/pack/**/*.ts',
  'tests/contracts/**/*.ts',
  'tests/checks/**/*.ts',
  'tests/vendor/**/*.ts',
  'tests/fixtures/**/*.ts',
  'checks/**/*.ts',
  'probes/**/*.ts',
  'tools/**/*.ts',
]

test('tsconfig.tests.json：覆盖 tests/ 全部测试根与维护脚本面，严格三开关在位', () => {
  const audit = auditTestsConfig(ROOT, 'tsconfig.tests.json', REQUIRED_HOST_TEST_ROOTS, 480)
  assert.deepEqual(audit.violations, [], `测试类型面配置不合规：\n${audit.violations.join('\n')}`)
  const includeText = readFileSync(join(ROOT, 'tsconfig.tests.json'), 'utf8')
  for (const surface of ['checks', 'probes', 'tools']) {
    assert.ok(includeText.includes(`"${surface}/**/*.ts"`), `tsconfig.tests.json 必须纳管 ${surface}/**/*.ts`)
  }
})

test('tsconfig.tests.client.json：覆盖 cockpit 双后缀，严格三开关在位', () => {
  const audit = auditTestsConfig(ROOT, 'tsconfig.tests.client.json', ['cockpit'], 170)
  assert.deepEqual(audit.violations, [], `客户端测试类型面配置不合规：\n${audit.violations.join('\n')}`)
  const includeText = readFileSync(join(ROOT, 'tsconfig.tests.client.json'), 'utf8')
  for (const pattern of ['tests/cockpit/**/*.ts', 'tests/cockpit/**/*.tsx']) {
    assert.ok(includeText.includes(`"${pattern}"`), `tsconfig.tests.client.json 必须包含 ${pattern}`)
  }
})

test('负控：include 缩圈 / strict 降级 / allowJs 回潮 / 空语料 → 审计必须点名', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'tests-tsconfig-'))
  try {
    const write = (rel: string, text: string): void => {
      const abs = join(scratch, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, text, 'utf8')
    }
    write('tests/run/a.ts', 'export const a = 1\n')
    write('tsconfig.tests.json', `${JSON.stringify({
      compilerOptions: { strict: false, allowJs: true, checkJs: true },
      include: ['tests/run/**/*.ts'],
    }, null, 2)}\n`)

    const audit = auditTestsConfig(scratch, 'tsconfig.tests.json', REQUIRED_HOST_TEST_ROOTS, 480)
    for (const expected of [
      'include 缺少 tests/pack/',
      '必须开启 strict',
      'allowJs 必须关闭',
      'checkJs 必须关闭',
      '防空语料假绿',
    ]) {
      assert.ok(audit.violations.some(line => line.includes(expected)), `负控应点名「${expected}」，实得：\n${audit.violations.join('\n')}`)
    }

    // 正控：同一临时根把配置补齐后必须零违例（证明审计不是恒红）。
    write('tsconfig.tests.json', `${JSON.stringify({
      compilerOptions: { strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true },
      include: REPO_INCLUDE_PATTERNS,
    }, null, 2)}\n`)
    const ok = auditTestsConfig(scratch, 'tsconfig.tests.json', [], 1)
    assert.deepEqual(ok.violations, [], `补齐后的配置应零违例：\n${ok.violations.join('\n')}`)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
