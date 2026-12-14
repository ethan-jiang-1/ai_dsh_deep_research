// 子进程/前置路径的分段字面量守卫（BUG-192 / BUG-193 类级，M3 非 JS 字面量）。
//
// 为什么需要：`join(ROOT, 'checks', 'lib', 'x.cjs')` 这类路径不在 import 图上——搬家后
// `smoke-imports` 不跟子进程 argv、`repo-conventions` 只扫 dev shell，断链只能等真跑时以
// `MODULE_NOT_FOUND` / banner 超时收场（BUG-192 离线预载、BUG-193 cdp-probe）。本守卫直接解析
// 全树源码里的 `join(ROOT, <全字符串字面量>)`，要求目标文件在场；运行前置（entry 的 existsSync
// + exit 2）负责把「未跑」显式化，本测试负责在搬家当刻咬住。
//
// 范围纪律：只查有文件扩展名的目标（目录/运行期 workspace 路径按需创建，不是资产）；
// `runtime/`、`_dist/`、`node_modules/`、pack 构建产物 `lib/` 与 vendor 构建产物 `lib/`
// （vendor/dsh/**/lib/，vendor-build 后才在场）是运行/生成区，跳过——keyless 合同 = fresh
// clone 无 vendor 构建也能跑，要求构建产物在场会把 clean clone / CI keyless 判红（暖树绿掩盖）。
// 防空语料：扫到的源码文件与路径字面量都设下限——扫描面被收窄成空集时红。
//
// 负例留证 2026-11-16：BUG-192 / BUG-193——把 snapshot-replay 的 OFFLINE_PRELOAD 或 cdp-ask
// 的 PROBE 指回搬家前路径（或任一源码里写一个不存在的 `join(ROOT, '…')`）→ 本测试点名红；
// 还原 → 绿。下条 synthetic 用例常驻复证同一判据。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCAN_ROOTS = ['checks', 'tools', 'probes']
const SOURCE = /\.(mjs|cjs|js|ts|tsx)$/
const GENERATED = /^(?:runtime|_dist|node_modules)\/|^packages\/deep-research-pack\/lib\/|^vendor\/dsh\/.+\/lib\//

function walk(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'harness-home'].includes(ent.name)) continue
    const p = join(dir, ent.name)
    if (ent.isDirectory()) walk(p, out)
    else if (SOURCE.test(ent.name)) out.push(p)
  }
  return out
}

