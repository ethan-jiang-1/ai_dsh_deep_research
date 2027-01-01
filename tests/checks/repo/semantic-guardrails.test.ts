// 负例留证 2026-11-23：TypeScript TypeChecker 领域语义守卫（RunView.read/hasFile 边界、闭集联合穷举、静默 catch、未 abort 的 AbortController）。
// 红证配方：修复前实跑捕获 useStatusFeed.ts:337/347/354 与 useConfigFeed.ts:163 的 RunView.hasFile、
// useStatusFeed.ts:293/300 与 ResearchStatusTab.tsx:120 的闭集遗漏、
// 未标注静默 catch、useStatusFeed.ts:211 & useOperationQueue.ts:417 & ResearchFinalTab.tsx 的未 abort AbortController；并由虚拟程序变异测试常驻自证。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { verifyTypeEscapeLedger } from '../../../checks/lib/repo/type-escape-ledger.ts'

interface PackPackageJson {
  peerDependenciesMeta?: Record<string, { optional?: boolean }>
}

interface ClosedUnionMatch {
  name: string
  expected: Set<string>
}

interface ScanIssues {
  runViewBoundary: string[]
  exhaustiveness: string[]
  silentCatch: string[]
  unabortedController: string[]
  homedirDshLeak: string[]
  unsafeInjectCast: string[]
  typeEscapeCast: string[]
  unknownToNamedCast: string[]
  rawJsonRead: string[]
  caseSensitiveMdExt: string[]
  uiChokePointBypass: string[]
  localeInIoEffect: string[]
  unsafeOnClickArg: string[]
  inlineStreamProp: string[]
  pluginEntryExtraExport: string[]
  topLevelAwait: string[]
  clientAbsoluteApiPath: string[]
  optionalPeerTopLevelImport: string[]
  rawOpenSessionIdBypass: string[]
  unsafeClientHtmlSink: string[]
  rawFollowBypass: string[]
  rawSessionPresetFold: string[]
  handRolledMarkdownFence: string[]
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PACK_PKG: PackPackageJson = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as PackPackageJson
const OPTIONAL_PEERS = new Set(
  Object.entries(PACK_PKG.peerDependenciesMeta ?? {})
    .filter(([, meta]) => Boolean(meta?.optional))
    .map(([name]) => name),
)
const RUNTIME_OPTIONAL_PEER_ALLOWLIST = [
  // TextSearchIndex 与 workspace path 解析来自可选 peer @deepseek-ai/dsh-util-text-search /
  // @deepseek-ai/dsh-util-workspace-path；client 打包把非 locale/api 的 @deepseek-ai/* 内联进
  // lib/client.js（tsdown 外置契约），运行时不需要宿主提供这些模块，顶层值 import 安全。
  { prefix: 'src/client/', pkgs: new Set(['react', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-ui-slots', '@deepseek-ai/dsh-util-text-search', '@deepseek-ai/dsh-util-workspace-path']) },
  { prefix: 'src/method-library-tool.ts', pkgs: new Set(['@deepseek-ai/dsh-tools', '@deepseek-ai/schemastery']) },
  { prefix: 'src/review-readiness-tool.ts', pkgs: new Set(['@deepseek-ai/dsh-tools']) },
  { prefix: 'src/research-tools.ts', pkgs: new Set(['@deepseek-ai/dsh-tools']) },
  { prefix: 'src/evidence-tool.ts', pkgs: new Set(['@deepseek-ai/dsh-tools']) },
  { prefix: 'src/fetch-fallback/', pkgs: new Set(['@deepseek-ai/dsh-web', '@deepseek-ai/dsh-web-deepseek-api', '@deepseek-ai/dsh-web-fetch-http', '@deepseek-ai/schemastery']) },
]
const CANONICAL_RUNVIEW_READER = 'src/lib/run/internal/artifact-read.ts'
// G21 已清零：useGraphFeed.ts 已迁至 readArtifact，RunView.read/hasFile 逃逸预算归零。
const LEGACY_RUNVIEW_CALLS = new Map<string, number>()
const PLUGIN_ENTRY_FILES = new Set([
  'src/index.ts',
  'src/client/index.ts',
  'src/content/index.ts',
  'src/defaults/index.ts',
  'src/fetch-fallback/index.ts',
  'src/review-readiness-tool.ts',
  'src/research-tools.ts',
  'src/evidence-tool.ts',
  'src/guards/index.ts',
  'src/method-library-tool.ts',
  'src/startup/index.ts',
])
const PLUGIN_LOADER_VALUE_EXPORTS = new Set(['name', 'inject', 'Config', 'apply'])
// ts-01 入口导出 0 债务归零（2026-12-07）：content/index.ts 与 startup/index.ts 已下沉辅助函数，8 入口保持 0 多余值导出。
const LEGACY_PLUGIN_ENTRY_EXPORTS = new Map<string, Set<string>>()
const ALLOWED_FOLLOW_OWNERS = new Set([
  'src/client/contract/session-follow.ts',
  'src/client/contract/session-stream-store.ts',
])
const ALLOWED_PRESET_SELECTED_OWNERS = new Set([
  'src/lib/events/journal-wire.ts',
  'src/index.ts',
  'src/session-log-fallback.ts',
  'src/lib/method-library/method-library-commands.ts',
  'checks/lib/shared/agent-preset.ts',
  'checks/lib/gates/verdict-audit-core.ts',
  'checks/lib/test-infra/mutation-core.ts',
])
const DUAL_FENCE_REGEX_RE = /`\{3,?\}.*~\{3,?\}|~\{3,?\}.*`\{3,?\}/

const CLOSED_UNION_LITERALS = {
  ArtifactState: new Set(['ok', 'absent', 'unreadable', 'empty', 'invalid']),
  SourceRead: new Set(['ok', 'absent', 'unreadable']),
  ReviewVerdict: new Set(['pass', 'fail', 'conflict', 'unconfirmed', 'absent']),
  StepSignal: new Set(['unknown', 'absent', 'present']),
}
const CLOSED_TAGGED_KINDS = {
  BindingTrust: new Set(['unbound', 'suppressed', 'bound']),
  BriefInputs: new Set(['unbound', 'kickoff-hold', 'bundle-error', 'bound']),
  BriefQuestionState: new Set(['ok', 'absent', 'issue']),
  BriefReviewState: new Set(['absent', 'pass', 'fail', 'unconfirmed', 'conflict']),
  BriefHitlState: new Set(['idle', 'pending']),
  StatusFeedAction: new Set(['reset-session', 'journal-frame', 'journal-error', 'unsettled-trust', 'scan-started', 'scan-bundle-failed', 'scan-succeeded', 'scan-threw', 'retry-requested', 'member-summaries']),
  GraphFeedAction: new Set(['follow-start', 'bind-slug', 'follow-error', 'follow-retry', 'plan-unbound', 'plan-loading', 'plan-truncated', 'plan-missing', 'plan-error', 'plan-ready', 'plan-retry', 'set-graph-view', 'set-show-snapshot', 'snapshot-idle', 'snapshot-missing', 'snapshot-loading', 'snapshot-failed', 'snapshot-ready']),
}

function unionLiteralSet(type: ts.Type | undefined): Set<string> | null {
  if (!type || !type.isUnion()) return null
  const set = new Set<string>()
  for (const part of type.types) {
    if (!part.isStringLiteral()) return null
    set.add(part.value)
  }
  return set
}

function matchClosedUnion(checker: ts.TypeChecker, type: ts.Type | undefined): ClosedUnionMatch | null {
  const literals = unionLiteralSet(type)
  if (literals !== null) {
    for (const [name, expected] of Object.entries(CLOSED_UNION_LITERALS)) {
      if (literals.size === expected.size && [...expected].every(v => literals.has(v))) {
        return { name, expected }
      }
    }
  }
  if (type && type.isUnion()) {
    const kinds = new Set<string>()
    let allHaveLiteralKind = true
    for (const part of type.types) {
      const kindSym = checker.getPropertyOfType(part, 'kind')
      const kindType = kindSym ? checker.getTypeOfSymbol(kindSym) : undefined
      if (!kindType || !kindType.isStringLiteral()) {
        allHaveLiteralKind = false
        break
      }
      kinds.add(kindType.value)
    }
    if (allHaveLiteralKind) {
      for (const [name, expected] of Object.entries(CLOSED_TAGGED_KINDS)) {
        if (kinds.size === expected.size && [...expected].every(v => kinds.has(v))) {
          return { name, expected }
        }
      }
    }
  }
  return null
}

function isRunViewType(type: ts.Type | undefined): boolean {
  if (!type) return false
  if (type.symbol?.name === 'RunView' || type.aliasSymbol?.name === 'RunView') return true
  const hasFile = type.getProperty('hasFile')
  const read = type.getProperty('read')
  const slug = type.getProperty('slug')
  const bucket = type.getProperty('bucket')
  if (hasFile && read && slug && bucket) return true
  if (type.isUnion()) return type.types.some((t: ts.Type) => isRunViewType(t))
  return false
}

interface SilentCatchComment {
  readonly pos: number
  readonly end: number
  readonly line: number
  readonly body: string
}

function collectNonCommentLiteralRanges(sf: ts.SourceFile): readonly { readonly start: number; readonly end: number }[] {
  const ranges: { readonly start: number; readonly end: number }[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
      || ts.isRegularExpressionLiteral(node) || ts.isJsxText(node)) {
      ranges.push({ start: node.getStart(sf), end: node.getEnd() })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return ranges
}

function collectSilentCatchComments(sf: ts.SourceFile): readonly SilentCatchComment[] {
  const fullText = sf.getFullText()
  const literalRanges = collectNonCommentLiteralRanges(sf)
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.JSX, fullText)
  const out: SilentCatchComment[] = []
  let token = scanner.scan()
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      const pos = scanner.getTokenStart()
      const end = scanner.getTokenEnd()
      if (!literalRanges.some(r => pos >= r.start && pos < r.end)) {
        const text = scanner.getTokenText()
        if (/@silent-catch:\s*\S/.test(text)) {
          out.push({
            pos,
            end,
            line: sf.getLineAndCharacterOfPosition(pos).line + 1,
            body: text.replace(/\s+/g, ' ').trim(),
          })
        }
      }
    }
    token = scanner.scan()
  }
  return out
}

function recordSilentCatchOwnership(
  sf: ts.SourceFile,
  rel: string,
  node: ts.CatchClause | ts.CallExpression,
  allComments: readonly SilentCatchComment[],
  ownedPositions: Set<number>,
  targetIssues: string[],
): void {
  const fullText = sf.getFullText()
  const ranges: { readonly start: number; readonly end: number }[] = []
  for (const r of ts.getLeadingCommentRanges(fullText, node.getFullStart()) ?? []) {
    ranges.push({ start: r.pos, end: r.end })
  }
  if (ts.isCatchClause(node)) {
    ranges.push({ start: node.getStart(sf), end: node.block.getEnd() })
  } else if (ts.isPropertyAccessExpression(node.expression)) {
    ranges.push({ start: node.expression.expression.getEnd(), end: node.getEnd() })
  } else {
    ranges.push({ start: node.getStart(sf), end: node.getEnd() })
  }
  const matched = allComments.filter(c => ranges.some(r => c.pos >= r.start && c.end <= r.end))
  for (const c of matched) ownedPositions.add(c.pos)
  if (matched.length > 1) {
    const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
    const lines = matched.map(c => c.line).join(', ')
    targetIssues.push(`${rel}:${lc.line + 1} 同一静默 catch 重复标注 @silent-catch（行 ${lines}）——合并为单条理由注释`)
  }
}

function reportOrphanSilentCatchComments(
  rel: string,
  allComments: readonly SilentCatchComment[],
  ownedPositions: ReadonlySet<number>,
  targetIssues: string[],
): void {
  for (const c of allComments) {
    if (!ownedPositions.has(c.pos)) {
      targetIssues.push(`${rel}:${c.line} 孤儿或非静默 catch 滥用 @silent-catch（${c.body}）——改用普通 // 理由注释或删除`)
    }
  }
}

function hasSilentWaiver(sourceFile: ts.SourceFile, node: ts.Node): boolean {
  const fullText = sourceFile.getFullText()
  const lead = ts.getLeadingCommentRanges(fullText, node.getFullStart()) ?? []
  const body = ts.isCatchClause(node) ? node.block.getText(sourceFile) : node.getText(sourceFile)
  const leadText = lead.map(r => fullText.slice(r.pos, r.end)).join('\n')
  return /@silent-catch:\s*\S/.test(leadText) || /@silent-catch:\s*\S/.test(body)
}

function isConsoleOnlyStatement(stmt: ts.Statement, sf: ts.SourceFile): boolean {
  if (!ts.isExpressionStatement(stmt)) return false
  const text = stmt.expression.getText(sf).trim()
  return /^console\.(?:log|warn|error|info|debug)\(/.test(text)
}

function isTrivialSilentReturnOrJump(stmt: ts.Statement, sf: ts.SourceFile): boolean {
  if (ts.isContinueStatement(stmt) || ts.isBreakStatement(stmt)) return true
  if (ts.isReturnStatement(stmt)) {
    if (!stmt.expression) return true
    return stmt.expression.getText(sf).trim() === 'undefined'
  }
  return false
}

function isSilentCatchStatements(stmts: ts.NodeArray<ts.Statement>, sf: ts.SourceFile): boolean {
  if (stmts.length === 0) return true
  if (stmts.every(s => isConsoleOnlyStatement(s, sf))) return true
  const lastStmt = stmts[stmts.length - 1]
  if (lastStmt !== undefined && isTrivialSilentReturnOrJump(lastStmt, sf)) {
    return stmts.slice(0, -1).every(s => isConsoleOnlyStatement(s, sf))
  }
  return false
}

function isTopLevelConst(node: ts.Node): boolean {
  let cur: ts.Node | undefined = node.parent
  while (cur && !ts.isSourceFile(cur)) {
    if (ts.isFunctionLike(cur) || ts.isMethodDeclaration(cur) || ts.isBlock(cur)) return false
    cur = cur.parent
  }
  return true
}

function scopeTextOfAbortController(decl: ts.Node, sf: ts.SourceFile): string {
  let cur: ts.Node | undefined = decl.parent
  while (cur && !ts.isFunctionLike(cur) && !ts.isSourceFile(cur)) cur = cur.parent
  // Hook/component body or helper (e.g. delivery-watch's watch -> stop) may hold abort in its enclosing function.
  if (cur && ts.isFunctionLike(cur)) {
    let outer: ts.Node | undefined = cur.parent
    while (outer && !ts.isFunctionLike(outer) && !ts.isSourceFile(outer)) outer = outer.parent
    if (outer && ts.isFunctionLike(outer)) return outer.getText(sf)
    return cur.getText(sf)
  }
  return sf.getText()
}

function isTypeOnlyExportSymbol(symbol: ts.Symbol, checker: ts.TypeChecker): boolean {
  const seen = new Set<ts.Symbol>()
  let cur: ts.Symbol | undefined = symbol
  while (cur && !seen.has(cur)) {
    seen.add(cur)
    if (cur.declarations?.some(d => ts.isTypeOnlyImportOrExportDeclaration(d))) return true
    if ((cur.flags & ts.SymbolFlags.Alias) === 0) break
    cur = checker.getImmediateAliasedSymbol(cur)
  }
  const target = (symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : checker.getAliasedSymbol(symbol)
  return (target.flags & ts.SymbolFlags.Value) === 0
}

function startsFunctionScope(node: ts.Node): node is ts.FunctionLikeDeclaration | ts.ClassStaticBlockDeclaration {
  return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)
    || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)
    || ts.isClassStaticBlockDeclaration(node)
}

const AWAIT_USING_FLAG: number = ts.NodeFlags.AwaitUsing
const IO_EFFECT_CALL_RE = new RegExp(
  `\\b(?:${[
    'follow', 'watchCoach', 'ensureCoach', 'subscribe', 'fetch', 'readArtifact', 'listDir',
    'readFile', 'readLibrary', 'AbortController', 'setInterval', 'setTimeout',
    'openSession', 'sendInstruction', 'sendCoach',
  ].join('|')})\\b`,
)

function atModuleScope(node: ts.Node): boolean {
  let child: ts.Node = node
  for (
    let parent: ts.Node | undefined = node.parent;
    parent !== undefined && !ts.isSourceFile(parent);
    child = parent, parent = parent.parent
  ) {
    if (startsFunctionScope(parent)) {
      if (ts.isClassStaticBlockDeclaration(parent)) return false
      if (child === parent.body || parent.parameters.some(p => p === child)) return false
    }
  }
  return true
}

function unwrapExpr(expr: ts.Expression): ts.Expression {
  let current = expr
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isNonNullExpression(current)) {
    current = current.expression
  }
  return current
}

/** 识别 `new Blob([...], { type: 'text/html...' })`（HTML 文档 Blob 的直接构造）。 */
function isHtmlBlobConstructor(expr: ts.Expression, sf: ts.SourceFile): boolean {
  const node = unwrapExpr(expr)
  if (!ts.isNewExpression(node)) return false
  const ctor = node.expression
  if (!(ts.isIdentifier(ctor) && ctor.text === 'Blob')) return false
  return /text\/html/i.test(node.getText(sf))
}

/** 收集本文件里的 HTML Blob 变量与 createObjectURL(HTML Blob) 结果变量。 */
function htmlBlobVariablesOf(sf: ts.SourceFile): { readonly blobVars: ReadonlySet<string>; readonly urlVars: ReadonlySet<string> } {
  const blobVars = new Set<string>()
  const urlVars = new Set<string>()
  const isUrlOfHtmlBlob = (init: ts.Expression): boolean => {
    const node = unwrapExpr(init)
    if (!ts.isCallExpression(node)) return false
    const callee = node.expression
    if (!(ts.isPropertyAccessExpression(callee) && callee.name.text === 'createObjectURL')) return false
    const arg = node.arguments[0]
    if (arg === undefined) return false
    const value = unwrapExpr(arg)
    if (isHtmlBlobConstructor(value, sf)) return true
    return ts.isIdentifier(value) && blobVars.has(value.text)
  }
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      const init = unwrapExpr(node.initializer)
      if (isHtmlBlobConstructor(init, sf)) blobVars.add(node.name.text)
      else if (isUrlOfHtmlBlob(init)) urlVars.add(node.name.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { blobVars, urlVars }
}

/** 表达式是否直接引用了 HTML Blob URL（变量或直接 createObjectURL(new Blob(..., text/html))）。 */
function referencesHtmlBlobUrl(
  expr: ts.Expression,
  sf: ts.SourceFile,
  vars: { readonly blobVars: ReadonlySet<string>; readonly urlVars: ReadonlySet<string> },
): boolean {
  let found = false
  const visit = (node: ts.Node): void => {
    if (found) return
    if (ts.isIdentifier(node) && vars.urlVars.has(node.text)) { found = true; return }
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'createObjectURL') {
        const arg = node.arguments[0]
        if (arg !== undefined) {
          const value = unwrapExpr(arg)
          if (isHtmlBlobConstructor(value, sf) || (ts.isIdentifier(value) && vars.blobVars.has(value.text))) {
            found = true
            return
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(expr)
  return found
}

const UNKNOWN_TO_NAMED_SEAM_FILES = new Set([
  'src/host/dsh-seam.ts',
  'src/client/contract/dsh-seam.ts',
])

function isNamedTargetTypeNode(typeNode: ts.TypeNode): boolean {
  let inner: ts.TypeNode = typeNode
  while (ts.isParenthesizedTypeNode(inner) || ts.isTypeOperatorNode(inner)) inner = inner.type
  if (
    inner.kind === ts.SyntaxKind.UnknownKeyword
    || inner.kind === ts.SyntaxKind.AnyKeyword
    || inner.kind === ts.SyntaxKind.NeverKeyword
  ) return false
  if (ts.isTypeReferenceNode(inner)) {
    return !(ts.isIdentifier(inner.typeName) && inner.typeName.text === 'const')
  }
  if (ts.isUnionTypeNode(inner) || ts.isIntersectionTypeNode(inner)) {
    return inner.types.some(isNamedTargetTypeNode)
  }
  if (ts.isTupleTypeNode(inner)) {
    return inner.elements.some(el => (
      ts.isNamedTupleMember(el) || ts.isOptionalTypeNode(el) || ts.isRestTypeNode(el)
        ? isNamedTargetTypeNode(el.type)
        : isNamedTargetTypeNode(el)
    ))
  }
  if (ts.isArrayTypeNode(inner)) return isNamedTargetTypeNode(inner.elementType)
  return ts.isIndexedAccessTypeNode(inner) || ts.isTypeQueryNode(inner)
}

function unknownToNamedCastIssue(
  checker: ts.TypeChecker,
  sf: ts.SourceFile,
  rel: string,
  node: ts.Node,
): string | null {
  if (!ts.isAsExpression(node) && !ts.isTypeAssertionExpression(node)) return null
  if (UNKNOWN_TO_NAMED_SEAM_FILES.has(rel)) return null
  if (!isNamedTargetTypeNode(node.type)) return null
  const sourceType = checker.getTypeAtLocation(node.expression)
  if ((sourceType.flags & ts.TypeFlags.Unknown) === 0) return null
  const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
  const targetText = node.type.getText(sf).replace(/\s+/g, ' ').trim()
  return `${rel}:${lc.line + 1} 禁止将 unknown 直接断言为具名类型 '${targetText}'（Rule 7b: unknownToNamedCast）——先经运行时类型守卫/unknown-readers/Zod 收窄或收敛至 dsh-seam.ts`
}

export function scanPrograms(programs: readonly ts.Program[], packRoot = PACK): { fileCount: number; issues: ScanIssues } {
  const seenFiles = new Set<string>()
  const issues: ScanIssues = {
    runViewBoundary: [],
    exhaustiveness: [],
    silentCatch: [],
    unabortedController: [],
    homedirDshLeak: [],
    unsafeInjectCast: [],
    typeEscapeCast: [],
    unknownToNamedCast: [],
    rawJsonRead: [],
    caseSensitiveMdExt: [],
    uiChokePointBypass: [],
    localeInIoEffect: [],
    unsafeOnClickArg: [],
    inlineStreamProp: [],
    pluginEntryExtraExport: [],
    topLevelAwait: [],
    clientAbsoluteApiPath: [],
    optionalPeerTopLevelImport: [],
    rawOpenSessionIdBypass: [],
    unsafeClientHtmlSink: [],
    rawFollowBypass: [],
    rawSessionPresetFold: [],
    handRolledMarkdownFence: [],
  }
  const legacyCounts = new Map<string, number>()
  const typeEscapeCounts = new Map<string, number>()
  const rawOpenTabFinalCount = { count: 0 }

  for (const program of programs) {
    const checker = program.getTypeChecker()
    for (const sf of program.getSourceFiles()) {
      const normalized = sf.fileName.replace(/\\/g, '/')
      if (!normalized.includes('/packages/deep-research-pack/src/') && !normalized.startsWith('virtual/src/')) continue
      if (seenFiles.has(normalized)) continue
      seenFiles.add(normalized)
      const rel = normalized.startsWith('virtual/')
        ? normalized.slice('virtual/'.length)
        : relative(packRoot, sf.fileName).replace(/\\/g, '/')

      let hasHomedirCall = false
      let hasDshPathLiteral = false
      const rawReadVars = new Set<string>()
      const htmlBlobVars = htmlBlobVariablesOf(sf)
      const silentCatchComments = collectSilentCatchComments(sf)
      const ownedSilentCatch = new Set<number>()
      const visit = (node: ts.Node): void => {
        // 1. RunView.read / RunView.hasFile boundary
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const method = node.expression.name.text
          if (method === 'read' || method === 'hasFile') {
            const recvType = checker.getTypeAtLocation(node.expression.expression)
            if (isRunViewType(recvType) && rel !== CANONICAL_RUNVIEW_READER) {
              if (LEGACY_RUNVIEW_CALLS.has(rel) && method === 'read') {
                legacyCounts.set(rel, (legacyCounts.get(rel) ?? 0) + 1)
              } else {
                const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
                issues.runViewBoundary.push(`${rel}:${lc.line + 1} 禁止在 ${CANONICAL_RUNVIEW_READER} 外直接调用 RunView.${method}()`)
              }
            }
          }
        }

        // 2a. SwitchStatement exhaustiveness on closed unions
        if (ts.isSwitchStatement(node)) {
          const exprType = checker.getTypeAtLocation(node.expression)
          const match = matchClosedUnion(checker, exprType)
          if (match !== null) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            const isTagged = match.name in CLOSED_TAGGED_KINDS
            if (!isTagged) {
              const cases = new Set<string>()
              let hasDefault = false
              let defaultAssertsNever = false
              for (const clause of node.caseBlock.clauses) {
                if (ts.isCaseClause(clause) && ts.isStringLiteral(clause.expression)) {
                  cases.add(clause.expression.text)
                } else if (ts.isDefaultClause(clause)) {
                  hasDefault = true
                  const defaultText = clause.getText(sf)
                  if (/assertNever\(/.test(defaultText)) {
                    // Check if TS narrowed the switch expression at default to never.
                    let callsAssertNever = false
                    const checkCall = (n: ts.Node): void => {
                      if (ts.isCallExpression(n)) {
                        const firstArg = n.arguments[0]
                        const fnName = n.expression.getText(sf)
                        if (firstArg !== undefined && fnName === 'assertNever') {
                          const argType = checker.getTypeAtLocation(firstArg)
                          if ((argType.flags & ts.TypeFlags.Never) !== 0) callsAssertNever = true
                        }
                      }
                      ts.forEachChild(n, checkCall)
                    }
                    checkCall(clause)
                    defaultAssertsNever = callsAssertNever
                  }
                }
              }
              const missing = [...match.expected].filter(v => !cases.has(v))
              if (missing.length > 0 && !(hasDefault && defaultAssertsNever)) {
                issues.exhaustiveness.push(`${rel}:${lc.line + 1} switch(${match.name}) 未穷举分支 [${missing.join(', ')}]，且缺 assertNever(x) never 守卫`)
              }
            }
          }
        }

        // 2b. Single-variable ternary chains on closed string unions
        if (ts.isConditionalExpression(node) && !ts.isConditionalExpression(node.parent)) {
          let cur: ts.Expression = node
          let targetSym: ts.Symbol | null = null
          let match: ClosedUnionMatch | null = null
          const seen = new Set<string>()
          let chain = 0
          while (ts.isConditionalExpression(cur)) {
            const cond = cur.condition
            if (ts.isBinaryExpression(cond) && cond.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
              let lhs = cond.left
              let rhs = cond.right
              if (ts.isStringLiteral(lhs) && !ts.isStringLiteral(rhs)) [lhs, rhs] = [rhs, lhs]
              const sym = checker.getSymbolAtLocation(lhs)
              const declNode = sym?.valueDeclaration ?? sym?.declarations?.[0] ?? lhs
              const declType = sym ? checker.getTypeOfSymbolAtLocation(sym, declNode) : null
              const m = declType ? matchClosedUnion(checker, declType) : null
              if (ts.isStringLiteral(rhs) && sym && m !== null && (targetSym === null || targetSym === sym)) {
                targetSym = sym
                match = m
                seen.add(rhs.text)
                chain++
                cur = cur.whenFalse
                continue
              }
            }
            break
          }
          if (chain >= 2 && match !== null) {
            const missing = [...match.expected].filter(v => !seen.has(v))
            // Allowing a 1-tail fallback (e.g. checking 4 of 5) is okay only when <=1 remainder,
            // whereas collapsing >=2 states (like 'absent' + 'invalid' -> null) hides distinct states.
            if (missing.length >= 2) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              issues.exhaustiveness.push(`${rel}:${lc.line + 1} 三元链(${match.name}) 只判了 [${[...seen].join(', ')}]，把 [${missing.join(', ')}] 合并折进尾支`)
            }
          }
        }

        // 3. Silent, console-only, or trivial-fallback catch / .catch(...)
        if (ts.isCatchClause(node)) {
          const stmts = node.block.statements
          if (isSilentCatchStatements(stmts, sf)) {
            recordSilentCatchOwnership(sf, rel, node, silentCatchComments, ownedSilentCatch, issues.silentCatch)
            if (!hasSilentWaiver(sf, node)) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              issues.silentCatch.push(`${rel}:${lc.line + 1} 静默/仅 console/裸回退 undefined 的 catch 块缺少 /* @silent-catch: <理由> */ 显式豁免或状态错误传递`)
            }
          }
        }
        if (ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)
          && node.expression.name.text === 'catch') {
          const cb = node.arguments[0]
          if (cb !== undefined && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) {
            const body = cb.body
            let emptyOrConsole = false
            if (ts.isBlock(body)) {
              emptyOrConsole = isSilentCatchStatements(body.statements, sf)
            } else {
              const exprText = body.getText(sf).trim()
              emptyOrConsole = exprText === 'undefined'
                || /^console\.(?:log|warn|error|info|debug)\(/.test(exprText)
            }
            if (emptyOrConsole) {
              recordSilentCatchOwnership(sf, rel, node, silentCatchComments, ownedSilentCatch, issues.silentCatch)
              if (!hasSilentWaiver(sf, cb) && !hasSilentWaiver(sf, node)) {
                const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
                issues.silentCatch.push(`${rel}:${lc.line + 1} 静默/仅 console/裸回退 undefined 的 .catch() 缺少 /* @silent-catch: <理由> */ 显式豁免或状态错误传递`)
              }
            }
          }
        }

        // 4. Un-aborted AbortController
        if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'AbortController') {
          const parent = node.parent
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          if (ts.isPropertyAccessExpression(parent) && parent.name.text === 'signal') {
            const decl = parent.parent
            const allowTopLevel = ts.isVariableDeclaration(decl) && isTopLevelConst(decl) && ts.isIdentifier(decl.name) && decl.name.text === 'NEVER_ABORTED'
            if (!allowTopLevel) {
              issues.unabortedController.push(`${rel}:${lc.line + 1} 裸 new AbortController().signal 永远无法 abort（仅顶层 NEVER_ABORTED 豁免）`)
            }
          } else if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
            const scopeText = scopeTextOfAbortController(parent, sf)
            if (!scopeText.includes('.abort(')) {
              issues.unabortedController.push(`${rel}:${lc.line + 1} ${parent.name.text} = new AbortController() 作用域内未调用 .abort()`)
            }
          } else if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
            const scopeText = scopeTextOfAbortController(parent, sf)
            if (!scopeText.includes('.abort(')) {
              issues.unabortedController.push(`${rel}:${lc.line + 1} new AbortController() 赋值作用域内未调用 .abort()`)
            }
          }
        }

        // 5. Collect AST evidence for homedir() + '.dsh' paths (ignores comments, covers join/template forms)
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'homedir') {
          hasHomedirCall = true
        }
        if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
          || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
          && /(?:^|\/)\.dsh(?:\/|$)/.test(node.text)) {
          hasDshPathLiteral = true
        }

