// type-escape-ledger.test.ts — 逐 occurrence 类型逃逸账本、元数据与只降不升棘轮。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareTypeEscapeLedgers,
  evaluateTypeEscapeRatchet,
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

test('当前工作树逐条命中类型逃逸账本，且不存在 stale 豁免', { timeout: 60_000 }, () => {
  assert.deepEqual(verifyTypeEscapeLedger(ROOT), [])
  const current = readTypeEscapeLedger(ROOT)
  assert.ok(current.waivers.length > 0, '类型逃逸账本不得为空（防空语料）')
  for (const waiver of current.waivers) {
    assert.ok(waiver.reason.trim() !== '', `${waiver.file} 缺 reason`)
    assert.ok(waiver.owner.trim() !== '', `${waiver.file} 缺 owner`)
    assert.ok(waiver.approvedBy.trim() !== '', `${waiver.file} 缺 approvedBy`)
  }
})

test('扫描器覆盖括号/联合/交叉/尖括号/as (unknown) as T 且不误伤正常类型收窄', () => {
  const text = [
    'const a = x as any',
    'const b = x as unknown as string',
    'const c = x as { readonly a?: string }',
    'const d = x as never',
    'const e = x as (any)',
    'const f = x as (string | { a: number })',
    'const g = x as Base & { b: string }',
    'const h = <any>x',
    'const i = x as (unknown) as string',
    'const j = (<unknown>x) as string',
    'const ok = x as string',
    'const okUnion = x as string | number',
  ].join('\n')
  const found = findTypeEscapeOccurrences('src/example.ts', text)
  assert.deepEqual(found.map(item => item.line), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.ok(found.every(item => item.fingerprint.length === 64))
})

test('扫描器拦截作用域内泛型断言（as T / <T>x / 嵌套闭包），不误伤同名具体类型', () => {
  const text = [
    'function stubAs<T>(partial: Partial<T>): T { return partial as T }',
    'const arrow = <U,>(x: Partial<U>) => x as (U)',
    'class Box { cast<V>(x: unknown): V | null { return x as V | null } }',
    'function angle<W>(x: unknown): W { return <W>x }',
    'function nested<Outer>(x: unknown) { return () => x as Outer }',
    'function arrayEsc<A>(x: unknown): A[] { return x as A[] }',
    'function tupleEsc<B>(x: unknown): [B] { return x as [B] }',
    'function readonlyEsc<C>(x: unknown): readonly C[] { return x as readonly C[] }',
    'function indexedEsc<D>(x: unknown): D["k"] { return x as D["k"] }',
    'class StaticScope<S> { static make(x: unknown) { interface S { ok: true } return x as S } }',
    'function shadowed<R>(x: unknown) { type R = string; return x as R }',
    'interface T { readonly ok: boolean }',
    'const okConcrete = (x: unknown) => x as T',
    'const okNamed = (x: unknown) => x as Foo',
  ].join('\n')
  const found = findTypeEscapeOccurrences('src/generic-escape.ts', text)
  assert.deepEqual(found.map(item => item.line), [1, 2, 3, 4, 5, 6, 7, 8, 9])
})

test('seamCaps 严格棘轮：低于上限也必须报红以逼迫同 diff 下调', () => {
  const root = mkdtempSync(join(tmpdir(), 'type-escape-seam-down-'))
  try {
    for (const dir of ['packages/deep-research-pack/src/client/contract', 'mcp/src', 'mcp/tests', 'checks', 'probes', 'tools', 'tests']) {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'ok.ts'), 'export const ok = 1\n')
    }
    writeFileSync(join(root, 'packages/deep-research-pack/src/client/contract/dsh-seam.ts'), 'export const seam = (x: unknown) => x as any\n')
    const red = verifyTypeEscapeLedger(root, ledger({ seamCaps: { 'src/client/contract/dsh-seam.ts': 2 }, waivers: [] }))
    assert.ok(red.some(issue => issue.includes('1 < seamCaps 2')), `seamCaps 下调缺失未报红，实得 ${JSON.stringify(red)}`)
    assert.deepEqual(verifyTypeEscapeLedger(root, ledger({ seamCaps: { 'src/client/contract/dsh-seam.ts': 1 }, waivers: [] })), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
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

test('五个永久零豁免区（mcp/src、mcp/tests、checks、probes、tools）出现类型逃逸必红，清零后全绿', () => {
  const zeroWaiverDirs = ['mcp/src', 'mcp/tests', 'checks', 'probes', 'tools'] as const
  const root = mkdtempSync(join(tmpdir(), 'type-escape-zero-waiver-'))
  try {
    mkdirSync(join(root, 'packages', 'deep-research-pack', 'src'), { recursive: true })
    mkdirSync(join(root, 'tests'), { recursive: true })
    writeFileSync(join(root, 'packages', 'deep-research-pack', 'src', 'ok.ts'), 'export const ok = 1\n')
    writeFileSync(join(root, 'tests', 'ok.ts'), 'export const ok = 1\n')
    for (const dir of zeroWaiverDirs) {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'ok.ts'), 'export const ok = 1\n')
    }
    const emptyLedger: TypeEscapeLedger = { version: 4, seamCaps: {}, waivers: [] }
    for (const dir of zeroWaiverDirs) {
      const badFile = join(root, dir, 'bad.ts')
      writeFileSync(badFile, 'export const bad = (x: unknown) => x as (string | { a?: string })\n')
      const red = verifyTypeEscapeLedger(root, emptyLedger)
      assert.ok(red.some(issue => issue.includes(`${dir}/bad.ts`)), `${dir} 逃逸必须报红，实得 ${JSON.stringify(red)}`)
      rmSync(badFile)
    }
    assert.deepEqual(verifyTypeEscapeLedger(root, emptyLedger), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('evaluateTypeEscapeRatchet 缺失基线默认 fail-closed，显式 allowMissingBase 才放行', () => {
  const missingRev = '0'.repeat(40)
  const current = { ledger: ledger() }
  const closed = evaluateTypeEscapeRatchet({
    baseRev: missingRev,
    allowMissingBase: false,
    base: null,
    current,
  })
  assert.equal(closed.ok, false)
  assert.equal(closed.exitCode, 1)
  assert.match(closed.message, /fail-closed/)
  const bypassed = evaluateTypeEscapeRatchet({
    baseRev: missingRev,
    allowMissingBase: true,
    base: null,
    current,
  })
  assert.equal(bypassed.ok, true)
  assert.equal(bypassed.exitCode, 0)
  const missingCurrent = evaluateTypeEscapeRatchet({
    baseRev: 'HEAD',
    allowMissingBase: true,
    base: null,
    current: null,
  })
  assert.equal(missingCurrent.ok, false)
  assert.equal(missingCurrent.exitCode, 1)
})
