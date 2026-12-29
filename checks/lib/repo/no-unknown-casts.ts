// no-unknown-casts.ts — 测试树 TypeScript `as unknown` / `<unknown>` 词法指纹棘轮（镜像 vendor/dsh/scripts/verify-no-unknown-casts.ts）。
//
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { isRecord } from '../shared/unknown-readers.ts'
export const UNKNOWN_CASTS_BASELINE_PATH = 'checks/no-unknown-casts-baseline.json'
export interface UnknownCast {
  file: string
  line: number
  fingerprint: string
}
export type UnknownCastBaseline = Record<string, Record<string, number>>
export function syntaxFingerprint(node: ts.Node, source: ts.SourceFile): string {
  const tokens: string[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) tokens.push(child.getText(source))
    else child.getChildren(source).forEach(visit)
  };
  visit(node)
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex')
}
function assertsUnknown(type: ts.TypeNode): boolean {
  if (ts.isParenthesizedTypeNode(type)) return assertsUnknown(type.type)
  return type.kind === ts.SyntaxKind.UnknownKeyword
    || (ts.isUnionTypeNode(type) && type.types.some(assertsUnknown))
    || (ts.isIntersectionTypeNode(type) && type.types.some(assertsUnknown))
}
export function findUnknownCasts(file: string, text: string): UnknownCast[] {
  const normalized = file.replaceAll('\\', '/')
  const source = ts.createSourceFile(normalized, text, ts.ScriptTarget.Latest, true)
  const casts: UnknownCast[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && assertsUnknown(node.type)) {
      casts.push({
        file: normalized,
        line: source.getLineAndCharacterOfPosition(node.type.getStart(source)).line + 1,
        fingerprint: syntaxFingerprint(node, source),
      })
    }
    ts.forEachChild(node, visit)
  };
  visit(source)
  return casts
}
function isTestTsFile(rel: string): boolean {
  return /^tests\/.+\.tsx?$/iu.test(rel) && !rel.startsWith('tests/fixtures/vendor-artifacts/')
}
export function scanUnknownCasts(repoRoot: string): UnknownCast[] {
  const testsRoot = resolve(repoRoot, 'tests')
  const testsStat = lstatSync(testsRoot, { throwIfNoEntry: false })
  if (!testsStat?.isDirectory()) {
    throw new Error('no-unknown-casts: 缺少 tests/ 源码目录（防空语料假绿）')
  }
  const files: string[] = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue
      const abs = join(dir, ent.name)
      const rel = relative(repoRoot, abs).split(sep).join('/')
      if (rel.startsWith('tests/fixtures/vendor-artifacts/')) continue
      if (ent.isSymbolicLink()) {
        if (/\.tsx?$/iu.test(ent.name)) throw new Error(`no-unknown-casts: 测试源码禁止使用符号链接：${rel}`)
        continue;
      }
      if (ent.isDirectory()) walk(abs)
      else if (ent.isFile() && isTestTsFile(rel)) files.push(rel)
    }
  }
  walk(testsRoot)
  if (files.length === 0) {
    throw new Error('no-unknown-casts: 未在 tests/ 下发现任何 .ts/.tsx 源码（防空语料假绿）')
  }
  return files.sort().flatMap(file => findUnknownCasts(file, readFileSync(resolve(repoRoot, file), 'utf8')))
}
function readBaseline(repoRoot: string): UnknownCastBaseline {
  const abs = resolve(repoRoot, UNKNOWN_CASTS_BASELINE_PATH)
  const raw: unknown = JSON.parse(readFileSync(abs, 'utf8'))
  if (!isRecord(raw)) throw new Error(`no-unknown-casts: ${UNKNOWN_CASTS_BASELINE_PATH} 必须为 file -> fingerprints 对象`)
  const baseline: UnknownCastBaseline = {}
  for (const [file, counts] of Object.entries(raw)) {
    if (!isTestTsFile(file) || !isRecord(counts) || Object.keys(counts).length === 0) {
      throw new Error(`no-unknown-casts: 基线存在非法文件路径或空计数表：${file}`)
    }
    const parsed: Record<string, number> = {}
    for (const [fingerprint, count] of Object.entries(counts)) {
      if (!/^[a-f0-9]{64}$/u.test(fingerprint) || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) {
        throw new Error(`no-unknown-casts: 基线存在非法指纹或计数：${file}:${fingerprint}`)
      }
      parsed[fingerprint] = count
    }
    baseline[file] = parsed
  }
  return baseline
}
export function countUnknownCasts(casts: readonly UnknownCast[]): UnknownCastBaseline {
  const grouped: UnknownCastBaseline = {}
  for (const { file, fingerprint } of casts) {
    const counts = (grouped[file] ??= {})
    counts[fingerprint] = (counts[fingerprint] ?? 0) + 1
  }
  const sorted = Object.entries(grouped)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([file, counts]): [string, Record<string, number>] => [
      file,
      Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
    ])
  return Object.fromEntries(sorted)
}
export function verifyNoUnknownCasts(repoRoot: string, prune = false): number {
  const baseline = readBaseline(repoRoot)
  const casts = scanUnknownCasts(repoRoot)
  const current = countUnknownCasts(casts)
  const remaining = structuredClone(baseline)
  const added: UnknownCast[] = []
  for (const cast of casts) {
    const counts = remaining[cast.file]
    const allowance = counts?.[cast.fingerprint] ?? 0
    if (counts !== undefined && allowance > 0) counts[cast.fingerprint] = allowance - 1
    else added.push(cast)
  }
  if (added.length > 0) {
    throw new Error(
      'no-unknown-casts: 禁止在 tests/**/*.ts 新增 `as unknown` / `<unknown>` 强转；请使用强类型收窄或真实类型。\n'
      + added.map(cast => `  ${cast.file}:${String(cast.line)} (${cast.fingerprint})`).join('\n'),
    )
  }
  const stale = Object.entries(remaining).flatMap(([file, counts]) => Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([fingerprint]) => `  ${file} (${fingerprint})`))
  if (stale.length > 0) {
    if (!prune) {
      throw new Error(
        `no-unknown-casts: 已消减的强转须从 ${UNKNOWN_CASTS_BASELINE_PATH} 销账（运行 node checks/lib/repo/no-unknown-casts.ts --prune）：\n`
        + stale.join('\n'),
      )
    }
    writeFileSync(resolve(repoRoot, UNKNOWN_CASTS_BASELINE_PATH), `${JSON.stringify(current, null, 2)}\n`)
  }
  return casts.length
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    if (args.length > 1 || (args.length === 1 && args[0] !== '--prune')) {
      throw new Error('Usage: node checks/lib/repo/no-unknown-casts.ts [--prune]')
    }
    const repoRoot = resolve(fileURLToPath(import.meta.url), '../../../..')
    const count = verifyNoUnknownCasts(repoRoot, args[0] === '--prune')
    console.log(`no-unknown-casts: 0 new casts; ${String(count)} frozen casts verified.`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
