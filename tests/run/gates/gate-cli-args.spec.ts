// gate CLI 位置参数解析（BUG-406）：带值选项（`--sessions <dir>`）的值绝不能漏进 positional
// `bundleArg`；缺值必须 clean fail-loud（exit 2），不是未捕获 TypeError。
// 负例留证 2026-11-24：BUG-406——node-gate / evidence-audit 用
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cliArgsOf, hasCliFlag, readCliFlag } from '../../../checks/lib/shared/cli-entry.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const shellOf = (name: string): string => readFileSync(join(ROOT, 'checks', 'run-gates', name), 'utf8')
const SHARED_PREAMBLE = readFileSync(join(ROOT, 'checks', 'lib', 'gates', 'run-gate-cli.ts'), 'utf8')
test('BUG-406 cliArgsOf：--sessions 的值不吃 positional（相对/绝对都一样）', () => {
  for (const value of ['tmp/sess', '/abs/sess', 'sessions']) {
    const parsed = cliArgsOf(['--sessions', value, 'tmp/drt_red', '--no-write'], { valueFlags: ['--sessions'] })
    assert.equal(parsed.error, null)
    assert.deepEqual(parsed.positionals, ['tmp/drt_red'])
    assert.equal(parsed.values.get('--sessions'), value)
  }
})
test('BUG-406 cliArgsOf：位置参数在选项前也照常分离；纯 flag 不收值', () => {
  const parsed = cliArgsOf(['tmp/drt_red', '--write', '--sessions', 'sess'], { valueFlags: ['--sessions'] })
  assert.deepEqual(parsed.positionals, ['tmp/drt_red'])
  assert.equal(parsed.values.get('--sessions'), 'sess')
})
test('BUG-406 cliArgsOf：--sessions 缺值 / 值被下一个选项顶掉 → 结构化错误（不是 TypeError）', () => {
  const missing = cliArgsOf(['tmp/drt_red', '--sessions'], { valueFlags: ['--sessions'] })
  assert.match(String(missing.error), /--sessions/)
  assert.deepEqual(missing.positionals, [])
  const swallowed = cliArgsOf(['--sessions', '--write', 'tmp/drt_red'], { valueFlags: ['--sessions'] })
  assert.match(String(swallowed.error), /--sessions/)
})
test('BUG-406 接线：共享 run-gate 前言用 cliArgsOf + 缺值 exit 2；三壳经共享前言（verdict-audit 直用）', () => {
  assert.match(SHARED_PREAMBLE, /cliArgsOf/, 'lib/gates/run-gate-cli.ts 未接入共享解析')
  assert.match(SHARED_PREAMBLE, /process\.exit\(2\)/, '共享前言缺值必须 exit 2')
  assert.doesNotMatch(SHARED_PREAMBLE, /argv\.find\(\(a\) => !a\.startsWith\('--'\)/, '共享前言仍用 argv.find 找 positional')
  assert.doesNotMatch(SHARED_PREAMBLE, /resolve\(argv\[sessionsIdx \+ 1\]\)\+?/, '共享前言仍直接 resolve 未校验的 --sessions 值')
  for (const name of ['node-gate.ts', 'evidence-audit.ts', 'silent-zone-audit.ts']) {
    const src = shellOf(name)
    assert.match(src, /resolveRunGateTarget/, `${name} 未经共享前言定位 bundle`)
    assert.doesNotMatch(src, /argv\.find\(\(a\) => !a\.startsWith\('--'\)/, `${name} 仍用 argv.find 找 positional`)
    assert.doesNotMatch(src, /resolve\(argv\[sessionsIdx \+ 1\]\)\+?/, `${name} 仍直接 resolve 未校验的 --sessions 值`)
  }
  const verdict = shellOf('verdict-audit.ts')
  assert.match(verdict, /cliArgsOf/, 'verdict-audit.ts 未接入共享解析')
  assert.match(verdict, /process\.exit\(2\)/, 'verdict-audit.ts 缺值必须 exit 2')
  assert.doesNotMatch(verdict, /argv\.find\(\(a\) => !a\.startsWith\('--'\)/, 'verdict-audit.ts 仍用 argv.find 找 positional')
})
test('EXP-007 cliArgsOf：支持 --flag=value 等号形式且空值 fail-loud', () => {
  const parsed = cliArgsOf(['--sessions=tmp/sess', 'tmp/drt_red', '--write'], { valueFlags: ['--sessions'] })
  assert.equal(parsed.error, null)
  assert.equal(parsed.values.get('--sessions'), 'tmp/sess')
  assert.deepEqual(parsed.positionals, ['tmp/drt_red'])
  const emptyVal = cliArgsOf(['--sessions=', 'tmp/drt_red'], { valueFlags: ['--sessions'] })
  assert.match(String(emptyVal.error), /--sessions/)
  assert.equal(readCliFlag(['--port=3085', '--session', '--dry-run'], '--port'), '3085')
  assert.equal(readCliFlag(['--session', '--dry-run'], '--session', null), null)
  assert.equal(hasCliFlag(['--port=3085'], '--port'), true)
})
// 负例留证 2026-12-20：BUG-877——schema-scan 用 `.filter(a => !a.startsWith('--'))` 取 positional，
test('BUG-877 schema-scan：--workspace 的值不当 positional；缺值 exit 2', () => {
  const schema = shellOf('schema-scan.ts')
  assert.match(schema, /cliArgsOf\(process\.argv\.slice\(2\), \{ valueFlags: \['--workspace'\] \}\)/, 'schema-scan 未用 valueFlags 解析 --workspace')
  assert.doesNotMatch(schema, /process\.argv\.slice\(2\)\.filter\(a => !a\.startsWith\('--'\)\)/, 'schema-scan 仍直接 filter argv 的 --')
  assert.match(schema, /parsedArgs\.error !== null[\s\S]{0,100}process\.exit\(2\)/, '--workspace 缺值必须 exit 2')
  const parsed = cliArgsOf(['--workspace', '/tmp/ws', '/tmp/ws/drt_a'], { valueFlags: ['--workspace'] })
  assert.deepEqual(parsed.positionals, ['/tmp/ws/drt_a'])
  assert.equal(parsed.values.get('--workspace'), '/tmp/ws')
})
