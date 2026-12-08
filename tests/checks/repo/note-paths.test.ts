// note-paths 回归 — Agent Note 现在时段路径合同的 keyless 断言；判据核心 = checks/lib/repo/note-paths.mjs。
//
// 覆盖边界（每个被纳入 / 被排除的形态各一条；负例即反证记录）：
//   纳入：Problem / Decision / Consequences / bespoke 决策节 / 残余风险 里的反引号路径必须可解析；
//   排除：历史证据节（闭集五个 + 带日期 + 记录性质）不读；负知识句宾语不判；裸目录 / `…` / 运行区前缀 /
//         无扩展名且父目录在 的 token 不是文件主张；盘上在、vendor 前缀在、补扩展名在、搬家簿终点在 → 绿；
//   判红：现在时段死路径、退役根文件且簿未登记（文案点名「搬家簿未登记」）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRedirectMap, notePathProblems, pathExistsForDoc } from '../../../checks/lib/repo/note-paths.mjs'

const HEAD = '# Agent Note: x\n\nStatus: implemented\n\n'
function fixture(build: (root: string) => void): string {
  const root = mkdtempSync(join(tmpdir(), 'note-paths-'))
  build(root)
  return root
}
const note = (body: string) => ({ rel: 'notes/implemented/process/2026-01-01-x.md', text: HEAD + body })
const touch = (root: string, rel: string): void => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), 'x\n') }

test('现在时段：Problem / Decision / Consequences / bespoke 节 / 残余风险 里的路径都必须可解析', () => {
  const root = fixture((r) => { touch(r, 'checks/a.mjs'); touch(r, 'checks/deep/b.mjs') })
  const good = note([
    '## Problem', '读 `checks/a.mjs`。', '',
    '## Decision', '读 `checks/deep/b.mjs`；补扩展名 `checks/a`。', '',
    '## 判据形状', 'bespoke 节也是现在时：`checks/a.mjs`。', '',
    '## Consequences', '`checks/a.mjs` 仍在。', '',
    '## 残余风险', '`checks/deep/b.mjs`。',
  ].join('\n'))
  assert.deepEqual(notePathProblems({ root, files: [good], redirectMap: new Map() }).problems, [])
  const bad = note(['## Decision', '死路径 `checks/__gone__.mjs`。'].join('\n'))
  const out = notePathProblems({ root, files: [bad], redirectMap: new Map() })
  assert.equal(out.problems.length, 1)
  const firstProblem = out.problems[0]
  assert.ok(firstProblem !== undefined)
  assert.match(firstProblem, /2026-01-01-x\.md:6 .*checks\/__gone__\.mjs 不存在/)
  assert.equal(out.stats.presentChecked, 1)
})

test('历史证据节不读：五个闭集节 + 带日期节 + 记录性质节，死路径也不红', () => {
  const root = fixture(() => {})
  const rows = [
    ['## Alternatives considered', 'X'], ['## Testing', 'X'], ['## Verification', 'X'], ['## Deferred', 'X'], ['## Related', 'X'],
    ['## 复核轮（2026-09-25 二轮）', 'X'], ['## 实施记录（Stage 0）', 'X'],
  ]
  const text = rows.map(([h, b]) => `${h}\n${b} 死路径 \`checks/__gone__.mjs\`。`).join('\n\n')
  const out = notePathProblems({ root, files: [note(text)], redirectMap: new Map() })
  assert.deepEqual(out.problems, [])
  assert.equal(out.stats.presentChecked, 0, '历史节的 token 不计入现在时段')
})

test('负知识句的宾语不判：废除 / 删除 / 反例 / → 红 的句子里的死路径放行', () => {
  const root = fixture(() => {})
  const text = ['## Decision',
    '- 废除静态 `tests/fixtures/__old__/oracle.json` 与脚本 `dev/__gone__.mjs`。',
    '- `tests/__bad__.test.mjs` 旧后缀红（反例）。',
    '- 新增资产不登记即红（`scripts/__bad-name__.mjs` → registry 红）。',
  ].join('\n')
  assert.deepEqual(notePathProblems({ root, files: [note(text)], redirectMap: new Map() }).problems, [])
})

