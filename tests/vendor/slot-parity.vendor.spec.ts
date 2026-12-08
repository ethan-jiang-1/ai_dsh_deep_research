// slot-parity.vendor.spec.mjs — 上游槽位目录 CLIENT_SLOT_API 对等自动守卫（Batch 2 件 ①A）。
//
// 为什么存在（BUG-721 类静默漂移防线）：
//   1. `packages/deep-research-pack/src/client/contract/keys.ts` 声明的所有 DSH 槽位常量，必须存在于上游
//      `CLIENT_SLOT_API`（或经取代壳 `sidebar` / 私有门户明确登记），避免上游改名后客户端静默不挂载；
//   2. `cordis.patch.yml` 停用了上游 `ui-sidebar` 并由 `research-sidebar-wiring.ts` 接管 `sidebar`
//      与 `sidebar.panel.icon` 工厂：凡上游 `CLIENT_SLOT_API` 中由 `(client-ui-sidebar)` 声明的全部子槽位
//      （含 `kind` 与 `scope`），本包取代壳必须 100% 对等声明，杜绝新增上游槽位或改基数后本包漏声明导致崩溃。
//
// 负例留证（Test ③ 内置纯核负控）：
//   - 红配方 ①：向 `packKeys` 注入虚构槽位 `sidebar.ghost.slot` → `auditSlotParity` 检出缺席；
//   - 红配方 ②：遗漏 `sidebar.toggle.badge` 或篡改其 `kind`（`single` → `list`）→ `auditSlotParity` 报错。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { CLIENT_SLOT_API } from '../../vendor/dsh/packages/extensions/cordis-client-runner/src/client/slot-catalog.ts'
import * as clientKeys from '../../packages/deep-research-pack/src/client/contract/keys.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WIRING_PATH = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client', 'sidebar', 'research-sidebar-wiring.ts')

/**
 * 显式白名单（极小闭集 = 仅 2 项）：不属于 `CLIENT_SLOT_API` 直接条目、但合法存在的包内槽位常量。
 * - `METHOD_COACH_CHAT`：方法编辑门户（`MethodCoachPortal`）内部声明的私有 session 子槽；
 * - `RESEARCH_SIDEBAR_PANEL_ICON_SLOT`：`research-sidebar-wiring.ts` 声明的 `registerFactory` 工厂名，
 *   仍会与 `CLIENT_SLOT_API` 中 `declaredBy` 引用 `factory 'sidebar.panel.icon'` 的记录交叉校验。
 */
const NON_CATALOG_SLOT_ALLOWLIST = new Set([
  'METHOD_COACH_CHAT',
  'RESEARCH_SIDEBAR_PANEL_ICON_SLOT',
])

/**
 * @typedef {{ kind: string, scope: string }} DeclaredChildSlot
 */

/**
 * 使用 TypeScript AST 从 `research-sidebar-wiring.ts` 提取 `sidebar` 与 `sidebar.panel.icon` 声明的子槽位表
 * （不经 JSX/CSS 导入运行，兼容 `test:vendor` 纯 Node + `tsconfig.json` 环境）。
 * @param {string} sourceText
 * @param {Record<string, unknown>} keyExports
 * @returns {{
 *   sidebarChildren: Record<string, DeclaredChildSlot>,
 *   sidebarFactoryChildren: Record<string, DeclaredChildSlot>,
 * }}
 */
