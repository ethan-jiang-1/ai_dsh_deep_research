// 负例留证 2026-11-23：把 checks/lib、checks/run-gates、checks/verify、tools/channel 纳入严格 TS 类型检查；
// 修复前 protocol-audit:210 (missing finalVersionsIn)、run-driver:453 (v.dataFace undefined) 等 367 条诊断直接判红。
// 负例留证 2026-11-14：BUG-051——合并原 smoke-identifiers.test.mjs 至本文件：在任一 checks/smoke/*.ts 写未声明变量 → TS2304/TS2552 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TSCONFIG = join(ROOT, 'tsconfig.scripts.json')
const SMOKE = join(ROOT, 'checks', 'smoke')
const MIN_SCRIPT_FILES = 240

test('scripts-typecheck：checks/probes/tools 全量纳管严格 TypeScript 零诊断', { timeout: 180_000 }, () => {
  const configFile = ts.readConfigFile(TSCONFIG, fileName => ts.sys.readFile(fileName))
  const configErr = configFile.error === undefined
    ? ''
    : ts.flattenDiagnosticMessageText(configFile.error.messageText, ' ')
  assert.equal(configFile.error, undefined, `读取 tsconfig.scripts.json 失败: ${configErr}`)
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, ROOT)
  assert.equal(parsed.errors.length, 0, `解析 tsconfig.scripts.json 失败: ${parsed.errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  assert.equal(parsed.options.allowJs, false, 'tsconfig.scripts.json 必须关闭 allowJs')
  assert.equal(parsed.options.checkJs, false, 'tsconfig.scripts.json 必须关闭 checkJs')
  assert.equal(parsed.options.strict, true, 'tsconfig.scripts.json 必须开启 strict（与 tests 面同档）')
  assert.equal(parsed.options.noUncheckedIndexedAccess, true, 'tsconfig.scripts.json 必须开启 noUncheckedIndexedAccess')
  assert.equal(parsed.options.exactOptionalPropertyTypes, true, 'tsconfig.scripts.json 必须开启 exactOptionalPropertyTypes')
  assert.ok(parsed.fileNames.length >= MIN_SCRIPT_FILES, `防空语料：tsconfig.scripts.json 只匹配到 ${parsed.fileNames.length} 个文件（预期 >= ${MIN_SCRIPT_FILES}）`)

  // exactOptionalPropertyTypes：`projectReferences` 缺席时不得显式传 undefined（CreateProgramOptions 的
  // 可选属性不带 undefined）——缺席 = 不传键。
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    ...(parsed.projectReferences === undefined ? {} : { projectReferences: parsed.projectReferences }),
  })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  const formatted = diagnostics.map((d) => {
    if (!d.file || d.start === undefined) return `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
    const lc = d.file.getLineAndCharacterOfPosition(d.start)
    const rel = relative(ROOT, d.file.fileName).replace(/\\/g, '/')
    return `${rel}:${lc.line + 1}:${lc.character + 1} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
  })
  assert.equal(formatted.length, 0, `tsc 发现 ${formatted.length} 处脚本类型缺陷：\n${formatted.slice(0, 40).join('\n')}`)
})

test('smoke 及其消费的 lib 无未声明标识符（TS2304/TS2552；BUG-051）', { timeout: 120_000 }, () => {
  const files = readdirSync(SMOKE).filter(file => file.endsWith('.ts')).map(file => join(SMOKE, file))
  assert.ok(files.length >= 10, '防空语料：smoke 入口过少')
  const program = ts.createProgram(files, {
    allowJs: false,
    allowImportingTsExtensions: true,
    noEmit: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2024,
    lib: ['lib.es2024.d.ts', 'lib.dom.d.ts'],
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
