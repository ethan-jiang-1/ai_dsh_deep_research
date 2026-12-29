// tests-tsconfig-guard.test.ts — 测试类型面的防空跑/严格度钉子（ts-02 退役 tests-typecheck 后的等价守卫）。
//
// 背景（负例留证 2026-12-08 审计）：ts-02 把 tests/ 全量收敛到严格双面 tsconfig，但删除旧
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const REQUIRED_HOST_TEST_ROOTS = ['run', 'pack', 'contracts', 'checks', 'vendor', 'fixtures'] as const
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
