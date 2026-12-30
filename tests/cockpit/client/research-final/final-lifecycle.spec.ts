// final-lifecycle.spec.ts — 终稿页签生命周期、状态机、HTML 视图载体、V6.0 阅读不打断与认领 pattern 契约。
// Wave C2 零流失整合：合入 final-bundle-state / final-loading-state-machine / v60-reading-contracts（不含 S4 状态页）/
// v61-final-html / html-views / final-tab-patterns。
//
// 负例留证 2026-12-26：BUG-387 / C4.4——删掉 load-succeeded / load-failed 的 epoch < state.loadEpoch 拦截，
// 或在 load-failed / doc-reset 后保留上一文档 data/stale → 下方断言必红；还原 → 绿。
// 负例留证 2026-12-09：V5.5 铁律 1/3 落地成「点报告即整屏」，用户实机反馈换话题被反复跳走、
// 起点消失（研究题 calm-report-reading；issue 2026-12-09-v60-calm-return-experience）。
// 负例留证 2026-12-10：终稿页签视图模型无 html 位（research 题 final-file-surfacing）——
// lead 手写 final/report-v1.html 完全不可见；在读用户对文件增补只得到一条不可懂的「重试」。
// 负例留证 2026-12-03：终稿页签认领 glob 形态合同（带 / 的 pattern 在 picomatch basename 编译下永不命中）。
import { afterEach, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import fc from 'fast-check'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { flushUi, loadRtl, makeMaliciousRunSource } from '../../client-dom-helpers.ts'
import {
  makeResearchFinalTabProps,
  makeSidebarRightTabInfo,
} from '../../client-fixture-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import {
  RESEARCH_FINAL_PATTERN,
  RESEARCH_FINAL_PATTERN_BRIEF,
  RESEARCH_FINAL_PATTERN_LEDGER,
  RESEARCH_FINAL_PATTERN_READER,
} from '../../../../packages/deep-research-pack/src/client/contract/keys.ts'
import type { JournalFrame } from '../../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import type { SidebarRightResourceHost } from '../../../../packages/deep-research-pack/src/client/contract/startup.ts'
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
import { ResearchFinalTab } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import { FinalToolbar, type FinalToolbarProps } from '../../../../packages/deep-research-pack/src/client/research-final/index.ts'
import {
  finalAddressOf,
  finalReadPlan,
  finalViewOf,
  type Entry,
  type Outcome,
  type Page,
  type RunSource,
} from '../../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { readClaimsAndVerdicts, type ClaimsVerdictsView } from '../../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts'
import { sha256HexOfText } from '../../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'

const evidenceControl = vi.hoisted(() => ({ resolve: null as null | ((entry: unknown) => void) }))

vi.mock('../../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts', () => ({
  useEvidencePreview: () => ({
    getCached: () => undefined,
    loadPreview: () => new Promise((resolve) => { evidenceControl.resolve = resolve }),
  }),
}))

vi.mock('../../../../packages/deep-research-pack/src/client/research-final/StudioInspectorPane.ts', () => ({
  StudioInspectorPane: (props: {
    readonly inspectedEntry?: { readonly state?: string } | null
    readonly onInspectEvidence?: (relPath: string) => void
  }) => createElement(
    'div',
    { 'data-mock-inspector-state': props.inspectedEntry?.state ?? 'none' },
    createElement(
      'button',
      {
        type: 'button',
        'data-mock-inspect': 'evidence/e1.md',
        onClick: () => { props.onInspectEvidence?.('evidence/e1.md') },
      },
      'inspect',
    ),
  ),
}))

type FinalProps = ComponentProps<typeof ResearchFinalTab>
const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((zh as Readonly<Record<string, string>>)[key]), params)

afterEach(() => {
  cleanup()
})

async function flushUiHelper(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
}

// ── 1. final-bundle-state ──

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
  assert.equal(state.data.text, '# Alpha', '热重载进行中保留既有正文避免闪白')

  state = finalBundleReducer(state, { kind: 'load-failed', epoch: 2, failure: 'finalReadFailed', availableVersions: [1] })
  assert.deepEqual(state, { kind: 'failed', failure: 'finalReadFailed', availableVersions: [1], loadEpoch: 2 })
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
  assert.deepEqual(state, { kind: 'failed', failure: 'finalUnreadable', availableVersions: [], loadEpoch: 3 })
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


// ── 2. final-loading-state-machine ──
const makeSmTabInfo = (
  address: string,
  bindCommands?: SidebarRightTabActions['bindCommands'],
  fullscreen = false,
): SidebarRightTabInfo =>
  makeSidebarRightTabInfo({
    tab: {
      visible: true,
      navigation: { address },
      actions: {
        openTab: () => {},
        openResource: () => {},
        bindCommands: bindCommands ?? (() => () => {}),
      },
    },
    sidebar: { fullscreen },
    panel: { isFloating: false },
  })

const VALID_BRIEF_JSON = JSON.stringify({
  schemaVersion: 1,
  version: 1,
  title: '有效简报标题',
  subtitle: '副标题',
  tldr: ['核心结论一'],
  sections: [{ id: 's1', heading: '第一章', summary: '章节摘要', bullets: ['要点一'] }],
  caveats: ['局限说明'],
})

interface ScenarioSpec {
  readonly slug: string
  readonly body?: string | null
  readonly reader?: string | null
  readonly brief?: string | null
  readonly delayMs?: number
  readonly verdictsRounds?: readonly number[]
}

/**
 * 构造可控制延迟与产物组合的 RunSource 替身。
 */
function makeScenarioSource(spec: ScenarioSpec): RunSource {
  const dir = `drt_${spec.slug}`
  const files: Record<string, string> = {}
  const finalEntries: Entry[] = []
  if (spec.body !== undefined && spec.body !== null) {
    files[`${dir}/final/v1.md`] = spec.body
    finalEntries.push({ name: 'v1.md', type: 'file' })
  }
  if (spec.reader !== undefined && spec.reader !== null) {
    files[`${dir}/final/readable-v1.md`] = spec.reader
    finalEntries.push({ name: 'readable-v1.md', type: 'file' })
  }
  if (spec.brief !== undefined && spec.brief !== null) {
    files[`${dir}/final/brief-v1.json`] = spec.brief
    finalEntries.push({ name: 'brief-v1.json', type: 'file' })
  }
  const rounds = spec.verdictsRounds ?? []
  const reviewEntries: Entry[] = []
  if (rounds.length > 0) {
    files[`${dir}/review/claims.json`] = JSON.stringify({
      version: 1,
      claims: [{ id: 'C1', text: '核心断言', critical: true, topics: ['t1'], evidence: [], urls: [] }],
    })
    reviewEntries.push({ name: 'claims.json', type: 'file' })
    for (const r of rounds) {
      files[`${dir}/review/verdicts-r${r}.json`] = `\uFEFF${JSON.stringify({
        version: 1,
        round: r,
        verdicts: [{ claim_id: 'C1', verdict: r === Math.max(...rounds) ? 'supported' : 'insufficient', quote: `round-${r}`, reason: `from-r${r}` }],
      })}`
      reviewEntries.push({ name: `verdicts-r${r}.json`, type: 'file' })
    }
  }

  const maybeWait = async (signal: AbortSignal | undefined): Promise<void> => {
    const ms = spec.delayMs ?? 0
    if (ms <= 0) return
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms)
      signal?.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
    })
  }

  return {
    async list(path: string, opts?: { readonly signal?: AbortSignal }): Promise<Outcome<readonly Entry[]>> {
      await maybeWait(opts?.signal)
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      if (path === '' || path === '.') return { ok: true, value: [{ name: dir, type: 'directory' }] }
      if (path === dir) {
        const out: Entry[] = [{ name: 'final', type: 'directory' }]
        if (reviewEntries.length > 0) out.push({ name: 'review', type: 'directory' })
        return { ok: true, value: out }
      }
      if (path === `${dir}/final`) return { ok: true, value: finalEntries }
      if (path === `${dir}/review`) return { ok: true, value: reviewEntries }
      return { ok: false, reason: 'missing' }
    },
    async read(
      path: string,
      opts: { readonly offset: number; readonly limit: number; readonly signal?: AbortSignal },
    ): Promise<Outcome<Page>> {
      await maybeWait(opts.signal)
      if (opts.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const text = files[path]
      if (text === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: { text, lines: text.split('\n').length, eof: true } }
    },
    async version(path: string, opts?: { readonly signal?: AbortSignal }): Promise<Outcome<string>> {
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const text = files[path]
      if (text === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: `${text.length}:1000` }
    },
  }
}

