// type-escape-ledger.ts — M1 类型逃逸的逐 occurrence 豁免账本与只降不升棘轮（v4：含 tests）。
//
// 旧实现只有 file -> count 的数值上限：短视 Agent 加一个 `as any` 再把同一文件的 cap +1
// 就能通过。这里把非 seam 的存量改成逐条 fingerprint 账本，每条都必须有 reason /
// owner / expiresAt / approvedBy；seam 层仍只留受审文件的数量封顶。
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { isRecord } from '../shared/unknown-readers.ts'

function syntaxFingerprint(node: ts.Node, source: ts.SourceFile): string {
  const tokens: string[] = []
  const visit = (child: ts.Node): void => {
    if (ts.isJSDoc(child)) return
    if (ts.isToken(child)) tokens.push(child.getText(source))
    else child.getChildren(source).forEach(visit)
  }
  visit(node)
  return createHash('sha256').update(JSON.stringify(tokens)).digest('hex')
}

export const TYPE_ESCAPE_LEDGER_PATH = 'checks/type-escape-baseline.json'
const PACK_SRC = 'packages/deep-research-pack/src'
const MCP_SRC = 'mcp/src'
const MCP_TESTS = 'mcp/tests'
const TESTS_SRC = 'tests'
const CHECKS_SRC = 'checks'
const PROBES_SRC = 'probes'
const TOOLS_SRC = 'tools'

export interface TypeEscapeOccurrence {
  readonly file: string
  readonly line: number
  readonly fingerprint: string
}

export interface TypeEscapeWaiver {
  readonly file: string
  readonly fingerprint: string
  readonly reason: string
  readonly owner: string
  readonly expiresAt: string
  readonly approvedBy: string
}

export interface TypeEscapeLedger {
  readonly version: number
  readonly seamCaps: Readonly<Record<string, number>>
  readonly waivers: readonly TypeEscapeWaiver[]
}

function hasEscapeType(type: ts.TypeNode, typeParams: ReadonlySet<string>): boolean {
  if (ts.isParenthesizedTypeNode(type)) return hasEscapeType(type.type, typeParams)
  if (ts.isArrayTypeNode(type)) return hasEscapeType(type.elementType, typeParams)
  if (ts.isTupleTypeNode(type)) {
    return type.elements.some(el => (
      ts.isNamedTupleMember(el)
        ? hasEscapeType(el.type, typeParams)
        : ts.isOptionalTypeNode(el) || ts.isRestTypeNode(el)
          ? hasEscapeType(el.type, typeParams)
          : hasEscapeType(el, typeParams)
    ))
  }
  if (ts.isTypeOperatorNode(type)) return hasEscapeType(type.type, typeParams)
  if (ts.isIndexedAccessTypeNode(type)) return hasEscapeType(type.objectType, typeParams)
  if (
    type.kind === ts.SyntaxKind.AnyKeyword
    || type.kind === ts.SyntaxKind.NeverKeyword
    || ts.isTypeLiteralNode(type)
  ) return true
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && typeParams.has(type.typeName.text)) return true
  if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
    return type.types.some(member => hasEscapeType(member, typeParams))
  }
  return false
}

function isUnknownType(type: ts.TypeNode): boolean {
  if (ts.isParenthesizedTypeNode(type)) return isUnknownType(type.type)
  return type.kind === ts.SyntaxKind.UnknownKeyword
}

function isTypeEscapeNode(node: ts.AsExpression | ts.TypeAssertion, typeParams: ReadonlySet<string>): boolean {
  if (hasEscapeType(node.type, typeParams)) return true
  let inner = node.expression
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression
  return (ts.isAsExpression(inner) || ts.isTypeAssertionExpression(inner)) && isUnknownType(inner.type)
}

function hasStaticModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false
  return ts.getModifiers(node)?.some(mod => mod.kind === ts.SyntaxKind.StaticKeyword) ?? false
}

