// docs-reference.test.ts — docs/reference 生成物确定性、新鲜度与 commands.md 双向校验（keyless 纯 fs）。
//
// 反证（红先行）：在临时副本中破坏生成物正文或删除 commands.md 一条脚本行 → 判据必红；
// 补齐/重生成 → 绿。真实仓库合同由本测试与 verify 门禁双守。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  cockpitRegistryProblems,
  commandsDocProblems,
  gatesLedgerProblems,
  packageCatalogProblems,
  renderCockpitRegistry,
  renderGatesLedger,
  renderPackageCatalog,
} from '../../../checks/lib/repo/docs-reference.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ctxSrc = readFileSync(join(ROOT, 'checks', 'verify', 'context.ts'), 'utf8')
const gatesArray = (ctxSrc.match(/const gates = \[([^\]]+)\]/)?.[1] ?? '')
  .split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean)

test('三份参考生成物连续两次渲染逐字节一致（确定性，无时间戳噪声）', () => {
  assert.equal(renderPackageCatalog(ROOT), renderPackageCatalog(ROOT))
  assert.equal(renderCockpitRegistry(ROOT), renderCockpitRegistry(ROOT))
  assert.equal(renderGatesLedger(ROOT), renderGatesLedger(ROOT))
})

test('真仓合同：三份参考生成物与 commands.md 均与源码/package.json 同步', () => {
  assert.deepEqual(packageCatalogProblems(ROOT), [])
  assert.deepEqual(cockpitRegistryProblems(ROOT), [])
  assert.deepEqual(gatesLedgerProblems(ROOT, gatesArray), [])
  assert.deepEqual(commandsDocProblems(ROOT), [])
})

test('package catalog 的 Node 范围在 GFM 表格中只做单次竖线转义', () => {
  const line = renderPackageCatalog(ROOT).split('\n').find(item => item.startsWith('| Node 范围'))
  assert.ok(line !== undefined, 'package catalog 缺 Node 范围行')
  assert.ok(line.includes('^24.22.3 \\|\\| >=26.13.1'), 'Node 范围应保留单次竖线转义')
  assert.ok(!line.includes('\\\\|'), 'Node 范围被重复转义——GFM 仍会拆开单元格')
})

test('gates-ledger 每个门禁都有实现归属与断言摘要（头注缩进/格式漂移 = 红）', () => {
  const missing = renderGatesLedger(ROOT).split('\n')
    .filter(line => line.startsWith('| `') && line.includes('| — | — |'))
  assert.deepEqual(missing, [],
    '至少一道门禁的源码头注没被识别（实现/摘要为 —）——修正 `// ── <gate>（摘要）──` 头注或解析器缩进规则')
})

