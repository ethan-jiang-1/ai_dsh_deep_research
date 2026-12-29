// smoke-entry-load.test.ts — checks/smoke 入口顶层 TDZ 静态守卫（BUG-851 类级守卫，纯 keyless AST）。
//
// 为什么：team-preflight.e2e 等入口不在常规 keyless CI 车，入口顶层的 TDZ（顶层执行语句
// 通过同步调用链引用了尚未初始化的顶层 const/let）会直接炸在模块加载期——BUG-851 让车道死了 8 天。
// 真进程沙盒退出码契约在 checks/smoke/cli-exit.e2e.ts；本文件在 L0 回归层用 TypeScript AST
// 静态扫描全部 checks/smoke/*.ts 顶层初始化顺序，零子进程、零密钥。
//
// 负例留证 2026-12-16：BUG-851——还原 team-preflight.e2e.ts 的 TDZ（`bundlesOfManifest`
// 先于 `isUnknownArray` 的 const 初始化被顶层调用）→ 本用例红，直指 `isUnknownArray` TDZ；
// 声明改为提升 function 后 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SMOKE_DIR = join(ROOT, 'checks', 'smoke')

interface TdzHit {
  readonly stmtLine: number
  readonly name: string
  readonly declLine: number
  readonly via: readonly string[]
}

