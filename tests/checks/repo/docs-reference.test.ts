// docs-reference.test.ts — docs/reference 生成物确定性、新鲜度与 commands.md 双向校验（keyless 纯 fs）。
//
// 反证（红先行）：在临时副本中破坏生成物正文或删除 commands.md 一条脚本行 → 判据必红；
// 补齐/重生成 → 绿。真实仓库合同由本测试与 verify 门禁双守。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  cockpitRegistryProblems,
  commandsDocProblems,
  escapeRateLedgerProblems,
  gatesLedgerProblems,
  packageCatalogProblems,
  renderCockpitRegistry,
  renderEscapeLedger,
  renderGatesLedger,
  renderPackageCatalog,
} from '../../../checks/lib/repo/docs-reference.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ctxSrc = readFileSync(join(ROOT, 'checks', 'verify', 'context.ts'), 'utf8')
const gatesArray = (ctxSrc.match(/const gates = \[([^\]]+)\]/)?.[1] ?? '')
  .split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean)

test('参考生成物（三份 generated + escape-rate-ledger）连续两次渲染逐字节一致（确定性，无时间戳噪声）', () => {
  assert.equal(renderPackageCatalog(ROOT), renderPackageCatalog(ROOT))
  assert.equal(renderCockpitRegistry(ROOT), renderCockpitRegistry(ROOT))
  assert.equal(renderGatesLedger(ROOT), renderGatesLedger(ROOT))
  assert.equal(renderEscapeLedger(ROOT), renderEscapeLedger(ROOT))
})

test('真仓合同：三份参考生成物与 commands.md 均与源码/package.json 同步', () => {
  assert.deepEqual(packageCatalogProblems(ROOT), [])
  assert.deepEqual(cockpitRegistryProblems(ROOT), [])
  assert.deepEqual(gatesLedgerProblems(ROOT, gatesArray), [])
  assert.deepEqual(commandsDocProblems(ROOT), [])
  assert.deepEqual(escapeRateLedgerProblems(ROOT), [])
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

test('escape-rate-ledger 生成物反证：JSON 漂移 / 文档漂移 / 坏 JSON / 缺件均判红', () => {
  const dir = mkdtempSync(join(tmpdir(), 'docs-ref-escape-'))
  try {
    const ledgerPath = join(dir, 'tests', 'fixtures', 'escape-ledger', 'ledger.json')
    const docPath = join(dir, 'docs', 'reference', 'escape-rate-ledger.md')
    mkdirSync(join(dir, 'tests', 'fixtures', 'escape-ledger'), { recursive: true })
    mkdirSync(join(dir, 'docs', 'reference'), { recursive: true })
    const ledgerText = readFileSync(join(ROOT, 'tests', 'fixtures', 'escape-ledger', 'ledger.json'), 'utf8')
    const docText = readFileSync(join(ROOT, 'docs', 'reference', 'escape-rate-ledger.md'), 'utf8')
    writeFileSync(ledgerPath, ledgerText)
    writeFileSync(docPath, docText)
    assert.deepEqual(escapeRateLedgerProblems(dir), [])

    // 改 JSON 却不同步文档 → 判红（docs:check 的同一红路径）
    writeFileSync(ledgerPath, ledgerText.replace('"denominatorKind": "commits"', '"denominatorKind": "runs"'))
    assert.ok(escapeRateLedgerProblems(dir).some(p => p.includes('漂移')), 'JSON 漂移必须红')

    // 文档正文被手改 → 判红
    writeFileSync(ledgerPath, ledgerText)
    writeFileSync(docPath, `${docText}\n手改一行\n`)
    assert.ok(escapeRateLedgerProblems(dir).some(p => p.includes('漂移')), '文档漂移必须红')

    // 坏 JSON → fail-loud（不是抛栈）
    writeFileSync(ledgerPath, '{broken')
    assert.ok(escapeRateLedgerProblems(dir).some(p => p.includes('非法 JSON')), '坏 JSON 必须红')

    // 缺件 → 判红
    writeFileSync(ledgerPath, ledgerText)
    rmSync(docPath)
    assert.ok(escapeRateLedgerProblems(dir).some(p => p.includes('缺席')), '文档缺席必须红')
    rmSync(ledgerPath)
    assert.ok(escapeRateLedgerProblems(dir).some(p => p.includes('缺席')), '台账缺席必须红')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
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
