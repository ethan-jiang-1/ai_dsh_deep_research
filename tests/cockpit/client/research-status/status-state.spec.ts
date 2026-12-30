// 负例留证 2026-12-09：BUG-765——plan invalid/empty notice 无 detailKey；红配方：删 planDetailKey → 本例红。
// 负例留证 2026-12-09：BUG-755——readiness invalid 只报「未确认」无明细；红配方：collectStatusNotices 不塞 reviewDetail → 本例红。
// status-state.spec.ts — reduceStatusFeed 与 collectStatusNotices 无浏览器单测。
// 红证：把 reset-session 漏复位 reads/face，或把 evidence unreadable 从 collectStatusNotices 拿掉 → 下方断言立即转红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  ABSENT_READS,
  collectStatusNotices,
  INITIAL_STATUS_FEED_STATE,
  planIssueKeyOf,
  receiptIssueKeyOf,
  reduceStatusFeed,
  trustKey,
} from '../../../../packages/deep-research-pack/src/client/research-status/status-state.ts'

test('reduceStatusFeed：journal-frame 保持同 trustKey 的对象引用稳定性，防止重复触发扫描', () => {
  const trustA = { kind: 'bound', slug: 's1', boundBy: 'write' } as const
  const s1 = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, {
    kind: 'journal-frame',
    events: [{ type: 'x' }],
    hitl: { pending: false, since: undefined },
    trust: trustA,
  })
  assert.equal(s1.journalSeen, true)
  assert.equal(s1.trust, trustA)

  const trustA2 = { kind: 'bound', slug: 's1', boundBy: 'write' } as const
  const s2 = reduceStatusFeed(s1, {
    kind: 'journal-frame',
    events: [{ type: 'x' }, { type: 'y' }],
    hitl: { pending: true, since: '10' },
    trust: trustA2,
  })
  assert.equal(s2.trust, trustA, '同 trustKey 不应替换 trust 引用导致重复 scan')
  assert.equal(s2.hitl.pending, true)

  const trustB = { kind: 'bound', slug: 's1', boundBy: 'read' } as const
  const s3 = reduceStatusFeed(s2, {
    kind: 'journal-frame',
    events: s2.journalEvents,
    hitl: s2.hitl,
    trust: trustB,
  })
  assert.equal(s3.trust, trustB)
  assert.notEqual(trustKey(trustA), trustKey(trustB))
})

test('reduceStatusFeed：reset-session 同步清空 journal 与 policy state；scan-threw/bundle-failed 保留错误可读态', () => {
  const populated = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, {
    kind: 'scan-succeeded',
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok' },
    face: {
      questionLine: 'Q', questionIssue: null, hasQuestion: true, leadsIssue: null, findingsIssue: null,
      evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null, steps: [], evidenceCount: 1,
      delivered: false, versions: 1, reviewFail: null,
      planText: null, planSnapshotNames: [], questionText: 'Q', finalFileNames: [], hasFinal: false,
    },
    receiptDelivery: null,
    reviewVerdict: 'pass',
    reviewDetail: 'ok',
  })
  const failed = reduceStatusFeed(populated, { kind: 'scan-threw' })
  assert.equal(failed.face, null)
  assert.equal(failed.reads.bundle, 'unreadable')
  assert.equal(failed.reviewVerdict, 'absent')
  assert.equal(failed.reviewDetail, null)
  assert.equal(failed.scanSettled, true)

  const retrying = reduceStatusFeed(failed, { kind: 'retry-requested' })
  assert.equal(retrying.scanSettled, false)
  assert.equal(retrying.retrying, true)
  assert.equal(retrying.retryFeedback, null)

  const retryFailed = reduceStatusFeed(retrying, { kind: 'scan-bundle-failed', reads: { ...ABSENT_READS, bundle: 'unreadable' } })
  assert.equal(retryFailed.retrying, false)
  assert.equal(retryFailed.retryFeedback, 'failed')

  assert.ok(populated.face !== null)
  const retrySucceeded = reduceStatusFeed(retrying, {
    kind: 'scan-succeeded',
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok', receipt: 'invalid' },
    face: populated.face,
    receiptDelivery: null,
    reviewVerdict: 'pass',
    reviewDetail: 'ok',
  })
  assert.equal(retrySucceeded.retrying, false)
  assert.equal(retrySucceeded.retryFeedback, 'checked')

  // 非人工重试触发的后台 scan-succeeded 不得冒出重试反馈
  const bgSucceeded = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, {
    kind: 'scan-succeeded',
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok' },
    face: populated.face,
    receiptDelivery: null,
    reviewVerdict: 'pass',
    reviewDetail: 'ok',
  })
  assert.equal(bgSucceeded.retrying, false)
  assert.equal(bgSucceeded.retryFeedback, null)

  const reset = reduceStatusFeed(populated, { kind: 'reset-session' })
  assert.deepEqual(reset, INITIAL_STATUS_FEED_STATE)

  const bundledFailed = reduceStatusFeed(populated, {
    kind: 'scan-bundle-failed',
    reads: { ...ABSENT_READS, bundle: 'absent' },
  })
  assert.equal(bundledFailed.reads.bundle, 'absent')
  assert.equal(bundledFailed.face, null)
  assert.equal(bundledFailed.scanSettled, true)
})