function shadowedTypeNamesOfBlock(container: ts.Node): ReadonlySet<string> {
  const shadowed = new Set<string>()
  const statements = ts.isSourceFile(container) || ts.isBlock(container) || ts.isModuleBlock(container)
    ? container.statements
    : undefined
  if (statements === undefined) return shadowed
  for (const stmt of statements) {
    if ((ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt) || ts.isClassDeclaration(stmt)) && stmt.name !== undefined) {
      shadowed.add(stmt.name.text)
    }
  }
  return shadowed
}

function scopeWithTypeParams(
  node: ts.Node,
  current: ReadonlySet<string>,
  classInstanceParams: ReadonlySet<string>,
): { readonly typeParams: ReadonlySet<string>; readonly classInstanceParams: ReadonlySet<string> } {
  let base = current
  if (hasStaticModifier(node) && classInstanceParams.size > 0) {
    base = new Set([...current].filter(name => !classInstanceParams.has(name)))
  }
  const shadowed = shadowedTypeNamesOfBlock(node)
  if (shadowed.size > 0) {
    base = new Set([...base].filter(name => !shadowed.has(name)))
  }
  const decl = (
    ts.isFunctionDeclaration(node)
    || ts.isFunctionExpression(node)
    || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node)
    || ts.isClassDeclaration(node)
    || ts.isClassExpression(node)
    || ts.isInterfaceDeclaration(node)
    || ts.isTypeAliasDeclaration(node)
    || ts.isCallSignatureDeclaration(node)
    || ts.isConstructSignatureDeclaration(node)
  ) ? node : undefined
  let nextClassParams = classInstanceParams
  if (decl?.typeParameters !== undefined && decl.typeParameters.length > 0) {
    const next = new Set(base)
    const own = new Set<string>()
    for (const param of decl.typeParameters) {
      next.add(param.name.text)
      own.add(param.name.text)
    }
    base = next
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      nextClassParams = own
    }
  } else if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
    nextClassParams = new Set()
  }
  return { typeParams: base, classInstanceParams: nextClassParams }
}

/**
 * 提取单个源码文件内的类型逃逸 occurrence（展开括号/联合/交叉/数组/元组/修饰符/索引类型，覆盖尖括号断言、`as (unknown) as T` 与作用域内泛型 `as T`）。
 * @param file - pack 相对路径（`src/...`）或仓根相对路径（`tests/...`、`mcp/...`、`checks/...`、`probes/...`、`tools/...`）。
 * @param text - 源码全文。
 */
export function findTypeEscapeOccurrences(file: string, text: string): TypeEscapeOccurrence[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const occurrences: TypeEscapeOccurrence[] = []
  const visit = (node: ts.Node, typeParams: ReadonlySet<string>, classInstanceParams: ReadonlySet<string>): void => {
    const scope = scopeWithTypeParams(node, typeParams, classInstanceParams)
    if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && isTypeEscapeNode(node, scope.typeParams)) {
      occurrences.push({
        file,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        fingerprint: syntaxFingerprint(node, source),
      })
    }
    ts.forEachChild(node, child => { visit(child, scope.typeParams, scope.classInstanceParams) })
  }
  visit(source, new Set(), new Set())
  return occurrences
}

function collectTsFiles(rootDir: string, label: string, skipFixtures = false): string[] {
  const files: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git' || (skipFixtures && entry.name === 'fixtures')) continue
      const abs = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        if (/\.tsx?$/u.test(entry.name)) throw new Error(`type-escape-ledger: 源码禁止符号链接：${abs}`)
        continue
      }
      if (entry.isDirectory()) walk(abs)
      else if (entry.isFile() && /\.tsx?$/u.test(entry.name) && !entry.name.endsWith('.d.ts')) files.push(abs)
    }
  }
  if (!lstatSync(rootDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`type-escape-ledger: 缺少 ${label}（防空语料假绿）`)
  }
  walk(rootDir)
  if (files.length === 0) throw new Error(`type-escape-ledger: ${label} 下没有源码（防空语料假绿）`)
  return files
}

