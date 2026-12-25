import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { loadRtl, makeMaliciousRunSource, makeTranslator } from '../client-dom-helpers.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { createFinalAvailabilityStore } from '../../../packages/deep-research-pack/src/client/contract/final-availability-store.ts'
import type { RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import type { ResearchHeaderPillProps } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import {
  finalViewSetSignatureOf, htmlViewNameForVersion, htmlViewNamesOf,
} from '../../../packages/deep-research-pack/src/client/research-final/html-views.ts'

const stubAs = <T>(value: Partial<T>): T => value as T
const T = 1_800_000_000_000
const deliveredEvents = [
  { type: 'turn/start', seq: 1, time: T - 3, data: { turn: 1 } },
  { type: 'tool/call', seq: 2, time: T - 2, data: { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_gone/question.md' } } },
  { type: 'deliverables/presented', seq: 3, time: T - 1, data: { turn: 2, callId: 'p1', files: [{ path: 'drt_gone/final/readable-v1.md' }] } },
  { type: 'turn/end', seq: 4, time: T - 1, data: { turn: 2 } },
]
function makeFollow(events: readonly unknown[]): ResearchHeaderPillProps['follow'] {
  return stubAs<ResearchHeaderPillProps['follow']>(async function* () {
    yield { kind: 'history', events }
  })
}

describe('round8 Wave 5 client P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1228 修复前红；回退 delivery useMemo（新对象每渲染）→ 本用例红。
  it('BUG-1228: delivered + question.md settles instead of looping question.md reads', async () => {
    const { ResearchHeaderPill } = await import('../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx')
    const rtl = await loadRtl()
    const { source } = makeMaliciousRunSource({
      tree: { drt_gone: { 'question.md': '# Q\n', final: { 'readable-v1.md': '# R1\n', 'v1.md': '# V1\n' } } },
    })
    let reads = 0
    let listCalls = 0
    const wrapped = stubAs<RunSource>({
      ...source,
      list: async (...args: Parameters<RunSource['list']>) => {
        listCalls += 1
        return await source.list(...args)
      },
      read: async (...args: Parameters<RunSource['read']>) => {
        const path = args[0]
        if (String(path).endsWith('question.md')) {
          reads += 1
          if (reads > 50) return { ok: false, reason: 'unreadable', detail: 'test-stop' }
        }
        return await source.read(...args)
      },
    })
    const finalAvailability = createFinalAvailabilityStore({ runSource: () => wrapped })
    const tZh = makeTranslator(zh) as ResearchHeaderPillProps['t']
    const view = rtl.render(createElement(ResearchHeaderPill, stubAs<ResearchHeaderPillProps>({
      sessionId: 's1' as never,
      t: tZh,
      follow: makeFollow(deliveredEvents),
      openStatus: () => {},
      openFinal: () => {},
      runSource: () => wrapped,
      finalAvailability,
    })))
    try {
      for (let i = 0; i < 4 && reads < 50; i += 1) {
        await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 150)) })
      }
      expect(reads).toBeLessThanOrEqual(3)
      expect(listCalls).toBeLessThan(20)
    } finally {
      view.unmount()
      rtl.cleanup()
    }
  }, 90_000)

  // 负例留证 2026-12-25：BUG-1229 修复前红；回退同版本 tie-break → 本用例红。
  it('BUG-1229: same-version HTML views sort/signature/selection are deterministic and order-independent', () => {
    const a = ['report-v1.html', 'dashboard-v1.html']
    const b = [...a].reverse()
    expect(htmlViewNamesOf(a)).toEqual(['dashboard-v1.html', 'report-v1.html'])
    expect(htmlViewNamesOf(b)).toEqual(htmlViewNamesOf(a))
    expect(finalViewSetSignatureOf(a)).toBe(finalViewSetSignatureOf(b))
    expect(htmlViewNameForVersion(a, 1)).toBe('dashboard-v1.html')
    expect(htmlViewNameForVersion(b, 1)).toBe('dashboard-v1.html')
  })
})
