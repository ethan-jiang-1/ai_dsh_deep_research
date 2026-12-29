// 数据面不变量 — 架构承诺的静态守卫（本轮 FAQ 26 对账后显式化）。
// 反证 2026-10-27：往 packages/deep-research-pack/src/index.ts 临时加一行含 `storageDomain`
//   的注释 → 本文件红；删掉/还原 → 绿。README 数据卡列/ N2 披露同理（删列/删 N2 即红）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')

function walk(dir: string): string[] {
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walk(full))
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(full)
  }
  return out
}

const FORBIDDEN_TERMS = new Set(['storageDomain', 'appendPluginRecord', 'SessionEventMap', 'sessionStorage', 'indexedDB'])
const ALLOWED_LOCAL_STORAGE_KEYS = new Set(['PRODUCT_WORKSPACE_KEY', 'CURRENT_SESSION_KEY'])

const LOCAL_STORAGE_HOSTS = new Set(['window', 'globalThis', 'self'])

function isLocalStorageRef(node: ts.Expression): boolean {
  if (ts.isIdentifier(node) && node.text === 'localStorage') return true
  if (ts.isPropertyAccessExpression(node)
    && ts.isIdentifier(node.expression)
    && LOCAL_STORAGE_HOSTS.has(node.expression.text)
    && node.name.text === 'localStorage') return true
  if (ts.isElementAccessExpression(node)
    && ts.isIdentifier(node.expression)
    && LOCAL_STORAGE_HOSTS.has(node.expression.text)
    && ts.isStringLiteralLike(node.argumentExpression)
    && node.argumentExpression.text === 'localStorage') return true
  return false
}