const TYPE_ESCAPE_ZERO_WAIVER_ROOTS = [MCP_SRC, MCP_TESTS, CHECKS_SRC, PROBES_SRC, TOOLS_SRC] as const

/** 判断相对仓库路径是否落在类型逃逸账本扫描范围内（与 `collectTsFiles` 唯一同源）。 */
export function isTypeEscapeScannedPath(relPath: string): boolean {
  const norm = relPath.trim().replaceAll('\\', '/').replace(/^\.\//, '')
  if (!/\.tsx?$/u.test(norm) || norm.endsWith('.d.ts')) return false
  const parts = norm.split('/')
  if (parts.includes('node_modules') || parts.includes('.git')) return false
  if (norm.startsWith(`${TESTS_SRC}/`)) return !parts.includes('fixtures')
  return norm.startsWith(`${PACK_SRC}/`) || TYPE_ESCAPE_ZERO_WAIVER_ROOTS.some(prefix => norm.startsWith(`${prefix}/`))
}

/** 扫描 `packages/deep-research-pack/src`、`tests` 及永久零豁免区（`mcp/src`、`mcp/tests`、`checks`、`probes`、`tools`）。 */
export function scanTypeEscapeOccurrences(root: string): TypeEscapeOccurrence[] {
  const packFiles = collectTsFiles(join(root, PACK_SRC), PACK_SRC)
  const testFiles = collectTsFiles(join(root, TESTS_SRC), TESTS_SRC, true)
  const packBase = join(root, 'packages/deep-research-pack')
  const occurrences = [
    ...packFiles.map(abs => findTypeEscapeOccurrences(relative(packBase, abs).split(sep).join('/'), readFileSync(abs, 'utf8'))),
    ...TYPE_ESCAPE_ZERO_WAIVER_ROOTS.flatMap(sub => collectTsFiles(join(root, sub), sub)
      .map(abs => findTypeEscapeOccurrences(relative(root, abs).split(sep).join('/'), readFileSync(abs, 'utf8')))),
    ...testFiles.map(abs => findTypeEscapeOccurrences(relative(root, abs).split(sep).join('/'), readFileSync(abs, 'utf8'))),
  ].flat()
  return occurrences.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.fingerprint.localeCompare(b.fingerprint))
}

