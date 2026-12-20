// acceptance-check 回归 — 收活判据三态求值（PASS / FAIL / UNVERIFIED，判不了永不静默放行）；
// 夹具 = tests/fixtures/review-aids/bundle-acceptance。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acceptanceCheck as rawAcceptanceCheck, acceptanceExitCode } from '../../../checks/lib/gates/acceptance-check.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const bundle = (name: string): string => join(HERE, '..', '..', 'fixtures', 'review-aids', name)
const B = bundle('bundle-acceptance')

interface AcceptanceVerdict {
  readonly criterion: string
  readonly status: 'PASS' | 'FAIL' | 'UNVERIFIED'
  readonly detail: string
}

interface AcceptanceResult {
  readonly verdicts: AcceptanceVerdict[]
  readonly summary: {
    readonly total: number
    readonly pass: number
    readonly fail: number
    readonly unverified: number
    readonly noCriteria: boolean
  }
}


const verdictAt = (r: AcceptanceResult, index: number): AcceptanceVerdict => {
  const verdict = r.verdicts[index]
  assert.ok(verdict !== undefined, `verdicts[${index}] must exist`)
  return verdict
}

// 收活验收判据机械求值器（DeerFlow acceptance_criteria keyless 移植）的单元反证：
// 模块缺席时本文件导入即红（先红后绿实录，2026-10-06）。三态语义钉 = PASS/FAIL/UNVERIFIED，
// 核心纪律 = 判不了的永不静默放行（notes/archived/architecture/2026-10-06-acceptance-criteria.md）。

test('file_exists：在场且非空 → PASS；缺席 → FAIL（缺席可判，不是 UNVERIFIED）', () => {
  const r = rawAcceptanceCheck(B, [
    { type: 'file_exists', path: 'evidence/full-card.md' },
    { type: 'file_exists', path: 'evidence/absent.md' },
  ])
  assert.equal(verdictAt(r, 0).status, 'PASS')
  assert.equal(verdictAt(r, 1).status, 'FAIL', '文件缺席是机械可判的失败——收活不许放行')
  assert.match(verdictAt(r, 1).detail, /缺席/)
})

test('file_exists：目录不算文件（目录 size>0 曾被判在场且非空）', () => {
  const r = rawAcceptanceCheck(B, [{ type: 'file_exists', path: 'evidence' }])
  assert.equal(verdictAt(r, 0).status, 'FAIL')
  assert.match(verdictAt(r, 0).detail, /不是普通文件/)
})

test('file_exists：空文件 → FAIL（在场≠达标，非空是判据一部分；夹具用 .txt——0 字节 .md 会撞 md-utf8-newline 门）', () => {
  const r = rawAcceptanceCheck(B, [{ type: 'file_exists', path: 'empty-artifact.txt' }])
  assert.equal(verdictAt(r, 0).status, 'FAIL')
  assert.match(verdictAt(r, 0).detail, /为空/)
})

test('file_contains：标记命中/不命中 → PASS/FAIL', () => {
  const r = rawAcceptanceCheck(B, [
    { type: 'file_contains', path: 'marker.md', needle: 'TASK-SOMETHING-DONE' },
    { type: 'file_contains', path: 'marker.md', needle: 'NEVER-WRITTEN' },
  ])
  assert.equal(verdictAt(r, 0).status, 'PASS')
  assert.equal(verdictAt(r, 1).status, 'FAIL')
})