test('BUG-755 readiness 非法：notice 带 parser 明细，不只有「未确认」', () => {
  const notices = collectStatusNotices({
    face: {
      questionLine: null, questionIssue: null, hasQuestion: true,
      leadsIssue: null, findingsIssue: null, evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null,
      steps: [], evidenceCount: 0, delivered: false, versions: 1, reviewFail: null,
      planText: null, planSnapshotNames: [], questionText: null, finalFileNames: [], hasFinal: false,
    },
    reads: { ...ABSENT_READS, bundle: 'ok', review: 'ok' },
    reviewVerdict: 'unconfirmed',
    reviewDetail: 'review/readiness.json 不合法：version 必须为 2；counts 必填',
  })
  const review = notices.find(n => n.id === 'review')
  assert.ok(review !== undefined)
  assert.equal(review.key, 'statusReviewUnconfirmed')
  assert.match(review.detail ?? '', /version 必须为 2/)

  const invalidNotices = collectStatusNotices({
    face: {
      questionLine: null, questionIssue: null, hasQuestion: true,
      leadsIssue: null, findingsIssue: null, evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null,
      steps: [], evidenceCount: 0, delivered: false, versions: 1, reviewFail: null,
      planText: null, planSnapshotNames: [], questionText: null, finalFileNames: [], hasFinal: false,
    },
    reads: { ...ABSENT_READS, bundle: 'ok', review: 'ok', readiness: 'invalid' },
    reviewVerdict: 'unconfirmed',
    reviewDetail: 'version 必须为 2',
  })
  assert.equal(invalidNotices.find(n => n.id === 'review')?.key, 'statusReviewInvalid')
})

test('BUG-765 plan 非法/空：plan notice 带可翻译明细 key', () => {
  const face = {
    questionLine: null, questionIssue: null, hasQuestion: true,
    leadsIssue: null, findingsIssue: null, evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null,
    steps: [], evidenceCount: 0, delivered: false, versions: 0, reviewFail: null,
    planText: null, planSnapshotNames: [], questionText: null, finalFileNames: [], hasFinal: false,
  }
  const invalid = collectStatusNotices({ face, reads: { ...ABSENT_READS, bundle: 'ok', plan: 'invalid' }, reviewVerdict: 'absent' })
  assert.equal(invalid.find(n => n.id === 'plan')?.detailKey, 'statusPlanInvalidDetail')
  const empty = collectStatusNotices({ face, reads: { ...ABSENT_READS, bundle: 'ok', plan: 'empty' }, reviewVerdict: 'absent' })
  assert.equal(empty.find(n => n.id === 'plan')?.detailKey, 'statusPlanEmptyDetail')
})