test('M3 ② ResearchFinalTab 纯不变量：finalViewOf 五态矩阵与 verdicts-r3+ 数值最大轮次（含 BOM）', async () => {
  const states = ['ok', 'absent', 'empty', 'unreadable'] as const
  fc.assert(
    fc.property(
      fc.constantFrom(...states),
      fc.constantFrom(...states),
      fc.constantFrom('reader' as const, 'audit' as const),
      (body, reader, requested) => {
        const res = finalViewOf({ body, reader, requested })
        if (body === 'ok' || reader === 'ok') {
          assert.equal(res.failure, null, `body=${body}, reader=${reader} 有任意可读视图时绝不得报致命失败`)
        } else {
          assert.notEqual(res.failure, null, `body=${body}, reader=${reader} 两者均不可读时必须显性报错`)
        }
      },
    ),
    { numRuns: 100, seed: 20261208 },
  )

  // verdicts-rN 多轮次（含 r10..r15 两位轮次 + BOM）必须严格取数值最大轮
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(fc.integer({ min: 1, max: 15 }), { minLength: 2, maxLength: 6 }),
      async (rounds) => {
        const maxRound = Math.max(...rounds)
        const src = makeScenarioSource({ slug: 'multi-r', body: '# ok', verdictsRounds: rounds })
        const reviewList = await src.list('drt_multi-r/review')
        assert.equal(reviewList.ok, true)
        const viewIo: ClaimsVerdictsView & { readonly dir: string; readonly names: ReadonlySet<string> } = {
          dir: 'drt_multi-r',
          names: new Set(['final', 'review']),
          read: (rel: string, opts: { readonly signal?: AbortSignal } = {}) =>
            src.read(`drt_multi-r/${rel}`, { offset: 0, limit: 1000, ...(opts.signal === undefined ? {} : { signal: opts.signal }) }),
          list: (rel = '', opts: { readonly signal?: AbortSignal } = {}) =>
            src.list(rel === '' ? 'drt_multi-r' : `drt_multi-r/${rel}`, opts),
        }
        const tuple = await readClaimsAndVerdicts(viewIo)
        assert.equal(tuple.verdicts.state, 'ok')
        assert.equal(tuple.verdicts.value?.round, maxRound, `rounds=${JSON.stringify(rounds)} 必须选中最大数值轮次 r${maxRound}`)
        assert.equal(tuple.verdicts.value?.verdicts[0]?.verdict, 'supported')
      },
    ),
    { numRuns: 40, seed: 20261209 },
  )
})

test('M3 ② ResearchFinalTab 交错加载状态机：快切会话/迟到慢读绝不污染当前会话，坏 brief 不锁死正文', async () => {
  const rtl = await loadRtl()
  const scenarios = [
    { id: 's-slow', slug: 'slow', body: '# SLOW_STALE_BODY', reader: '# SLOW_STALE_READER', brief: VALID_BRIEF_JSON, delayMs: 28, expectedMarker: 'SLOW_STALE' },
    { id: 's-corrupt-brief', slug: 'corrupt', body: '# BODY_SURVIVES_CORRUPT_BRIEF', reader: '# READER_SURVIVES_CORRUPT_BRIEF', brief: '{not-valid-json', delayMs: 2, expectedMarker: 'READER_SURVIVES_CORRUPT_BRIEF' },
    { id: 's-reader-only', slug: 'readeronly', body: null, reader: '# READER_ONLY_CONTENT', brief: null, delayMs: 2, expectedMarker: 'READER_ONLY_CONTENT' },
    { id: 's-missing-all', slug: 'empty', body: null, reader: null, brief: null, delayMs: 2, expectedMarker: null },
  ] as const

  const fallbackSource = makeScenarioSource(scenarios[0])
  const sources: Record<string, RunSource> = Object.fromEntries(
    scenarios.map((s): readonly [string, RunSource] => [s.id, makeScenarioSource(s)]),
  )

  try {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: scenarios.length - 1 }), { minLength: 2, maxLength: 5 }),
        async (seqIndices) => {
          const makeProps = (sc: (typeof scenarios)[number]): FinalProps => makeResearchFinalTabProps({
            sessionId: SessionId(sc.id),
            t: tZh,
            runSource: (sid: SessionId): RunSource => sources[String(sid)] ?? fallbackSource,
            useTabInfo: () => makeSmTabInfo(finalAddressOf(sc.id, `drt_${sc.slug}/final/v1.md`)),
          })

          const first = scenarios[seqIndices[0] ?? 0] ?? scenarios[0]
          const view = rtl.render(createElement(ResearchFinalTab, makeProps(first)))
          try {
            for (let k = 1; k < seqIndices.length; k += 1) {
              const next = scenarios[seqIndices[k] ?? 0] ?? scenarios[0]
              view.rerender(createElement(ResearchFinalTab, makeProps(next)))
              // 短暂交错：不等 s-slow 结束就直接切下一个会话
              await new Promise<void>(r => setTimeout(r, 4))
            }

            const finalSc = scenarios[seqIndices[seqIndices.length - 1] ?? 0] ?? scenarios[0]
            await rtl.waitFor(() => {
              const text = view.container.textContent ?? ''
              if (finalSc.expectedMarker !== null) {
                if (finalSc.id === 's-slow') {
                  if (!text.includes('有效简报标题') && !text.includes('SLOW_STALE')) throw new Error('wait slow final')
                } else if (!text.includes(finalSc.expectedMarker)) {
                  throw new Error(`wait marker ${finalSc.expectedMarker}, got: ${text.slice(0, 120)}`)
                }
              } else {
                // 全缺件必须显性展示错误文案，绝不得残留前一个会话正文
                if (!text.includes(zh.finalUnreadable) && !text.includes(zh.finalReadFailed)) {
                  throw new Error(`wait explicit failure, got: ${text.slice(0, 120)}`)
                }
              }
            }, { timeout: 1200 })

            // 再等 40ms 确认任何迟到旧会话慢读绝不会覆写当前会话态
            await new Promise<void>(r => setTimeout(r, 40))
            const settledText = view.container.textContent ?? ''
            if (finalSc.id !== 's-slow') {
              assert.equal(settledText.includes('SLOW_STALE'), false, `迟到慢读 s-slow 绝不得污染当前会话 ${finalSc.id}`)
            }
            if (finalSc.id === 's-corrupt-brief') {
              assert.equal(settledText.includes('READER_SURVIVES_CORRUPT_BRIEF'), true, '损坏 brief JSON 绝不得锁死有效 reader 视图')
            }
            if (finalSc.id === 's-reader-only') {
              assert.equal(settledText.includes('READER_ONLY_CONTENT'), true, 'body 缺失但 reader 有效时必须正常展示 reader')
            }
          } finally {
            view.unmount()
          }
        },
      ),
      { numRuns: 16, seed: 20261210 },
    )
  } finally {
    rtl.cleanup()
  }
})

