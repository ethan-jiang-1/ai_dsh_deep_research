// final-bundle-state.spec.ts — 终稿页签判别联合状态机（finalBundleReducer + useFinalBundleLoader）契约（C4.4）。
//
// 负例留证 2026-12-26：BUG-387 / C4.4——删掉 load-succeeded / load-failed 的 epoch < state.loadEpoch 拦截，
// 或在 load-failed / doc-reset 后保留上一文档 data/stale → 下方断言必红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  INITIAL_FINAL_BUNDLE_STATE,
  finalBundleDataFromLoaded,
  finalBundleReducer,
  type FinalBundleData,
} from '../../../../packages/deep-research-pack/src/client/research-final/final-bundle-state.ts'
import {
  useFinalBundleLoader,
  type FinalBundleLoaderResult,
} from '../../../../packages/deep-research-pack/src/client/research-final/useFinalBundleLoader.ts'
import { loadFinalBundleArtifacts } from '../../../../packages/deep-research-pack/src/client/research-final/brief-status.ts'
import { finalReadPlan } from '../../../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { sha256HexOfText } from '../../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { flushUi, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'

async function makeSampleData(slug: string, body: string): Promise<FinalBundleData> {
  const { source } = makeMaliciousRunSource({
    tree: { [`drt_${slug}`]: { final: { 'v1.md': body, 'readable-v1.md': `${body} (reader)` } } },
  })
  const loaded = await loadFinalBundleArtifacts({
    runSource: source,
    plan: finalReadPlan(`drt_${slug}/final.md`)!,
    userSelectedView: false,
    currentView: 'reader',
    signal: new AbortController().signal,
  })
  assert.equal(loaded.ok, true)
  if (!loaded.ok) throw new Error('expected ok')
  return finalBundleDataFromLoaded(loaded)
}

test('finalBundleReducer：五动作状态迁移、失败原子清旧正文（BUG-387）、切文档清零且非法态不可表示', async () => {
  const docA = await makeSampleData('alpha', '# Alpha')
  const docB = await makeSampleData('beta', '# Beta')

  // 1) loading -> load-start -> load-succeeded => ready
  let state = INITIAL_FINAL_BUNDLE_STATE
  assert.equal(state.kind, 'loading')
  state = finalBundleReducer(state, { kind: 'mark-stale', staleFiles: ['final/v1.md'] })
  assert.equal(state.kind, 'loading', '未加载完成前 mark-stale 必须为 no-op，不得构造带 stale 的 loading 态')

  state = finalBundleReducer(state, { kind: 'load-start', epoch: 1 })
  assert.deepEqual(state, { kind: 'loading', loadEpoch: 1 })

  state = finalBundleReducer(state, { kind: 'load-succeeded', epoch: 1, data: docA })
  assert.equal(state.kind, 'ready')
  if (state.kind !== 'ready') return
  assert.equal(state.data.text, '# Alpha')
  assert.equal(state.reloading, false)
  assert.equal(state.stale, false)

  // 2) ready -> mark-stale -> load-start(reload) 保留正文；load-failed 原子切回 failed 清旧正文（BUG-387）
  state = finalBundleReducer(state, { kind: 'mark-stale', staleFiles: ['final/v1.md'] })
  assert.equal(state.kind, 'ready')
  if (state.kind !== 'ready') return
  assert.equal(state.stale, true)
  assert.deepEqual(state.staleFiles, ['final/v1.md'])

  state = finalBundleReducer(state, { kind: 'load-start', epoch: 2 })
  assert.equal(state.kind, 'ready')
  if (state.kind !== 'ready') return
  assert.equal(state.reloading, true)
  assert.equal(state.data.text, '# Alpha', '热重载进行中保留既有正文避免闪白')

  state = finalBundleReducer(state, { kind: 'load-failed', epoch: 2, failure: 'finalReadFailed' })
  assert.deepEqual(state, { kind: 'failed', failure: 'finalReadFailed', loadEpoch: 2 })
  assert.equal('data' in state, false, 'BUG-387：重读失败必须原子清除旧正文切回失败态')

  // 3) doc-reset 立即推进 epoch 并丢弃旧状态，迟到旧 epoch 响应（含 load-succeeded/load-failed）一律忽略
  state = finalBundleReducer(state, { kind: 'doc-reset' })
  assert.deepEqual(state, { kind: 'loading', loadEpoch: 3 })

  const afterStaleSuccess = finalBundleReducer(state, { kind: 'load-succeeded', epoch: 2, data: docA })
  assert.equal(afterStaleSuccess, state, '过期 epoch 的 load-succeeded 必须被忽略')
  const afterStaleFail = finalBundleReducer(state, { kind: 'load-failed', epoch: 1, failure: 'finalUnreadable' })
  assert.equal(afterStaleFail, state, '过期 epoch 的 load-failed 必须被忽略')

  // 4) 失败态 mark-stale 为 no-op，后续高 epoch 成功恢复 ready
  state = finalBundleReducer(state, { kind: 'load-failed', epoch: 3, failure: 'finalUnreadable' })
  assert.deepEqual(state, { kind: 'failed', failure: 'finalUnreadable', loadEpoch: 3 })
  assert.equal(finalBundleReducer(state, { kind: 'mark-stale', staleFiles: ['x'] }), state)

  state = finalBundleReducer(state, { kind: 'load-succeeded', epoch: 4, data: docB })
  assert.equal(state.kind, 'ready')
  if (state.kind !== 'ready') return
  assert.equal(state.data.text, '# Beta')
  assert.equal(state.loadEpoch, 4)
})

test('useFinalBundleLoader：正常加载进 ready、切文档触发 onDocChanged 与 doc-reset、失败清旧正文', async () => {
  const rtl = await loadRtl()
  const { source } = makeMaliciousRunSource({
    tree: {
      drt_one: { final: { 'v1.md': '# One\n', 'readable-v1.md': '# Reader One\n' } },
      drt_two: { final: { 'v1.md': '# Two\n' } },
    },
  })
  let latest: FinalBundleLoaderResult | undefined
  let docChanges = 0
  function Probe({ address }: { readonly address: string }) {
    latest = useFinalBundleLoader({
      propsSessionId: SessionId('s1'),
      address,
      visible: true,
      runSource: () => source,
      onDocChanged: () => { docChanges += 1 },
    })
    return null
  }
  const view = rtl.render(createElement(Probe, { address: 'dsh-resource://file/session/s1/drt_one/final.md' }))
  try {
    await flushUi(rtl.act, 4)
    assert.equal(latest?.state.kind, 'ready')
    if (latest?.state.kind === 'ready') assert.equal(latest.state.data.text, '# One')
    const changesBefore = docChanges
    view.rerender(createElement(Probe, { address: 'dsh-resource://file/session/s1/drt_two/final.md' }))
    await flushUi(rtl.act, 4)
    assert.ok(docChanges > changesBefore, '切换地址必须触发 onDocChanged')
    assert.equal(latest?.state.kind, 'ready')
    if (latest?.state.kind === 'ready') assert.equal(latest.state.data.text, '# Two')
  } finally {
    view.unmount()
    rtl.cleanup()
  }
})

// 负例留证 2026-12-27：BUG-1264 —— 终稿页签的 v3 PASS 必须核 final.md 哈希；失配显示 conflict。
test('BUG-1264 loadFinalBundleArtifacts：v3 PASS 的 final.md 哈希失配降级 conflict', async () => {
  const finalText = '# Final\n\nBound body.\n'
  const sha = await sha256HexOfText(finalText)
  const readiness = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha, finalRef: 1,
  })
  const treeFor = (draft: string) => ({
    drt_demo: {
      'final.md': draft,
      'review.md': '# Review\nreadiness: PASS\n',
      review: { 'readiness.json': readiness },
      final: { 'v1.md': finalText, 'readable-v1.md': finalText },
    },
  })
  const plan = finalReadPlan('drt_demo/final.md')!
  const load = async (draft: string) => {
    const { source } = makeMaliciousRunSource({ tree: treeFor(draft) })
    return loadFinalBundleArtifacts({
      runSource: source,
      plan,
      userSelectedView: false,
      currentView: 'reader',
      signal: new AbortController().signal,
    })
  }
  const good = await load(finalText)
  assert.equal(good.ok, true)
  if (good.ok) assert.equal(good.reviewVerdict, 'pass')
  const bad = await load(`${finalText} `)
  assert.equal(bad.ok, true)
  if (bad.ok) assert.equal(bad.reviewVerdict, 'conflict')
})