test('collectStatusNotices：七路工件异常与 unreadable 单条合并收敛且顺序确定', () => {
  const notices = collectStatusNotices({
    face: {
      questionLine: null, questionIssue: 'body-empty', hasQuestion: false,
      leadsIssue: 'unreadable', findingsIssue: 'empty', evidenceIssue: 'failed-only', evidenceUnreadable: 0, finalBodyIssue: null,
      steps: [], evidenceCount: 0, delivered: false, versions: 0, reviewFail: null,
      planText: null, planSnapshotNames: [], questionText: null, finalFileNames: [], hasFinal: false,
    },
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok', review: 'unreadable', plan: 'empty', final: 'unreadable', evidence: 'unreadable' },
    reviewVerdict: 'conflict',
  })
  assert.deepEqual(notices.map(n => [n.id, n.key]), [
    ['question', 'statusQuestionBodyEmpty'],
    ['leads', 'statusLeadsReadFailed'],
    ['findings', 'statusFindingsEmpty'],
    ['evidence', 'statusEvidenceReadFailed'],
    ['review', 'statusReviewConflict'],
    ['plan', 'statusPlanEmpty'],
    ['final', 'statusFinalDirReadFailed'],
  ])
  assert.equal(receiptIssueKeyOf('invalid'), 'statusReceiptInvalid')
  assert.equal(receiptIssueKeyOf('empty'), 'statusReceiptReadFailed')
  assert.equal(receiptIssueKeyOf('ok'), null)
  assert.equal(planIssueKeyOf('unreadable'), 'statusPlanReadFailed')
})

// 负例留证 2026-12-04：BUG-581 / BUG-590——unsettled-trust 残留 reviewVerdict/reviewDetail/error；planIssueKeyOf 漏报 plan.md table.status='invalid'。
test('BUG-581 & BUG-590 status-state：unsettled-trust 清空 reviewVerdict/error，plan 表畸形报 statusPlanInvalid', () => {
  const dirty = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, {
    kind: 'scan-succeeded',
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok', review: 'ok' },
    face: {
      questionLine: 'Q', questionIssue: null, hasQuestion: true, leadsIssue: null, findingsIssue: null,
      evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null, steps: [], evidenceCount: 1,
      delivered: false, versions: 1, reviewFail: true,
      planText: null, planSnapshotNames: [], questionText: 'Q', finalFileNames: [], hasFinal: false,
    },
    receiptDelivery: null,
    reviewVerdict: 'fail',
    reviewDetail: 'critical unverified',
  })
  const withErr = reduceStatusFeed(dirty, { kind: 'journal-error', message: 'stale stream err' })
  const unsettled = reduceStatusFeed(withErr, { kind: 'unsettled-trust', trust: { kind: 'unbound' } })
  assert.equal(unsettled.reviewVerdict, 'absent', 'BUG-581：unsettled-trust 必须清空残留 reviewVerdict')
  assert.equal(unsettled.reviewDetail, null, 'BUG-581：unsettled-trust 必须清空残留 reviewDetail')
  assert.equal(unsettled.error, null, 'BUG-581：unsettled-trust 必须清空残留 error')

  assert.equal(planIssueKeyOf('ok', '# Plan\nno table here'), 'statusPlanInvalid', 'BUG-590：无节点表的 plan.md 应报 statusPlanInvalid')
  assert.equal(planIssueKeyOf('ok', '| id | kind |\n|---|---|\n| W1 | scout |\n'), null, '合法节点表不应误报')
  const notices = collectStatusNotices({
    face: {
      questionLine: 'Q', questionIssue: null, hasQuestion: true, leadsIssue: null, findingsIssue: null,
      evidenceIssue: null, evidenceUnreadable: 0, finalBodyIssue: null, steps: [], evidenceCount: 1,
      delivered: false, versions: 1, reviewFail: null,
      planText: '# Plan\nnot a valid plan table', planSnapshotNames: [], questionText: 'Q', finalFileNames: [], hasFinal: false,
    },
    reads: { ...ABSENT_READS, bundle: 'ok', question: 'ok', plan: 'ok' },
    reviewVerdict: 'absent',
  })
  assert.ok(notices.some(n => n.id === 'plan' && n.key === 'statusPlanInvalid'), 'BUG-590：statusNotices 必须收录 statusPlanInvalid')
})

test('reduceStatusFeed：unsettled-trust 复位 scanStarted 避免回落未绑定/待定态后卡死 loading', () => {
  const started = reduceStatusFeed(INITIAL_STATUS_FEED_STATE, { kind: 'scan-started' })
  assert.equal(started.scanStarted, true)
  const unsettled = reduceStatusFeed(started, { kind: 'unsettled-trust', trust: { kind: 'unbound' } })
  assert.equal(unsettled.scanStarted, false)
  assert.equal(unsettled.scanSettled, false)
})