function makeMutableFinalSource(initial: Record<string, string>): {
  readonly source: RunSource
  readonly files: Map<string, string>
} {
  const files = new Map(Object.entries(initial))
  const entriesOf = (dir: string): Entry[] => {
    const prefix = dir === '' ? '' : `${dir}/`
    const found = new Map<string, Entry['type']>()
    for (const key of files.keys()) {
      if (!key.startsWith(prefix)) continue
      const rest = key.slice(prefix.length)
      const name = rest.split('/')[0]
      if (name === undefined || name === '') continue
      const type: Entry['type'] = rest.includes('/') ? 'directory' : 'file'
      if (found.get(name) !== 'file') found.set(name, type)
    }
    return [...found].map(([name, type]) => ({ name, type }))
  }
  const source: RunSource = {
    async list(path, opts) {
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      if (files.has(path)) return { ok: false, reason: 'unreadable', detail: 'not a directory' }
      const entries = entriesOf(path)
      return entries.length === 0 ? { ok: false, reason: 'missing' } : { ok: true, value: entries }
    },
    async read(path, opts) {
      if (opts.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const text = files.get(path)
      if (text === undefined) return { ok: false, reason: 'missing' }
      return { ok: true, value: { text, lines: text.split('\n').length, eof: true } }
    },
    async version(path, opts) {
      if (opts?.signal?.aborted) return { ok: false, reason: 'unreadable', detail: 'aborted' }
      const text = files.get(path)
      return text === undefined
        ? { ok: false, reason: 'missing' }
        : { ok: true, value: `${text.length}:1000` }
    },
  }
  return { source, files }
}

// 负例留证 2026-12-27：BUG-1238 —— 删除选中版本后不得落入无出口失败态；空版本失败态仍可切回 v1。
test('BUG-1238 ResearchFinalTab：删除选中 v2 后回退 v1，空 v2 失败态仍可从 v1 选回', async () => {
  const rtl = await loadRtl()
  const { source, files } = makeMutableFinalSource({
    'drt_del/final/v1.md': '# V1-MARKER\n\nbody one\n',
    'drt_del/final/v2.md': '# V2-MARKER\n\nbody two\n',
  })
  const refreshRef: { current: (() => void) | null } = { current: null }
  const bindCommands: SidebarRightTabActions['bindCommands'] = (cmds) => {
    refreshRef.current = cmds.refresh ?? null
    return () => { refreshRef.current = null }
  }
  const view = rtl.render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-del'),
    t: tZh,
    follow: async function* () {},
    runSource: () => source,
    useTabInfo: () => makeSmTabInfo(finalAddressOf('s-del', 'drt_del/final/v1.md'), bindCommands),
  })))
  try {
    await rtl.waitFor(() => {
      if (!(view.container.textContent ?? '').includes('V1-MARKER')) throw new Error('wait v1')
      if (view.container.querySelector('[data-version-option="2"]') === null) throw new Error('wait v2 option')
    }, { timeout: 2000 })

    const v2Button = view.container.querySelector('[data-version-option="2"]')
    assert.ok(v2Button instanceof HTMLButtonElement)
    await rtl.act(async () => { v2Button.click() })
    await rtl.waitFor(() => {
      if (!(view.container.textContent ?? '').includes('V2-MARKER')) throw new Error('wait v2 content')
    }, { timeout: 2000 })

    await rtl.act(async () => {
      refreshRef.current?.()
      await new Promise<void>(resolve => setTimeout(resolve, 20))
    })
    assert.ok((view.container.textContent ?? '').includes('V2-MARKER'), 'v1/v2 都在时刷新不得改掉用户已选 v2')

    files.delete('drt_del/final/v2.md')
    await rtl.act(async () => { refreshRef.current?.() })
    await rtl.waitFor(() => {
      const text = view.container.textContent ?? ''
      if (!text.includes('V1-MARKER') || text.includes(zh.finalUnreadable)) throw new Error('wait fallback v1')
    }, { timeout: 2000 })
    assert.equal(view.container.querySelector('[data-version-option="2"]') === null, true)

    files.set('drt_del/final/v2.md', '')
    await rtl.act(async () => { refreshRef.current?.() })
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-version-option="2"]') === null) throw new Error('wait empty v2 option')
    }, { timeout: 2000 })
    const emptyV2 = view.container.querySelector('[data-version-option="2"]')
    assert.ok(emptyV2 instanceof HTMLButtonElement)
    await rtl.act(async () => { emptyV2.click() })
    await rtl.waitFor(() => {
      if (!(view.container.textContent ?? '').includes(zh.finalEmpty)) throw new Error('wait finalEmpty')
    }, { timeout: 2000 })
    const v1FromFailure = view.container.querySelector('[data-version-option="1"]')
    assert.ok(v1FromFailure instanceof HTMLButtonElement, '失败态必须保留可用版本出口')
    await rtl.act(async () => { v1FromFailure.click() })
    await rtl.waitFor(() => {
      if (!(view.container.textContent ?? '').includes('V1-MARKER')) throw new Error('wait v1 after empty')
    }, { timeout: 2000 })
  } finally {
    view.unmount()
    rtl.cleanup()
  }
})

// 负例留证 2026-12-27：BUG-1260 —— 版本切换必须作废在途证据预览，迟到 promise 不得落到新版检查器。
test('BUG-1260 ResearchFinalTab：切换版本后旧证据预览迟到不得覆盖检查器', async () => {
  const rtl = await loadRtl()
  const base = makeMutableFinalSource({
    'drt_inspect/final/v1.md': '# V1-CANON\n\nclaim one\n',
    'drt_inspect/final/v2.md': '# V2-CANON\n\nclaim two\n',
    'drt_inspect/review/claims.json': JSON.stringify({
      version: 2,
      finalRef: 1,
      claims: [{ id: 'C1', text: 'claim one', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }),
  })
  const source = base.source
  const view = rtl.render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s-inspect'),
    t: tZh,
    follow: async function* () {},
    runSource: () => source,
    useTabInfo: () => makeSmTabInfo(finalAddressOf('s-inspect', 'drt_inspect/final/v1.md'), undefined, true),
  })))
  try {
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-mock-inspect]') === null) throw new Error('wait inspect control')
    }, { timeout: 2000 })
    const ref = view.container.querySelector('[data-mock-inspect]')
    assert.ok(ref instanceof HTMLElement)
    await rtl.act(async () => { ref.click() })
    await rtl.waitFor(() => {
      if (view.container.querySelector('[data-mock-inspector-state="loading"]') === null) {
        throw new Error('wait evidence loading')
      }
    }, { timeout: 2000 })

    const v2 = view.container.querySelector('[data-version-option="2"]')
    assert.ok(v2 instanceof HTMLButtonElement)
    await rtl.act(async () => { v2.click() })
    await rtl.waitFor(() => {
      if (!(view.container.textContent ?? '').includes('V2-CANON')) throw new Error('wait v2')
    }, { timeout: 2000 })

    await rtl.act(async () => {
      evidenceControl.resolve?.({ state: 'ok' })
      await new Promise<void>(resolve => setTimeout(resolve, 20))
    })
    assert.equal(
      view.container.querySelector('[data-mock-inspector-state="ok"]') === null,
      true,
      '旧版本的证据预览迟到不得落到新版检查器',
    )
  } finally {
    view.unmount()
    rtl.cleanup()
  }
})

