// final-loading-state-machine.spec.ts — M3 ② ResearchFinalTab 多产物（body/reader/brief/verdicts）加载与中止交错状态机属性测试。
//
// 验证不变量（fast-check 随机交错加载/切会话/重载/中止/坏简报/缺正文/多轮 verdicts-rN）：
//   1. 会话快速切换或手动重载时，旧会话慢读/迟到响应绝不覆盖新会话内容或错误态；
//   2. brief JSON 损坏（invalid）时绝不锁死有效 reader/audit 视图，视图回落可读正文且无致命报错；
//   3. body 缺失但 readable-vN.md 有效时正常展示可读版；两者皆缺时显性报错不白屏；
//   4. 多轮 verdicts-r1..r12（含 r10+ 两位轮次与 UTF-8 BOM）始终按数值最大轮次选取，绝不按字典序误选 r9 > r10。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import fc from 'fast-check'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl } from '../../client-dom-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchFinalTab } from '../../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx'
import { finalAddressOf, finalViewOf } from '../../../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { readClaimsAndVerdicts, type ClaimsVerdictsView } from '../../../../packages/deep-research-pack/src/lib/run/claims-verdicts.ts'
import type { Entry, Outcome, Page, RunSource } from '../../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'

const evidenceControl = vi.hoisted(() => ({ resolve: null as null | ((entry: unknown) => void) }))

vi.mock('../../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts', () => ({
  useEvidencePreview: () => ({
    getCached: () => undefined,
    loadPreview: () => new Promise((resolve) => { evidenceControl.resolve = resolve }),
  }),
}))

vi.mock('../../../../packages/deep-research-pack/src/client/research-final/StudioInspectorPane.tsx', () => ({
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

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)

const tZh = makeUiTranslator(zh)

const makeTabInfo = (
  address: string,
  bindCommands?: SidebarRightTabActions['bindCommands'],
  fullscreen = false,
): SidebarRightTabInfo =>
  stubAs<SidebarRightTabInfo>({
    tab: stubAs<SidebarRightTabInfo['tab']>({
      visible: true,
      navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address }),
      actions: stubAs<SidebarRightTabActions>({
        openTab: () => {},
        openResource: () => {},
        bindCommands: bindCommands ?? (() => () => {}),
      }),
    }),
    sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen }),
    panel: stubAs<SidebarRightTabInfo['panel']>({ isFloating: false }),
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
          const makeProps = (sc: (typeof scenarios)[number]): FinalProps => stubAs<FinalProps>({
            sessionId: SessionId(sc.id),
            t: tZh,
            runSource: (sid: SessionId): RunSource => sources[String(sid)] ?? fallbackSource,
            useTabInfo: () => makeTabInfo(finalAddressOf(sc.id, `drt_${sc.slug}/final/v1.md`)),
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
  const view = rtl.render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s-del'),
    t: tZh,
    follow: async function* () {},
    runSource: () => source,
    useTabInfo: () => makeTabInfo(finalAddressOf('s-del', 'drt_del/final/v1.md'), bindCommands),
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
  const view = rtl.render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s-inspect'),
    t: tZh,
    follow: async function* () {},
    runSource: () => source,
    useTabInfo: () => makeTabInfo(finalAddressOf('s-inspect', 'drt_inspect/final/v1.md'), undefined, true),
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
