// 导出形态守卫 — 自写插件代码的证据台阶①（对象 = D18 例外面的插件半边）。
// 直接 import 全部插件半边验证运行时模块命名空间（零 default、apply/inject/name 在场）；
// client 半因 `.css` 在 Node 中经 TS AST 验静态导出；fetch-fallback 经 AST 验导出（含网络调用不进 keyless 闭包）。
// 真 Loader `unwrapExports` 往返住在 `tests/vendor/export-shape.vendor.spec.ts`。
//
// 负例留证 2026-11-13：给 `src/index.ts` 加 `export default function leak() {}` → 模块形状红；
// 给 `src/client/index.ts` 加 `export { apply as default }` → AST 红；各自还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import * as host from '../../../packages/deep-research-pack/src/index.ts'
import * as startup from '../../../packages/deep-research-pack/src/startup/index.ts'
import * as content from '../../../packages/deep-research-pack/src/content/index.ts'
import * as defaults from '../../../packages/deep-research-pack/src/defaults/index.ts'
import * as methodLibraryTool from '../../../packages/deep-research-pack/src/method-library-tool.ts'
import * as reviewReadinessTool from '../../../packages/deep-research-pack/src/review-readiness-tool.ts'
import * as researchTools from '../../../packages/deep-research-pack/src/research-tools.ts'
import * as evidenceTool from '../../../packages/deep-research-pack/src/evidence-tool.ts'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'deep-research-pack', 'src')
const NODE_HALVES: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
  ['host 半（宿主位）', host],
  ['startup（产品启动行）', startup],
  ['content（研究手册注入）', content],
  ['defaults（项目研究默认行）', defaults],
  ['method-library-tool（方法库写盘工具）', methodLibraryTool],
  ['review-readiness-tool（Critic 终局声明工具）', reviewReadinessTool],
  ['research-tools（Lead 窄工具）', researchTools],
  ['evidence-tool（证据卡写入窄工具）', evidenceTool],
]

function inspectExportsAst(label: string, rel: string, source: string) {
  const sf = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let hasDefaultExport = false
  let hasApply = false
  let injectItems: string[] | null = null
  for (const stmt of sf.statements) {
    const mods = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined
    const isExported = mods?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) ?? false
    const isDefaultMod = mods?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword) ?? false
    if (ts.isExportAssignment(stmt) || (isExported && isDefaultMod)) {
      hasDefaultExport = true
    }
    if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const spec of stmt.exportClause.elements) {
        if (spec.name.text === 'default' || spec.propertyName?.text === 'default') hasDefaultExport = true
      }
    }
    if (isExported && ts.isFunctionDeclaration(stmt) && stmt.name?.text === 'apply') {
      hasApply = true
    }
    if (isExported && ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.name.text === 'inject' && decl.initializer) {
          let init: ts.Expression = decl.initializer
          while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) {
            init = init.expression
          }
          if (ts.isArrayLiteralExpression(init)) {
            injectItems = init.elements.map((el) => {
              assert.ok(ts.isStringLiteralLike(el), `${label} inject 项必须是字符串字面量`)
              return el.text
            })
          }
        }
      }
    }
  }
  return { hasDefaultExport, hasApply, injectItems }
}

test('插件半边：动态 import 运行时模块形状仍是 named exports（default 不在、apply/inject/name 在场）', async () => {
  const clientMod: Record<string, unknown> = await import('../../../packages/deep-research-pack/src/client/index.ts')
  const allHalves: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ...NODE_HALVES,
    ['client 半（驾驶舱）', clientMod],
  ]
  for (const [label, mod] of allHalves) {
    assert.equal('default' in mod, false, `${label} 出现 default 导出——Loader 会丢掉整个命名空间`)
    assert.equal(typeof mod.apply, 'function', `${label} 的 apply 不是函数`)
    assert.ok(Array.isArray(mod.inject), `${label} 的 inject 不是数组`)
    for (const item of mod.inject) {
      assert.ok(typeof item === 'string', `${label} inject 项不是字符串`)
      // 0.4 的命名空间服务使用 `remote:<name>`（与上游 client 插件一致）。
      assert.match(item, /^[A-Za-z][A-Za-z0-9:._-]*$/, `${label} inject 项不是服务名标识符: ${item}`)
    }
    if ('name' in mod) assert.equal(typeof mod.name, 'string', `${label} 的 name 不是字符串`)
  }
})

test('AST 反证：default / as default / re-export default 均被捕获且注释不误报', () => {
  const ok = inspectExportsAst('ok', 'ok.ts', '// export default leak\nexport const inject = ["tools"] as const\nexport function apply() {}')
  assert.equal(ok.hasDefaultExport, false)
  assert.equal(ok.hasApply, true)
  assert.deepEqual(ok.injectItems, ['tools'])
  assert.equal(inspectExportsAst('b1', 'b1.ts', 'export default function leak() {}').hasDefaultExport, true)
  assert.equal(inspectExportsAst('b2', 'b2.ts', 'function apply() {}\nexport { apply as default }').hasDefaultExport, true)
  assert.equal(inspectExportsAst('b3', 'b3.ts', 'export { default } from "./x"').hasDefaultExport, true)
  // fetch-fallback 含真实网络调用，仅用 TS AST 核导出形状（不拉进 keyless 闭包）
  const ff = inspectExportsAst('fetch-fallback', 'fetch-fallback/index.ts', readFileSync(join(SRC, 'fetch-fallback', 'index.ts'), 'utf8'))
  assert.equal(ff.hasDefaultExport, false, 'fetch-fallback 出现 default 导出')
  assert.equal(ff.hasApply, true, 'fetch-fallback 缺 named export: apply')
  assert.ok(ff.injectItems !== null, 'fetch-fallback 的 inject 不是字符串数组字面量')
})