// 负例留证 2026-12-27：BUG-1258 —— final-print 样式不得由全局 cockpit patch 安装；只能终稿页签自己挂。
test('BUG-1258 installCockpitStylePatches 不全局安装 final-print 样式', async () => {
  await loadRtl()
  const { installCockpitStylePatches } = await import('../../../../packages/deep-research-pack/src/client/contract/styles.ts')
  const dispose = installCockpitStylePatches()
  try {
    assert.equal(
      document.head.querySelector('style[data-dsh-deep-research="final-print"]'),
      null,
      '普通页面的全局 cockpit patch 不得安装终稿 print 规则',
    )
  } finally {
    dispose()
  }
})

// 负例留证 2026-12-27：BUG-1259 —— 终稿 print 的 tab body 规则必须用稳定 data 锚点，不能留 CSS Modules 哈希类名。
test('BUG-1259 installFinalPrintStyles 使用 data-sidebar-right-tab 稳定锚点', async () => {
  await loadRtl()
  const { installFinalPrintStyles } = await import('../../../../packages/deep-research-pack/src/client/contract/styles.ts')
  const dispose = installFinalPrintStyles()
  try {
    const style = document.head.querySelector('style[data-dsh-deep-research="final-print"]')
    assert.ok(style !== null)
    const css = style.textContent ?? ''
    assert.match(css, /\[data-sidebar-right-panel\] div\[data-sidebar-right-tab\]/)
    assert.equal(css.includes('.tabBody'), false, '不得保留 CSS Modules 哈希类名 .tabBody')
  } finally {
    dispose()
  }
})


// ── 3. final-tab-patterns ──

test('终稿页签认领 glob：四个 pattern 都是 basename（不含分隔符）', () => {
  const patterns = [RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_BRIEF, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER]
  for (const pattern of patterns) {
    assert.equal(typeof pattern, 'string')
    assert.ok(pattern.length > 0, 'pattern 为空')
    assert.ok(!pattern.includes('/'), `${pattern} 含分隔符——vendor 按 basename 编译，带 / 永不命中`)
    assert.ok(!pattern.includes(':'), `${pattern} 含 scheme 分隔符——那是「整地址匹配」的另一条路，别再混用`)
  }
  assert.deepEqual(patterns, ['final.md', 'brief*.json', 'v*.md', 'readable*.md'], '四个 pattern 覆盖工作稿 / 结构化简报 / 版本账 / 读者版')
})

// 负例留证 2026-11-22：BUG-364/365/368——终稿页签只判 read.ok，空 reader/body 或读失败被静默当内容。
// 红配方：把 readArtifact 换回裸 viewIo.read，或删 finalViewOf 回退分支 → 本例红（纯行为测，不锁组件内部重构）。
test('BUG-364/365/368 终稿读取走 artifact-read + finalViewOf；空读者版与不可读正文显性降级', async () => {
  const plan = finalReadPlan('drt_demo/final.md')!
  const emptyReader = makeMaliciousRunSource({
    tree: { drt_demo: { final: { 'v1.md': '# Audit v1\n', 'readable-v1.md': '   \n' } } },
  })
  const r1 = await loadFinalBundleArtifacts({
    runSource: emptyReader.source, plan, userSelectedView: false, currentView: 'reader', signal: new AbortController().signal,
  })
  assert.equal(r1.ok, true)
  if (r1.ok) {
    assert.equal(r1.readerState, 'empty')
    assert.equal(r1.bodyState, 'ok')
    const decision = finalViewOf({ body: r1.bodyState, reader: r1.readerState, requested: 'reader' })
    assert.equal(decision.view, 'audit')
    assert.equal(decision.notice, 'readerEmpty')
  }

  const unreadableBody = makeMaliciousRunSource({
    tree: { drt_demo: { final: { 'v1.md': '# Audit v1\n' } } },
    fileFaults: { 'drt_demo/final/v1.md': 'unreadable' },
  })
  const r2 = await loadFinalBundleArtifacts({
    runSource: unreadableBody.source, plan, userSelectedView: false, currentView: 'reader', signal: new AbortController().signal,
  })
  assert.equal(r2.ok, false)
  if (!r2.ok) assert.equal(r2.failure, 'finalReadFailed')

  const emptyBody = makeMaliciousRunSource({
    tree: { drt_demo: { final: { 'v1.md': '   \n' } } },
  })
  const r3 = await loadFinalBundleArtifacts({
    runSource: emptyBody.source, plan, userSelectedView: false, currentView: 'reader', signal: new AbortController().signal,
  })
  assert.equal(r3.ok, false)
  if (!r3.ok) assert.equal(r3.failure, 'finalEmpty')
})

// 注：BUG-799 apply.ts 注册 patterns 含 brief*.json 已迁至 browser-plugin.spec.ts ①（直验真实 SidebarRightTabRegistry）。


// ── 4. html-views ──

