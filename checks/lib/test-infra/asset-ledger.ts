// asset-ledger.ts — 测试资产组合账（D55）：每个 spec/check 一条，
// 字段 = path / domain / lane / class / cost / uniqueClaim / oracleType / sunset。
//
// 为什么生成且禁止手写 OVERRIDES：手写账与硬编码覆盖字典必然随增删和重构腐烂。
// 本模块用 TypeScript AST（ts.createSourceFile + parseKeylessImports）自动推导每个测试资产的
// oracleType，由 tools/record/record-asset-ledger.ts 写盘，tests/checks/test-infra/asset-ledger.test.ts 与
// tests/checks/test-infra/guard-ledger.test.ts 双向重算对账（漂移或矛盾 = 红）。
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { localImportPath, parseKeylessImports } from './keyless-imports.ts'
export { BUG_ID_EXACT_RE, BUG_ID_GLOBAL_RE } from '../repo/backlog-archive-ledger.ts'

export const ORACLE_TYPES = ['external', 'canonical', 'structured', 'self-referential']
export const ASSET_CLASSES = ['check-gate', 'vendor-compat', 'contract', 'unit-pure']
export const ASSET_COSTS = ['fast-inproc']

const EXTERNAL_PKGS = new Set(['typescript', 'mdast-util-from-markdown', 'yaml'])
const EXTERNAL_LIBS = new Set([
  'checks/lib/test-infra/keyless-imports.ts',
  'checks/lib/test-infra/workspace-parsers.ts',
  'checks/lib/test-infra/ci-workflow.ts',
])
const CANONICAL_LIBS = new Set([
  'checks/lib/shared/roles.ts',
  'checks/lib/test-infra/method-presets.ts',
  'checks/lib/harness/gates-cases.ts',
  'checks/lib/harness/replay-scene.ts',
  'checks/lib/test-infra/smoke-assets.ts',
  'tests/pack/handbook-surface-helpers.ts',
  'tests/pack/preset-helpers.ts',
  'tests/pack/template-files-helpers.ts',
  'tests/cockpit/dsh-client-bench-helpers.ts',
  'tests/pack/dsh-host-bench-helpers.ts',
  'packages/deep-research-pack/src/client/locales.ts',
  'packages/deep-research-pack/src/client/research-graph/state-note.ts',
  'packages/deep-research-pack/src/lib/run/brief-fold.ts',
  'mcp/src/hitl-resolver.ts',
])
const STRUCTURED_PKGS = new Set([
  'node:vm', 'vm', 'node:events', 'events', 'node:crypto', 'crypto', 'react', 'react-dom/server',
])
const STRUCTURED_LIBS = new Set(['tests/fixtures/events.ts'])

/** 分类/白名单表的身份清单（BUG-209 类级守卫的输入）：表里每个路径都必须在盘上存在。
 *  死路径不产生任何分类失败——它只是让命中的资产静默掉档（读取缝改名后 `canonical` → `self-referential`），
 *  而账本测试用同一张表重算，自洽绿。存在性由 tests/checks/test-infra/asset-ledger.test.ts 钉住。 */
export function ledgerTablePaths(): Array<{ table: string; path: string }> {
  const tables: Array<[string, Set<string>]> = [
    ['EXTERNAL_LIBS', EXTERNAL_LIBS],
    ['CANONICAL_LIBS', CANONICAL_LIBS],
    ['STRUCTURED_LIBS', STRUCTURED_LIBS],
  ]
  return tables.flatMap(([table, paths]) => [...paths].map(path => ({ table, path })))
}
const FS_READ_NAMES = new Set(['readFileSync', 'readdirSync', 'existsSync', 'lstatSync', 'statSync'])
const STRUCTURED_CALL_NAMES = new Set(['mkdtempSync', 'structuredClone', 'querySelectorAll', 'dispatchEvent'])
const STRUCTURED_NEW_NAMES = new Set(['Function', 'AbortController', 'EventEmitter'])
const STRUCTURED_ENV_PROPS = new Set(['argv', 'staged', 'seq', 'freeMB', 'load1', 'cpuCount'])

/** 递归列出默认发现面的测试文件（tests/ 与 mcp/tests/ 下的 spec/check；跳过 fixtures/_tmp）。 */
export function listTestFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'fixtures' || entry.name === '_tmp' || entry.name === 'node_modules') continue
      const next = join(dir, entry.name)
      if (entry.isDirectory()) walk(next)
      else if (/\.spec\.(?:mjs|ts|tsx)$/.test(entry.name) || /\.test\.(?:mjs|ts)$/.test(entry.name)) {
        out.push(relative(root, next).split('\\').join('/'))
      }
    }
  }
  walk(join(root, 'tests'))
  walk(join(root, 'mcp', 'tests'))
  return out.sort()
}

