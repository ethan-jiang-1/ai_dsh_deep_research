// runtime/ 布局闭集契约守卫（防止未来脚本随性新建 runtime/<foo> 或向 runtime/ 塞入 tracked 文件）。
//
// 为什么存在（2026-12-03 runtime 治理）：此前 runtime/README.md 与 .gitkeep 住进运行区迫使
// .gitignore / handoff / host-paths 各自打补丁，且 run-e2e.mjs 新增 runtime/instances/、
// scene-capture.mjs 使用 runtime/scenes/ 后四处账本漂移。本测试做四向把守：
//   ① .gitignore 整目录忽略 runtime/ 且无 `!runtime/` 反豁免（配合 secrets-untracked 门禁禁入 runtime/）；
//   ② AST 扫描 checks/、tools/、probes/ 中所有 `join/resolve(..., 'runtime', '<seg>')` 与 `'runtime/<seg>'` 字面量，
//      第一层路径段必须被 `isRegisteredRuntimeTop` 登记；
//   ③ `shipped-surface.mjs` 的 `AMBIGUOUS_DEV_ROOTS.runtime` 必须覆盖全部 `RUNTIME_TOP_LEVEL_BUCKETS`；
//   ④ `docs/contracts/runtime-layout.md` 必须登记全部 `RUNTIME_TOP_LEVEL_BUCKETS`。
//
// 负控留证：把 synthetic 源码 `join(ROOT, 'runtime', 'rogue-dir', 'x.txt')`、`'runtime/rogue-file.txt'`
// 或 `${root}/runtime/rogue-inst/${id}` 喂入 `scanRuntimeRefs` → 逐条点名红；合法四桶 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { isRegisteredRuntimeTop, RUNTIME_TOP_LEVEL_BUCKETS } from '../../../checks/lib/channel/runtime-clean-core.ts'
import { AMBIGUOUS_DEV_ROOTS } from '../../../checks/lib/repo/shipped-surface.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCAN_ROOTS = ['checks', 'tools', 'probes']
const SOURCE_EXT = /\.(?:mjs|cjs|js|ts|tsx)$/

/**
 * @param {string} dir
 * @param {string[]} [out]
 * @returns {string[]}
 */
function walkSources(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git') continue
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) walkSources(abs, out)
    else if (SOURCE_EXT.test(ent.name)) out.push(abs)
  }
  return out
}

/**
 * 提取单份源码里的 runtime/<seg> 引用并校验是否在闭集内（纯函数，支持负控注入）。
 * @param {readonly [string, string][]} sources
 * @returns {{ checked: string[], violations: string[] }}
 */