        // 6. Forbid ctx.inject([... ] as never / as any) bypassing real Cordis service augmentations
        if (ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)
          && node.expression.name.text === 'inject'
          && node.arguments.length >= 1) {
          let inner: ts.Expression | undefined = node.arguments[0]
          while (inner !== undefined && ts.isParenthesizedExpression(inner)) inner = inner.expression
          if (inner !== undefined && (ts.isAsExpression(inner) || ts.isTypeAssertionExpression(inner))) {
            const typeText = inner.type.getText(sf).trim()
            if (typeText === 'never' || typeText === 'any') {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              issues.unsafeInjectCast.push(`${rel}:${lc.line + 1} 禁止 ctx.inject(... as ${typeText}) 绕过真 Cordis 服务契约——补 import type 与 pack devDependencies`)
            }
          }
        }

        // 7. Type-escape cast ratchet: `as any` / `as unknown as T` / `as { ... }` / `as never`
        if (ts.isAsExpression(node)) {
          const isAny = node.type.kind === ts.SyntaxKind.AnyKeyword
          const isNever = node.type.kind === ts.SyntaxKind.NeverKeyword
          const isTypeLit = ts.isTypeLiteralNode(node.type)
          let innerExpr = node.expression
          while (ts.isParenthesizedExpression(innerExpr)) innerExpr = innerExpr.expression
          const isDoubleUnknown = ts.isAsExpression(innerExpr) && innerExpr.type.kind === ts.SyntaxKind.UnknownKeyword
          if ((isAny || isNever || isTypeLit || isDoubleUnknown) && normalized.startsWith('virtual/')) {
            typeEscapeCounts.set(rel, (typeEscapeCounts.get(rel) ?? 0) + 1)
          }
        }

        // 7b. Reject direct `unknown as NamedType` / `<NamedType>unknown` casts outside audited dsh-seam.ts files
        const unknownCastIssue = unknownToNamedCastIssue(checker, sf, rel, node)
        if (unknownCastIssue !== null) {
          issues.unknownToNamedCast.push(unknownCastIssue)
        }

        // 8. Forbid raw JSON.parse(readFileSync(...)) / JSON.parse(await readFile(...)) and
        // 2-line raw = readFileSync(...) -> JSON.parse(raw) without BOM strip
        if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
          const initText = node.initializer.getText(sf)
          if (/\breadFile(?:Sync)?\s*\(/.test(initText) && !/stripBom|readUtf8NoBom|replace\([^)]*\\uFEFF/i.test(initText)) {
            rawReadVars.add(node.name.text)
          }
        }
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
          const rhsText = node.right.getText(sf)
          if (/\breadFile(?:Sync)?\s*\(/.test(rhsText) && !/stripBom|readUtf8NoBom|replace\([^)]*\\uFEFF/i.test(rhsText)) {
            rawReadVars.add(node.left.text)
          }
        }
        if (ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)
          && ts.isIdentifier(node.expression.expression)
          && node.expression.expression.text === 'JSON'
          && node.expression.name.text === 'parse') {
          const arg = node.arguments[0]
          if (arg !== undefined) {
            const argText = arg.getText(sf)
            const isInlineRawRead = /\breadFile(?:Sync)?\s*\(/.test(argText)
              && !/stripBom|readUtf8NoBom|replace\([^)]*\\uFEFF/i.test(argText)
            const isTrackedRawVar = ts.isIdentifier(arg) && rawReadVars.has(arg.text)
            if (isInlineRawRead || isTrackedRawVar) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              issues.rawJsonRead.push(`${rel}:${lc.line + 1} 禁止裸 JSON.parse(readFile[Sync](...)) 绕过 UTF-8 BOM 剥离——先经 stripBom()`)
            }
          }
        }

        // 9. Forbid case-sensitive `.endsWith('.md')` without `.toLowerCase()` (BUG-586/606/611)
        if (ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)
          && node.expression.name.text === 'endsWith'
          && node.arguments.length === 1) {
          const arg0 = node.arguments[0]
          if (arg0 !== undefined && ts.isStringLiteral(arg0) && arg0.text === '.md') {
            const recvText = node.expression.expression.getText(sf)
            if (!/toLowerCase\(\)\s*$/.test(recvText)) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              issues.caseSensitiveMdExt.push(`${rel}:${lc.line + 1} 禁止大小写敏感 .endsWith('.md')——改用 hasMdExtension() 或 .toLowerCase().endsWith('.md')`)
            }
          }
        }

        // 10. UI/UX Choke-Point Enforcement (v3): forbid raw navigation / destructive / tab calls outside audited coordinators
        if (rel.startsWith('src/client/')
          && ts.isCallExpression(node)
          && ts.isPropertyAccessExpression(node.expression)) {
          const method = node.expression.name.text
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          if (method === 'selectPanel'
            && rel !== 'src/client/contract/rightbar-nav.ts'
            && rel !== 'src/client/sidebar/research-sidebar-wiring.ts') {
            issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在协调器外直接调用 *.selectPanel()——收口至 contract/rightbar-nav.ts / sidebar/research-sidebar-wiring.ts`)
          } else if (method === 'openSession') {
            const recvText = node.expression.expression.getText(sf)
            const isGuardedWireDep = rel === 'src/client/sidebar/research-sidebar-wiring.ts' && recvText === 'deps'
            if (rel !== 'src/client/contract/rightbar-nav.ts' && !isGuardedWireDep) {
              issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在 contract/rightbar-nav.ts 外直接调用 *.openSession()——收口至唯一门面`)
            }
          } else if (method === 'archiveSession' && rel !== 'src/client/sidebar/research-sidebar-wiring.ts') {
            issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在 sidebar/research-sidebar-wiring.ts 外直接调用 *.archiveSession()——必须走离场守卫门面`)
          } else if ((method === 'openDirectoryPicker' || method === 'pickDirectory')
            && rel !== 'src/client/contract/dsh-seam.ts'
            && rel !== 'src/client/contract/workspace-boot.ts'
            && rel !== 'src/client/apply.ts'
            && rel !== 'src/client/contract/startup.ts') {
            issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在 workspace-boot/dsh-seam 外直接调用 *.${method}()`)
          } else if (method === 'openTab') {
            if (rel === 'src/client/research-final/internal/ResearchFinalTab.tsx') {
              rawOpenTabFinalCount.count += 1
              if (rawOpenTabFinalCount.count > 2) {
                issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} ResearchFinalTab.tsx 仅保留 2 处无注入测试兜底 openTab——禁止新增裸 openTab()`)
              }
            } else if (rel !== 'src/client/contract/rightbar-nav.ts' && rel !== 'src/client/contract/startup.ts') {
              issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在 contract/rightbar-nav.ts / contract/startup.ts 外直接调用 *.openTab()——必须走跨窗格去重与防遮挡门面`)
            }
          } else if (method === 'insertText' && rel !== 'src/client/contract/prefill.ts') {
            issues.uiChokePointBypass.push(`${rel}:${lc.line + 1} 禁止在 contract/prefill.ts 外直接调用 *.insertText()（BUG-712）——收口至 insertDraftText()`)
          }
        }

        // 16. 客户端禁根绝对 /api/ URL 字面量（对齐 vendor/dsh/scripts/verify-client-route-resolution.ts）
        if (rel.startsWith('src/client/')
          && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node))
          && node.text.startsWith('/api/')) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.clientAbsoluteApiPath.push(`${rel}:${lc.line + 1} 客户端禁止使用根绝对 API 路径 '${node.text}'（子路径反代必 404）——改用 remote service 或相对路由`)
        }

        // 17. openFinal / openEvidence 禁直接以 props.sessionId 作目标会话首参（BUG-726）
        if (rel.startsWith('src/client/')
          && ts.isCallExpression(node)) {
          const firstArg = node.arguments[0]
          const calleeName = ts.isIdentifier(node.expression)
            ? node.expression.text
            : (ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : undefined)
          if ((calleeName === 'openFinal' || calleeName === 'openEvidence')
            && firstArg !== undefined
            && firstArg.getText(sf).trim() === 'props.sessionId') {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            issues.rawOpenSessionIdBypass.push(`${rel}:${lc.line + 1} ${calleeName}(props.sessionId, ...) 必须经 observedSessionId / address sessionId 解算（BUG-726）`)
          }
        }

        // 11. Forbid locale `t` in I/O/subscription/timer useEffect deps (BUG-476 / BUG-658)
        if (rel.startsWith('src/client/')
          && ts.isCallExpression(node)
          && ts.isIdentifier(node.expression)
          && node.expression.text === 'useEffect') {
          const arg0 = node.arguments[0]
          const arg1 = node.arguments[1]
          if (arg0 !== undefined && arg1 !== undefined && ts.isArrayLiteralExpression(arg1)) {
            const hasTDep = arg1.elements.some(el => ts.isIdentifier(el) && el.text === 't')
            if (hasTDep) {
              const bodyText = arg0.getText(sf)
              if (IO_EFFECT_CALL_RE.test(bodyText)) {
                const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
                issues.localeInIoEffect.push(`${rel}:${lc.line + 1} 禁止把 locale \`t\` 放进含流/I/O/定时器副作用的 useEffect 依赖（BUG-658）——改用 ref 持稳`)
              }
            }
          }
        }

        // 12. Forbid bare `onClick={fn}` when fn's first param is a non-Event business type (BUG-652)
        if (rel.startsWith('src/client/')
          && ts.isJsxAttribute(node)
          && node.name.getText(sf) === 'onClick'
          && node.initializer
          && ts.isJsxExpression(node.initializer)
          && node.initializer.expression
          && !ts.isArrowFunction(node.initializer.expression)
          && !ts.isFunctionExpression(node.initializer.expression)) {
          const expr = node.initializer.expression
          const fnType = checker.getTypeAtLocation(expr)
          const sigs = fnType.getCallSignatures()
          if (sigs.length > 0 && sigs.every((sig) => {
            const p0 = sig.parameters[0]
            if (p0 === undefined) return false
            const p0Type = checker.typeToString(checker.getTypeOfSymbolAtLocation(p0, expr))
            return !/MouseEvent|SyntheticEvent|Event|unknown|any|never/.test(p0Type)
          })) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            issues.unsafeOnClickArg.push(`${rel}:${lc.line + 1} onClick={${expr.getText(sf)}} 会把 React 点击事件传给非 Event 首参（BUG-652）——改写为 () => ${expr.getText(sf)}()`)
          }
        }

        // 13. Forbid inline arrow/function expressions passed to `follow={...}` or `runSource={...}` JSX props
        // (V5.5 adversarial catch: `follow={(sid, sig) => props.follow(sid, sig)}` recreates function identity on every
        // parent render and tears down/resubscribes child stream effects in a loop).
        if (rel.startsWith('src/client/')
          && ts.isJsxAttribute(node)
          && (node.name.getText(sf) === 'follow' || node.name.getText(sf) === 'runSource')
          && node.initializer
          && ts.isJsxExpression(node.initializer)
          && node.initializer.expression
          && (ts.isArrowFunction(node.initializer.expression) || ts.isFunctionExpression(node.initializer.expression))) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.inlineStreamProp.push(`${rel}:${lc.line + 1} 禁止在 JSX 属性 ${node.name.getText(sf)}={...} 传入内联函数——每次父重渲染都会重置引用并撕毁子组件流订阅/扫描（请直传稳定引用或 useCallback）`)
        }

        // 15. 禁止模块顶层 await / for await / await using（对齐 vendor/dsh/scripts/verify-no-top-level-await.ts）
        if (ts.isAwaitExpression(node) && atModuleScope(node)) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.topLevelAwait.push(`${rel}:${lc.line + 1} 禁止模块顶层 await 表达式（破坏同步加载与 CJS/classic-script 降级）`)
        } else if (ts.isForOfStatement(node) && node.awaitModifier !== undefined && atModuleScope(node)) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.topLevelAwait.push(`${rel}:${lc.line + 1} 禁止模块顶层 for await 循环`)
        } else if (
          ts.isVariableDeclarationList(node)
          && (node.flags & ts.NodeFlags.AwaitUsing) === AWAIT_USING_FLAG
          && atModuleScope(node)
        ) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.topLevelAwait.push(`${rel}:${lc.line + 1} 禁止模块顶层 await using 声明`)
        }

        // 19. 客户端 XSS / unsafe sink 静态守卫（BUG-789）：禁 dangerouslySetInnerHTML / innerHTML /
        // outerHTML / document.write，禁无 noopener 的 window.open，禁 HTML Blob URL 进 window.open /
        // location.href / <iframe src>（合法 <a download> 与 sandbox="" srcDoc 预览放行）。
        if (rel.startsWith('src/client/')) {
          const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
          if (ts.isPropertyAccessExpression(node) && (node.name.text === 'innerHTML' || node.name.text === 'outerHTML')) {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止直接访问/赋值 ${node.name.text}——改用 React 文本子节点或安全 DOM 构造`)
          } else if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === 'dangerouslySetInnerHTML') {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止 dangerouslySetInnerHTML——改用 React 文本节点`)
          } else if (ts.isJsxAttribute(node) && node.name.getText(sf) === 'dangerouslySetInnerHTML') {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止 dangerouslySetInnerHTML——改用 React 文本节点`)
          } else if (
            ts.isCallExpression(node)
            && ts.isPropertyAccessExpression(node.expression)
            && ts.isIdentifier(node.expression.expression)
            && node.expression.expression.text === 'document'
            && (node.expression.name.text === 'write' || node.expression.name.text === 'writeln')
          ) {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止 document.${node.expression.name.text}——会注入不可信 HTML`)
          } else if (
            ts.isCallExpression(node)
            && ts.isPropertyAccessExpression(node.expression)
            && ts.isIdentifier(node.expression.expression)
            && node.expression.expression.text === 'window'
            && node.expression.name.text === 'open'
          ) {
            const argsText = node.arguments.map(arg => arg.getText(sf)).join(', ')
            const hasNoopener = node.arguments.some(arg => /noopener/i.test(arg.getText(sf)))
            if (!hasNoopener) {
              issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} window.open 缺 noopener（${argsText}）——反向标签页可接管 opener`)
            }
            if (node.arguments.some(arg => referencesHtmlBlobUrl(arg, sf, htmlBlobVars))) {
              issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止把 HTML Blob URL 直接交给 window.open——同源执行不可信脚本（只允许 <a download>）`)
            }
          } else if (
            ts.isBinaryExpression(node)
            && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
            && ts.isPropertyAccessExpression(node.left)
            && node.left.name.text === 'href'
            && /^(?:window\.)?location$/.test(node.left.expression.getText(sf))
            && referencesHtmlBlobUrl(node.right, sf, htmlBlobVars)
          ) {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止把 HTML Blob URL 赋给 location.href——同源执行不可信脚本（只允许 <a download>）`)
          } else if (
            ts.isJsxAttribute(node)
            && node.name.getText(sf) === 'src'
            && node.parent !== undefined
            && node.parent.parent !== undefined
            && (ts.isJsxOpeningElement(node.parent.parent) || ts.isJsxSelfClosingElement(node.parent.parent))
            && node.parent.parent.tagName.getText(sf) === 'iframe'
            && node.initializer !== undefined
            && ts.isJsxExpression(node.initializer)
            && node.initializer.expression !== undefined
            && referencesHtmlBlobUrl(node.initializer.expression, sf, htmlBlobVars)
          ) {
            issues.unsafeClientHtmlSink.push(`${rel}:${lineOf(node)} 禁止把 HTML Blob URL 直接塞进 <iframe src>——改用 sandbox="" + srcDoc 文本预览或 <a download>`)
          }
        }

        // 20. 禁止 client 业务代码绕过 followMonotonicEvents / followWithCleanEndRetry 直调 follow(...) 或自行合并 historyEventsAfter
        if (rel.startsWith('src/client/') && !ALLOWED_FOLLOW_OWNERS.has(rel)) {
          const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
          if (ts.isImportSpecifier(node) && node.name.text === 'historyEventsAfter') {
            issues.rawFollowBypass.push(`${rel}:${lineOf(node)} 禁止导入 historyEventsAfter——改用 contract/session-follow.ts#followMonotonicEvents`)
          } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'historyEventsAfter') {
            issues.rawFollowBypass.push(`${rel}:${lineOf(node)} 禁止直接调用 historyEventsAfter——改用 followMonotonicEvents`)
          } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'follow') {
            issues.rawFollowBypass.push(`${rel}:${lineOf(node)} 禁止绕过深缝层直接调用 follow(...)——改用 followMonotonicEvents / followWithCleanEndRetry`)
          }
        }

        // 21. 禁止在唯一 owner 之外散落手写 'agent-preset/selected' 折叠
        if (ts.isStringLiteral(node) && node.text === 'agent-preset/selected' && !ALLOWED_PRESET_SELECTED_OWNERS.has(rel)) {
          const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
          issues.rawSessionPresetFold.push(`${rel}:${lc.line + 1} 禁止在唯一 owner 之外手写 'agent-preset/selected' 折叠——复用 durableAgentPresetOf`)
        }

        // 22. 禁止在 markdown-mask.ts 之外手写第二份代码围栏解析（双围栏正则或可变 inFence/fenceChar 状态）
        if (rel !== 'src/lib/shared/markdown-mask.ts') {
          if (ts.isRegularExpressionLiteral(node) && DUAL_FENCE_REGEX_RE.test(node.text)) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            issues.handRolledMarkdownFence.push(`${rel}:${lc.line + 1} 禁止手写双围栏正则 ${node.text}——复用 markdown-mask.ts#maskMarkdown`)
          } else if (
            ts.isVariableDeclaration(node)
            && ts.isIdentifier(node.name)
            && (node.name.text === 'inFence' || node.name.text === 'fenceChar')
            && ts.isVariableDeclarationList(node.parent)
            && (node.parent.flags & ts.NodeFlags.Const) === 0
          ) {
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            issues.handRolledMarkdownFence.push(`${rel}:${lc.line + 1} 禁止手写可变围栏状态变量 '${node.name.text}'——复用 markdown-mask.ts#maskMarkdown`)
          }
        }

        ts.forEachChild(node, visit)
      }
      visit(sf)
      reportOrphanSilentCatchComments(rel, silentCatchComments, ownedSilentCatch, issues.silentCatch)
      // 18. 禁顶层运行时值 import optional: true 的 peerDependencies（对齐 vendor/dsh/scripts/verify-optional-dependency-imports.ts）
      for (const stmt of sf.statements) {
        if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
        const spec = stmt.moduleSpecifier.text
        const pkgName = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : (spec.split('/')[0] ?? spec)
        if (!OPTIONAL_PEERS.has(pkgName)) continue
        const clause = stmt.importClause
        const hasRuntimeBinding = clause === undefined
          || (clause.phaseModifier !== ts.SyntaxKind.TypeKeyword && (
            Boolean(clause.name)
            || (clause.namedBindings !== undefined && (
              ts.isNamespaceImport(clause.namedBindings)
              || clause.namedBindings.elements.some(el => !el.isTypeOnly)
            ))
          ))
        if (!hasRuntimeBinding) continue
        const allowed = RUNTIME_OPTIONAL_PEER_ALLOWLIST.some(rule => (
          (rule.prefix.endsWith('/') ? rel.startsWith(rule.prefix) : rel === rule.prefix) && rule.pkgs.has(pkgName)
        ))
        if (!allowed) {
          const lc = sf.getLineAndCharacterOfPosition(stmt.getStart(sf))
          issues.optionalPeerTopLevelImport.push(`${rel}:${lc.line + 1} 禁止在未审计面顶层值 import 可选 peer '${pkgName}'——改用 import type 或 ctx.get()/按需边界`)
        }
      }
      // 14. 函数插件入口禁多余运行时值导出与 default 导出（对齐 vendor/dsh/scripts/verify-plugin-entry-exports.ts）
      if (PLUGIN_ENTRY_FILES.has(rel)) {
        const modSym = checker.getSymbolAtLocation(sf)
        const legacyAllowed = LEGACY_PLUGIN_ENTRY_EXPORTS.get(rel)
        const seenLegacy = new Set<string>()
        if (modSym !== undefined) {
          for (const expSym of checker.getExportsOfModule(modSym)) {
            if (isTypeOnlyExportSymbol(expSym, checker)) continue
            const exportName = expSym.getName()
            if (exportName === 'default') {
              issues.pluginEntryExtraExport.push(`${rel}: 函数插件入口禁止 default 导出（Loader 会按默认导出而非模块命名空间加载）`)
              continue
            }
            if (PLUGIN_LOADER_VALUE_EXPORTS.has(exportName)) continue
            if (legacyAllowed?.has(exportName)) {
              seenLegacy.add(exportName)
              continue
            }
            issues.pluginEntryExtraExport.push(`${rel}: 函数插件入口禁止导出多余运行时值 '${exportName}'（Cordis Loader 仅消费 name/inject/Config/apply；请迁入独立辅助模块）`)
          }
        }
        if (!normalized.startsWith('virtual/') && legacyAllowed !== undefined) {
          for (const expectedLegacy of legacyAllowed) {
            if (!seenLegacy.has(expectedLegacy)) {
              issues.pluginEntryExtraExport.push(`${rel}: LEGACY_PLUGIN_ENTRY_EXPORTS 登记项 '${expectedLegacy}' 已清偿，请同 diff 删除棘轮登记`)
            }
          }
        }
      }
      // 5. homedir() + '.dsh' 禁止在 src/startup/settings.ts 与 src/doctor/dsh-home.ts 之外出现（防止绕过 DSH_HOME / dshHomePath 跨 home 泄漏）
      if (rel !== 'src/startup/settings.ts' && rel !== 'src/doctor/dsh-home.ts' && hasHomedirCall && hasDshPathLiteral) {
        issues.homedirDshLeak.push(`${rel}: 禁止在 src/startup/settings.ts 与 src/doctor/dsh-home.ts 外拼 homedir() + '.dsh'——必须经 Host dshHomePath 或 resolveDshHome()`)
      }
    }
  }

  for (const [file, max] of LEGACY_RUNVIEW_CALLS) {
    const count = legacyCounts.get(file) ?? 0
    if (count > max) {
      issues.runViewBoundary.push(`${file}: legacy RunView.read 计数 ${count} > 上限 ${max}`)
    }
  }

  for (const [rel, count] of typeEscapeCounts) {
    if (count > 0) {
      issues.typeEscapeCast.push(`${rel}: 新文件类型逃逸强转（as any / as unknown as / as {...} / as never）——迁回真实 vendor/dsh 类型、asRecord() 或唯一 dsh-seam.ts`)
    }
  }

  return { fileCount: seenFiles.size, issues }
}

