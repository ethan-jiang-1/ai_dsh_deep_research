// type-escape-ledger.ts — M1 类型逃逸的逐 occurrence 豁免账本与只降不升棘轮（v4：含 tests）。
//
// 旧实现只有 file -> count 的数值上限：短视 Agent 加一个 `as any` 再把同一文件的 cap +1
// 就能通过。这里把非 seam 的存量改成逐条 fingerprint 账本，每条都必须有 reason /
// owner / expiresAt / approvedBy；seam 层仍只留受审文件的数量封顶。
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { isRecord } from '../shared/unknown-readers.ts'
import { syntaxFingerprint } from './no-unknown-casts.ts'

export const TYPE_ESCAPE_LEDGER_PATH = 'checks/type-escape-baseline.json'
const PACK_SRC = 'packages/deep-research-pack/src'
const MCP_SRC = 'mcp/src'
const TESTS_SRC = 'tests'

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

function isTypeEscapeAs(node: ts.AsExpression): boolean {
  const isAny = node.type.kind === ts.SyntaxKind.AnyKeyword
  const isNever = node.type.kind === ts.SyntaxKind.NeverKeyword
  const isTypeLit = ts.isTypeLiteralNode(node.type)
  let inner = node.expression
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression
  const isDoubleUnknown = ts.isAsExpression(inner) && inner.type.kind === ts.SyntaxKind.UnknownKeyword
  return isAny || isNever || isTypeLit || isDoubleUnknown
}

/**
 * 提取单个源码文件内的类型逃逸 occurrence（与 semantic-guardrails 的历史计数规则同域）。
 * @param file - pack 相对路径，例如 `src/client/apply.ts`。
 * @param text - 源码全文。
 */
export function findTypeEscapeOccurrences(file: string, text: string): TypeEscapeOccurrence[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const occurrences: TypeEscapeOccurrence[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isAsExpression(node) && isTypeEscapeAs(node)) {
      occurrences.push({
        file,
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        fingerprint: syntaxFingerprint(node, source),
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return occurrences
}

function collectTsFiles(rootDir: string, label: string): string[] {
  const files: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const abs = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        if (/\.tsx?$/u.test(entry.name)) throw new Error(`type-escape-ledger: 源码禁止符号链接：${abs}`)
        continue
      }
      if (entry.isDirectory()) walk(abs)
      else if (entry.isFile() && /\.tsx?$/u.test(entry.name)) files.push(abs)
    }
  }
  if (!lstatSync(rootDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`type-escape-ledger: 缺少 ${label}（防空语料假绿）`)
  }
  walk(rootDir)
  if (files.length === 0) throw new Error(`type-escape-ledger: ${label} 下没有源码（防空语料假绿）`)
  return files
}

/** 扫描 `packages/deep-research-pack/src`、`mcp/src`（永久零豁免）与 `tests` 的当前工作树。 */
export function scanTypeEscapeOccurrences(root: string): TypeEscapeOccurrence[] {
  const packFiles = collectTsFiles(join(root, PACK_SRC), PACK_SRC)
  const mcpFiles = collectTsFiles(join(root, MCP_SRC), MCP_SRC)
  const testFiles = collectTsFiles(join(root, TESTS_SRC), TESTS_SRC)
  const packBase = join(root, 'packages/deep-research-pack')
  const occurrences = [
    ...packFiles.map(abs => findTypeEscapeOccurrences(relative(packBase, abs).split(sep).join('/'), readFileSync(abs, 'utf8'))),
    ...mcpFiles.map(abs => findTypeEscapeOccurrences(relative(root, abs).split(sep).join('/'), readFileSync(abs, 'utf8'))),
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
