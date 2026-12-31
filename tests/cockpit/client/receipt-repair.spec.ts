// receipt-repair.ts（client 契约）回归：命令回文本 → 收窄结果 → 用户话。
// 反证：把坏 JSON/缺字段当成功，或把 unrepairable 丢成失败但不带原因 → 本测试红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  parseReceiptRepairOutcome,
  receiptRepairCarrierOf,
  receiptRepairFeedbackOf,
  receiptRepairOutcomeOfResult,
} from '../../../packages/deep-research-pack/src/client/contract/receipt-repair.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'

const zhT = (key: string, params?: Record<string, string>): string => interpolate(zh[key as keyof typeof zh], params)
const enT = (key: string, params?: Record<string, string>): string => interpolate(en[key as keyof typeof en], params)

test('receiptRepairCarrierOf：owned 用 owner session；orphan 用该档案自己的 anchor（不是全局当前会话）', () => {
  const anchor = SessionId('s-anchor-other-workspace')
  const owner = SessionId('s-owner')
  assert.equal(receiptRepairCarrierOf({
    match: { kind: 'orphan' },
    run: { anchorSessionId: anchor },
  }), anchor)
  assert.equal(receiptRepairCarrierOf({
    match: { kind: 'owned', sessionId: owner },
    run: { anchorSessionId: anchor },
  }), owner)
  assert.equal(receiptRepairCarrierOf({
    match: undefined,
    run: { anchorSessionId: anchor },
  }), anchor)
})

test('parseReceiptRepairOutcome：只收已知形状，坏 JSON / 缺字段 / 非法版本一律 null', () => {
  const repaired = parseReceiptRepairOutcome(JSON.stringify({
    kind: 'repaired', bundle: 'drt_x', from: 'drt_x/final/report-v1.html', to: 'drt_x/final/v1.md', version: 1,
  }))
  assert.deepEqual(repaired, {
    kind: 'repaired', bundle: 'drt_x', from: 'drt_x/final/report-v1.html', to: 'drt_x/final/v1.md', version: 1,
  })
  assert.deepEqual(parseReceiptRepairOutcome('{"kind":"already-valid","bundle":"drt_x"}'), { kind: 'already-valid', bundle: 'drt_x' })
  assert.deepEqual(
    parseReceiptRepairOutcome('{"kind":"unrepairable","bundle":"drt_x","detail":"bad"}'),
    { kind: 'unrepairable', bundle: 'drt_x', detail: 'bad' },
  )
  assert.equal(parseReceiptRepairOutcome('{not-json'), null)
  assert.equal(parseReceiptRepairOutcome('{}'), null)
  assert.equal(parseReceiptRepairOutcome(JSON.stringify({ kind: 'repaired', bundle: 'drt_x', from: 'x', to: 'y', version: '1' })), null)
  assert.equal(parseReceiptRepairOutcome(JSON.stringify({ kind: 'unrepairable', bundle: 'drt_x' })), null)
})

test('receiptRepairOutcomeOfResult：remote 失败 / 空 value → failed（绝不造成功）；成功文本 → 收窄结果', () => {
  const text = JSON.stringify({ kind: 'already-valid', bundle: 'drt_x' })
  assert.deepEqual(
    receiptRepairOutcomeOfResult({ ok: true, value: { result: { kind: 'success', text } } }),
    { kind: 'already-valid', bundle: 'drt_x' },
  )
  assert.equal(receiptRepairOutcomeOfResult({ ok: false, error: 'network down' }).kind, 'failed')
  assert.equal(receiptRepairOutcomeOfResult({ ok: true, value: undefined }).kind, 'failed')
  assert.equal(receiptRepairOutcomeOfResult({ ok: true, value: { result: { text: '{bad' } } }).kind, 'failed')
})

test('receiptRepairFeedbackOf：成功说改到哪；失败带原因并给下一步（中英同键）', () => {
  const ok = receiptRepairFeedbackOf(zhT, {
    kind: 'repaired', bundle: 'drt_x', from: 'drt_x/final/report-v1.html', to: 'drt_x/final/v1.md', version: 1,
  })
  assert.match(ok, /drt_x\/final\/v1\.md/)
  const zhBad = receiptRepairFeedbackOf(zhT, { kind: 'unrepairable', bundle: 'drt_x', detail: 'no final/v2.md exists' })
  assert.match(zhBad, /no final\/v2\.md exists/)
  assert.match(zhBad, /重新扫描|Lead/)
  const enBad = receiptRepairFeedbackOf(enT, { kind: 'failed', detail: 'network down' })
  assert.match(enBad, /network down/)
  assert.match(enBad, /Rescan|Lead/)
  assert.match(receiptRepairFeedbackOf(enT, { kind: 'already-valid', bundle: 'drt_x' }), /already valid/i)
})