function loadPackPrograms() {
  const parsedClient = ts.parseJsonConfigFileContent(
    ts.readConfigFile(join(PACK, 'tsconfig.client.json'), filePath => ts.sys.readFile(filePath)).config,
    ts.sys,
    PACK,
  )
  const parsedHost = ts.parseJsonConfigFileContent(
    ts.readConfigFile(join(PACK, 'tsconfig.host.json'), filePath => ts.sys.readFile(filePath)).config,
    ts.sys,
    PACK,
  )
  return [
    ts.createProgram(parsedClient.fileNames, { ...parsedClient.options, noEmit: true }),
    ts.createProgram(parsedHost.fileNames, { ...parsedHost.options, noEmit: true }),
  ]
}

function scanVirtualSource(relPath: string, code: string, { prelude = true }: { prelude?: boolean } = {}) {
  const fileName = `virtual/${relPath}`
  const opts: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    ...(relPath.endsWith('.tsx') ? { jsx: ts.JsxEmit.ReactJSX } : {}),
    strict: true,
    noEmit: true,
  }
  const baseHost = ts.createCompilerHost(opts)
  const stubPrelude = prelude ? [
    'export interface RunView { slug: string; dir: string; bucket: string; hasFile(name: string): boolean; read(name: string): Promise<unknown> }',
    "export type ArtifactState = 'ok' | 'absent' | 'unreadable' | 'empty' | 'invalid'",
    'export function assertNever(x: never): never { throw new Error(String(x)) }',
    ...(relPath.endsWith('.tsx') ? [
      'declare namespace JSX { interface IntrinsicElements { button: { onClick?: unknown } } }',
    ] : []),
  ].join('\n') : ''
  const sources = new Map<string, string>([
    [fileName, stubPrelude ? `${stubPrelude}\n${code}` : code],
  ])
  const host: ts.CompilerHost = {
    ...baseHost,
    fileExists: (f: string) => sources.has(f) || baseHost.fileExists(f),
    readFile: (f: string) => sources.get(f) ?? baseHost.readFile(f),
    getSourceFile: (
      f: string,
      lv: Parameters<typeof baseHost.getSourceFile>[1],
      onErr?: Parameters<typeof baseHost.getSourceFile>[2],
      create?: Parameters<typeof baseHost.getSourceFile>[3],
    ) => (sources.has(f)
      ? ts.createSourceFile(f, sources.get(f) ?? '', lv)
      : baseHost.getSourceFile(f, lv, onErr, create)),
  }
  const program = ts.createProgram([fileName], opts, host)
  return scanPrograms([program], 'virtual')
}

