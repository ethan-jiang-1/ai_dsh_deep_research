// host delivery-receipt-repair 回归：只修已知旧形；其它坏形必须仍 unrepairable；真实落盘后回读可解码。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repairBundleDeliveryReceipt } from '../../../packages/deep-research-pack/src/host/delivery-receipt-repair.ts'
import { decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'

const badReceipt = (slug = 'drt_x') => ({
  version: 1,
  slug,
  acceptedAt: '2026-12-10T16:40:00+08:00',
  gate: { status: 'PASS', exit: 0 },
  present: { path: `${slug}/final/report-v1.html`, version: 1 },
  final: { version: 1 },
})

function makeTmp(): string {
  return mkdtempSync(join(tmpdir(), 'receipt-repair-host-'))
}

function writeBundle(cwd: string, slug = 'drt_x', receipt: unknown = badReceipt(slug), version = 1): string {
  const dir = join(cwd, slug)
  mkdirSync(join(dir, 'final'), { recursive: true })
  writeFileSync(join(dir, 'delivered.json'), JSON.stringify(receipt, null, 2))
  writeFileSync(join(dir, 'final', `v${version}.md`), '# final\n')
  return dir
}

test('repairBundleDeliveryReceipt：当前旧形 → 原地修 present.path，回读 decodeDeliveredReceipt 通过', () => {
  const cwd = makeTmp()
  try {
    const dir = writeBundle(cwd)
    const out = repairBundleDeliveryReceipt(cwd, 'drt_x')
    assert.deepEqual(out, {
      kind: 'repaired', bundle: 'drt_x', from: 'drt_x/final/report-v1.html', to: 'drt_x/final/v1.md', version: 1,
    })
    const writtenText = readFileSync(join(dir, 'delivered.json'), 'utf8')
    const written: unknown = JSON.parse(writtenText)
    assert.equal(decodeDeliveredReceipt(written).ok, true)
    assert.match(writtenText, /"path": "drt_x\/final\/v1\.md"/)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('repairBundleDeliveryReceipt：已经合法的回执不动文件；缺回执 / 无对应 final → unrepairable', () => {
  const cwd = makeTmp()
  try {
    const dir = writeBundle(cwd, 'drt_x', {
      ...badReceipt('drt_x'),
      present: { path: 'drt_x/final/v1.md', version: 1 },
    })
    const before = readFileSync(join(dir, 'delivered.json'), 'utf8')
    assert.deepEqual(repairBundleDeliveryReceipt(cwd, 'drt_x'), { kind: 'already-valid', bundle: 'drt_x' })
    assert.equal(readFileSync(join(dir, 'delivered.json'), 'utf8'), before)

    const noV2 = writeBundle(cwd, 'drt_y', { ...badReceipt('drt_y'), final: { version: 2 }, present: { path: 'drt_y/final/report-v2.html', version: 2 } })
    const out = repairBundleDeliveryReceipt(cwd, 'drt_y')
    assert.equal(out.kind, 'unrepairable')
    assert.match(out.detail ?? '', /no final\/v2\.md/)
    assert.equal(readFileSync(join(noV2, 'delivered.json'), 'utf8').includes('report-v2.html'), true, 'unrepairable 不得改盘')

    mkdirSync(join(cwd, 'drt_missing'))
    assert.equal(repairBundleDeliveryReceipt(cwd, 'drt_missing').kind, 'unrepairable')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('repairBundleDeliveryReceipt：archive 下的 bundle 保留 archive/ 前缀并可过原 decoder', () => {
  const cwd = makeTmp()
  try {
    const archiveRoot = join(cwd, 'archive')
    mkdirSync(archiveRoot, { recursive: true })
    const dir = writeBundle(archiveRoot, 'drt_arch')
    const out = repairBundleDeliveryReceipt(cwd, 'archive/drt_arch')
    assert.equal(out.kind, 'repaired')
    if (out.kind === 'repaired') assert.equal(out.to, 'archive/drt_arch/final/v1.md')
    const written: unknown = JSON.parse(readFileSync(join(dir, 'delivered.json'), 'utf8'))
    assert.equal(decodeDeliveredReceipt(written).ok, true)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('repairBundleDeliveryReceipt：坏 JSON 与乱版本都保持红，不半修', () => {
  const cwd = makeTmp()
  try {
    const dir = writeBundle(cwd, 'drt_badjson')
    writeFileSync(join(dir, 'delivered.json'), '{broken')
    assert.equal(repairBundleDeliveryReceipt(cwd, 'drt_badjson').kind, 'unrepairable')
    assert.equal(readFileSync(join(dir, 'delivered.json'), 'utf8'), '{broken')

    const badVersion = writeBundle(cwd, 'drt_badver')
    writeFileSync(join(badVersion, 'delivered.json'), JSON.stringify({ ...badReceipt('drt_badver'), present: { path: 'drt_badver/final/report-v1.html', version: '1' } }))
    assert.equal(repairBundleDeliveryReceipt(cwd, 'drt_badver').kind, 'unrepairable')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
