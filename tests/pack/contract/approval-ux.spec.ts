// approval-ux.spec.ts — 审批 UX 产品面守卫（keyless，纯 fs 扫描）。
// 合同 = docs/contracts/approval-ux.md。正常启动与运行不依赖 DSH 审批弹窗：
//   ① 模型可见面（presets/ workers/ content/）不得出现权限升级或全权指令；
//   ② 产品可执行源码（src/、scripts/）不得直接请求 approval 服务（正常路径不产生审批请求）。
// 负例留证 2026-12-17：向 content/ 临时写入含 sandbox_permissions 的文件 → ① 红；
//   向 src/ 写入含 ctx.approval.request( 的文件、向 scripts/ 写入含 ctx["approval"] 的文件 → ② 红；删除后双绿。
// 不证明：vendor 宿主或用户显式例外下的审批行为（其默认面由权限表与升级守卫测试覆盖）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { PACK } from '../preset-helpers.ts'

function filesUnder(dir: string): string[] {
  const out: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  walk(dir)
  return out.sort()
}

function isCtxExpr(node: ts.Expression): boolean {
  if (ts.isIdentifier(node) && node.text === 'ctx') return true
  return ts.isPropertyAccessExpression(node)
    && node.expression.kind === ts.SyntaxKind.ThisKeyword
    && node.name.text === 'ctx'
}

function scriptKindOf(file: string): ts.ScriptKind {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX
  if (file.endsWith('.ts')) return ts.ScriptKind.TS
  return ts.ScriptKind.JS
}

function findApprovalServiceAccesses(file: string, source: string): number[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKindOf(file))
  const lines: number[] = []
  const record = (node: ts.Node): void => {
    lines.push(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1)
  }
  const visit = (node: ts.Node): void => {
    // ctx.approval / this.ctx.approval
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'approval' && isCtxExpr(node.expression)) {
      record(node)
    }
    // ctx['approval'] / this.ctx['approval']
    if (ts.isElementAccessExpression(node)
      && ts.isStringLiteralLike(node.argumentExpression)
      && node.argumentExpression.text === 'approval'
      && isCtxExpr(node.expression)) {
      record(node)
    }
    // ctx.get('approval') / this.ctx.get('approval')
    if (ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'get'
      && isCtxExpr(node.expression.expression)
      && node.arguments.length >= 1) {
      const arg0 = node.arguments[0]
      if (arg0 !== undefined && ts.isStringLiteralLike(arg0) && arg0.text === 'approval') record(node)
    }
    // approval.request(...) / approval['request'](...) / ctx.approval.request(...)
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const isApprovalTarget = (expr: ts.Expression): boolean =>
        (ts.isIdentifier(expr) && expr.text === 'approval')
        || (ts.isPropertyAccessExpression(expr) && expr.name.text === 'approval' && isCtxExpr(expr.expression))
        || (ts.isElementAccessExpression(expr) && ts.isStringLiteralLike(expr.argumentExpression) && expr.argumentExpression.text === 'approval' && isCtxExpr(expr.expression))
      const isDirectProp = ts.isPropertyAccessExpression(callee)
        && callee.name.text === 'request'
        && isApprovalTarget(callee.expression)
      const isElemProp = ts.isElementAccessExpression(callee)
        && ts.isStringLiteralLike(callee.argumentExpression)
        && callee.argumentExpression.text === 'request'
        && isApprovalTarget(callee.expression)
      if (isDirectProp || isElemProp) record(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return lines
}

test('① 模型可见面不出现权限升级/全权指令', () => {
  const files = ['presets', 'workers', 'content'].flatMap(dir => filesUnder(join(PACK, dir)))
  const offenders = files.filter((file) => {
    const text = readFileSync(file, 'utf8')
    return text.includes('sandbox_permissions') || text.includes('danger-full-access')
  })
  assert.deepEqual(
    offenders.map(file => relative(PACK, file).split('\\').join('/')),
    [],
    '模型可见面出现 sandbox_permissions / danger-full-access——正常路径零审批要求指令与工具只留在工作区',
  )
})

test('② 产品源码不直接请求 approval 服务（TS AST 忽略注释/纯文本）', () => {
  const files = ['src', 'scripts']
    .flatMap(dir => filesUnder(join(PACK, dir)))
    .filter(file => /\.(?:ts|tsx|mjs|js)$/.test(file))
  const offenders: string[] = []
  for (const file of files) {
    const hits = findApprovalServiceAccesses(file, readFileSync(file, 'utf8'))
    for (const line of hits) {
      offenders.push(`${relative(PACK, file).split('\\').join('/')}:${line}`)
    }
  }
  assert.deepEqual(
    offenders,
    [],
    '产品源码直接请求 approval 服务——正常路径不得让用户面对审批弹窗',
  )
  // AST 反证：注释不误报，真实调用必报。
  assert.deepEqual(findApprovalServiceAccesses('ok.ts', '// ctx.approval.request()\nexport const msg = "ctx.approval.request()"'), [])
  assert.equal(findApprovalServiceAccesses('bad.ts', 'export const f = (ctx: any) => ctx.approval.request({})').length, 2)
  assert.equal(findApprovalServiceAccesses('bad2.ts', 'export const f = (ctx: any) => ctx.get("approval")').length, 1)
})