/** 源码里的 `join(ROOT, '<全字面量参数>')` 目标（仓根相对，`/` 分隔）。 */
function literalJoinPaths(source: string, filePath: string): string[] {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true)
  const paths: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'join') {
      const firstArg = node.arguments[0]
      const restArgs = node.arguments.slice(1)
      if (
        firstArg !== undefined
        && restArgs.length >= 1
        && ts.isIdentifier(firstArg)
        && firstArg.text === 'ROOT'
        && restArgs.every((arg): arg is ts.StringLiteralLike => ts.isStringLiteralLike(arg))
      ) {
        paths.push(restArgs.map(arg => arg.text).join('/'))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return paths
}

/** 扫一组 [仓根相对路径, 源码]；返回检查过的目标与缺席清单（可注入 fileExists 做负控）。 */
function scanChildPaths(sources: ReadonlyArray<[string, string]>, fileExists: (p: string) => boolean) {
  const checked: string[] = []
  const missing: string[] = []
  for (const [rel, source] of sources) {
    for (const target of literalJoinPaths(source, join(ROOT, rel))) {
      if (GENERATED.test(target)) continue
      if (!/\.[A-Za-z0-9]+$/.test(target)) continue // 目录/运行期路径不是资产
      checked.push(target)
      if (!fileExists(join(ROOT, target))) {
        missing.push(`${rel}: join(ROOT, ${target.split('/').map(part => `'${part}'`).join(', ')}) -> ${target} 不存在——分段字面量未跟搬家（运行期 MODULE_NOT_FOUND / 子进程死）`)
      }
    }
  }
  return { checked, missing }
}

test('子进程/前置的分段路径字面量全部可解析（BUG-192 / BUG-193 类级守卫）', () => {
  const files = SCAN_ROOTS.flatMap(root => walk(join(ROOT, root)))
  assert.ok(files.length >= 50, `防空语料：扫描源码过少（${files.length}）——范围被收窄`)
  const sources: Array<[string, string]> = files.map(file => [relative(ROOT, file).split('\\').join('/'), readFileSync(file, 'utf8')])
  const { checked, missing } = scanChildPaths(sources, existsSync)
  assert.ok(checked.length >= 50, `防空语料：扫到的分段路径过少（${checked.length}）——解析器或扫描面失效`)
  assert.deepEqual(missing, [], `分段路径字面量指向不存在的文件（先修路径，再跑本测试）：\n${missing.join('\n')}`)
})

test('负控：分段路径指向不存在文件必红，运行期/生成区路径不误伤（BUG-192 / BUG-193 反证）', () => {
  const stale = "const p = join(ROOT, 'checks', 'lib', '__moved-probe__.cjs')\n"
  const bad = scanChildPaths([['synthetic.mjs', stale]], () => false)
  assert.deepEqual(bad.checked, ['checks/lib/__moved-probe__.cjs'])
  assert.equal(bad.missing.length, 1)
  const firstMissing = bad.missing[0]
  assert.ok(firstMissing !== undefined)
  assert.match(firstMissing, /__moved-probe__/)

  const good = scanChildPaths([['synthetic.mjs', stale]], p => p.endsWith('__moved-probe__.cjs'))
  assert.deepEqual(good.missing, [])

  const runtime = scanChildPaths([['synthetic.mjs', "const p = join(ROOT, 'runtime', 'smoke-workspace', 'x.lock')\n"]], () => false)
  assert.deepEqual(runtime.checked, [])

  const dirOnly = scanChildPaths([['synthetic.mjs', "const p = join(ROOT, 'research-workspace')\n"]], () => false)
  assert.deepEqual(dirOnly.checked, [])

  const vendorLib = scanChildPaths([['synthetic.mjs', "const p = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'lib', 'bin.js')\n"]], () => false)
  assert.deepEqual(vendorLib.checked, [], 'vendor 构建产物 lib/ 须豁免（fresh clone 无 vendor 构建）')
})

// 负例留证 2026-12-07：BUG-685——修复前 `cdp-probe.mjs` 的 `clickRowByText` 两次漏写 `await`（`evaluate(...) === true` 恒为 false），
// 本用例先红报 `clickRowByText 中每次调用 evaluate() 必须紧跟 await`；红配方：去掉 `await` 或移除 `overflow:` 折叠展开 → 本用例红。
test('BUG-685 cdp-probe：clickRowByText 禁止未 await 的 evaluate() 布尔比较，且覆盖 V5.5 折叠区与 --open-session 失手显红', () => {
  const src = readFileSync(join(ROOT, 'probes/browser/cdp-probe.ts'), 'utf8')
  const clickStart = src.indexOf('const clickRowByText')
  assert.ok(clickStart >= 0, 'cdp-probe.mjs 必须保留 clickRowByText')
  const clickSlice = src.slice(clickStart, src.indexOf('const readStatusDom', clickStart))
  assert.doesNotMatch(clickSlice, /(?<!await\s)evaluate\s*\(/,
    'clickRowByText 中每次调用 evaluate() 必须紧跟 await，禁止对 Promise 做 === true 比较')
  assert.match(clickSlice, /overflow:/, 'clickRowByText 必须展开 V5.5 overflow: 折叠组（如「其他对话」）')
  assert.match(clickSlice, /data-row-key\^="session:"/, 'clickRowByText 应优先按 data-row-key="session:*" 定位会话行')
  assert.match(src, /openSessionTitle !== undefined && (?:verdict\.sessionOpened !== true|!verdict\.sessionOpened)/,
    '--open-session 显式指定但未点中时必须显红，禁止静默向错误会话发送 --ask')
})

// 负例留证 2026-12-07：BUG-680——0.2.2 headless loader-smoke 夹具禁用 headless-startup 后漏掉 sandbox-policy 覆盖行，
// method-library-tool.e2e 先红报（model-experience 已并入）
// `warning: 22 entries did not activate (sandbox-policy waiting for service: headlessStartup)`；
// 红配方：删掉任一夹具的 `- id: sandbox-policy` 覆盖行 → 本用例红。
test('BUG-680：禁用 headless-startup 的测试夹具 cordis.patch.yml 必须显式覆盖 sandbox-policy（inject: []）', () => {
  const fixtureDir = join(ROOT, 'tests', 'fixtures')
  const patches: Array<[string, string]> = []
  for (const ent of readdirSync(fixtureDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue
    const p = join(fixtureDir, ent.name, 'cordis.patch.yml')
    if (existsSync(p)) patches.push([`tests/fixtures/${ent.name}/cordis.patch.yml`, readFileSync(p, 'utf8')])
  }
  assert.ok(patches.length >= 1, '防空语料：headless 测试夹具缺席')
  let checked = 0
  for (const [rel, text] of patches) {
    if (!/id:\s*headless-startup[\s\S]{0,80}disabled:\s*true/.test(text)) continue
    checked += 1
    assert.match(text, /id:\s*sandbox-policy[\s\S]{0,120}inject:\s*\[\]/,
      `${rel} 禁用了 headless-startup，必须同步覆盖 sandbox-policy（inject: []）`)
  }
  assert.ok(checked >= 1, '防空语料：未发现禁用 headless-startup 的测试夹具')
})