/** 资产的一句话 uniqueClaim：头注首个非「负例留证/夹具留证」的注释行；没有则取首个 test 标题。 */
export function claimOf(source: string): string {
  for (const line of source.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('//')) {
      const text = trimmed.replace(/^\/\/\s?/, '').trim()
      if (text === '' || /^负例留证|^夹具留证/.test(text)) continue
      return text
    }
    break
  }
  const title = /\b(?:test|it)\(\s*['"`]([^'"`]+)['"`]/.exec(source)?.[1]
  return title ?? ''
}

export function classOfPath(relPath: string): string {
  if (relPath.startsWith('tests/vendor/') || /\.vendor\.spec\.(?:mjs|ts)$/.test(relPath)) return 'vendor-compat'
  if (relPath.startsWith('tests/checks/')) return 'check-gate'
  if (relPath.startsWith('tests/contracts/')) return 'contract'
  return 'unit-pure'
}

export function sunsetOfPath(relPath: string): string {
  if (relPath.startsWith('tests/vendor/') || /\.vendor\.spec\.(?:mjs|ts)$/.test(relPath)) return '随 vendor 换 pin 重校'
  if (relPath.startsWith('tests/checks/')) return '随门禁/台账合同退役'
  return '随被测模块删除'
}

/**
 * 基于 AST import 图与语法节点推导测试资产的 oracleType（禁止手工覆盖字典）：
 * - external：直接引入外部语言/语法编译器或共享外部 AST 适配层（typescript / mdast / yaml）；
 * - canonical：核验盘上规范正本、契约层或跨模块双读者/编解码一致性；
 * - structured：经受控运行时/VM/DOM/临时文件系统/JSON 事件流/协议状态信封核验；
 * - self-referential：仅对单一被测模块喂入内联标量/字符串样例的测试（显式保留为迁移面）。
 */
export function oracleTypeOf(text: string, { relPath, root }: { relPath: string; root: string }): string {
  const abs = join(root, relPath)
  const parsed = parseKeylessImports(text, abs)
  const pkgSpecs: string[] = []
  const localRels: string[] = []
  for (const imp of parsed.imports) {
    const loc = localImportPath(abs, imp.specifier)
    if (loc) localRels.push(relative(root, loc).replaceAll('\\', '/'))
    else pkgSpecs.push(imp.specifier)
  }
  if (pkgSpecs.some(s => EXTERNAL_PKGS.has(s)) || localRels.some(r => EXTERNAL_LIBS.has(r))) {
    return 'external'
  }

  const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true)
  // AST 遍历的观测面（闭包累加用对象属性：布尔 let 会被流分析收敛成常量字面量面）。
  const uses = { fsRead: false, tempDir: false, structuredRuntime: false, envProps: 0 }
  const walk = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const ex = node.expression
      if (ts.isIdentifier(ex)) {
        if (FS_READ_NAMES.has(ex.text)) uses.fsRead = true
        if (ex.text === 'mkdtempSync') uses.tempDir = true
        if (STRUCTURED_CALL_NAMES.has(ex.text)) uses.structuredRuntime = true
      } else if (ts.isPropertyAccessExpression(ex)) {
        if (ts.isIdentifier(ex.expression) && ex.expression.text === 'JSON'
          && (ex.name.text === 'parse' || ex.name.text === 'stringify')) {
          uses.structuredRuntime = true
        }
        if (STRUCTURED_CALL_NAMES.has(ex.name.text)) uses.structuredRuntime = true
      }
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) {
      if (STRUCTURED_NEW_NAMES.has(node.expression.text)) uses.structuredRuntime = true
    } else if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) {
      if (STRUCTURED_ENV_PROPS.has(node.name.text)) uses.envProps += 1
    }
    ts.forEachChild(node, walk)
  }
  walk(sf)

  const hasVendorPrimitive = localRels.some(r => r.startsWith('vendor/dsh/'))
  const hasPackProd = localRels.some(r => r.startsWith('packages/'))
  const hasChecksProd = localRels.some(r => r.startsWith('checks/lib/'))
  if (
    relPath.startsWith('tests/contracts/') ||
    relPath.startsWith('tests/vendor/') ||
    hasVendorPrimitive ||
    localRels.some(r => CANONICAL_LIBS.has(r)) ||
    (hasPackProd && hasChecksProd) ||
    (uses.fsRead && !uses.tempDir) ||
    (uses.fsRead && /\bROOT\b|import\.meta\.url/.test(text) && /packages\/|docs\/|checks\/|snapshots\/|_backlog\/|notes\/|vendor\//.test(text))
  ) {
    return 'canonical'
  }

  if (
    pkgSpecs.some(s => STRUCTURED_PKGS.has(s)) ||
    localRels.some(r => STRUCTURED_LIBS.has(r)) ||
    uses.tempDir ||
    uses.structuredRuntime ||
    uses.envProps >= 2
  ) {
    return 'structured'
  }

  return 'self-referential'
}

export function assetLedgerOf(root: string, files: string[] = listTestFiles(root)) {
  return files.map((path) => {
    const source = readFileSync(join(root, path), 'utf8')
    return {
      path,
      domain: path.startsWith('mcp/') ? 'mcp' : path.split('/')[1] ?? '',
      lane: path.includes('/checks/') ? 'checks' : /\.vendor\.spec\.(?:mjs|ts)$/.test(path) ? 'vendor' : 'spec',
      class: classOfPath(path),
      cost: 'fast-inproc',
      uniqueClaim: claimOf(source),
      oracleType: oracleTypeOf(source, { relPath: path, root }),
      sunset: sunsetOfPath(path),
    }
  })
}
