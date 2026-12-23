import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { displayNameOf, displayPatternsOf, displaySectionsOf, displaySummaryOf } from '../../packages/deep-research-pack/src/client/contract/builtin-display.ts'
import { historyEventsAfter } from '../../packages/deep-research-pack/src/client/contract/session-follow.ts'
import { INITIAL_GRAPH_FEED_STATE, reduceGraphFeed } from '../../packages/deep-research-pack/src/client/research-graph/graph-state.ts'

const ROOT = resolve(import.meta.dirname, '../..')

describe('round7 Wave 2 client P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1160 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1160: builtin-display guards against prototype keys', () => {
    for (const key of ['toString', 'constructor', 'valueOf', 'hasOwnProperty', '__proto__']) {
      expect(() => displaySectionsOf(key)).not.toThrow()
      expect(displaySectionsOf(key)).toBeNull()
      expect(displayNameOf(key, k => `T:${k}`)).toBe(key)
      expect(displaySummaryOf(key, k => `T:${k}`, 'fb')).toBe('fb')
      expect(displayPatternsOf(key, k => `T:${k}`)).toBe('')
    }
  })

  // 负例留证 2026-12-23：BUG-1161 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1161: historyEventsAfter comparator satisfies strict weak ordering with mixed seq/no-seq', () => {
    const out = historyEventsAfter(
      [{ seq: 10, type: 'a' }, { type: 'no-seq' }],
      { kind: 'history', hasMore: true, events: [{ seq: 5, type: 'b' }] },
    )
    const seqs = out.map(e => (e as { seq?: number }).seq).filter((s): s is number => typeof s === 'number')
    expect(seqs).toEqual([5, 10])
  })

  // 负例留证 2026-12-23：BUG-1162 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1162: useGraphFeed does not abort freshly recovered stream via followAttempt effect dep', () => {
    const hookSrc = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts'), 'utf8')
    const depMatch = /\}, \[leadSessionId, follow, ([^\]]+)\]\)/.exec(hookSrc)
    expect(depMatch?.[1]).not.toBe('followAttempt')
    // Reducer still resets retry budget on bind-slug (BUG-936).
    const afterRetry = reduceGraphFeed(INITIAL_GRAPH_FEED_STATE, { kind: 'follow-retry' })
    expect(afterRetry.followAttempt).toBe(1)
    expect(reduceGraphFeed(afterRetry, { kind: 'bind-slug', slug: 'demo' }).followAttempt).toBe(0)
  })

  // 负例留证 2026-12-23：BUG-1163 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1163: CitationHoverLayer bumps reqIdRef on closeImmediate and cache hit', () => {
    const src = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx'), 'utf8')
    const closeBlock = /const closeImmediate = useCallback\(\(\) => \{[\s\S]*?\}, \[clearTimers\]\)/.exec(src)?.[0] ?? ''
    expect(closeBlock).toMatch(/reqIdRef\.current\s*(?:\+=\s*1|\+\+)/)
    const cacheBlock = /if \(cached !== undefined && cached\.state !== 'loading'\) \{[\s\S]*?return\s*\}/.exec(src)?.[0] ?? ''
    expect(cacheBlock).toMatch(/reqIdRef\.current\s*(?:\+=\s*1|\+\+)/)
  })

  // 负例留证 2026-12-23：BUG-1164 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1164: root final.md check uses bundle-relative path and scanTrigger does not flash diskDelivered', () => {
    const pillSrc = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'), 'utf8')
    const feedSrc = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/research-status/useStatusFeed.ts'), 'utf8')
    expect(pillSrc).not.toMatch(/fromReceipt\.path\.endsWith\('\/final\.md'\)\s*&&\s*!fromReceipt\.path\.includes\('\/final\/'\)/)
    expect(feedSrc).not.toMatch(
      /receiptDeliveryAtScan\.path\.endsWith\('\/final\.md'\)\s*&&\s*!receiptDeliveryAtScan\.path\.includes\('\/final\/'\)/,
    )
    const scanEffect = /useEffect\(\(\) => \{\s*setDiskDelivered\(null\)/.test(pillSrc)
    expect(scanEffect).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1165 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1165: useOperationQueue guards sendCoach catch and !sent.ok against stale operations', () => {
    const src = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/method-library/useOperationQueue.ts'), 'utf8')
    const block = /sent = await sendCoach\([\s\S]*?setReceipt\(\{ ok: false/.exec(src)?.[0] ?? ''
    const staleChecks = block.match(/pendingOperationRef\.current !== operation/g) ?? []
    expect(staleChecks.length).toBeGreaterThanOrEqual(2)
  })
})