// 负例留证 2026-12-20：BUG-886——发现用 i 的 endsWith 收任意 .html，policy 却只认 ASCII 大写的
// /^final\/[A-Za-z0-9_.-]+\.html$/，中文/大写合规文件名发现后被判 invalid。改为同一个 isHtmlViewFileName。
test('BUG-886 盘面正本：final/*.html 读取策略含非 ASCII/大写，与发现同源', async () => {
  const { artifactPolicyOf, isHtmlViewFileName } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  const { htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(
    htmlViewNamesOf(['报告-v1.html', 'Report.HTML', 'notes.md', '../evil.html']),
    ['报告-v1.html', 'Report.HTML'],
    'htmlViewNamesOf 必须与 isHtmlViewFileName/artifactPolicyOf 同源（含非 ASCII/大写、拒路径穿越）',
  )
  assert.equal(isHtmlViewFileName('报告-v1.html'), true)
  assert.equal(isHtmlViewFileName('Report.HTML'), true)
  assert.deepEqual(artifactPolicyOf('final/报告-v1.html'), { nonEmpty: true, json: false })
  assert.deepEqual(artifactPolicyOf('final/Report.HTML'), { nonEmpty: true, json: false })
  assert.equal(artifactPolicyOf('final/../evil.html'), null, '仍拒绝路径穿越')
})

test('V6.1 R1 artifactPolicyOf：final/*.html 登记（非空、非 JSON）', async () => {
  const { artifactPolicyOf } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  assert.deepEqual(artifactPolicyOf('final/report-v1.html'), { nonEmpty: true, json: false }, '本例惯例 report-vN.html 必须登记')
  assert.deepEqual(artifactPolicyOf('final/report-v2.html'), { nonEmpty: true, json: false })
  assert.deepEqual(artifactPolicyOf('final/brief-v1.html'), { nonEmpty: true, json: false }, '任意 final/*.html 泛化登记')
  assert.equal(artifactPolicyOf('final/sub/page.html'), null, '非 final 直属文件不登记（fail-loud 保留）')
  assert.equal(artifactPolicyOf('evidence/x.html'), null)
})

test('V6.1 R1 htmlViewNamesOf：发现 final/ 内任意 *.html；版本序最新在前；非 html 排除', async () => {
  const { htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(
    htmlViewNamesOf(['v1.md', 'readable-v1.md', 'brief.json', 'report-v1.html', 'report-v2.html', 'readme.txt']),
    ['report-v2.html', 'report-v1.html'],
    '按版本号新的在前（v2 > v1）',
  )
  assert.deepEqual(htmlViewNamesOf(['visual.html', 'v1.md']), ['visual.html'], '无版本号的 html 也算载体（按名排序兜底）')
  assert.deepEqual(htmlViewNamesOf(['v1.md', 'brief.json']), [], '无 html → 空数组')
  assert.deepEqual(htmlViewNamesOf([]), [])
})

// 负例留证 2026-12-20：BUG-886——brief-status 恒取 htmlViews[0]，切换 v1 仍读 v2 的 HTML。
test('BUG-886 htmlViewNameForVersion：同版本优先，无同版本回退最新', async () => {
  const { htmlViewNameForVersion } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const names = ['v1.md', 'v2.md', 'report-v1.html', 'report-v2.html', '附注.html']
  assert.equal(htmlViewNameForVersion(names, 1), 'report-v1.html')
  assert.equal(htmlViewNameForVersion(names, 2), 'report-v2.html')
  assert.equal(htmlViewNameForVersion(names, 3), 'report-v2.html', '无同版本回退最新')
  assert.equal(htmlViewNameForVersion(names, null), 'report-v2.html')
  assert.equal(htmlViewNameForVersion(['v1.md'], 1), null)
})

test('V6.1 R1 finalViewSetSignature：视图集合签名（类型级变化检测的事实底座）', async () => {
  const { finalViewSetSignatureOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const base = ['v1.md', 'readable-v1.md', 'brief.json']
  const sig1 = finalViewSetSignatureOf(base)
  assert.equal(typeof sig1, 'string')
  // 同集合 → 同签名（顺序无关）
  assert.equal(finalViewSetSignatureOf([...base].reverse()), sig1)
  // 新增 html → 签名变（类型级变化）
  assert.notEqual(finalViewSetSignatureOf([...base, 'report-v1.html']), sig1)
  // 新版本文件 → 签名变
  assert.notEqual(finalViewSetSignatureOf([...base, 'v2.md']), sig1)
  // brief 移除 → 签名变
  assert.notEqual(finalViewSetSignatureOf(['v1.md', 'readable-v1.md']), sig1)
  // 空 → 稳定
  assert.equal(finalViewSetSignatureOf([]), finalViewSetSignatureOf([]))
})

// 负例留证 2026-12-25：BUG-1229 — 同版本 HTML 视图排序/签名/择优顺序无关且确定。
// 2026-12-30 UI-03：静态 report*.html 优先于未分类 dashboard*.html，仍保持完全确定且顺序无关。
test('BUG-1229: same-version HTML views sort/signature/selection are deterministic and order-independent', async () => {
  const { finalViewSetSignatureOf, htmlViewNameForVersion, htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const a = ['report-v1.html', 'dashboard-v1.html']
  const b = [...a].reverse()
  assert.deepEqual(htmlViewNamesOf(a), ['report-v1.html', 'dashboard-v1.html'])
  assert.deepEqual(htmlViewNamesOf(b), htmlViewNamesOf(a))
  assert.equal(finalViewSetSignatureOf(a), finalViewSetSignatureOf(b))
  assert.equal(htmlViewNameForVersion(a, 1), 'report-v1.html')
  assert.equal(htmlViewNameForVersion(b, 1), 'report-v1.html')
})


// ── 5. v60-reading-contracts (S1 / S3 / S4 fullscreen banner) ──

// 必填字段给足默认值：不用 `{} as T` 兜底（type-aware lint 禁多余断言，也免掩盖字段漂移）。
const baseToolbarProps: FinalToolbarProps = {
  displayedPath: 'drt_demo/final/readable-v1.md', view: 'reader', showingReader: true, hasReader: true,
  hasAudit: true, claimsCount: 10, stateText: '读者版 v1', stateWarn: false, draftToggleLabel: null,
  isFullscreen: false,
  onToggleFullscreen: () => {}, onOpenProcess: () => {}, onChangeView: () => {},
  onToggleDraft: () => {}, onToggleToc: () => {}, onOpenSplitStatus: () => {}, t: tZh,
}
function toolbarProps(overrides: Partial<FinalToolbarProps> = {}): FinalToolbarProps {
  return { ...baseToolbarProps, ...overrides }
}

test('V6.0 S1：并排态终稿工具栏渲染带字的「专注阅读」主按钮（不是裸图标）', async () => {
  const fired: number[] = []
  const view = render(createElement(FinalToolbar, toolbarProps({ onToggleFullscreen: () => { fired.push(1) } })))
  try {
    const btn = view.container.querySelector('[data-testid="final-focus-reading"]') as HTMLButtonElement | null
    assert.ok(btn !== null, 'V6.0：并排态必须有 data-testid=final-focus-reading 的「专注阅读」按钮')
    assert.match(btn.textContent ?? '', new RegExp(zh.finalFocusReading), '按钮必须带字（zh.finalFocusReading），不是裸图标')
    fireEvent.click(btn)
    assert.deepEqual(fired, [1], '点击进入专注（用户主动）')
  } finally { cleanup() }
})

test('V6.0 S1：全屏态退路收敛为「返回」+ Esc 提示，不再渲染第二个同义全屏切换图标', async () => {
  const exits: string[] = []
  const view = render(createElement(FinalToolbar, toolbarProps({ isFullscreen: true, onToggleFullscreen: () => { exits.push('fs') } })))
  try {
    const back = view.container.querySelector('[data-testid="final-back-to-chat"]') as HTMLButtonElement | null
    assert.ok(back !== null, '全屏态保留「返回」按钮')
    assert.match(back.textContent ?? '', /返回/)
    // 布尔形态（assert.equal(<JSDOM 节点>, null) 失败路径会深比较 DOM 令 fork OOM——BUG-710 同款写法）
    const dupToggle = view.container.querySelector('[data-testid="final-fullscreen-toggle"]')
    assert.equal(dupToggle === null, true, 'V6.0：全屏态不再渲染第二个同义的全屏切换图标（宿主自带图标除外）')
    fireEvent.click(back)
    assert.deepEqual(exits, ['fs'])
    assert.match(view.container.textContent ?? '', /Esc/, '退路提示里写明 Esc')
  } finally { cleanup() }
})

test('V6.0 S1：点终稿不自动整屏——createRightbarNav 不再暴露自动整屏路径（旧 maybeAutoFullscreen 已退役）', async () => {
  const { createRightbarNav } = await import('../../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts')
  const resources: string[] = []
  let fsToggled = 0
  const origWidth = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  try {
    const host: SidebarRightResourceHost & { commandTarget: () => { pane: string }; toggleFullscreen: () => void } = {
      mounted: { getSnapshot: () => SessionId('s1'), subscribe: () => () => {} },
      isExpanded: () => true,
      toggleExpanded: () => {},
      openResource: (addr: string) => { resources.push(addr) },
      openTab: () => {},
      commandTarget: () => ({ pane: 'p1' }),
      toggleFullscreen: () => { fsToggled += 1 },
    }
    const nav = createRightbarNav(host, { openSession: () => {} }, () => {})
    assert.equal('rearmAutoFullscreen' in nav, false, 'V6.0：自动整屏与其重算面整体退役（不再有 rearmAutoFullscreen）')

    nav.openSessionFinal(SessionId('s1'), 'drt_a/final/v1.md')
    nav.openSessionFinal(SessionId('s1'), 'drt_b/final/v1.md')
    await Promise.resolve()
    assert.equal(fsToggled, 0, 'V6.0：打开报告从不自动整屏')
    assert.equal(resources.length, 2, '报告照常在右栏打开')
    nav.dispose()
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: origWidth })
  }
})

// ── S3：「过程」直达推理脉络 ──
// 负例留证 2026-12-09：终稿工具栏「过程」过去只打开「研究状态」（进度与覆盖视图），
// 好奇心重的用户要多点一下才能看到内部流程（研究题 calm-report-reading 走查第 6 站）。
// 红配方：把 ResearchFinalTab 的 openProcessFlow 回退成 openStatusPane 兜底。
test('V6.0 S3：点「过程」走注入的 openProcess（直达推理脉络），不再落回 openStatus', async () => {
  const rtl = await loadRtl()
  const { SessionId: Sid } = await import('@deepseek-ai/dsh-session/types')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const openProcessCalls: number[] = []
  const openStatusCalls: unknown[] = []
  const view = rtl.render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: Sid('s1'),
    t: tZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: false },
      panel: { isFloating: false },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md' },
        visible: true,
        actions: { openTab: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
    openStatus: (opts) => { openStatusCalls.push(opts ?? {}) },
    openProcess: () => { openProcessCalls.push(1) },
  })))
  try {
    await flushUiHelper()
    const processBtn = [...view.container.querySelectorAll('button')].find(b => (b.textContent ?? '').includes(zh.finalProcess))
    assert.ok(processBtn !== undefined, '「过程 →」按钮在场')
    fireEvent.click(processBtn)
    assert.deepEqual(openProcessCalls, [1], 'V6.0 S3：过程直达推理脉络（openProcess）')
    assert.deepEqual(openStatusCalls, [], '不再落回 openStatus 的进度与覆盖视图')
  } finally { rtl.cleanup() }
})