test('semantic-guardrails：packages/deep-research-pack/src 领域语义门禁全绿', { timeout: 120_000 }, () => {
  const result = scanPrograms(loadPackPrograms())
  assert.ok(result.fileCount >= 90, `防空语料：只扫描到 ${result.fileCount} 个源文件（预期 >= 90）`)
  const all = [
    ...result.issues.runViewBoundary,
    ...result.issues.exhaustiveness,
    ...result.issues.silentCatch,
    ...result.issues.unabortedController,
    ...result.issues.homedirDshLeak,
    ...result.issues.unsafeInjectCast,
    ...result.issues.typeEscapeCast,
    ...result.issues.unknownToNamedCast,
    ...verifyTypeEscapeLedger(ROOT),
    ...result.issues.rawJsonRead,
    ...result.issues.caseSensitiveMdExt,
    ...result.issues.uiChokePointBypass,
    ...result.issues.localeInIoEffect,
    ...result.issues.unsafeOnClickArg,
    ...result.issues.inlineStreamProp,
    ...result.issues.pluginEntryExtraExport,
    ...result.issues.topLevelAwait,
    ...result.issues.clientAbsoluteApiPath,
    ...result.issues.optionalPeerTopLevelImport,
    ...result.issues.rawOpenSessionIdBypass,
    ...result.issues.unsafeClientHtmlSink,
    ...result.issues.rawFollowBypass,
    ...result.issues.rawSessionPresetFold,
    ...result.issues.handRolledMarkdownFence,
  ]
  assert.equal(all.length, 0, `领域语义守卫发现 ${all.length} 处违约：\n${all.join('\n')}`)
})