test('commands.md 双向校验反证：漏脚本 / 多出幽灵脚本均判红', () => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-ref-cmd-'))
  try {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { verify: 'x', test: 'y' } }))
    mkdirSync(join(dir, 'docs', 'reference'), { recursive: true })
    const doc = join(dir, 'docs', 'reference', 'commands.md')
    writeFileSync(doc, '| 命令 | 说明 |\n|---|---|\n| `pnpm verify` | ok |\n| `pnpm test` | ok |\n')
    assert.deepEqual(commandsDocProblems(dir), [])

    writeFileSync(doc, '| 命令 | 说明 |\n|---|---|\n| `pnpm verify` | ok |\n')
    assert.ok(commandsDocProblems(dir).some(p => p.includes('pnpm test')), '漏脚本必须判红')

    writeFileSync(doc, '| 命令 | 说明 |\n|---|---|\n| `pnpm verify` | ok |\n| `pnpm test` | ok |\n| `pnpm ghost` | bad |\n')
    assert.ok(commandsDocProblems(dir).some(p => p.includes('pnpm ghost')), '多出幽灵脚本必须判红')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cockpitRegistryProblems 边缘矩阵：未登记/嵌套/重名/空格路径/文件 symlink 必红，node_modules 与目录 symlink 忽略', () => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-ref-cockpit-'))
  try {
    const pack = join(dir, 'packages', 'deep-research-pack')
    const baseMod = join(pack, 'src', 'lib', 'base.ts')
    mkdirSync(join(pack, 'src', 'client'), { recursive: true })
    mkdirSync(join(pack, 'src', 'lib'), { recursive: true })
    writeFileSync(baseMod, '// base module\nexport const base = 1\n')
    const regPath = join(dir, 'docs', 'reference', 'cockpit-registry.generated.md')
    mkdirSync(join(dir, 'docs', 'reference'), { recursive: true })
    writeFileSync(regPath, renderCockpitRegistry(dir))
    assert.deepEqual(cockpitRegistryProblems(dir), [])

    // 正控：node_modules 与目录 symlink 被忽略，不得报漂移
    mkdirSync(join(pack, 'src', 'client', 'node_modules', 'pkg'), { recursive: true })
    writeFileSync(join(pack, 'src', 'client', 'node_modules', 'pkg', 'ignored.ts'), 'export const x = 1\n')
    const externalDir = join(dir, 'external-dir')
    mkdirSync(externalDir, { recursive: true })
    writeFileSync(join(externalDir, 'ignored-dir.ts'), 'export const y = 1\n')
    symlinkSync(externalDir, join(pack, 'src', 'client', 'linked-dir'), 'dir')
    assert.deepEqual(cockpitRegistryProblems(dir), [], 'node_modules 与目录 symlink 必须忽略')

    // 负控：逐类注入未登记模块（根目录 / 嵌套 client / 重名 basename / 嵌套 lib / 空格路径 / 文件 symlink）
    const cases: ReadonlyArray<readonly [string, () => string]> = [
      ['root-lib', () => {
        const p = join(pack, 'src', 'lib', 'extra.ts')
        writeFileSync(p, '// extra\nexport const e = 1\n')
        return 'src/lib/extra.ts'
      }],
      ['nested-client', () => {
        mkdirSync(join(pack, 'src', 'client', 'research-status'), { recursive: true })
        const p = join(pack, 'src', 'client', 'research-status', 'view.ts')
        writeFileSync(p, '// view\nexport const v = 1\n')
        return 'src/client/research-status/view.ts'
      }],
      ['duplicate-basename', () => {
        mkdirSync(join(pack, 'src', 'client', 'other-status'), { recursive: true })
        const p = join(pack, 'src', 'client', 'other-status', 'view.ts')
        writeFileSync(p, '// dup view\nexport const v = 2\n')
        return 'src/client/other-status/view.ts'
      }],
      ['nested-lib', () => {
        mkdirSync(join(pack, 'src', 'lib', 'nested'), { recursive: true })
        const p = join(pack, 'src', 'lib', 'nested', 'helper.ts')
        writeFileSync(p, '// helper\nexport const h = 1\n')
        return 'src/lib/nested/helper.ts'
      }],
      ['spaced-dir', () => {
        mkdirSync(join(pack, 'src', 'client', 'research status'), { recursive: true })
        const p = join(pack, 'src', 'client', 'research status', 'spaced.ts')
        writeFileSync(p, '// spaced\nexport const s = 1\n')
        return 'src/client/research status/spaced.ts'
      }],
      ['file-symlink', () => {
        const target = join(dir, 'outside-mod.ts')
        writeFileSync(target, '// outside\nexport const o = 1\n')
        const link = join(pack, 'src', 'client', 'linked.ts')
        symlinkSync(target, link, 'file')
        return 'src/client/linked.ts'
      }],
    ]
    for (const [label, inject] of cases) {
      const rel = inject()
      const problems = cockpitRegistryProblems(dir)
      assert.ok(problems.some(p => p.includes(rel)), `${label} 注入未登记模块必须报红：${JSON.stringify(problems)}`)
      writeFileSync(regPath, renderCockpitRegistry(dir))
      assert.deepEqual(cockpitRegistryProblems(dir), [], `${label} 重生成后必须回绿`)
    }

    // 负控：内容篡改（非漏登记漂移）
    writeFileSync(regPath, `${readFileSync(regPath, 'utf8')}\n<!-- stale-probe -->\n`)
    assert.ok(cockpitRegistryProblems(dir).some(p => p.includes('漂移')), '内容篡改必须报漂移')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