function scanDataPlaneAst(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const rel = file.replace(ROOT + '/', '')
  const issues: string[] = []
  const visit = (node: ts.Node): void => {
    // 禁止标识符/模块增广/属性访问命中禁词（注释与普通说明字符串不误报）
    if (ts.isIdentifier(node) && FORBIDDEN_TERMS.has(node.text)) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      issues.push(`${rel}:${line} 出现禁用标识符 ${node.text}`)
    }
    if (ts.isStringLiteralLike(node) && FORBIDDEN_TERMS.has(node.text)) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      issues.push(`${rel}:${line} 出现禁用键名/标识 ${node.text}`)
    }
    const isLocalStorageAccess = (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      && isLocalStorageRef(node.expression)
    if (isLocalStorageAccess) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      const memberName = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : (ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : null)
      if (!file.endsWith('/client/apply.ts')) {
        issues.push(`${rel}:${line} 直接调用 localStorage——只允许 client/apply.ts 读产品提示键`)
      } else if (ts.isCallExpression(node.parent)
        && (memberName === null || ['getItem', 'setItem', 'removeItem'].includes(memberName))) {
        const arg0 = node.parent.arguments[0]
        if (arg0 === undefined || !ts.isIdentifier(arg0)) {
          issues.push(`${rel}:${line} localStorage 键必须经 PRODUCT_WORKSPACE_KEY / CURRENT_SESSION_KEY 常量引用`)
        } else if (!ALLOWED_LOCAL_STORAGE_KEYS.has(arg0.text)) {
          issues.push(`${rel}:${line} localStorage 键 ${arg0.text} 未登记——只允许 PRODUCT_WORKSPACE_KEY / CURRENT_SESSION_KEY`)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return issues
}

test('pack 代码不引入 home 账本/自定义会话事件；浏览器只允许两个产品提示键（TS AST）', () => {
  const files = walk(join(PACK, 'src'))
  assert.ok(files.length > 0, '防空语料：src 下没有可检查的源码')
  const issues: string[] = []
  for (const file of files) {
    issues.push(...scanDataPlaneAst(file, readFileSync(file, 'utf8')))
  }
  assert.deepEqual(issues, [])
  // AST 反证：注释不误报，真实引用（含 window/globalThis/self.localStorage 与括号访问）必报。
  assert.deepEqual(scanDataPlaneAst('ok.ts', '// storageDomain\nexport const note = "not indexedDB"'), [])
  assert.equal(scanDataPlaneAst('bad.ts', 'export const x = window.sessionStorage || sessionStorage').length, 2)
  assert.equal(scanDataPlaneAst('/pkg/src/other.ts', 'localStorage.getItem("x")').length, 1)
  assert.equal(scanDataPlaneAst('/pkg/src/other.ts', 'window.localStorage.getItem("x")').length, 1)
  assert.equal(scanDataPlaneAst('/pkg/src/other.ts', 'globalThis.localStorage.setItem("k", "v")').length, 1)
  assert.equal(scanDataPlaneAst('/pkg/src/other.ts', 'self.localStorage["getItem"]("x")').length, 1)
  assert.equal(scanDataPlaneAst('/pkg/src/client/apply.ts', 'localStorage.setItem(UNKNOWN_KEY, "1")').length, 1)
  assert.equal(scanDataPlaneAst('/pkg/src/client/apply.ts', 'window.localStorage.setItem(`k_${x}`, "1")').length, 1)
})

test('bundle patch 不声明 storage domain（状态只走工作区文件/DSH 服务）', () => {
  const patch = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
  assert.equal(/storage-domain|storageDomain/.test(patch), false, 'cordis.patch.yml 不应声明 storage domain')
})

test('README 数据卡形状：91 十字段、profile/设置/方法库保留、凭据只在 DSH、run.md 派生', () => {
  const lines = readFileSync(join(PACK, 'README.md'), 'utf8').split('\n')
  const start = lines.findIndex(line => line.startsWith('| Fact |'))
  assert.ok(start >= 0, 'README 缺 Data 数据卡表头')
  const startLine = lines[start]
  assert.ok(startLine !== undefined)
  const header = startLine.split('|').slice(1, -1).map(cell => cell.trim())
  assert.deepEqual(header, ['Fact', 'Owner', 'Authority', 'Source', 'Mechanism/path', 'Scope/key', 'Readers', 'Writers', 'Rebuildability', 'Retention/deletion'])
  let rows = 0
  for (let i = start + 2; i < lines.length; i++) {
    const line = lines[i]
    assert.ok(line !== undefined)
    if (!line.startsWith('|')) break
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim())
    assert.equal(cells.length, 10, `数据卡行不是 10 列：${line.slice(0, 80)}`)
    rows += 1
    const [fact, owner, authority, source, mechanism, scope, readers, writers, rebuild, retention] = cells
    assert.ok(
      fact !== undefined && owner !== undefined && authority !== undefined && source !== undefined
      && mechanism !== undefined && scope !== undefined && readers !== undefined && writers !== undefined
      && rebuild !== undefined && retention !== undefined,
    )
    for (const [name, value] of Object.entries({ owner, authority, source, mechanism, scope, readers, writers, rebuild, retention })) {
      assert.ok(value.length > 0, `${fact} 缺 ${name}`)
    }
    if (fact === 'Deep Research settings (workspace, last session)') assert.match(retention, /package removal keeps it/, `${fact} 卸载后未写保留`)
    if (fact === 'Method library') assert.match(retention, /package removal keeps it/, `${fact} 卸载后未写保留`)
    if (fact === 'Credentials') assert.match(mechanism, /credentials/, '凭据行必须写 DSH credentials 位置')
    if (fact === 'Run state header') assert.match(rebuild, /Derived/, 'run.md 必须标派生')
  }
  assert.ok(rows >= 10, `数据卡行数过少（${rows}）——表被截断？`)
  assert.ok(lines.some(line => line.startsWith('| Project research defaults |')), '数据卡缺项目研究默认行')
})

test('回执三态：手册两处副本都写明 install-only 降级（不可履行不得写成已履行）', () => {
  for (const rel of ['packages/deep-research-pack/content/manual.md']) {
    const text = readFileSync(join(ROOT, rel), 'utf8')
    assert.match(text, /回执三态/, `${rel} 缺回执三态节`)
    assert.match(text, /no machine audit \(install-only\)/, `${rel} 缺 install-only 降级标记`)
    assert.match(text, /绝不声称 `CRITICAL=0`/, `${rel} 缺「不得声称 CRITICAL=0」句`)
  }
})

test('README 保留 secret/portability 说明，且 N1 原生团队依赖已披露（0.2.2 零 N2 experimental 依赖）', () => {
  const readme = readFileSync(join(PACK, 'README.md'), 'utf8')
  assert.match(readme, /Secrets exist only in DSH credentials/, '数据卡缺秘密面说明')
  assert.match(readme, /Run bundles, the method library, and project research defaults travel with the\s+workspace/, '数据卡缺可移植说明')
  assert.match(readme, /@deepseek-ai\/dsh-client-ui-agent-team/, 'client 侧原生团队 peer 未披露')
  assert.match(readme, /no N2 experimental/, '0.2.2 零 N2 experimental 声明缺席')
})
