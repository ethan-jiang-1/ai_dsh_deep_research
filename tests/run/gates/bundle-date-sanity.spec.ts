// bundle-date-sanity 回归 — run bundle 未来日期检查（keyless 纯函数；CLI 壳 = run-accept.ts）。
// 反证：evidence retrieved_at 未来 / journal 行首未来 / question 行首未来各一条；正文未来年份不误报。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { futureDateFindings } from '../../../checks/lib/gates/bundle-date-sanity.ts'

const NOW = Date.UTC(2026, 9, 20, 12, 0, 0) // 2026-10-20T12:00Z

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-date-'))
  onTestFinished(() =>{  rmSync(dir, { recursive: true, force: true }) })
  mkdirSync(join(dir, 'evidence'), { recursive: true })
  return dir
}

test('futureDateFindings：evidence retrieved_at 未来 → 红；过去/无日期 → 绿', () => {
  const dir = fixture()
  writeFileSync(join(dir, 'evidence', 'past.md'), '---\nretrieved_at: 2026-10-19\n---\n\n# past\n')
  assert.deepEqual(futureDateFindings(dir, { now: NOW }), [])
  writeFileSync(join(dir, 'evidence', 'future.md'), '---\nretrieved_at: 2026-11-02\n---\n\n# future\n')
  const findings = futureDateFindings(dir, { now: NOW })
  assert.equal(findings.length, 1)
  assert.ok(findings[0] !== undefined)
  assert.equal(findings[0].field, 'retrieved_at')
  assert.match(findings[0].file, /evidence\/future\.md$/)
})

test('futureDateFindings：journal/question 行首日期未来 → 红；正文未来年份不误报', () => {
  const dir = fixture()
  writeFileSync(join(dir, 'journal.md'), '## 2026-10-20 立项\n\n- 2026-10-20 记账\n\n预测 2027 年市场会增长。\n')
  writeFileSync(join(dir, 'question.md'), '- 2026-10-20 HITL1\n\n时间线到 2027-12-31。\n')
  assert.deepEqual(futureDateFindings(dir, { now: NOW }), [])
  writeFileSync(join(dir, 'journal.md'), '## 2026-11-02 立项\n')
  writeFileSync(join(dir, 'question.md'), '- 2026-11-02 HITL2 拍板\n')
  const findings = futureDateFindings(dir, { now: NOW })
  assert.equal(findings.length, 2)
  assert.deepEqual(findings.map(f => f.file).sort((a, b) => a.localeCompare(b)), ['journal.md', 'question.md'])
})

test('futureDateFindings：容忍 1 天（跨时区/跨午夜），13 天仍红', () => {
  const dir = fixture()
  writeFileSync(join(dir, 'evidence', 'next-day.md'), '---\nretrieved_at: 2026-10-21\n---\n')
  assert.deepEqual(futureDateFindings(dir, { now: NOW }), [])
  writeFileSync(join(dir, 'evidence', 'far.md'), '---\nretrieved_at: 2026-11-02\n---\n')
  assert.equal(futureDateFindings(dir, { now: NOW }).length, 1)
})

// 负例留证 2026-12-23：BUG-1186 / BUG-1201 — ISO 时间戳、BOM、* 列表与 symlink 证据卡/子目录上报。
test('BUG-1186: futureDateFindings accepts ISO timestamps, strips BOM, checks * bullets, and flags symlinked evidence cards', () => {
  const dir = fixture()
  const outDir = fixture()
  const evDir = join(dir, 'evidence')
  mkdirSync(evDir, { recursive: true })
  writeFileSync(join(evDir, 'e1.md'), '\uFEFF---\nretrieved_at: 2026-12-01T12:30:00Z\n---\nbody\n')
  const outside = join(outDir, 'secret.md')
  writeFileSync(outside, '---\nretrieved_at: 2026-10-19\n---\n')
  symlinkSync(outside, join(evDir, 'e2-link.md'))
  writeFileSync(join(dir, 'journal.md'), '* 2026-12-05 log entry\n')
  const findings = futureDateFindings(dir, { now: Date.parse('2026-10-20T00:00:00Z'), toleranceDays: 1 })
  assert.equal(findings.some(f => f.file.includes('e1.md') && f.date.startsWith('2026-12-01')), true)
  assert.equal(findings.some(f => f.file.includes('journal.md') && f.date === '2026-12-05'), true)
  assert.equal(findings.some(f => f.file.includes('e2-link.md')), true)
})

test('BUG-1201: symlinked evidence subdirectory is reported, not silently skipped', () => {
  const dir = fixture()
  const bundle = join(dir, 'drt_x'); mkdirSync(join(bundle, 'evidence'), { recursive: true })
  const outside = join(dir, 'outside'); mkdirSync(outside)
  writeFileSync(join(outside, 'e1.md'), '---\nretrieved_at: 2099-12-31T12:00:00Z\n---\nbody\n')
  symlinkSync(outside, join(bundle, 'evidence', 'sub'), 'dir')
  assert.equal(futureDateFindings(bundle).some(f => f.field === 'symlink'), true)

  const bundle2 = join(dir, 'drt_y'); mkdirSync(bundle2)
  symlinkSync(outside, join(bundle2, 'evidence'), 'dir')
  assert.equal(futureDateFindings(bundle2).some(f => f.field === 'symlink'), true)
})
