// receipt-repair 回归 —— delivered.json 旧形（present.path 指向 final 里的 HTML，不在终稿族）的窄修复。
// 反证：只允许改 present.path；gate/acceptedAt/version 等其它字段不能被动；其它坏形必须仍红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { decodeDeliveredReceipt, repairDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'

const badReceipt = {
  version: 1,
  slug: 'drt_thermo-fisher',
  acceptedAt: '2026-12-10T16:40:00+08:00',
  gate: { status: 'PASS', exit: 0 },
  present: {
    path: 'drt_thermo-fisher/final/report-v1.html',
    version: 1,
    callId: 'present-2026-12-10T16:40+08:00',
    files: ['drt_thermo-fisher/final/report-v1.html', 'drt_thermo-fisher/final/v1.md'],
  },
  final: { version: 1 },
  readable: { path: 'final/readable-v1.md' },
  audit: { critical: 0, sha256: 'no machine audit (install-only)' },
}

const repairInput = (overrides: Partial<{ text: string; bundleDir: string; finalVersions: readonly number[] }> = {}) => ({
  text: `${JSON.stringify(badReceipt, null, 2)}\n`,
  bundleDir: 'drt_thermo-fisher',
  finalVersions: [1],
  ...overrides,
})

test('repairDeliveredReceipt：现有旧形只把 present.path 归一为存在的 final/v1.md，并过了原解码器', () => {
  const out = repairDeliveredReceipt(repairInput())
  assert.equal(out.kind, 'repaired')
  if (out.kind !== 'repaired') return
  assert.equal(out.from, 'drt_thermo-fisher/final/report-v1.html')
  assert.equal(out.to, 'drt_thermo-fisher/final/v1.md')
  assert.equal(out.version, 1)

  assert.equal(decodeDeliveredReceipt(badReceipt).ok, false, '负例：原样坏回执必须仍被判红')
  const fixed = JSON.parse(out.text) as typeof badReceipt
  assert.equal(decodeDeliveredReceipt(fixed).ok, true, '修复后的回执必须能过 decodeDeliveredReceipt')
  assert.deepEqual(
    { ...fixed, present: { ...fixed.present, path: badReceipt.present.path } },
    badReceipt,
    '只改 present.path；其他字段与值不得改',
  )
})

test('repairDeliveredReceipt：已经合法的回执是 already-valid（照旧不写）', () => {
  const good = { ...badReceipt, present: { ...badReceipt.present, path: 'drt_thermo-fisher/final/v1.md' } }
  const out = repairDeliveredReceipt(repairInput({ text: JSON.stringify(good) }))
  assert.equal(out.kind, 'already-valid')
})

test('repairDeliveredReceipt：坏 JSON / 非 path 解码错 / version 无现存 final 都 unrepairable', () => {
  assert.equal(repairDeliveredReceipt(repairInput({ text: '{not-json' })).kind, 'unrepairable')

  const badGate = { ...badReceipt, gate: { status: 'FAIL', exit: 1 } }
  assert.equal(repairDeliveredReceipt(repairInput({ text: JSON.stringify(badGate) })).kind, 'unrepairable')

  assert.equal(repairDeliveredReceipt(repairInput({ finalVersions: [] })).kind, 'unrepairable')

  const badVersion = { ...badReceipt, present: { ...badReceipt.present, version: 99 }, final: { ...badReceipt.final, version: 99 } }
  assert.equal(repairDeliveredReceipt(repairInput({ text: JSON.stringify(badVersion) })).kind, 'unrepairable')
})

test('repairDeliveredReceipt：bundleDir 的 slug 必须与回执 slug 对得上，不能拿别的 bundle 顶', () => {
  assert.equal(repairDeliveredReceipt(repairInput({ bundleDir: 'drt_other' })).kind, 'unrepairable')
  assert.equal(repairDeliveredReceipt(repairInput({ bundleDir: '../escape' })).kind, 'unrepairable')
})

test('repairDeliveredReceipt：present.version 缺失时回落到 final.version；archive 前缀也按原样保留', () => {
  const { present: { version: _v, ...presentRest }, ...rest } = badReceipt
  const noPresentVersion = { ...rest, present: presentRest, final: { version: 1 } }
  assert.equal(decodeDeliveredReceipt(noPresentVersion).ok, false)
  const out = repairDeliveredReceipt(repairInput({ text: JSON.stringify(noPresentVersion), bundleDir: 'archive/drt_thermo-fisher' }))
  assert.equal(out.kind, 'repaired')
  if (out.kind === 'repaired') assert.equal(out.to, 'archive/drt_thermo-fisher/final/v1.md')
})