function nonEmptyString(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} 缺 ${key}`)
  return value
}

/** 解析并校验逐 occurrence 账本；过期、缺元数据、非法 fingerprint 都 fail-loud。 */
export function parseTypeEscapeLedger(raw: unknown): TypeEscapeLedger {
  if (!isRecord(raw)) throw new Error(`${TYPE_ESCAPE_LEDGER_PATH} 必须为对象`)
  if (raw.version !== 4) throw new Error(`${TYPE_ESCAPE_LEDGER_PATH}.version 必须为 4`)
  if (!isRecord(raw.seamCaps)) throw new Error(`${TYPE_ESCAPE_LEDGER_PATH}.seamCaps 必须为对象`)
  const seamCaps: Record<string, number> = {}
  for (const [file, cap] of Object.entries(raw.seamCaps)) {
    if (typeof cap !== 'number' || !Number.isSafeInteger(cap) || cap <= 0) {
      throw new Error(`${TYPE_ESCAPE_LEDGER_PATH}.seamCaps.${file} 必须是正整数`)
    }
    seamCaps[file] = cap
  }
  if (!Array.isArray(raw.waivers)) throw new Error(`${TYPE_ESCAPE_LEDGER_PATH}.waivers 必须为数组`)
  const waivers = raw.waivers.map((value, index): TypeEscapeWaiver => {
    if (!isRecord(value)) throw new Error(`${TYPE_ESCAPE_LEDGER_PATH}.waivers[${index}] 必须为对象`)
    const label = `${TYPE_ESCAPE_LEDGER_PATH}.waivers[${index}]`
    const file = nonEmptyString(value, 'file', label)
    if (!/^(?:src\/|tests\/).+\.tsx?$/u.test(file)) throw new Error(`${label}.file 不在 pack src 或 tests：${file}`)
    if (Object.hasOwn(seamCaps, file)) throw new Error(`${label} 指向 seam 文件，应使用 seamCaps：${file}`)
    const fingerprint = nonEmptyString(value, 'fingerprint', label)
    if (!/^[a-f0-9]{64}$/u.test(fingerprint)) throw new Error(`${label}.fingerprint 非法`)
    const expiresAt = nonEmptyString(value, 'expiresAt', label)
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(expiresAt) || Date.parse(expiresAt) <= Date.now()) {
      throw new Error(`${label}.expiresAt 已过期或格式非法：${expiresAt}`)
    }
    return {
      file,
      fingerprint,
      reason: nonEmptyString(value, 'reason', label),
      owner: nonEmptyString(value, 'owner', label),
      expiresAt,
      approvedBy: nonEmptyString(value, 'approvedBy', label),
    }
  })
  return { version: 4, seamCaps, waivers }
}

/** 读取并校验逐 occurrence 账本；过期、缺元数据、非法 fingerprint 都 fail-loud。 */
export function readTypeEscapeLedger(root: string): TypeEscapeLedger {
  return parseTypeEscapeLedger(JSON.parse(readFileSync(join(root, TYPE_ESCAPE_LEDGER_PATH), 'utf8')))
}

/**
 * 当前源码必须逐条命中账本；已清理的账本条目也必须销账（防止 stale 豁免永久滞留）。
 * @returns 非 seam occurrence 与 seam cap 对账问题。
 */
export function verifyTypeEscapeLedger(root: string, ledger: TypeEscapeLedger = readTypeEscapeLedger(root)): string[] {
  const occurrences = scanTypeEscapeOccurrences(root)
  const issues: string[] = []
  const seamCounts = new Map<string, number>()
  const remaining = new Map<string, number>()
  for (const waiver of ledger.waivers) {
    const key = `${waiver.file}\0${waiver.fingerprint}`
    remaining.set(key, (remaining.get(key) ?? 0) + 1)
  }
  for (const occurrence of occurrences) {
    if (Object.hasOwn(ledger.seamCaps, occurrence.file)) {
      seamCounts.set(occurrence.file, (seamCounts.get(occurrence.file) ?? 0) + 1)
      continue
    }
    const key = `${occurrence.file}\0${occurrence.fingerprint}`
    const count = remaining.get(key) ?? 0
    if (count > 0) remaining.set(key, count - 1)
    else issues.push(`${occurrence.file}:${occurrence.line} 新增类型逃逸未在 ${TYPE_ESCAPE_LEDGER_PATH} 登记（${occurrence.fingerprint}）`)
  }
  for (const [file, cap] of Object.entries(ledger.seamCaps)) {
    const count = seamCounts.get(file) ?? 0
    if (count > cap) issues.push(`${file} 类型逃逸 ${count} > seamCaps ${cap}——迁回真实 vendor/dsh 类型或唯一 dsh-seam.ts`)
    else if (count < cap) issues.push(`${file} 类型逃逸 ${count} < seamCaps ${cap}——同 diff 将 seamCaps.${file} 下调至 ${count}（只降不升）`)
  }
  for (const [key, count] of remaining) {
    if (count > 0) {
      const [file, fingerprint] = key.split('\0')
      issues.push(`${file} 的豁免已无对应 occurrence（${fingerprint}）——同 diff 从账本销账`)
    }
  }
  return issues
}

/**
 * 类型逃逸棘轮的纯裁决核心（供 `tools/hooks/type-escape-ratchet.ts` 与 `tests/` 直接复用，零子进程）。
 * 缺失基线默认 fail-closed；仅显式 `allowMissingBase: true`（首次建仓迁移）放行。
 */
export function evaluateTypeEscapeRatchet(input: {
  readonly baseRev: string
  readonly allowMissingBase: boolean
  readonly current: { readonly ledger: TypeEscapeLedger } | null
  readonly base: { readonly ledger: TypeEscapeLedger; readonly legacy: boolean } | null
}): { readonly ok: boolean; readonly exitCode: 0 | 1; readonly message: string } {
  if (input.current === null) {
    return { ok: false, exitCode: 1, message: `type-escape-ratchet: 当前索引缺少 ${TYPE_ESCAPE_LEDGER_PATH}——先 git add 该账本` }
  }
  if (input.base === null) {
    if (input.allowMissingBase) {
      return {
        ok: true,
        exitCode: 0,
        message: `type-escape-ratchet: --allow-missing-base 已启用，跳过缺失基线 ${input.baseRev}（当前 ${input.current.ledger.waivers.length} waivers）`,
      }
    }
    return {
      ok: false,
      exitCode: 1,
      message:
        `type-escape-ratchet: 无法读取基线 ${input.baseRev}:${TYPE_ESCAPE_LEDGER_PATH}（fail-closed）；`
        + '若是浅克隆请使用 fetch-depth: 0 或先 git fetch 对应 base SHA，或传正确的 --base <rev>（仅首次建仓显式迁移才允许 --allow-missing-base）',
    }
  }
  if (input.base.legacy) {
    return {
      ok: true,
      exitCode: 0,
      message: `type-escape-ratchet: ${input.baseRev} 是 legacy v2/v3，跳过首次迁移比较（当前 ${input.current.ledger.waivers.length} waivers）`,
    }
  }
  const issues = compareTypeEscapeLedgers(input.base.ledger, input.current.ledger)
  if (issues.length > 0) {
    return {
      ok: false,
      exitCode: 1,
      message: `type-escape-ratchet: 类型逃逸豁免只降不升，当前提交被拒：\n${issues.map(issue => `  ${issue}`).join('\n')}`,
    }
  }
  return {
    ok: true,
    exitCode: 0,
    message: `type-escape-ratchet: OK (${input.current.ledger.waivers.length} waivers; base ${input.baseRev})`,
  }
}

/**
 * 只降不升：current 不得出现 base 没有的 occurrence，不得提高 seam cap，也不得延长到期日。
 */
export function compareTypeEscapeLedgers(base: TypeEscapeLedger, current: TypeEscapeLedger): string[] {
  const issues: string[] = []
  const baseCounts = new Map<string, number>()
  const baseExpiry = new Map<string, { readonly at: number; readonly text: string }>()
  for (const waiver of base.waivers) {
    const key = `${waiver.file}\0${waiver.fingerprint}`
    baseCounts.set(key, (baseCounts.get(key) ?? 0) + 1)
    const at = Date.parse(waiver.expiresAt)
    const existing = baseExpiry.get(key)
    if (existing === undefined || at > existing.at) baseExpiry.set(key, { at, text: waiver.expiresAt })
  }
  const currentCounts = new Map<string, number>()
  for (const waiver of current.waivers) {
    const key = `${waiver.file}\0${waiver.fingerprint}`
    currentCounts.set(key, (currentCounts.get(key) ?? 0) + 1)
    const allowedExpiry = baseExpiry.get(key)
    if (allowedExpiry === undefined) {
      issues.push(`新增类型逃逸豁免：${waiver.file}（${waiver.fingerprint}）——只降不升，禁止新增`)
    } else if (Date.parse(waiver.expiresAt) > allowedExpiry.at) {
      issues.push(`类型逃逸豁免到期日被延长：${waiver.file} ${waiver.expiresAt} > ${allowedExpiry.text}`)
    }
  }
  for (const [key, count] of currentCounts) {
    const allowed = baseCounts.get(key) ?? 0
    if (count > allowed) {
      const [file, fingerprint] = key.split('\0')
      issues.push(`类型逃逸豁免数量增加：${file}（${fingerprint}） ${allowed} → ${count}`)
    }
  }
  for (const [file, cap] of Object.entries(current.seamCaps)) {
    const allowed = base.seamCaps[file] ?? 0
    if (cap > allowed) issues.push(`seamCaps 只能下降：${file} ${allowed} → ${cap}`)
  }
  return issues
}