/** 扫描单个 TS 源文件顶层语句：检测顶层执行前就同步引用到后方顶层 const/let 的 TDZ 路径。 */
export function findTopLevelTdzIssues(sourceText: string, fileName = 'entry.ts'): TdzHit[] {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const topBindings = new Map<string, { pos: number; declLine: number; hoisted: boolean; initNode?: ts.Node | undefined }>()

  const recordBindingName = (name: ts.BindingName, pos: number, hoisted: boolean, initNode?: ts.Node): void => {
    if (ts.isIdentifier(name)) {
      const declLine = sf.getLineAndCharacterOfPosition(pos).line + 1
      topBindings.set(name.text, { pos, declLine, hoisted, initNode })
    } else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      for (const el of name.elements) {
        if (ts.isBindingElement(el)) recordBindingName(el.name, pos, hoisted, initNode)
      }
    }
  }

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name !== undefined) {
      topBindings.set(stmt.name.text, {
        pos: stmt.getStart(sf),
        declLine: sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1,
        hoisted: true,
        initNode: stmt.body,
      })
    } else if (ts.isVariableStatement(stmt)) {
      const isLexical = (stmt.declarationList.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let)) !== 0
      for (const decl of stmt.declarationList.declarations) {
        recordBindingName(decl.name, decl.getStart(sf), !isLexical, decl.initializer)
      }
    }
  }

  // 只追踪顶层同步调用链（顶层语句直接调用的 function 内部同步体；跳过函数声明内的延迟回调，
  // 且尊重块级/函数体内的局部声明遮蔽，避免把局部 const/参数误认为同名顶层绑定）。
  const collectBindingNames = (name: ts.BindingName, out: Set<string>): void => {
    if (ts.isIdentifier(name)) out.add(name.text)
    else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      for (const el of name.elements) if (ts.isBindingElement(el)) collectBindingNames(el.name, out)
    }
  }
  const blockScopedNames = (block: ts.Block): Set<string> => {
    const names = new Set<string>()
    for (const s of block.statements) {
      if (ts.isVariableStatement(s)) {
        for (const d of s.declarationList.declarations) collectBindingNames(d.name, names)
      } else if (ts.isFunctionDeclaration(s) && s.name !== undefined) {
        names.add(s.name.text)
      }
    }
    return names
  }
  const collectSyncRefs = (
    node: ts.Node,
    out: Set<string>,
    followFuncs: Set<string>,
    visitedFuncs: Set<string>,
    shadowed: ReadonlySet<string>,
  ): void => {
    const visit = (n: ts.Node, scopeShadow: ReadonlySet<string>): void => {
      if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) return
      if (ts.isBlock(n)) {
        const local = blockScopedNames(n)
        const nextShadow = local.size > 0 ? new Set([...scopeShadow, ...local]) : scopeShadow
        ts.forEachChild(n, (child) => { visit(child, nextShadow) })
        return
      }
      if (ts.isForOfStatement(n) || ts.isForInStatement(n) || ts.isForStatement(n)) {
        const nextShadow = new Set(scopeShadow)
        if (n.initializer !== undefined && ts.isVariableDeclarationList(n.initializer)) {
          for (const d of n.initializer.declarations) collectBindingNames(d.name, nextShadow)
        }
        ts.forEachChild(n, (child) => { visit(child, nextShadow) })
        return
      }
      if (ts.isCatchClause(n) && n.variableDeclaration !== undefined) {
        const nextShadow = new Set(scopeShadow)
        collectBindingNames(n.variableDeclaration.name, nextShadow)
        ts.forEachChild(n, (child) => { visit(child, nextShadow) })
        return
      }
      if (ts.isIdentifier(n)) {
        const parent = n.parent
        const isPropAccess = ts.isPropertyAccessExpression(parent) && parent.name === n
        const isPropAssign = ts.isPropertyAssignment(parent) && parent.name === n
        const isType = ts.isTypeNode(parent) || ts.isTypeReferenceNode(parent)
        const isDeclName = ts.isVariableDeclaration(parent) && parent.name === n
        if (!isPropAccess && !isPropAssign && !isType && !isDeclName && !scopeShadow.has(n.text) && topBindings.has(n.text)) {
          out.add(n.text)
          const binding = topBindings.get(n.text)
          if (binding?.hoisted && binding.initNode !== undefined && !visitedFuncs.has(n.text)) {
            visitedFuncs.add(n.text)
            followFuncs.add(n.text)
            const fnNode = binding.initNode.parent
            const fnShadow = new Set<string>()
            if (ts.isFunctionDeclaration(fnNode)) {
              for (const p of fnNode.parameters) collectBindingNames(p.name, fnShadow)
            }
            visit(binding.initNode, fnShadow)
          }
        }
      }
      ts.forEachChild(n, (child) => { visit(child, scopeShadow) })
    }
    visit(node, shadowed)
  }

  const hits: TdzHit[] = []
  for (const stmt of sf.statements) {
    if (
      ts.isFunctionDeclaration(stmt)
      || ts.isTypeAliasDeclaration(stmt)
      || ts.isInterfaceDeclaration(stmt)
      || ts.isImportDeclaration(stmt)
    ) {
      continue
    }
    const stmtEnd = stmt.getEnd()
    const stmtLine = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1
    const refs = new Set<string>()
    const via = new Set<string>()
    const visited = new Set<string>()
    collectSyncRefs(stmt, refs, via, visited, new Set())
    for (const name of refs) {
      const binding = topBindings.get(name)
      if (binding === undefined || binding.hoisted) continue
      if (binding.pos > stmtEnd) {
        hits.push({ stmtLine, name, declLine: binding.declLine, via: [...via] })
      }
    }
  }
  return hits
}

test('BUG-851 AST 守卫：checks/smoke 全部入口零顶层 TDZ', () => {
  const entries = readdirSync(SMOKE_DIR).filter(f => f.endsWith('.ts')).sort()
  assert.ok(entries.length > 0, '防空语料：checks/smoke 应存在入口文件')
  const problems: string[] = []
  for (const entry of entries) {
    const text = readFileSync(join(SMOKE_DIR, entry), 'utf8')
    for (const hit of findTopLevelTdzIssues(text, entry)) {
      problems.push(`${entry}:${hit.stmtLine} 顶层求值引用了后方 const/let ${hit.name}（定义在 :${hit.declLine}）`)
    }
  }
  assert.deepEqual(problems, [])
})

test('BUG-851 负控：先调用函数后才 const 初始化被引用绑定时必须抓红', () => {
  const broken = [
    'const x = helper()',
    'function helper() { return lateConst }',
    'const lateConst = 42',
  ].join('\n')
  const hits = findTopLevelTdzIssues(broken, 'broken.ts')
  assert.equal(hits.length, 1)
  assert.equal(hits[0]?.name, 'lateConst')
})
