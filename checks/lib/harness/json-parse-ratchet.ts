import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

export const JSON_RATCHET_ROOTS = [
  'packages/deep-research-pack/src', 'mcp/src', 'checks/lib/gates', 'checks/run-gates',
] as const
export const JSON_RATCHET_OWNER = 'packages/deep-research-pack/src/lib/shared/json-strict.ts'

const BASELINE: Readonly<Record<string, number>> = {
  'packages/deep-research-pack/src/client/contract/startup.ts': 1,
  'packages/deep-research-pack/src/client/start-and-chrome/inbox-model.ts': 1,
  'packages/deep-research-pack/src/client/start-and-chrome/research-triggers.tsx': 1,
  'packages/deep-research-pack/src/doctor/profile-read.ts': 1,
  'packages/deep-research-pack/src/lib/events/journal-wire.ts': 1,
  'packages/deep-research-pack/src/lib/events/tool-card.ts': 1,
  'packages/deep-research-pack/src/lib/review/review-readiness.ts': 1,
  'packages/deep-research-pack/src/session-log-fallback.ts': 1,
  'mcp/src/bootstrap.ts': 2,
  'mcp/src/doctor.ts': 2,
  'mcp/src/schemas.ts': 1,
  'checks/lib/gates/evidence-audit-core.ts': 3,
  'checks/lib/gates/silent-zone-core.ts': 1,
  'checks/lib/gates/verdict-audit-core.ts': 1,
  'checks/run-gates/acceptance-check.ts': 1,
  'checks/run-gates/protocol-audit.ts': 1,
}

export function isJsonRatchetSource(path: string): boolean {
  return /\.tsx?$/.test(path) && JSON_RATCHET_ROOTS.some(root => path.startsWith(`${root}/`))
}

/** BUG-1218：语法级计数——容忍空白/注释/可选链/方括号/Unicode 转义，不被字面正则漏检。 */
function jsonParseCallCount(path: string, text: string): number {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const unwrap = (expr: ts.Expression): ts.Expression => ts.isParenthesizedExpression(expr) ? unwrap(expr.expression) : expr
  const isJsonObject = (expr: ts.Expression): boolean => {
    const inner = unwrap(expr)
    if (ts.isIdentifier(inner)) return inner.text === 'JSON'
    if (ts.isPropertyAccessExpression(inner)) return inner.name.text === 'JSON'
    return false
  }
  let count = 0
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression)
      const isJsonParseCall = (
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 'parse' && isJsonObject(callee.expression))
        || (
          ts.isElementAccessExpression(callee)
          && isJsonObject(callee.expression)
          && ts.isStringLiteral(callee.argumentExpression)
          && callee.argumentExpression.text === 'parse'
        )
      )
      if (isJsonParseCall) count += 1
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return count
}

/** 与工作树扫描共享基线；调用方负责提供可信的索引文件内容。 */
export function jsonRatchetViolations(entries: ReadonlyArray<{ path: string; text: string }>, baseline: Readonly<Record<string, number>> = BASELINE): string[] {
  const violations: string[] = []
  for (const { path, text } of entries) {
    if (!isJsonRatchetSource(path) || path === JSON_RATCHET_OWNER) continue
    const count = jsonParseCallCount(path, text)
    const allowed = baseline[path] ?? 0
    if (count > allowed) violations.push(`${path}: ${count} > baseline ${allowed}`)
  }
  return violations
}

export function scanJsonParseRatchet(root: string, baseline: Readonly<Record<string, number>> = BASELINE): string[] {
  const entries: Array<{ path: string; text: string }> = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, ent.name)
      if (ent.isDirectory()) { walk(abs); continue }
      if (!/\.(ts|tsx)$/.test(ent.name)) continue
      const rel = relative(root, abs).replaceAll('\\', '/')
      entries.push({ path: rel, text: readFileSync(abs, 'utf8') })
    }
  }
  for (const dir of JSON_RATCHET_ROOTS) walk(join(root, dir))
  for (const dir of JSON_RATCHET_ROOTS) {
    if (!entries.some(entry => entry.path.startsWith(`${dir}/`) && isJsonRatchetSource(entry.path) && entry.path !== JSON_RATCHET_OWNER)) {
      throw new Error(`JSON 棘轮工作树目录无可纳入源码：${dir}；请检查扫描范围与源码是否完整`)
    }
  }
  return jsonRatchetViolations(entries, baseline)
}
