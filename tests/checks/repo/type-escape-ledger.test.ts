// type-escape-ledger.test.ts — 逐 occurrence 类型逃逸账本、元数据与只降不升棘轮。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareTypeEscapeLedgers,
  findTypeEscapeOccurrences,
  readTypeEscapeLedger,
  verifyTypeEscapeLedger,
  type TypeEscapeLedger,
} from '../../../checks/lib/repo/type-escape-ledger.ts'

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..', '..')
const FINGERPRINT_A = 'a'.repeat(64)
const FINGERPRINT_B = 'b'.repeat(64)

function ledger(overrides: Partial<TypeEscapeLedger> = {}): TypeEscapeLedger {
  return {
    version: 4,
    seamCaps: { 'src/client/contract/dsh-seam.ts': 5 },
    waivers: [{
      file: 'src/client/apply.ts',
      fingerprint: FINGERPRINT_A,
      reason: 'test reason',
      owner: 'repo-maintainers',
      expiresAt: '2027-06-30',
      approvedBy: 'test-approver',
    }],
    ...overrides,
  }
}

test('当前工作树逐条命中类型逃逸账本，且不存在 stale 豁免', () => {
  assert.deepEqual(verifyTypeEscapeLedger(ROOT), [])
  const current = readTypeEscapeLedger(ROOT)
  assert.ok(current.waivers.length > 0, '类型逃逸账本不得为空（防空语料）')
  for (const waiver of current.waivers) {
    assert.ok(waiver.reason.trim() !== '', `${waiver.file} 缺 reason`)
    assert.ok(waiver.owner.trim() !== '', `${waiver.file} 缺 owner`)
    assert.ok(waiver.approvedBy.trim() !== '', `${waiver.file} 缺 approvedBy`)
  }
})

test('扫描器覆盖四类类型逃逸且不误伤正常类型收窄', () => {
  const text = [
    'const a = x as any',
    'const b = x as unknown as string',
    'const c = x as { readonly a?: string }',
    'const d = x as never',
    'const ok = x as string',
  ].join('\n')
  const found = findTypeEscapeOccurrences('src/example.ts', text)
  assert.equal(found.length, 4)
  assert.deepEqual(found.map(item => item.line), [1, 2, 3, 4])
  assert.ok(found.every(item => item.fingerprint.length === 64))
})

test('只降不升：新增 occurrence、提高 seam cap、延长到期日都必须红', () => {
  const base = ledger()
  assert.deepEqual(compareTypeEscapeLedgers(base, base), [])
  const added = ledger({
    waivers: [...base.waivers, { ...base.waivers[0]!, fingerprint: FINGERPRINT_B }],
  })
  assert.ok(compareTypeEscapeLedgers(base, added).some(issue => issue.includes('新增类型逃逸豁免')))
  const raised = ledger({ seamCaps: { 'src/client/contract/dsh-seam.ts': 6 } })
  assert.ok(compareTypeEscapeLedgers(base, raised).some(issue => issue.includes('seamCaps 只能下降')))
  const extended = ledger({
    waivers: [{ ...base.waivers[0]!, expiresAt: '2027-12-31' }],
  })
  assert.ok(compareTypeEscapeLedgers(base, extended).some(issue => issue.includes('到期日被延长')))
})

test('读取账本：缺 reason/owner/approvedBy 或过期即 fail-loud', () => {
  const root = mkdtempSync(join(tmpdir(), 'type-escape-ledger-'))
  try {
    mkdirSync(join(root, 'checks'))
    const base = ledger()
    writeFileSync(join(root, 'checks', 'type-escape-baseline.json'), JSON.stringify({
      ...base,
      waivers: [{ ...base.waivers[0]!, reason: '' }],
    }))
    assert.throws(() => readTypeEscapeLedger(root), /缺 reason/)
    writeFileSync(join(root, 'checks', 'type-escape-baseline.json'), JSON.stringify({
      ...base,
      waivers: [{ ...base.waivers[0]!, expiresAt: '2000-01-01' }],
    }))
    assert.throws(() => readTypeEscapeLedger(root), /已过期/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('mcp/src 纳入永久零逃逸守卫：出现类型逃逸必红，清零后全绿且不需新增豁免', () => {
  const root = mkdtempSync(join(tmpdir(), 'type-escape-mcp-'))
  try {
    mkdirSync(join(root, 'packages', 'deep-research-pack', 'src'), { recursive: true })
    mkdirSync(join(root, 'mcp', 'src'), { recursive: true })
    mkdirSync(join(root, 'tests'), { recursive: true })
    writeFileSync(join(root, 'packages', 'deep-research-pack', 'src', 'ok.ts'), 'export const ok = 1\n')
    writeFileSync(join(root, 'tests', 'ok.ts'), 'export const ok = 1\n')
    writeFileSync(join(root, 'mcp', 'src', 'bad.ts'), 'export const bad = (x: unknown) => (x as { a?: string }).a\n')
    const emptyLedger: TypeEscapeLedger = { version: 4, seamCaps: {}, waivers: [] }
    const red = verifyTypeEscapeLedger(root, emptyLedger)
    assert.ok(red.some(issue => issue.includes('mcp/src/bad.ts')), `mcp/src 逃逸必须报红，实得 ${JSON.stringify(red)}`)

    writeFileSync(join(root, 'mcp', 'src', 'bad.ts'), 'export const good = (x: unknown) => typeof x === "string" ? x : ""\n')
    assert.deepEqual(verifyTypeEscapeLedger(root, emptyLedger), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