// ── S4：全屏阅读时的待决定横幅 + 去回答 ──
test('V6.0 S4：全屏读报告时 HITL 挂起 → 顶部一条提示；「去回答」退出全屏回到对话', async () => {
  const rtl = await loadRtl()
  const { SessionId: Sid } = await import('@deepseek-ai/dsh-session/types')
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n' } } } })
  const fsCalls: number[] = []
  const follow = async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events: [
      { type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_demo/final/v1.md' } } },
      { type: 'deliverables/presented', seq: 2, time: 2, data: { files: [{ path: 'drt_demo/final/v1.md' }] } },
    ] }
    yield { kind: 'event', event: { type: 'tool/call', seq: 3, time: 3, data: { callId: 'ask1', name: 'ask_user_question', arguments: { questions: [{ id: 'hitl2_delivery', header: '交付审阅' }] } } } }
  }
  const view = rtl.render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: Sid('s1'),
    t: tZh,
    useTabInfo: () => makeSidebarRightTabInfo({
      sidebar: { fullscreen: true },
      panel: { isFloating: false },
      tab: {
        navigation: { address: 'dsh-resource://file/session/s1/drt_demo/final/v1.md' },
        visible: true,
        actions: { openTab: () => {}, bindCommands: () => () => {} },
      },
    }),
    runSource: () => run.source,
    follow,
    toggleFullscreen: () => { fsCalls.push(1) },
  })))
  try {
    await flushUiHelper()
    const banner = view.container.querySelector('[data-testid="final-hitl-notice"]')
    assert.ok(banner !== null, 'V6.0 S4：全屏阅读时 HITL 挂起出顶部提示')
    assert.match(banner.textContent ?? '', new RegExp(zh.finalHitlPendingNotice.slice(0, 6)))
    const goBtn = view.container.querySelector('[data-testid="final-hitl-go"]')
    assert.ok(goBtn !== null, '提示带「去回答」')
    fireEvent.click(goBtn)
    assert.deepEqual(fsCalls, [1], '去回答 = 退出全屏回对话（问卡在那里）')
  } finally { rtl.cleanup() }
})


// ── 6. v61-final-html ──

const HTML_TEXT = '<!doctype html><html><body><h1>可视化报告</h1><p>lead 手写 HTML 版</p></body></html>'

function makeRun() {
  return makeMaliciousRunSource({
    tree: {
      drt_demo: {
        final: {
          'v1.md': '# 审计源\n\n正文\n',
          'readable-v1.md': '# 读者版\n\n正文\n',
          'brief.json': JSON.stringify({
            schemaVersion: 1, title: 't',
            thesis: { headline: '一句话结论', verdict: 'supported' }, kpis: [],
            boundaries: { verifiedCount: 7, blindspots: [] },
          }),
          'report-v1.html': HTML_TEXT,
        },
      },
    },
  })
}

function tabInfo(fullscreen: boolean, address = 'dsh-resource://file/session/s1/drt_demo/final/readable-v1.md'): SidebarRightTabInfo {
  return makeSidebarRightTabInfo({
    sidebar: { fullscreen },
    panel: { isFloating: false },
    tab: {
      navigation: { address },
      visible: true,
      actions: { openTab: () => {}, bindCommands: () => () => {} },
    },
  })
}

// 负例留证 2026-12-20：BUG-886——发现与读取 policy 用两套文件名语法，报告-v1.html / Report.HTML 可发现但读 invalid。
test('BUG-886 R1 盘面正本：artifactPolicyOf / readPolicyOf 接受非 ASCII 与大写 .html', async () => {
  const { artifactPolicyOf, isHtmlViewFileName } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  const { readPolicyOf } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  const { htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.equal(isHtmlViewFileName('报告-v1.html'), true)
  assert.equal(isHtmlViewFileName('Report.HTML'), true)
  for (const name of ['报告-v1.html', 'Report.HTML']) {
    assert.deepEqual(artifactPolicyOf(`final/${name}`), { nonEmpty: true, json: false })
    assert.equal(readPolicyOf(`final/${name}`), 'eof', 'HTML 读全文不落 40 行截断')
    assert.ok(htmlViewNamesOf([name]).includes(name), '发现同一文件名')
  }
})

async function renderFinal(overrides: Record<string, unknown> = {}) {
  const run = makeRun()
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => tabInfo(false),
    runSource: () => run.source,
    ...overrides,
  })))
  for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
  return { view, run }
}

test('V6.1 R2：final/ 有 html → 终稿工具栏出「HTML」入口；点击视图内嵌渲染（iframe sandbox，无脚本）', async () => {
  const { view } = await renderFinal()
  try {
    // SegmentedControl 选项不支持 testid（vendor 原语）——契约按工具栏文案断言
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined, 'V6.1：工具栏出「HTML」入口')
    fireEvent.click(seg)
    const frame = view.container.querySelector('iframe[data-testid="final-html-frame"]') as HTMLIFrameElement | null
    assert.ok(frame !== null, 'V6.1：HTML 视图 = 内嵌 iframe')
    assert.equal(frame.getAttribute('sandbox'), '', 'iframe 必须 sandbox（bundle 内容不执行脚本）')
    assert.ok((frame.getAttribute('srcdoc') ?? '').includes('可视化报告'), 'srcDoc 承载 lead 的 html 正文')
  } finally { cleanup() }
})

test('V6.1 R2：无 html 的终稿 → 不出「HTML」入口（不冒充）', async () => {
  const { makeMaliciousRunSource: mmrs } = await import('../../client-dom-helpers.ts')
  const run = mmrs({ tree: { drt_demo: { final: { 'v1.md': '# v1\n\n正文\n', 'readable-v1.md': '# 读者版\n\n正文\n' } } } })
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    sessionId: SessionId('s1'), t: tZh,
    useTabInfo: () => tabInfo(false, 'dsh-resource://file/session/s1/drt_demo/final/readable-v1.md'),
    runSource: () => run.source,
  })))
  try {
    for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 15)) })
    assert.equal(view.container.querySelector('[data-testid="final-html-seg"]'), null, '无 html 不得出 HTML 入口')
  } finally { cleanup() }
})