test('frontmatter_fields：七字段齐 → PASS；缺字段 → FAIL 带缺失清单', () => {
  const SEVEN = ['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'source_tier', 'publisher']
  const r = rawAcceptanceCheck(B, [
    { type: 'frontmatter_fields', file: 'evidence/full-card.md', fields: SEVEN },
    { type: 'frontmatter_fields', file: 'evidence/thin-card.md', fields: SEVEN },
  ])
  assert.equal(verdictAt(r, 0).status, 'PASS')
  assert.equal(verdictAt(r, 1).status, 'FAIL')
  assert.match(verdictAt(r, 1).detail, /supports/, '缺失字段点名到判据详情')
})

test('UNVERIFIED 钉：未知判据形态 / 非对象 / 判据缺参 → UNVERIFIED 带原因，永不静默放行', () => {
  const r = rawAcceptanceCheck(B, [
    { type: 'numbers_match_source_page', file: 'evidence/full-card.md' },
    '不是对象',
    { type: 'file_exists' },
  ])
  assert.equal(verdictAt(r, 0).status, 'UNVERIFIED', '语义类判据机械判不了 = 第三态，不是跳过')
  assert.match(verdictAt(r, 0).detail, /永不静默放行/)
  assert.equal(verdictAt(r, 1).status, 'UNVERIFIED')
  assert.equal(verdictAt(r, 2).status, 'UNVERIFIED', '判据缺参（path）= 判据残缺非交付物失败——第三态，不是 FAIL 也不是静默')
  assert.match(verdictAt(r, 2).detail, /缺参/)
})

test('防空语料：零判据清单 → noCriteria=true 显式报告（无判据委派是缺陷形态，不静默全 PASS）', () => {
  const r = rawAcceptanceCheck(B, [])
  assert.equal(r.summary.noCriteria, true)
  assert.equal(r.summary.total, 0)
})

test('summary 计数对账：三态计数 = 判据总数', () => {
  const r = rawAcceptanceCheck(B, [
    { type: 'file_exists', path: 'evidence/full-card.md' },
    { type: 'file_exists', path: 'evidence/absent.md' },
    { type: 'whatever_custom', x: 1 },
  ])
  assert.equal(r.summary.pass, 1)
  assert.equal(r.summary.fail, 1)
  assert.equal(r.summary.unverified, 1)
  assert.equal(r.summary.total, 3)
})

// 负例留证 2026-11-11：BUG-057——修复前 CLI 求值后无条件 exit 0（FAIL/UNVERIFIED/零判据都同码）。
// 还原法 = CLI 改回 process.exit(0)。
test('CLI 退出码：全 PASS=0；FAIL / UNVERIFIED / noCriteria=1（收活不放行）', () => {
  const pass = rawAcceptanceCheck(B, [{ type: 'file_exists', path: 'evidence/full-card.md' }])
  assert.equal(acceptanceExitCode(pass.summary), 0)
  const fail = rawAcceptanceCheck(B, [{ type: 'file_exists', path: 'evidence/absent.md' }])
  assert.equal(acceptanceExitCode(fail.summary), 1, 'FAIL 不得与全绿同码')
  const unverified = rawAcceptanceCheck(B, [{ type: 'numbers_match_source_page', file: 'evidence/full-card.md' }])
  assert.equal(acceptanceExitCode(unverified.summary), 1, 'UNVERIFIED 不得静默放行')
  const noCriteria = rawAcceptanceCheck(B, [])
  assert.equal(acceptanceExitCode(noCriteria.summary), 1, '零判据是缺陷形态，不得 exit 0')
  const mixed = rawAcceptanceCheck(B, [
    { type: 'file_exists', path: 'evidence/full-card.md' },
    { type: 'file_exists', path: 'evidence/absent.md' },
  ])
  assert.equal(acceptanceExitCode(mixed.summary), 1, '有 PASS 也有 FAIL 仍不放行')
})

// 负例留证 2026-11-24：BUG-407——frontmatter_fields 自写正则只认 LF（`^---\n` + 逐字段 `^k:`），
// CRLF 文件必判缺全部字段；同仓 splitFrontmatter 已兼容 `\r?\n`。
// 红配方：把 splitFrontmatter 调用改回影子正则。
test('BUG-407：CRLF frontmatter 与 LF 同判（复用 splitFrontmatter 唯一正本）', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-crlf-'))
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\r\ntitle: test\r\nsource_url: https://example.com\r\n---\r\nbody\r\n', 'utf8')
    const r = rawAcceptanceCheck(dir, [{ type: 'frontmatter_fields', file: 'evidence/e1.md', fields: ['title', 'source_url'] }])
    assert.equal(verdictAt(r, 0).status, 'PASS', verdictAt(r, 0).detail)
    // 负控：真缺字段仍 FAIL（放宽不得变成永远 PASS）。
    writeFileSync(join(dir, 'evidence', 'e2.md'), '---\r\ntitle: test\r\n---\r\nbody\r\n', 'utf8')
    const miss = rawAcceptanceCheck(dir, [{ type: 'frontmatter_fields', file: 'evidence/e2.md', fields: ['title', 'source_url'] }])
    assert.equal(verdictAt(miss, 0).status, 'FAIL')
    assert.match(verdictAt(miss, 0).detail, /source_url/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-867——修复前 acceptance criterion 的 ../../../../package.json 直接 join 读
// bundle 外文件并可能 PASS；修复后 resolveContainedPath 判文件存在/内容/前检时一律 FAIL 路径越界。
test('BUG-867 acceptance-check：判据路径必须留在 bundle 内（../ 越界 FAIL）', () => {
  const outsideRel = '../../../../package.json'
  const r = rawAcceptanceCheck(B, [
    { type: 'file_exists', path: outsideRel },
    { type: 'file_contains', path: outsideRel, needle: '"name"' },
    { type: 'frontmatter_fields', file: outsideRel, fields: ['name'] },
  ])
  for (const i of [0, 1, 2]) {
    assert.equal(verdictAt(r, i).status, 'FAIL', `criterion ${i} 越界必须 FAIL`)
    assert.match(verdictAt(r, i).detail, /路径越界/, `criterion ${i} 必须点名路径越界`)
  }
})
