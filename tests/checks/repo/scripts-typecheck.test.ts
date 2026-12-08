// 负例留证 2026-11-23：把 checks/lib、checks/run-gates、checks/verify、tools/channel 的 .mjs 纳入 TS checkJs；
// 修复前 protocol-audit.mjs:210 (missing finalVersionsIn)、run-driver.mjs:453 (v.dataFace undefined) 等 367 条诊断直接判红。
// 负例留证 2026-11-14：BUG-051——合并原 smoke-identifiers.test.mjs 至本文件：在任一 checks/smoke/*.mjs 写未声明变量 → TS2304/TS2552 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TSCONFIG = join(ROOT, 'tsconfig.scripts.json')
const SMOKE = join(ROOT, 'checks', 'smoke')
const MIN_SCRIPT_FILES = 100

test('scripts-typecheck：checks/lib|run-gates|verify + tools/channel 的 .mjs 全量 checkJs + strictNullChecks 零诊断', { timeout: 120_000 }, () => {
  const configFile = ts.readConfigFile(TSCONFIG, fileName => ts.sys.readFile(fileName))
  const configErr = configFile.error === undefined
    ? ''
    : ts.flattenDiagnosticMessageText(configFile.error.messageText, ' ')
  assert.equal(configFile.error, undefined, `读取 tsconfig.scripts.json 失败: ${configErr}`)
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, ROOT)
  assert.equal(parsed.errors.length, 0, `解析 tsconfig.scripts.json 失败: ${parsed.errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  assert.ok(parsed.fileNames.length >= MIN_SCRIPT_FILES, `防空语料：tsconfig.scripts.json 只匹配到 ${parsed.fileNames.length} 个文件（预期 >= ${MIN_SCRIPT_FILES}）`)

  const program = ts.createProgram(parsed.fileNames, parsed.options)
  const diagnostics = ts.getPreEmitDiagnostics(program)
  const formatted = diagnostics.map((d) => {
    if (!d.file || d.start === undefined) return `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
    const lc = d.file.getLineAndCharacterOfPosition(d.start)
    const rel = relative(ROOT, d.file.fileName).replace(/\\/g, '/')
    return `${rel}:${lc.line + 1}:${lc.character + 1} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
  })
  assert.equal(formatted.length, 0, `checkJs 发现 ${formatted.length} 处脚本类型/空值缺陷：\n${formatted.slice(0, 40).join('\n')}`)
})

test('smoke 及其消费的 lib 无未声明标识符（TS2304/TS2552；BUG-051）', { timeout: 120_000 }, () => {
  const files = readdirSync(SMOKE).filter(file => file.endsWith('.mjs')).map(file => join(SMOKE, file))
  assert.ok(files.length >= 10, '防空语料：smoke 入口过少')
  const program = ts.createProgram(files, {
    allowJs: true,
    checkJs: true,
    noEmit: true,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: ['node'],
    skipLibCheck: true,
  })
  const diagnostics = ts.getPreEmitDiagnostics(program)
    .filter(diagnostic => diagnostic.code === 2304 || diagnostic.code === 2552)
    .map((diagnostic) => {
      const position = diagnostic.file === undefined || diagnostic.start === undefined
        ? null
        : diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start)
      const where = diagnostic.file === undefined ? '<unknown>' : `${diagnostic.file.fileName}${position === null ? '' : `:${position.line + 1}`}`
      return `${where} TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`
    })
  assert.deepEqual(diagnostics, [])
})