// 负例留证 2026-12-13：BUG-789——同源 `text/html` blob 经 `window.open(url)` 打开时继承 DSH Origin
// 且保留 opener；报告里的 `<script>` 可在宿主同源执行（Stored XSS / Reverse Tabnabbing）。
// 红配方：恢复 `window.open(URL.createObjectURL(new Blob([htmlView.text], { type: 'text/html' })))`
// 且不设 download → 下方「window.open 零调用」与 download 断言转红。
test('BUG-789：终稿 HTML 只走安全下载，不打开同源 blob 窗口', async () => {
  const blobs: Blob[] = []
  const prevCreate = URL.createObjectURL.bind(URL)
  const prevRevoke = URL.revokeObjectURL.bind(URL)
  const anchorProto = window.HTMLAnchorElement.prototype
  const origClickDesc = Object.getOwnPropertyDescriptor(anchorProto, 'click')
  const prevOpen = window.open
  let opened = 0
  let downloaded: { href: string; download: string } | null = null
  URL.createObjectURL = (blob) => { if (blob instanceof Blob) blobs.push(blob); return 'blob:mock' }
  URL.revokeObjectURL = () => {}
  Object.defineProperty(anchorProto, 'click', {
    configurable: true,
    value(this: HTMLAnchorElement) {
      downloaded = { href: this.href, download: this.download }
    },
  })
  window.open = () => { opened += 1; return null }
  try {
    const { view } = await renderFinal({ sessionId: SessionId('s1') })
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined)
    fireEvent.click(seg)
    const btn = view.container.querySelector('[data-testid="final-html-download"]')
    assert.ok(btn !== null, 'HTML 视图提供安全下载')
    fireEvent.click(btn)
    assert.equal(opened, 0, '不得调用 window.open 打开同源 blob')
    assert.deepEqual(downloaded, { href: 'blob:mock', download: 'report-v1.html' }, '必须走 <a download>')
    assert.equal(blobs[0]?.type, 'text/html;charset=utf-8')
  } finally {
    URL.createObjectURL = prevCreate
    URL.revokeObjectURL = prevRevoke
    if (origClickDesc !== undefined) Object.defineProperty(anchorProto, 'click', origClickDesc)
    window.open = prevOpen
    cleanup()
  }
})

test('V6.1 R3 refreshActionOf：类型级变化自动 load（含在读）；内容级在读 → stale、不在读 → load', async () => {
  const { refreshActionOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.equal(refreshActionOf({ typeChanged: true, contentChanged: false, visible: true }), 'load', '类型级：新增视图载体自动载入，不打断也不吞掉')
  assert.equal(refreshActionOf({ typeChanged: true, contentChanged: false, visible: false }), 'load')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: true, visible: true }), 'stale', '内容修订在读 → stale 提示（用户继续读）')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: true, visible: false }), 'load', '不在读 → 直接载入')
  assert.equal(refreshActionOf({ typeChanged: false, contentChanged: false, visible: true }), 'none')
})

test('V6.1 R3 changedWatchedNames：内容修订列出具体文件名（封顶 2 + 计数）', async () => {
  const { changedWatchedNames } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(
    changedWatchedNames([{ name: 'final/v1.md', changed: true }, { name: 'final/brief.json', changed: false }]),
    ['final/v1.md'],
  )
  assert.deepEqual(
    changedWatchedNames([
      { name: 'final/v1.md', changed: true },
      { name: 'final/brief.json', changed: true },
      { name: 'final/report-v1.html', changed: true },
    ]),
    ['final/v1.md', 'final/brief.json', '＋1'],
    '封顶 2 个 + 计数',
  )
  assert.deepEqual(changedWatchedNames([]), [])
})

// 负例留证 2026-12-20：BUG-886——studioActive 分支只走 studio-shell proseContent，HTML view
// 的 `<iframe data-testid="final-html-frame">` 永远不可达（全屏/宽幕阅读无法呈现 HTML 版）。
test('BUG-886：全屏 Studio 下点击「HTML」视图仍渲染 final-html-frame', async () => {
  const { view } = await renderFinal({ useTabInfo: () => tabInfo(true) })
  try {
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined, '前置：工具栏有 HTML 入口')
    fireEvent.click(seg)
    const frame = view.container.querySelector('iframe[data-testid="final-html-frame"]') as HTMLIFrameElement | null
    assert.ok(frame !== null, 'Studio 中 HTML iframe 必须可达')
    assert.equal(view.container.querySelector('[data-testid="final-studio-shell"]') !== null, true, '仍在 Studio shell 内')
    assert.equal(frame.getAttribute('sandbox'), '', '仍 sandbox 禁脚本')
  } finally { cleanup() }
})

test('侧栏 HTML 视图不渲染目录按钮与 TOC 抽屉', async () => {
  const { view } = await renderFinal({ useTabInfo: () => tabInfo(false) })
  try {
    const seg = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(seg !== undefined)
    fireEvent.click(seg)
    assert.ok(view.container.querySelector('iframe[data-testid="final-html-frame"]') !== null)
    const tocBtn = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.getAttribute('aria-label') ?? '') === zh.finalTocToggle)
    assert.equal(tocBtn, undefined, 'HTML iframe 视图不应渲染目录切换按钮')
    assert.equal(view.container.querySelector('[data-testid="final-studio-toc"]'), null, 'HTML iframe 视图不应渲染目录抽屉')
  } finally { cleanup() }
})

// 负例留证 2026-12-20：BUG-886——brief-status 只用 htmlViews[0] 且 watchTargetOf 不传 htmlName，
// 选 v1 仍读 report-v2.html，监听还盯旧 md 路径；view='html' 时 watch target 必须按 version 选。
test('BUG-886：loadFinalBundleArtifacts 按 target 版本选 HTML 且 watch target= html', async () => {
  const run = makeMaliciousRunSource({ tree: { drt_demo: { final: {
    'v1.md': '# v1\n\n正文一\n',
    'v2.md': '# v2\n\n正文二\n',
    'report-v1.html': '<h1>v1</h1>',
    'report-v2.html': '<h1>v2</h1>',
  } } } })
  const plan = finalReadPlan('drt_demo/final/v1.md')
  assert.ok(plan !== null)
  const result = await loadFinalBundleArtifacts({
    runSource: run.source, plan, userSelectedView: true, currentView: 'html', signal: new AbortController().signal,
  })
  assert.ok(result.ok, 'load 必须成功')
  assert.equal(result.htmlName, 'final/report-v1.html', 'v1 target 要选 report-v1.html')
  assert.equal(result.primaryName, 'final/report-v1.html', 'view=html 的 watch target 必须是选中的 HTML')
  assert.equal(result.nextView, 'html')
})