function scanRuntimeRefs(sources: readonly [string, string][]): { checked: string[]; violations: string[] } {
  const checked: string[] = []
  const violations: string[] = []
  for (const [rel, source] of sources) {
    const sf = ts.createSourceFile(join(ROOT, rel), source, ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node)
        && ts.isIdentifier(node.expression)
        && (node.expression.text === 'join' || node.expression.text === 'resolve')
      ) {
        const strArgs = node.arguments.map(a => (ts.isStringLiteralLike(a) ? a.text : null))
        const idx = strArgs.indexOf('runtime')
        const nextSeg = idx !== -1 ? strArgs[idx + 1] : null
        if (typeof nextSeg === 'string') {
          const seg = nextSeg.split('/')[0]
          if (seg !== undefined && seg !== '') {
            checked.push(`${rel} -> runtime/${seg}`)
            if (!isRegisteredRuntimeTop(seg)) {
              violations.push(`${rel}: join/resolve(..., 'runtime', '${seg}') 未登记于 RUNTIME_TOP_LEVEL_BUCKETS / STANDALONE_ROOTS`)
            }
          }
        }
      }
      if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const match = node.text.match(/(?:^|\/)runtime\/([^/\\\s*]+)/)
        if (match) {
          const seg = match[1]
          if (seg !== undefined && seg !== '' && !seg.startsWith('<')) {
            checked.push(`${rel} -> runtime/${seg}`)
            if (!isRegisteredRuntimeTop(seg)) {
              violations.push(`${rel}: 字面量 "${node.text}" 中的 runtime/${seg} 未登记于 runtime 契约闭集`)
            }
          }
        }
      }
      if (ts.isTemplateExpression(node)) {
        const raw = `${node.head.text}${node.templateSpans.map(s => `\${x}${s.literal.text}`).join('')}`
        const match = raw.match(/(?:^|\/)runtime\/([^/\\\s*${}]+)/)
        if (match) {
          const seg = match[1]
          if (seg !== undefined) {
            checked.push(`${rel} -> runtime/${seg}`)
            if (!isRegisteredRuntimeTop(seg)) {
              violations.push(`${rel}: 模板路径 "${raw}" 中的 runtime/${seg} 未登记于 runtime 契约闭集`)
            }
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return { checked, violations }
}

test('runtime/ 为纯 gitignored 运行区（.gitignore 整目录忽略且 secrets-untracked 禁入）', () => {
  const gitignore = readFileSync(join(ROOT, '.gitignore'), 'utf8')
  const lines = gitignore.split(/\r?\n/).map(l => l.trim()).filter(l => l !== '' && !l.startsWith('#'))
  assert.ok(lines.includes('/runtime/') || lines.includes('runtime/'), '.gitignore 必须整目录忽略 /runtime/')
  const runtimeExcludes = lines.filter(l => l.startsWith('!runtime') || l.startsWith('!/runtime'))
  assert.deepEqual(runtimeExcludes, [], `.gitignore 不得对 runtime/ 设 ! 反豁免：${runtimeExcludes.join(', ')}`)

  const repoGates = readFileSync(join(ROOT, 'checks', 'verify', 'gates', 'f-repo.ts'), 'utf8')
  assert.ok(repoGates.includes("f.startsWith('runtime/')"), 'secrets-untracked 必须禁止任何 runtime/ 路径被 git 跟踪')
})

test('checks/tools/probes 中所有 runtime/ 路径段都必须属于已登记契约桶', () => {
  const files = SCAN_ROOTS.flatMap(root => walkSources(join(ROOT, root)))
  assert.ok(files.length >= 50, `防空语料：扫描源码过少（${files.length}）`)
  const sources: Array<[string, string]> = files.map(abs => [relative(ROOT, abs).split('\\').join('/'), readFileSync(abs, 'utf8')])
  const { checked, violations } = scanRuntimeRefs(sources)
  assert.ok(checked.length >= 20, `防空语料：runtime/ 引用过少（${checked.length}）`)
  assert.deepEqual(violations, [], `出现未登记的 runtime/ 子目录引用：\n${violations.join('\n')}`)
})

test('shipped-surface.mjs 与 docs/contracts/runtime-layout.md 必须覆盖全部 RUNTIME_TOP_LEVEL_BUCKETS', () => {
  const contract = readFileSync(join(ROOT, 'docs', 'contracts', 'runtime-layout.md'), 'utf8')
  for (const bucket of RUNTIME_TOP_LEVEL_BUCKETS) {
    assert.ok(
      AMBIGUOUS_DEV_ROOTS.runtime.test(`${bucket}/foo`),
      `shipped-surface AMBIGUOUS_DEV_ROOTS.runtime 漏掉桶 ${bucket}/`,
    )
    assert.ok(
      contract.includes(`runtime/${bucket}/`),
      `docs/contracts/runtime-layout.md 漏写顶层桶 runtime/${bucket}/`,
    )
  }
})

test('负控：未登记的 runtime/<rogue> 引用必红，已登记桶放行', () => {
  const bad = scanRuntimeRefs([
    ['synthetic-a.mjs', "import { join } from 'node:path'\nconst p = join(ROOT, 'runtime', 'rogue-dir', 'x.txt')\n"],
    ['synthetic-b.mjs', "const s = 'runtime/rogue-file.txt'\n"],
    ['synthetic-c.mjs', 'const t = `${root}/runtime/rogue-inst/${id}`\n'],
  ])
  assert.equal(bad.violations.length, 3, `应逐条拦截 3 种未登记写法，实得：${bad.violations.join(' | ')}`)

  const good = scanRuntimeRefs([
    ['synthetic-ok.mjs', "const a = join(ROOT, 'runtime', 'instances', 'agent')\nconst b = 'runtime/scenes/s1'\n"],
  ])
  assert.deepEqual(good.violations, [])
})