export function extractSidebarChildrenFromAst(sourceText, keyExports) {
  const sf = ts.createSourceFile(WIRING_PATH, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)

  /** @param {ts.Expression} expr */
  const resolveStringExpr = (expr) => {
    if (ts.isStringLiteralLike(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      return expr.text
    }
    if (ts.isIdentifier(expr)) {
      const val = keyExports[expr.text]
      if (typeof val !== 'string') {
        throw new Error(`slot-parity: cannot resolve identifier ${expr.text} from keys.ts`)
      }
      return val
    }
    throw new Error(`slot-parity: unsupported expression in wiring AST: ${expr.getText(sf)}`)
  }

  /** @param {ts.PropertyName} propName */
  const resolvePropName = (propName) => {
    if (ts.isIdentifier(propName) || ts.isStringLiteralLike(propName)) return propName.text
    if (ts.isComputedPropertyName(propName)) return resolveStringExpr(propName.expression)
    throw new Error(`slot-parity: unsupported property name: ${propName.getText(sf)}`)
  }

  /** @param {ts.ObjectLiteralExpression} obj */
  const readChildrenMap = (obj) => {
    /** @type {Record<string, DeclaredChildSlot>} */
    const out = {}
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop) || !ts.isObjectLiteralExpression(prop.initializer)) continue
      const key = resolvePropName(prop.name)
      let kind = ''
      let scope = ''
      for (const field of prop.initializer.properties) {
        if (!ts.isPropertyAssignment(field) || !ts.isIdentifier(field.name)) continue
        if (field.name.text === 'kind') kind = resolveStringExpr(field.initializer)
        if (field.name.text === 'scope') scope = resolveStringExpr(field.initializer)
      }
      out[key] = { kind, scope }
    }
    return out
  }

  /** @type {Record<string, DeclaredChildSlot> | undefined} */
  let sidebarChildren
  /** @type {Record<string, DeclaredChildSlot> | undefined} */
  let sidebarFactoryChildren

  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text
      const firstArg = node.arguments[0]
      if ((method === 'register' || method === 'registerFactory') && firstArg && ts.isObjectLiteralExpression(firstArg)) {
        /** @type {ts.Expression | undefined} */
        let nameExpr
        /** @type {ts.ObjectLiteralExpression | undefined} */
        let childrenObj
        for (const prop of firstArg.properties) {
          if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue
          if (prop.name.text === 'name') nameExpr = prop.initializer
          if (prop.name.text === 'children' && ts.isObjectLiteralExpression(prop.initializer)) {
            childrenObj = prop.initializer
          }
        }
        if (nameExpr && childrenObj) {
          const slotName = resolveStringExpr(nameExpr)
          if (method === 'register' && slotName === clientKeys.RESEARCH_SIDEBAR_SLOT) {
            sidebarChildren = readChildrenMap(childrenObj)
          } else if (method === 'registerFactory' && slotName === clientKeys.RESEARCH_SIDEBAR_PANEL_ICON_SLOT) {
            sidebarFactoryChildren = readChildrenMap(childrenObj)
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)

  if (sidebarChildren === undefined) {
    throw new Error('slot-parity: failed to locate register({ name: RESEARCH_SIDEBAR_SLOT, children }) in research-sidebar-wiring.ts')
  }
  if (sidebarFactoryChildren === undefined) {
    throw new Error('slot-parity: failed to locate registerFactory({ name: RESEARCH_SIDEBAR_PANEL_ICON_SLOT, children }) in research-sidebar-wiring.ts')
  }
  return { sidebarChildren, sidebarFactoryChildren }
}

/**
 * 纯核对账函数：校对包内 slot 常量清单与 `ui-sidebar` 被取代子槽位列表。
 * @param {{
 *   catalog: ReadonlyArray<{ key: string, kind: string, scope: string, declaredBy: string }>,
 *   packKeys: Record<string, unknown>,
 *   sidebarChildren: Record<string, DeclaredChildSlot>,
 *   sidebarFactoryChildren: Record<string, DeclaredChildSlot>,
 * }} input
 * @returns {{
 *   missingCatalogKeys: Array<{ exportName: string, slotKey: string }>,
 *   factoryMissingFromCatalog: string[],
 *   childMismatches: string[],
 * }}
 */
export function auditSlotParity({ catalog, packKeys, sidebarChildren, sidebarFactoryChildren }) {
  const catalogByKey = new Map(catalog.map((entry) => [entry.key, entry]))

  /** @type {Array<{ exportName: string, slotKey: string }>} */
  const missingCatalogKeys: Array<{ exportName: string; slotKey: string }> = []
  for (const [exportName, value] of Object.entries(packKeys)) {
    if (typeof value !== 'string') continue
    const isSlotConst = exportName.endsWith('_SLOT')
      || exportName === 'METHOD_COACH_PORTAL'
      || exportName === 'METHOD_COACH_CHAT'
    if (!isSlotConst) continue
    if (NON_CATALOG_SLOT_ALLOWLIST.has(exportName)) continue
    if (!catalogByKey.has(value)) {
      missingCatalogKeys.push({ exportName, slotKey: value })
    }
  }

  const factoryMissingFromCatalog: string[] = []
  const factorySlot = packKeys.RESEARCH_SIDEBAR_PANEL_ICON_SLOT
  if (typeof factorySlot !== 'string' || !catalog.some((entry) => entry.declaredBy.includes(`factory '${factorySlot}'`))) {
    factoryMissingFromCatalog.push(String(factorySlot))
  }

  const childMismatches: string[] = []
  const upstreamSidebarChildren = catalog.filter((entry) => entry.declaredBy.includes('(client-ui-sidebar)'))
  if (upstreamSidebarChildren.length === 0) {
    childMismatches.push('CLIENT_SLOT_API returned zero (client-ui-sidebar) declarations')
  }
  for (const upstream of upstreamSidebarChildren) {
    const isFactoryChild = typeof factorySlot === 'string' && upstream.declaredBy.includes(`factory '${factorySlot}'`)
    const targetMap = isFactoryChild ? sidebarFactoryChildren : sidebarChildren
    const targetLabel = isFactoryChild ? 'registerFactory(sidebar.panel.icon)' : 'register(sidebar)'
    const actual = targetMap[upstream.key]
    if (actual === undefined) {
      childMismatches.push(`missing child slot '${upstream.key}' in ${targetLabel} (expected kind=${upstream.kind}, scope=${upstream.scope})`)
      continue
    }
    if (actual.kind !== upstream.kind || actual.scope !== upstream.scope) {
      childMismatches.push(
        `child slot '${upstream.key}' mismatch in ${targetLabel}: actual=${actual.kind}/${actual.scope}, upstream=${upstream.kind}/${upstream.scope}`,
      )
    }
  }

  return { missingCatalogKeys, factoryMissingFromCatalog, childMismatches }
}

const wiringSource = readFileSync(WIRING_PATH, 'utf8')
const extractedWiring = extractSidebarChildrenFromAst(wiringSource, clientKeys)

test('slot-parity ①：keys.ts 声明的全部 DSH 槽位存在于上游 CLIENT_SLOT_API（含 sidebar.panel.icon 工厂交叉核验）', () => {
  const result = auditSlotParity({
    catalog: CLIENT_SLOT_API,
    packKeys: clientKeys,
    ...extractedWiring,
  })
  assert.deepEqual(result.missingCatalogKeys, [], '发现未登记在上游 CLIENT_SLOT_API 的槽位常量')
  assert.deepEqual(result.factoryMissingFromCatalog, [], 'sidebar.panel.icon 工厂名与上游 CLIENT_SLOT_API declaredBy 脱节')
})

test('slot-parity ②：取代 ui-sidebar 的 research-sidebar-wiring 100% 对等声明全部 (client-ui-sidebar) 子槽位及 kind/scope', () => {
  const result = auditSlotParity({
    catalog: CLIENT_SLOT_API,
    packKeys: clientKeys,
    ...extractedWiring,
  })
  assert.deepEqual(result.childMismatches, [], 'research-sidebar-wiring.ts 与上游 ui-sidebar 子槽位契约存在漂移（BUG-721 类）')
  assert.equal(Object.keys(extractedWiring.sidebarChildren).length, 8, 'sidebar 应声明全部 8 个标准子槽')
  assert.equal(Object.keys(extractedWiring.sidebarFactoryChildren).length, 1, 'sidebar.panel.icon 工厂应声明 sidebar.panellist')
})

test('slot-parity ③（负控）：虚构槽位名、缺子槽或篡改 kind 立即报红', () => {
  const ghostKeys = { ...clientKeys, BOGUS_GHOST_SLOT: 'sidebar.ghost.slot' }
  const resGhost = auditSlotParity({
    catalog: CLIENT_SLOT_API,
    packKeys: ghostKeys,
    ...extractedWiring,
  })
  assert.deepEqual(resGhost.missingCatalogKeys, [{ exportName: 'BOGUS_GHOST_SLOT', slotKey: 'sidebar.ghost.slot' }])

  const missingBadge = { ...extractedWiring.sidebarChildren }
  delete missingBadge[clientKeys.RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT]
  const resMissing = auditSlotParity({
    catalog: CLIENT_SLOT_API,
    packKeys: clientKeys,
    sidebarChildren: missingBadge,
    sidebarFactoryChildren: extractedWiring.sidebarFactoryChildren,
  })
  assert.ok(
    resMissing.childMismatches.some((msg) => msg.includes(clientKeys.RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT) && msg.includes('missing child slot')),
    `删除子槽位后必须检出缺失：${resMissing.childMismatches.join('; ')}`,
  )

  const mutatedKind = {
    ...extractedWiring.sidebarChildren,
    [clientKeys.RESEARCH_BRAND_MARK_SLOT]: { kind: 'list', scope: 'root' },
  }
  const resMutated = auditSlotParity({
    catalog: CLIENT_SLOT_API,
    packKeys: clientKeys,
    sidebarChildren: mutatedKind,
    sidebarFactoryChildren: extractedWiring.sidebarFactoryChildren,
  })
  assert.ok(
    resMutated.childMismatches.some((msg) => msg.includes(clientKeys.RESEARCH_BRAND_MARK_SLOT) && msg.includes('mismatch')),
    `篡改子槽位 kind 后必须检出不匹配：${resMutated.childMismatches.join('; ')}`,
  )
})