function collectTsRecursive(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) collectTsRecursive(abs, out)
    else if (ent.name.endsWith('.ts') && !ent.name.endsWith('.d.ts')) out.push(abs)
  }
  return out
}

function scanChecksLibSeamRules(checksLibDir: string): string[] {
  const issues: string[] = []
  for (const abs of collectTsRecursive(checksLibDir)) {
    const rel = relative(ROOT, abs).replace(/\\/g, '/')
    const text = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node): void => {
      if (ts.isStringLiteral(node) && node.text === 'agent-preset/selected' && !ALLOWED_PRESET_SELECTED_OWNERS.has(rel)) {
        const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
        issues.push(`${rel}:${lc.line + 1} 禁止手写 'agent-preset/selected' 折叠——复用 durableAgentPresetOf`)
      }
      if (ts.isRegularExpressionLiteral(node) && DUAL_FENCE_REGEX_RE.test(node.text)) {
        const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
        issues.push(`${rel}:${lc.line + 1} 禁止手写双围栏正则——复用 markdown-mask.ts`)
      }
      if (
        ts.isVariableDeclaration(node)
        && ts.isIdentifier(node.name)
        && (node.name.text === 'inFence' || node.name.text === 'fenceChar')
        && ts.isVariableDeclarationList(node.parent)
        && (node.parent.flags & ts.NodeFlags.Const) === 0
      ) {
        const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf))
        issues.push(`${rel}:${lc.line + 1} 禁止手写可变围栏状态变量 '${node.name.text}'——复用 markdown-mask.ts`)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return issues
}