test('不是文件主张的形态放行：裸目录 / … 省略 / 运行区前缀 / 无扩展名且父目录在', () => {
  const root = fixture((r) => { mkdirSync(join(r, 'tools'), { recursive: true }); mkdirSync(join(r, 'checks/dev'), { recursive: true }) })
  const text = ['## Decision',
    '- 裸目录 `scripts/lib/`、省略 `packages/.../workspace/`。',
    '- 运行区 `research-workspace/AGENTS.md`、`runtime/x.json`、`final/readable.md`。',
    '- 符号/边界：`tools/post-execute`（父目录在）、`checks/dev`（父目录在）。',
  ].join('\n')
  const out = notePathProblems({ root, files: [note(text)], redirectMap: new Map() })
  assert.deepEqual(out.problems, [])
})

test('无扩展名且父目录不在、簿里也没有 → 红（真死引用不被「无扩展名」放过）', () => {
  const root = fixture(() => {})
  const out = notePathProblems({ root, files: [note('## Decision\n读 `docs/__nope__/30`。')], redirectMap: new Map() })
  assert.equal(out.problems.length, 1)
})

test('搬家簿：终点在盘上即解析并计入 ledgerHits；退役根文件簿未登记 → 红且点名「搬家簿未登记」', () => {
  const root = fixture((r) =>{  touch(r, 'checks/lib/new.mjs') })
  const ledger = fixture((r) => {
    mkdirSync(join(r, 'checks'), { recursive: true })
    writeFileSync(join(r, 'checks/test-path-redirects.json'), JSON.stringify({ redirects: [
      { from: 'scripts/lib/old.mjs', to: 'checks/lib/new.mjs', reason: 'x' },
    ] }))
  })
  const map = loadRedirectMap(ledger) as Map<string, string>
  const ok = notePathProblems({ root, files: [note('## Decision\n读 `scripts/lib/old.mjs`。')], redirectMap: map })
  assert.deepEqual(ok.problems, [])
  assert.equal(ok.stats.ledgerHits, 1)
  const bad = notePathProblems({ root, files: [note('## Decision\n读 `scripts/__unreg__.mjs`。')], redirectMap: map })
  assert.equal(bad.problems.length, 1)
  const firstBad = bad.problems[0]
  assert.ok(firstBad !== undefined)
  assert.match(firstBad, /退役根名 `scripts\/__unreg__\.mjs`.*搬家簿未登记/)
  // 损坏账本 → 空表（fail-closed，不 throw）
  const corrupt = fixture((r) => { mkdirSync(join(r, 'checks'), { recursive: true }); writeFileSync(join(r, 'checks/test-path-redirects.json'), '{bad') })
  assert.equal(loadRedirectMap(corrupt).size, 0)
})

test('pathExistsForDoc：仓根 / vendor 前缀 / 补扩展名 / 文档相对 / 构建产物 / 显式豁免 六种解析各一条', () => {
  const root = fixture((r) => { touch(r, 'checks/a.mjs'); touch(r, 'vendor/dsh/x/y.md'); touch(r, 'docs/guides/run-ops.md') })
  assert.equal(pathExistsForDoc(root, 'checks/a.mjs', 'docs/guides/run-ops.md'), true)
  assert.equal(pathExistsForDoc(root, 'x/y.md', 'docs/guides/run-ops.md'), true, 'vendor/dsh 前缀')
  assert.equal(pathExistsForDoc(root, 'checks/a', 'docs/guides/run-ops.md'), true, '补 .mjs')
  assert.equal(pathExistsForDoc(root, 'run-ops.md', 'docs/guides/run-ops.md'), true, '文档目录相对')
  assert.equal(pathExistsForDoc(root, 'packages/deep-research-pack/lib/client.js', 'docs/guides/run-ops.md'), true, '构建产物')
  assert.equal(pathExistsForDoc(root, 'tools/harness-home', 'docs/guides/run-ops.md', new Set(['tools/harness-home'])), true, '显式豁免')
  assert.equal(pathExistsForDoc(root, 'checks/__none__.mjs', 'docs/guides/run-ops.md'), false)
})