// 负例留证 2026-12-22：BUG-1053 — ResearchFinalTab 切文档未重置 htmlViews/htmlView/setSigRef/staleFiles，
// 且 watchTargetOf 漏传 htmlName。
test('BUG-1053 ResearchFinalTab：从含 HTML 的 Run A 切到无 HTML 的 Run B 不残留 HTML 视图；watchTargetOf 命中 htmlName 且 doc-reset 清空残态', async () => {
  const { watchTargetOf } = await import('../../../../packages/deep-research-pack/src/lib/run/bundle.ts')
  assert.equal(
    watchTargetOf({
      view: 'html',
      body: 'ok',
      reader: 'ok',
      brief: 'absent',
      audit: 'final/v1.md',
      readerName: 'final/readable-v1.md',
      briefName: null,
      htmlName: 'final/report-v1.html',
      draft: 'final.md',
    }),
    'final/report-v1.html',
    'BUG-1053：view=html 时 watchTargetOf 必须跟踪 htmlName',
  )
  const reset = finalBundleReducer({
    kind: 'ready',
    loadEpoch: 3,
    stale: true,
    staleFiles: ['final/report-v1.html'],
    data: {
      dir: 'drt_with_html',
      resolvedPath: 'drt_with_html/final/v1.md',
      availableVersions: [1],
      bodyState: 'ok',
      readerState: 'absent',
      briefState: 'absent',
      text: '# A',
      draftText: null,
      readerText: null,
      briefDoc: null,
      htmlViews: ['report-v1.html'],
      htmlView: { name: 'final/report-v1.html', text: HTML_TEXT },
      claimsSummary: {
        claimsState: 'absent', verdictsState: 'absent', rows: [],
        counts: { total: 0, supported: 0, partial: 0, unsupported: 0, insufficient: 0, unverified: 0, critical: 0 },
      },
      readerName: null,
      briefName: null,
      shownVersion: 1,
      fallback: false,
      versions: 1,
      reviewVerdict: 'absent',
      reviewDetail: null,
    },
  }, { kind: 'doc-reset' })
  assert.equal(reset.kind, 'loading', 'BUG-1053：doc-reset 必须离开 ready 并清空旧 htmlView/htmlViews/staleFiles')
  assert.equal(reset.loadEpoch, 4)
  const run = makeMaliciousRunSource({
    tree: {
      drt_with_html: { final: { 'v1.md': '# A\n\n正文 A\n', 'readable-v1.md': '# 读者 A\n\nA\n', 'report-v1.html': HTML_TEXT } },
      drt_no_html: { final: { 'v1.md': '# B\n\n正文 B\n', 'readable-v1.md': '# 读者 B\n\nB\n' } },
    },
  })
  const makeProps = (address: string) => makeResearchFinalTabProps({
    useTabInfo: () => tabInfo(false, address),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => run.source,
  })
  const htmlTabOf = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
  const view = render(createElement(ResearchFinalTab, makeProps('dsh-resource://file/session/s1/drt_with_html/final/readable-v1.md')))
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
    assert.ok(htmlTabOf(view.container) !== undefined, 'Run A 含 HTML 视图入口')
    view.rerender(createElement(ResearchFinalTab, makeProps('dsh-resource://file/session/s1/drt_no_html/final/readable-v1.md')))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
    assert.equal(htmlTabOf(view.container), undefined, 'BUG-1053：切到无 HTML 的 Run B 后不得残留 HTML 入口')
  } finally {
    cleanup()
  }
})

test('UI-03 html-views：静态 report.html 优先于 deck.html、解析裸 vN.html，并精确检测交互脚本', async () => {
  const { htmlContainsScript, htmlVersionOf, htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(htmlViewNamesOf(['deck.html', 'report.html', 'reader.html']), ['report.html', 'reader.html', 'deck.html'])
  assert.equal(htmlVersionOf('v1.html'), 1)
  assert.equal(htmlVersionOf('v2.html'), 2)
  assert.equal(htmlContainsScript('<!doctype html><html><body><p>Static</p></body></html>'), false)
  assert.equal(htmlContainsScript('<!doctype html><html><script>console.log(1)</script></html>'), true)
})

test('UI-26 ResearchFinalTab：全屏精读态将背景兄弟节点标记 inert / aria-hidden，退出/卸载后精确恢复并归还焦点', async () => {
  const shell = document.createElement('div')
  const sidebar = document.createElement('div')
  sidebar.setAttribute('data-testid', 'research-sidebar-shell')
  const triggerBtn = document.createElement('button')
  triggerBtn.textContent = 'Focus reading'
  const host = document.createElement('div')
  host.setAttribute('data-rightbar-col', '')
  const sibling = document.createElement('div')
  sibling.setAttribute('aria-hidden', 'false')
  shell.append(sidebar, sibling, triggerBtn, host)
  document.body.appendChild(shell)
  triggerBtn.focus()
  const run = makeMaliciousRunSource({
    tree: { drt_inert: { final: { 'v1.md': '# Title\n\nBody\n' } } },
  })
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    useTabInfo: () => tabInfo(true, 'dsh-resource://file/session/s1/drt_inert/final/v1.md'),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => run.source,
  })), { container: host })
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
    assert.equal(sibling.getAttribute('aria-hidden'), 'true')
    assert.equal(sibling.inert, true)
    assert.equal(sidebar.getAttribute('aria-hidden'), 'true')
    assert.equal(sidebar.inert, true)
    view.unmount()
    assert.equal(sibling.getAttribute('aria-hidden'), 'false')
    assert.equal(sibling.inert, false)
    assert.equal(sidebar.getAttribute('aria-hidden'), null)
    assert.equal(sidebar.inert, false)
    assert.equal(document.activeElement, triggerBtn, 'UI-26：退出全屏精读后须将焦点归还触发元素')
  } finally {
    cleanup()
    shell.remove()
  }
})

test('useFinalBundleLoader：切换 HTML 文件仅重读目标 HTML，不触发 doc-reset 或重读正文', async () => {
  const reads: string[] = []
  const base = makeMaliciousRunSource({
    tree: {
      drt_html_sw: {
        final: {
          'v2.md': '# Report v2\n\nBody\n',
          'report-v2.html': '<html><body>Static v2</body></html>',
          'deck-v2.html': '<html><body>Deck v2</body></html>',
        },
      },
    },
  })
  const source: RunSource = {
    ...base.source,
    read: async (path, opts) => {
      reads.push(path)
      return base.source.read(path, opts)
    },
  }
  const view = render(createElement(ResearchFinalTab, makeResearchFinalTabProps({
    useTabInfo: () => tabInfo(false, 'dsh-resource://file/session/s1/drt_html_sw/final/v2.md'),
    sessionId: SessionId('s1'),
    t: tZh,
    follow: async function* () {},
    runSource: () => source,
  })))
  try {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)) })
    const htmlTab = [...view.container.querySelectorAll('[data-testid="final-toolbar"] button')]
      .find(b => (b.textContent ?? '').trim() === zh.finalTabHtml)
    assert.ok(htmlTab !== undefined, 'HTML tab should exist')
    fireEvent.click(htmlTab)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
    const deckBtn = [...view.container.querySelectorAll('[data-testid="final-html-switcher"] button')]
      .find(b => (b.textContent ?? '').includes('deck-v2.html'))
    assert.ok(deckBtn !== undefined, 'deck-v2.html button should exist')
    const readsBeforeSwitch = reads.length
    reads.length = 0
    assert.ok(readsBeforeSwitch > 0)
    fireEvent.click(deckBtn)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
    const frame = view.container.querySelector('[data-testid="final-html-frame"]')
    assert.match(frame?.getAttribute('srcdoc') ?? '', /Deck v2/)
    assert.equal(reads.some(p => p.endsWith('final/v2.md')), false, '切 HTML 不得重读 final/v2.md 或触发整页 doc-reset')
    assert.equal(reads.some(p => p.endsWith('final/deck-v2.html')), true)
  } finally {
    cleanup()
  }
})