function scanMcpSources(): { fileCount: number; issues: string[] } {
  const mcpDir = join(ROOT, 'mcp')
  const parsedMcp = ts.parseJsonConfigFileContent(
    ts.readConfigFile(join(mcpDir, 'tsconfig.json'), filePath => ts.sys.readFile(filePath)).config,
    ts.sys,
    mcpDir,
  )
  const program = ts.createProgram(parsedMcp.fileNames, { ...parsedMcp.options, noEmit: true })
  // 触发 TypeScript binder 与类型检查，填充 AST 的 node.parent 指针。
  const checker = program.getTypeChecker()
  const issues: string[] = []
  let fileCount = 0
  for (const sf of program.getSourceFiles()) {
    const normalized = sf.fileName.replace(/\\/g, '/')
    if (!normalized.includes('/mcp/src/')) continue
    fileCount += 1
    const rel = relative(ROOT, sf.fileName).replace(/\\/g, '/')
    let hasHomedirCall = false
    let hasDshPathLiteral = false
    const rawReadVars = new Set<string>()
    const silentCatchComments = collectSilentCatchComments(sf)
    const ownedSilentCatch = new Set<number>()
    const scopeTextForMcpController = (decl: ts.Node): string => {
      let cur: ts.Node | undefined = decl.parent
      while (cur && !ts.isClassDeclaration(cur) && !ts.isFunctionLike(cur) && !ts.isSourceFile(cur)) cur = cur.parent
      if (cur && ts.isFunctionLike(cur)) {
        const fnText = cur.getText(sf)
        if (fnText.includes('.abort(')) return fnText
        let outer: ts.Node | undefined = cur.parent
        while (outer && !ts.isClassDeclaration(outer) && !ts.isSourceFile(outer)) outer = outer.parent
        if (outer && ts.isClassDeclaration(outer)) return outer.getText(sf)
        return fnText
      }
      return cur ? cur.getText(sf) : sf.getText()
    }
    const visit = (node: ts.Node): void => {
      const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
      if (ts.isCatchClause(node) && isSilentCatchStatements(node.block.statements, sf)) {
        recordSilentCatchOwnership(sf, rel, node, silentCatchComments, ownedSilentCatch, issues)
        if (!hasSilentWaiver(sf, node)) {
          issues.push(`${rel}:${lineOf(node)} 静默 catch 缺少 /* @silent-catch: <理由> */`)
        }
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'catch') {
        const cb = node.arguments[0]
        if (cb !== undefined && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb))) {
          const silent = ts.isBlock(cb.body)
            ? isSilentCatchStatements(cb.body.statements, sf)
            : cb.body.getText(sf).trim() === 'undefined' || /^console\.(?:log|warn|error|info|debug)\(/.test(cb.body.getText(sf).trim())
          if (silent) {
            recordSilentCatchOwnership(sf, rel, node, silentCatchComments, ownedSilentCatch, issues)
            if (!hasSilentWaiver(sf, cb) && !hasSilentWaiver(sf, node)) {
              issues.push(`${rel}:${lineOf(node)} 静默 .catch() 缺少 /* @silent-catch: <理由> */`)
            }
          }
        }
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'AbortController') {
        const parent: ts.Node | undefined = node.parent
        if (parent !== undefined && ts.isPropertyAccessExpression(parent) && parent.name.text === 'signal') {
          issues.push(`${rel}:${lineOf(node)} 裸 new AbortController().signal 无法 abort`)
        } else if (parent !== undefined && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
          if (!scopeTextForMcpController(parent).includes('.abort(')) {
            issues.push(`${rel}:${lineOf(node)} ${parent.name.text} = new AbortController() 作用域/类内未调用 .abort()`)
          }
        }
      }
      if (ts.isAwaitExpression(node) && atModuleScope(node)) {
        issues.push(`${rel}:${lineOf(node)} 禁止模块顶层 await`)
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'homedir') hasHomedirCall = true
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
        || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
        && /(?:^|\/)\.dsh(?:\/|$)/.test(node.text)) hasDshPathLiteral = true
      if (ts.isAsExpression(node)) {
        const isAny = node.type.kind === ts.SyntaxKind.AnyKeyword
        let inner = node.expression
        while (ts.isParenthesizedExpression(inner)) inner = inner.expression
        const isDoubleUnknown = ts.isAsExpression(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword
        if (isAny || isDoubleUnknown) issues.push(`${rel}:${lineOf(node)} mcp/src 禁止 as any / as unknown as 强转`)
      }
      const unknownCastIssue = unknownToNamedCastIssue(checker, sf, rel, node)
      if (unknownCastIssue !== null) issues.push(unknownCastIssue)
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        const initText = node.initializer.getText(sf)
        if (/\breadFile(?:Sync)?\s*\(/.test(initText) && !/stripBom|replace\([^)]*\\uFEFF/i.test(initText)) rawReadVars.add(node.name.text)
      }
      if (ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && ts.isIdentifier(node.expression.expression)
        && node.expression.expression.text === 'JSON'
        && node.expression.name.text === 'parse') {
        const arg = node.arguments[0]
        if (arg !== undefined) {
          const argText = arg.getText(sf)
          const inlineRaw = /\breadFile(?:Sync)?\s*\(/.test(argText) && !/stripBom|replace\([^)]*\\uFEFF/i.test(argText)
          const trackedRaw = ts.isIdentifier(arg) && rawReadVars.has(arg.text)
          if (inlineRaw || trackedRaw) issues.push(`${rel}:${lineOf(node)} 禁止裸 JSON.parse(readFile[Sync](...)) 绕过 BOM 剥离`)
        }
      }
      if (ts.isCallExpression(node)
        && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'endsWith'
        && node.arguments.length === 1) {
        const arg0 = node.arguments[0]
        if (arg0 !== undefined && ts.isStringLiteral(arg0) && arg0.text === '.md' && !/toLowerCase\(\)\s*$/.test(node.expression.expression.getText(sf))) {
          issues.push(`${rel}:${lineOf(node)} 禁止大小写敏感 .endsWith('.md')`)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    reportOrphanSilentCatchComments(rel, silentCatchComments, ownedSilentCatch, issues)
    if (rel !== 'mcp/src/index.ts' && rel !== 'mcp/src/doctor.ts' && hasHomedirCall && hasDshPathLiteral) {
      issues.push(`${rel}: 禁止在 mcp/src/{index,doctor}.ts 外拼 homedir() + '.dsh'`)
    }
  }
  return { fileCount, issues }
}

test('semantic-guardrails：checks/lib 缝层规则与 mcp/src/** TypeChecker 语义守卫全绿', { timeout: 60_000 }, () => {
  const seamIssues = scanChecksLibSeamRules(join(ROOT, 'checks', 'lib'))
  assert.deepEqual(seamIssues, [], `checks/lib 缝层绕过：\n${seamIssues.join('\n')}`)
  const mcp = scanMcpSources()
  assert.ok(mcp.fileCount >= 10, `防空语料：mcp/src 文件过少（${mcp.fileCount}）`)
  assert.deepEqual(mcp.issues, [], `mcp/src 领域语义守卫违约：\n${mcp.issues.join('\n')}`)
})

test('semantic-guardrails：checks/lib/gates 零大小写敏感 .endsWith(".md") 与全仓文件锁双正本契约', () => {
  const gatesDir = join(ROOT, 'checks', 'lib', 'gates')
  const gateFiles = readdirSync(gatesDir).filter(f => f.endsWith('.ts'))
  assert.ok(gateFiles.length >= 10, `防空语料：gates 核过少（${gateFiles.length}）`)
  const badMd: string[] = []
  for (const f of gateFiles) {
    const abs = join(gatesDir, f)
    const text = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true)
    const walk = (n: ts.Node): void => {
      if (ts.isCallExpression(n)
        && ts.isPropertyAccessExpression(n.expression)
        && n.expression.name.text === 'endsWith'
        && n.arguments.length === 1) {
        const arg0 = n.arguments[0]
        if (arg0 !== undefined && ts.isStringLiteral(arg0) && arg0.text === '.md') {
          const recv = n.expression.expression.getText(sf)
          if (!/toLowerCase\(\)\s*$/.test(recv)) {
            const lc = sf.getLineAndCharacterOfPosition(n.getStart(sf))
            badMd.push(`checks/lib/gates/${f}:${lc.line + 1}`)
          }
        }
      }
      ts.forEachChild(n, walk)
    }
    walk(sf)
  }
  assert.deepEqual(badMd, [], `checks/lib/gates 存在大小写敏感 .endsWith('.md')（BUG-606/611 兄弟面）：${badMd.join(', ')}`)
  // 注：文件锁 .takeover / .reclaim 行为契约已由 tests/run/harness/run-lock.spec.ts 与
  // tests/pack/contract/method-library-io.spec.ts 直接实测覆盖，删除原 4 条子串匹配。
})

test('semantic-guardrails 反证：四类变异注入必须各自转红（虚拟 TypeChecker 程序，不依赖正则）', { timeout: 120_000 }, () => {
  // 1. 变量改名绕过正则的 RunView.hasFile / RunView.read
  const v1 = scanVirtualSource('src/client/mutated.ts', 'function f(renamed: RunView) { return renamed.hasFile("final.md") }')
  assert.equal(v1.issues.runViewBoundary.length, 1, '改名 RunView.hasFile 必须被 TypeChecker 捕获')

  // 2. ArtifactState 未穷举（漏 invalid 且无 assertNever never 检查）
  const v2a = scanVirtualSource('src/client/mutated.ts', 'function g(s: ArtifactState) { switch (s) { case "ok": case "empty": return 1; default: return 0 } }')
  assert.equal(v2a.issues.exhaustiveness.length, 1, 'switch 缺 invalid 且无 assertNever 必须红')
  const v2b = scanVirtualSource('src/client/mutated.ts', 'function g(s: ArtifactState) { return s === "empty" ? 1 : s === "unreadable" ? 2 : s === "ok" ? 3 : null }')
  assert.equal(v2b.issues.exhaustiveness.length, 1, '三元链折平 absent+invalid 必须红')

  // 3. 未标注的空 catch / 仅 console.error / 裸回退 undefined/continue catch 及 .catch(() => undefined)
  const v3 = scanVirtualSource('src/client/mutated.ts', 'function h() { try { return 1 } catch (e) { console.error(e) } }')
  const v3b = scanVirtualSource('src/client/mutated.ts', 'function h() { try { return 1 } catch { return undefined } }')
  const v3c = scanVirtualSource('src/client/mutated.ts', 'function h() { for (const x of [1]) { try { return x } catch { continue } } }')
  const v3d = scanVirtualSource('src/client/mutated.ts', 'function h(p: Promise<void>) { return p.catch(() => { return undefined }) }')
  assert.equal(v3.issues.silentCatch.length, 1, '未带 @silent-catch 理由的 console-only catch 必须红')
  assert.equal(v3b.issues.silentCatch.length, 1, '未带 @silent-catch 理由的 catch { return undefined } 必须红')
  assert.equal(v3c.issues.silentCatch.length, 1, '未带 @silent-catch 理由的 catch { continue } 必须红')
  assert.equal(v3d.issues.silentCatch.length, 1, '未带 @silent-catch 理由的 .catch(() => { return undefined }) 必须红')
  const v3e = scanVirtualSource('src/client/mutated.ts', '// @silent-catch: stray comment\nexport const x = 1')
  const v3f = scanVirtualSource('src/client/mutated.ts', 'function h() { try { return { ok: true } } catch (e) { /* @silent-catch: fake */ return { ok: false, error: e } } }')
  const v3g = scanVirtualSource('src/client/mutated.ts', 'function h() { try { return 1 } /* @silent-catch: outer */ catch { /* @silent-catch: inner */ } }')
  const v3h = scanVirtualSource('src/client/mutated.ts', 'export const doc = "@silent-catch: doc"; export function h() { try { return 1 } catch { /* @silent-catch: 合法忽略 */ } }')
  assert.equal(v3e.issues.silentCatch.length, 1, '非 catch 语句上的孤儿 @silent-catch 必须红')
  assert.equal(v3f.issues.silentCatch.length, 1, '非静默 catch 上的滥用 @silent-catch 必须红')
  assert.equal(v3g.issues.silentCatch.length, 1, '同一静默 catch 重复标注 @silent-catch 必须红')
  assert.equal(v3h.issues.silentCatch.length, 0, '合法静默 catch 标注与字符串字面量不得误伤')

  // 4. 裸 new AbortController().signal 与未 abort controller
  const v4a = scanVirtualSource('src/client/mutated.ts', 'function k() { return new AbortController().signal }')
  const v4b = scanVirtualSource('src/client/mutated.ts', 'function k() { const c = new AbortController(); return c.signal }')
  assert.equal(v4a.issues.unabortedController.length, 1, '函数内裸 AbortController().signal 必须红')
  assert.equal(v4b.issues.unabortedController.length, 1, '函数内未调用 .abort() 的 controller 必须红')

  // 5. 非 startup/settings.ts 拼 homedir() + '.dsh' / `${homedir()}/.dsh` 必须红（且注释提到不误伤）
  const v5a = scanVirtualSource('src/session-log-fallback.ts', 'import { homedir } from "node:os"; import { join } from "node:path"; export const p = () => join(homedir(), ".dsh", "sessions")')
  const v5b = scanVirtualSource('src/session-log-fallback.ts', 'import { homedir } from "node:os"; export const p = () => `${homedir()}/.dsh/sessions`')
  const v5ok = scanVirtualSource('src/session-log-fallback.ts', 'import { homedir } from "node:os"; // never join(homedir(), ".dsh")\nexport const p = () => homedir()')
  assert.equal(v5a.issues.homedirDshLeak.length, 1, '非 startup/settings.ts 拼 join(homedir(), ".dsh") 必须红')
  assert.equal(v5b.issues.homedirDshLeak.length, 1, '非 startup/settings.ts 拼模板串 `${homedir()}/.dsh` 必须红')
  assert.equal(v5ok.issues.homedirDshLeak.length, 0, '仅注释提及 .dsh 不得误伤')

  // 6. 禁止 ctx.inject(['service'] as never / as any) 绕过 DSH Cordis 真实类型契约
  const v6a = scanVirtualSource('src/index.ts', 'declare const ctx: { inject: Function }; ctx.inject(["sessionTitle"] as never, () => {})')
  const v6b = scanVirtualSource('src/index.ts', 'declare const ctx: { inject: Function }; ctx.inject(["sessionQuery"] as any, () => {})')
  const v6ok = scanVirtualSource('src/index.ts', 'declare const ctx: { inject: Function }; ctx.inject(["sessionTitle"], () => {})')
  assert.equal(v6a.issues.unsafeInjectCast.length, 1, 'ctx.inject(... as never) 必须红')
  assert.equal(v6b.issues.unsafeInjectCast.length, 1, 'ctx.inject(... as any) 必须红')
  assert.equal(v6ok.issues.unsafeInjectCast.length, 0, '强类型 ctx.inject([...]) 不得误伤')

  // 7. 新文件新增类型逃逸强转（as any / as unknown as / (x as unknown) as / as { ... }）0 容忍
  const v7a = scanVirtualSource('src/client/new-feature.ts', 'export const bad = (x: unknown) => (x as { activePanelId?: string }).activePanelId')
  const v7b = scanVirtualSource('src/client/new-feature.ts', 'export const bad = (x: unknown) => (x as unknown as { a: number }).a')
  const v7c = scanVirtualSource('src/client/new-feature.ts', 'export const bad = (x: unknown) => (x as any).foo')
  const v7e = scanVirtualSource('src/client/new-feature.ts', 'export const bad = (x: unknown) => (x as never)')
  const v7d = scanVirtualSource('src/client/new-feature.ts', 'export const bad = (x: unknown) => ((x as unknown) as string).length')
  const v7ok = scanVirtualSource('src/client/new-feature.ts', 'export const ok = (x: unknown) => typeof x === "string" ? x : null')
  assert.equal(v7a.issues.typeEscapeCast.length, 1, '新文件匿名 as {...} 强转必须红（防 BUG-613）')
  assert.equal(v7b.issues.typeEscapeCast.length, 1, '新文件 as unknown as 强转必须红')
  assert.equal(v7c.issues.typeEscapeCast.length, 1, '新文件 as any 强转必须红')
  assert.equal(v7e.issues.typeEscapeCast.length, 1, '新文件 as never 强转必须红（审计补口）')
  assert.equal(v7d.issues.typeEscapeCast.length, 1, '括号包裹的 (x as unknown) as T 强转必须红')
  assert.equal(v7ok.issues.typeEscapeCast.length, 0, '正常类型收窄不得误伤')

  // 8. 禁止裸 JSON.parse(readFileSync(...)) 与两行 raw = readFileSync(...); JSON.parse(raw) 绕过 BOM 剥离（防 BUG-605）
  const v8a = scanVirtualSource('src/lib/run/new-reader.ts', 'declare function readFileSync(p: string, e: string): string; export const f = (p: string) => JSON.parse(readFileSync(p, "utf8"))')
  const v8b = scanVirtualSource('src/lib/run/new-reader.ts', 'declare function readFileSync(p: string, e: string): string; export const f = (p: string) => { const raw = readFileSync(p, "utf8"); return JSON.parse(raw) }')
  const v8ok = scanVirtualSource('src/lib/run/new-reader.ts', 'declare function readFileSync(p: string, e: string): string; declare function stripBom(s: string): string; export const f = (p: string) => { const raw = readFileSync(p, "utf8"); return JSON.parse(stripBom(raw)) }')
  assert.equal(v8a.issues.rawJsonRead.length, 1, '裸 JSON.parse(readFileSync) 必须红（防 BUG-605）')
  assert.equal(v8b.issues.rawJsonRead.length, 1, '两行 raw = readFileSync; JSON.parse(raw) 必须红（防 settings.ts 同类漏网）')
  assert.equal(v8ok.issues.rawJsonRead.length, 0, '经 stripBom 的 JSON.parse 不得误伤')

  // 9. 禁止大小写敏感 .endsWith(".md")（防 BUG-606/586/611）
  const v9a = scanVirtualSource('src/lib/run/new-reader.ts', 'export const isMd = (name: string) => name.endsWith(".md")')
  const v9ok = scanVirtualSource('src/lib/run/new-reader.ts', 'export const isMd = (name: string) => name.toLowerCase().endsWith(".md")')
  assert.equal(v9a.issues.caseSensitiveMdExt.length, 1, '大小写敏感 .endsWith(".md") 必须红（防 BUG-606）')
  assert.equal(v9ok.issues.caseSensitiveMdExt.length, 0, '大小写无关 .toLowerCase().endsWith(".md") 不得误伤')

  // 10. UI 唯一门面禁绕过（selectPanel / openSession / archiveSession / openTab）
  const v10a = scanVirtualSource('src/client/RogueView.ts', 'declare const layout: { selectPanel(id: string): void }; layout.selectPanel("hub")')
  const v10b = scanVirtualSource('src/client/RogueView.ts', 'declare const ws: { openSession(id: string): void; archiveSession(id: string): void }; ws.openSession("s1"); ws.archiveSession("s1")')
  const v10c = scanVirtualSource('src/client/RogueView.ts', 'declare const tab: { openTab(k: string): void }; tab.openTab("status")')
  const v10ok = scanVirtualSource('src/client/contract/rightbar-nav.ts', 'declare const layout: { selectPanel(id: string): void }; layout.selectPanel("hub")')
  assert.equal(v10a.issues.uiChokePointBypass.length, 1, '协调器外直调 selectPanel 必须红（防 BUG-650）')
  assert.equal(v10b.issues.uiChokePointBypass.length, 2, '协调器外直调 openSession/archiveSession 必须红（防 BUG-650/660）')
  assert.equal(v10c.issues.uiChokePointBypass.length, 1, '协调器外直调 openTab 必须红（防 BUG-668）')
  assert.equal(v10ok.issues.uiChokePointBypass.length, 0, 'rightbar-nav.ts 内合法门面调用不得误伤')

  // 11. 禁止在含流/I/O/定时器副作用的 useEffect 依赖数组放入 `t`（防 BUG-476/658）
  const v11a = scanVirtualSource('src/client/Coach.ts', 'declare function useEffect(fn: () => void, deps: unknown[]): void; declare function follow(id: string): void; declare function t(k: string): string; function C(sid: string) { useEffect(() => { follow(sid); t("x") }, [sid, t]) }')
  const v11ok = scanVirtualSource('src/client/Coach.ts', 'declare function useEffect(fn: () => void, deps: unknown[]): void; declare function emit(v: string): void; declare function t(k: string): string; function C() { useEffect(() => { emit(t("x")) }, [t]) }')
  assert.equal(v11a.issues.localeInIoEffect.length, 1, 'I/O useEffect 依赖 t 必须红（防 BUG-658）')
  assert.equal(v11ok.issues.localeInIoEffect.length, 0, '纯投影重算 useEffect 不得误伤')

  // 12. 禁止 onClick={fn} 把鼠标事件传给非 Event 首参（防 BUG-652）
  const v12a = scanVirtualSource('src/client/Card.tsx', 'export function Card({ openStatus }: { openStatus: (expectedSessionId?: string) => void }) { return <button onClick={openStatus} /> }')
  const v12ok = scanVirtualSource('src/client/Card.tsx', 'export function Card({ openStatus, onMouse }: { openStatus: (expectedSessionId?: string) => void; onMouse: (e: MouseEvent) => void }) { return <button onClick={() => openStatus()} />; }')
  const v12ok2 = scanVirtualSource('src/client/Card.tsx', 'export function Card({ onMouse }: { onMouse: (e: MouseEvent) => void }) { return <button onClick={onMouse} /> }')
  assert.equal(v12a.issues.unsafeOnClickArg.length, 1, 'onClick={openStatus} 非 Event 首参必须红（防 BUG-652）')
  assert.equal(v12ok.issues.unsafeOnClickArg.length, 0, '箭头包装 () => openStatus() 不得误伤')
  assert.equal(v12ok2.issues.unsafeOnClickArg.length, 0, '合法 MouseEvent 处理器不得误伤')

  // 13. 禁止 JSX 属性 follow / runSource 传入内联箭头/函数表达式（防父重渲染撕毁子组件流订阅）
  const v13a = scanVirtualSource('src/client/HostTab.tsx', 'function Child(_p: { follow: (id: string) => void; runSource: (id: string) => void }) { return null }\nexport function HostTab(p: { follow: (id: string) => void; runSource: (id: string) => void }) { return <Child follow={(id) => p.follow(id)} runSource={(id) => p.runSource(id)} /> }')
  const v13ok = scanVirtualSource('src/client/HostTab.tsx', 'function Child(_p: { follow: (id: string) => void; runSource: (id: string) => void }) { return null }\nexport function HostTab(p: { follow: (id: string) => void; runSource: (id: string) => void }) { return <Child follow={p.follow} runSource={p.runSource} /> }')
  assert.equal(v13a.issues.inlineStreamProp.length, 2, 'JSX 内联 follow/runSource 箭头函数必须红')
  assert.equal(v13ok.issues.inlineStreamProp.length, 0, '直传稳定 follow/runSource 引用不得误伤')

  // 14. 函数插件入口禁多余运行时值导出与 default 导出（对齐 vendor/dsh/scripts/verify-plugin-entry-exports.ts）
  const v14a = scanVirtualSource('src/guards/index.ts', 'export const name = "g"; export const inject = []; export function apply() {} export function rogueHelper() {}', { prelude: false })
  const v14b = scanVirtualSource('src/guards/index.ts', 'export const name = "g"; export function apply() {} export default function badDefault() {}', { prelude: false })
  const v14ok = scanVirtualSource('src/guards/index.ts', 'export type AllowedType = { readonly x: number }; export const name = "g"; export const inject = []; export function apply() {}', { prelude: false })
  assert.equal(v14a.issues.pluginEntryExtraExport.length, 1, '函数插件入口导出多余运行时值必须红')
  assert.equal(v14b.issues.pluginEntryExtraExport.length, 1, '函数插件入口 default 导出必须红')
  assert.equal(v14ok.issues.pluginEntryExtraExport.length, 0, '仅导出 Loader 字段与纯 type 不得误伤')

  // 15. 禁止模块顶层 await / for await / await using（对齐 vendor/dsh/scripts/verify-no-top-level-await.ts）
  const v15a = scanVirtualSource('src/lib/bad-tla.ts', 'const x = await Promise.resolve(1); export const y = x', { prelude: false })
  const v15b = scanVirtualSource('src/lib/bad-for-await.ts', 'declare const iter: AsyncIterable<number>; for await (const item of iter) { void item } export {}', { prelude: false })
  const v15ok = scanVirtualSource('src/lib/good-async.ts', 'export async function load() { return await Promise.resolve(1) }', { prelude: false })
  assert.equal(v15a.issues.topLevelAwait.length, 1, '模块顶层 await 表达式必须红')
  assert.equal(v15b.issues.topLevelAwait.length, 1, '模块顶层 for await 必须红')
  assert.equal(v15ok.issues.topLevelAwait.length, 0, '函数体内 await 不得误伤')

  // 16. 客户端禁根绝对 /api/ 字面量
  const v16a = scanVirtualSource('src/client/RogueApi.ts', 'export const f = () => "/api/session/list"', { prelude: false })
  const v16b = scanVirtualSource('src/client/RogueApi.ts', 'export const f = (id: string) => `/api/${id}`', { prelude: false })
  const v16ok = scanVirtualSource('src/client/GoodApi.ts', 'export const f = () => "api/session/list"', { prelude: false })
  assert.equal(v16a.issues.clientAbsoluteApiPath.length, 1, '客户端 /api/ 字面量必须红')
  assert.equal(v16b.issues.clientAbsoluteApiPath.length, 1, '客户端模板串 /api/ 必须红')
  assert.equal(v16ok.issues.clientAbsoluteApiPath.length, 0, '相对 api/ 不得误伤')

  // 17. insertText 唯一草稿咽喉（BUG-712）& openFinal/openEvidence 禁裸 props.sessionId（BUG-726）
  const v17a = scanVirtualSource('src/client/RogueTab.ts', 'declare const inputActions: { captureInsertion(): never; insertText(t: string, s: never): boolean }; inputActions.insertText("x", inputActions.captureInsertion())', { prelude: false })
  const v17b = scanVirtualSource('src/client/RogueTab.ts', 'declare const props: { sessionId: string }; declare function openFinal(sid: string, p: string, own?: string): void; openFinal(props.sessionId, "final.md")', { prelude: false })
  const v17c = scanVirtualSource('src/client/RogueTab.ts', 'declare const props: { sessionId: string; openEvidence(sid: string, d: string, f: string): void }; props.openEvidence(props.sessionId, "drt_a", "e.md")', { prelude: false })
  const v17ok = scanVirtualSource('src/client/GoodTab.ts', 'declare const props: { sessionId: string; openFinal(sid: string, p: string, own: string): void }; const observed = "s-parent"; props.openFinal(observed, "final.md", props.sessionId)', { prelude: false })
  assert.equal(v17a.issues.uiChokePointBypass.length, 1, 'prefill.ts 外直调 insertText 必须红（BUG-712）')
  assert.equal(v17b.issues.rawOpenSessionIdBypass.length, 1, 'openFinal(props.sessionId, ...) 必须红（BUG-726）')
  assert.equal(v17c.issues.rawOpenSessionIdBypass.length, 1, 'props.openEvidence(props.sessionId, ...) 必须红（BUG-726）')
  assert.equal(v17ok.issues.rawOpenSessionIdBypass.length, 0, 'observed 为首参且 props.sessionId 作 expectedSessionId 尾参不得误伤')

  // 18. 禁未审计面顶层值 import 可选 peerDependencies
  const v18a = scanVirtualSource('src/client/RogueSession.ts', 'import { SessionId } from "@deepseek-ai/dsh-session"; export const s = SessionId', { prelude: false })
  const v18b = scanVirtualSource('src/guards/bad.ts', 'import "@deepseek-ai/dsh-tools"; export {}', { prelude: false })
  const v18ok = scanVirtualSource('src/client/GoodTypeImport.ts', 'import type { SessionId } from "@deepseek-ai/dsh-session/types"; export type S = SessionId', { prelude: false })
  assert.equal(v18a.issues.optionalPeerTopLevelImport.length, 1, '未审计面顶层值 import optional peer 必须红')
  assert.equal(v18b.issues.optionalPeerTopLevelImport.length, 1, '副作用 import optional peer 必须红')
  assert.equal(v18ok.issues.optionalPeerTopLevelImport.length, 0, '纯 import type optional peer 不得误伤')

  // 20. follow 深缝层禁绕过
  const v20a = scanVirtualSource('src/client/RogueFollow.ts', 'import { historyEventsAfter } from "./contract/session-follow.ts"; declare function follow(id: string): void; follow("s1"); historyEventsAfter([], { kind: "history", events: [] })', { prelude: false })
  const v20ok = scanVirtualSource('src/client/GoodFollow.ts', 'import { followMonotonicEvents } from "./contract/session-follow.ts"; export const ok = followMonotonicEvents', { prelude: false })
  assert.ok(v20a.issues.rawFollowBypass.length >= 2, 'client 业务代码绕过 followMonotonicEvents 必须红')
  assert.equal(v20ok.issues.rawFollowBypass.length, 0, '调用 followMonotonicEvents 不得误伤')

  // 21. 禁在唯一 owner 之外手写 'agent-preset/selected' 折叠
  const v21a = scanVirtualSource('src/other-reader.ts', 'export const isPreset = (t: string) => t === "agent-preset/selected"', { prelude: false })
  const v21ok = scanVirtualSource('src/lib/events/journal-wire.ts', 'export const isPreset = (t: string) => t === "agent-preset/selected"', { prelude: false })
  assert.equal(v21a.issues.rawSessionPresetFold.length, 1, '唯一 owner 外手写 agent-preset/selected 必须红')
  assert.equal(v21ok.issues.rawSessionPresetFold.length, 0, 'journal-wire.ts 唯一 owner 不得误伤')

  // 22. 禁手写第二份 Markdown 围栏状态机
  const v22a = scanVirtualSource('src/lib/run/rogue-md.ts', 'export const RE = /^\\s{0,3}(`{3,}|~{3,})/; export function f() { let inFence = false; let fenceChar: string | null = null; return { inFence, fenceChar } }', { prelude: false })
  const v22ok = scanVirtualSource('src/lib/shared/markdown-mask.ts', 'export const RE = /^\\s{0,3}(`{3,}|~{3,})/; export function f() { let inFence = false; return inFence }', { prelude: false })
  assert.equal(v22a.issues.handRolledMarkdownFence.length, 3, '手写双围栏正则与可变 inFence/fenceChar 必须全红')
  assert.equal(v22ok.issues.handRolledMarkdownFence.length, 0, 'markdown-mask.ts 唯一正本不得误伤')
})

// 负例留证 2026-12-14：BUG-789——客户端 HTML 结果只可安全下载（<a download>）或 sandbox="" srcDoc 预览。
// XSS / unsafe sink 规则用合成坏切片自证：无 noopener window.open、dangerouslySetInnerHTML/innerHTML、
// document.write、HTML blob 进 window.open/location.href/<iframe src> 必红；合法 <a download> 必须放行。
test('semantic-guardrails 负例：客户端 XSS / unsafe sink AST 规则（BUG-789）', () => {
  const openNoNoopener = scanVirtualSource('src/client/Xss.ts', 'declare const window: { open(url: string): void }; window.open("https://example.com")', { prelude: false })
  const openWithNoopener = scanVirtualSource('src/client/Xss.ts', 'declare const window: { open(url: string, target: string, features: string): void }; window.open("https://example.com", "_blank", "noopener")', { prelude: false })
  const innerHtml = scanVirtualSource('src/client/Xss.ts', 'declare const el: { innerHTML: string }; el.innerHTML = "<img src=x onerror=alert(1)>"', { prelude: false })
  const documentWrite = scanVirtualSource('src/client/Xss.ts', 'declare const document: { write(s: string): void }; document.write("<b>x</b>")', { prelude: false })
  const dangerProp = scanVirtualSource('src/client/Xss.ts', 'export const props = { dangerouslySetInnerHTML: { __html: "<b>x</b>" } }', { prelude: false })
  const htmlBlobOpen = scanVirtualSource('src/client/Xss.tsx', 'const url = URL.createObjectURL(new Blob(["<h1>x</h1>"], { type: "text/html" })); declare const window: { open(url: string, target: string, features: string): void }; window.open(url, "_blank", "noopener")', { prelude: false })
  const htmlBlobLocation = scanVirtualSource('src/client/Xss.ts', 'const url = URL.createObjectURL(new Blob(["<h1>x</h1>"], { type: "text/html" })); declare const location: { href: string }; location.href = url', { prelude: false })
  const htmlBlobIframe = scanVirtualSource('src/client/Xss.tsx', 'const url = URL.createObjectURL(new Blob(["<h1>x</h1>"], { type: "text/html" })); export function C() { return <iframe src={url} /> }', { prelude: true })
  const safeDownload = scanVirtualSource('src/client/Safe.ts', 'const url = URL.createObjectURL(new Blob(["<h1>x</h1>"], { type: "text/html" })); declare const document: { createElement(tag: string): { href: string; download: string; click(): void; remove(): void }; body: { appendChild(n: unknown): void } }; const a = document.createElement("a"); a.href = url; a.download = "x.html"; document.body.appendChild(a); a.click(); a.remove()', { prelude: false })
  const safeIframe = scanVirtualSource('src/client/Safe.tsx', 'declare const html: string; export function C() { return <iframe sandbox="" srcDoc={html} /> }', { prelude: true })
  assert.equal(openNoNoopener.issues.unsafeClientHtmlSink.length, 1, '无 noopener 的 window.open 必须红')
  assert.equal(openWithNoopener.issues.unsafeClientHtmlSink.length, 0, '带 noopener 的 window.open 不得误伤')
  assert.equal(innerHtml.issues.unsafeClientHtmlSink.length, 1, 'innerHTML 赋值必须红')
  assert.equal(documentWrite.issues.unsafeClientHtmlSink.length, 1, 'document.write 必须红')
  assert.equal(dangerProp.issues.unsafeClientHtmlSink.length, 1, 'dangerouslySetInnerHTML 必须红')
  assert.ok(htmlBlobOpen.issues.unsafeClientHtmlSink.length >= 1, 'HTML Blob URL 进 window.open 必须红')
  assert.equal(htmlBlobLocation.issues.unsafeClientHtmlSink.length, 1, 'HTML Blob URL 赋 location.href 必须红')
  assert.equal(htmlBlobIframe.issues.unsafeClientHtmlSink.length, 1, 'HTML Blob URL 进 iframe src 必须红')
  assert.equal(safeDownload.issues.unsafeClientHtmlSink.length, 0, '合法 <a download> 必须放行')
  assert.equal(safeIframe.issues.unsafeClientHtmlSink.length, 0, '合法 sandbox="" + srcDoc 预览必须放行')
})

test('semantic-guardrails 负例：readArtifact/deriveSteps/deriveBusinessBrief 非法组合编译期即红', { timeout: 120_000 }, () => {
  const parsedClient = ts.parseJsonConfigFileContent(
    ts.readConfigFile(join(PACK, 'tsconfig.client.json'), filePath => ts.sys.readFile(filePath)).config,
    ts.sys,
    PACK,
  )
  const opts = { ...parsedClient.options, noEmit: true, incremental: false, composite: false }
  const virtualFile = join(PACK, 'src/client/__negative_control__.ts')
  const cases = [
    {
      name: 'readArtifact(delivered.json) missing decoder',
      code: [
        "import type { RunView } from '@deepseek-ai/dsh-experimental-agent-team'",
        "import { readArtifact } from '../lib/run/bundle.js'",
        "export async function bad(v: RunView) { return readArtifact(v, 'delivered.json') }",
      ].join('\n'),
    },
    {
      name: 'readArtifact(plan.md) accessing removed .json property',
      code: [
        "import type { RunView } from '@deepseek-ai/dsh-experimental-agent-team'",
        "import { readArtifact } from '../lib/run/bundle.js'",
        "export async function bad(v: RunView) { const r = await readArtifact(v, 'plan.md'); return r.json }",
      ].join('\n'),
    },
    {
      name: 'deriveSteps invalid StepSignal literal',
      code: [
        "import { deriveSteps } from '../lib/run/client-run.js'",
        'export function bad() {',
        '  return deriveSteps({',
        "    brief: 'bad', hitl1Pending: false, hasPlan: 'present',",
        '    planNodeTotal: 0, planNodesDone: 0, findingsCount: 0,',
        "    evidenceRead: 'unknown', evidenceCount: 0, reviewState: 'absent', deliveredState: 'absent',",
        '  })',
        '}',
      ].join('\n'),
    },
    {
      name: 'deriveBusinessBrief bound variant missing question',
      code: [
        "import { deriveBusinessBrief } from '../lib/run/brief-fold.js'",
        'export function bad() {',
        "  return deriveBusinessBrief({ kind: 'bound', brief: null, hitl: { kind: 'idle' } })",
        '}',
      ].join('\n'),
    },
    {
      name: 'MaskedMarkdownLines rejects raw unmasked string[]',
      code: [
        "import type { MaskedMarkdownLines } from '../lib/shared/markdown-mask.js'",
        'declare function consume(lines: MaskedMarkdownLines): number',
        'export function bad(raw: string[]) { return consume(raw) }',
      ].join('\n'),
    },
  ]

  const baseHost = ts.createCompilerHost(opts)
  const sfCache = new Map<string, ts.SourceFile | undefined>()
  let prevProgram: ts.Program | undefined
  for (const c of cases) {
    const host: ts.CompilerHost = {
      ...baseHost,
      fileExists: (f: string) => f === virtualFile || baseHost.fileExists(f),
      readFile: (f: string) => (f === virtualFile ? c.code : baseHost.readFile(f)),
      getSourceFile: (
        f: string,
        lv: Parameters<typeof baseHost.getSourceFile>[1],
        onErr?: Parameters<typeof baseHost.getSourceFile>[2],
        create?: Parameters<typeof baseHost.getSourceFile>[3],
      ) => {
        if (f === virtualFile) return ts.createSourceFile(f, c.code, lv)
        if (!sfCache.has(f)) sfCache.set(f, baseHost.getSourceFile(f, lv, onErr, create))
        return sfCache.get(f)
      },
    }
    const program = ts.createProgram([...parsedClient.fileNames, virtualFile], opts, host, prevProgram)
    prevProgram = program
    const sf = program.getSourceFile(virtualFile)
    const diags = ts.getPreEmitDiagnostics(program, sf)
    assert.ok(diags.length >= 1, `${c.name}: TypeScript 编译器必须拒绝非法状态组合（实测 0 条诊断）`)
  }
})

// 负例留证 2026-12-30：Rule 7b (unknownToNamedCast) 虚拟程序负控——拦截 unknown 直转具名类型，
// 放行 as const / as unknown / any（归 Rule 7）/ 运行时收窄分支与 dsh-seam.ts，且 mcp/src 零豁免。
test('semantic-guardrails 负例：Rule 7b (unknownToNamedCast) virtual-program negative controls', () => {
  const fooDecl = 'interface Foo { readonly id: string }\nfunction isFoo(v: unknown): v is Foo { return typeof v === "object" && v !== null && "id" in v }\n'
  const badAs = scanVirtualSource('src/host/rogue.ts', `${fooDecl}export const f = (x: unknown): Foo => x as Foo`, { prelude: false })
  const badAngle = scanVirtualSource('src/host/rogue.ts', `${fooDecl}export const f = (x: unknown): Foo => <Foo>x`, { prelude: false })
  const badUnion = scanVirtualSource('src/guards/rogue.ts', `${fooDecl}export const f = (x: unknown) => x as Foo | undefined`, { prelude: false })
  const badRecord = scanVirtualSource('src/defaults/rogue.ts', 'export const f = (x: unknown) => x as Record<string, unknown>', { prelude: false })
  const badReadonlyArr = scanVirtualSource('src/host/rogue.ts', `${fooDecl}export const f = (x: unknown) => x as readonly Foo[]`, { prelude: false })
  const badTuple = scanVirtualSource('src/host/rogue.ts', `${fooDecl}export const f = (x: unknown) => x as [Foo, string]`, { prelude: false })
  const okUnknown = scanVirtualSource('src/host/good.ts', 'export const g = (x: unknown): unknown => x', { prelude: false })
  const okAsUnknown = scanVirtualSource('src/host/good.ts', 'export const g = (x: string): unknown => x as unknown', { prelude: false })
  const okAsConst = scanVirtualSource('src/host/good.ts', 'export const tags = ["a", "b"] as const', { prelude: false })
  const okNarrowed = scanVirtualSource('src/host/good.ts', `${fooDecl}export const g = (x: unknown): Foo | null => (isFoo(x) ? x : null)`, { prelude: false })
  const okTypeofNarrowed = scanVirtualSource(
    'src/host/good.ts',
    `${fooDecl}export const g = (x: unknown): Foo | null => (isFoo(x) ? (x as Foo) : null)`,
    { prelude: false },
  )
  const okAnyDistinguished = scanVirtualSource('src/host/good.ts', `${fooDecl}export const g = (x: any): Foo => x as Foo`, { prelude: false })
  const okSeamHost = scanVirtualSource('src/host/dsh-seam.ts', `${fooDecl}export const f = (x: unknown): Foo => x as Foo`, { prelude: false })
  const okSeamClient = scanVirtualSource('src/client/contract/dsh-seam.ts', `${fooDecl}export const f = (x: unknown): Foo => x as Foo`, { prelude: false })

  assert.equal(badAs.issues.unknownToNamedCast.length, 1, 'unknown as Foo 必须触发 Rule 7b 红灯')
  assert.equal(badAngle.issues.unknownToNamedCast.length, 1, '<Foo>unknown 尖括号断言必须触发 Rule 7b 红灯')
  assert.equal(badUnion.issues.unknownToNamedCast.length, 1, 'unknown as Foo | undefined 必须触发 Rule 7b 红灯')
  assert.equal(badRecord.issues.unknownToNamedCast.length, 1, 'unknown as Record<string, unknown> 必须触发 Rule 7b 红灯')
  assert.equal(badReadonlyArr.issues.unknownToNamedCast.length, 1, 'unknown as readonly Foo[] 必须触发 Rule 7b 红灯')
  assert.equal(badTuple.issues.unknownToNamedCast.length, 1, 'unknown as [Foo, string] 必须触发 Rule 7b 红灯')
  assert.equal(okUnknown.issues.unknownToNamedCast.length, 0, '原样返回 unknown 必须放行')
  assert.equal(okAsUnknown.issues.unknownToNamedCast.length, 0, 'as unknown 必须放行')
  assert.equal(okAsConst.issues.unknownToNamedCast.length, 0, 'as const 必须放行')
  assert.equal(okNarrowed.issues.unknownToNamedCast.length, 0, 'isFoo 类型守卫收窄后必须放行')
  assert.equal(okTypeofNarrowed.issues.unknownToNamedCast.length, 0, 'typeof 收窄后不再是 unknown 不得被 Rule 7b 误伤')
  assert.equal(okAnyDistinguished.issues.unknownToNamedCast.length, 0, 'any 归 Rule 7 处理，Rule 7b 必须区分 unknown 与 any')
  assert.equal(okSeamHost.issues.unknownToNamedCast.length, 0, 'src/host/dsh-seam.ts 豁免必须放行')
  assert.equal(okSeamClient.issues.unknownToNamedCast.length, 0, 'src/client/contract/dsh-seam.ts 豁免必须放行')

  // mcp/src 零豁免：直接复用 unknownToNamedCastIssue 验证虚拟 mcp/src/foo.ts 必红
  const mcpFile = 'virtual/mcp/src/foo.ts'
  const mcpOpts: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    strict: true,
    noEmit: true,
  }
  const mcpCode = `${fooDecl}export const bad = (x: unknown): Foo => x as Foo`
  const baseHost = ts.createCompilerHost(mcpOpts)
  const mcpHost: ts.CompilerHost = {
    ...baseHost,
    fileExists: (f: string) => f === mcpFile || baseHost.fileExists(f),
    readFile: (f: string) => (f === mcpFile ? mcpCode : baseHost.readFile(f)),
    getSourceFile: (f, lv, onErr, create) => (
      f === mcpFile ? ts.createSourceFile(f, mcpCode, lv) : baseHost.getSourceFile(f, lv, onErr, create)
    ),
  }
  const mcpProgram = ts.createProgram([mcpFile], mcpOpts, mcpHost)
  const mcpChecker = mcpProgram.getTypeChecker()
  const mcpSf = mcpProgram.getSourceFile(mcpFile)
  assert.ok(mcpSf !== undefined)
  const mcpHits: string[] = []
  const visitMcp = (node: ts.Node): void => {
    const issue = unknownToNamedCastIssue(mcpChecker, mcpSf, 'mcp/src/foo.ts', node)
    if (issue !== null) mcpHits.push(issue)
    ts.forEachChild(node, visitMcp)
  }
  visitMcp(mcpSf)
  assert.equal(mcpHits.length, 1, 'mcp/src/foo.ts 的 unknown as Foo 必须触发 Rule 7b 红灯（零豁免）')
})
