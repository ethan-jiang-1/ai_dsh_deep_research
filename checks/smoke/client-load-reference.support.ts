// client-load-reference.support.ts — client-load 冒烟的磁盘参考对象构建器（smoke 层支援件）。
// 被谁消费：checks/smoke/client-load.entry.ts（静态 import）与 checks/smoke/e2e-021rc2.entry.ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clientHistoryWindow, readSessionEvents, resolveSessionLog } from '../lib/shared/session-log.ts'
import { isEvidenceCardName } from '../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { sessionBundleOf, deriveSteps, latestRunVersion } from '../../packages/deep-research-pack/src/lib/run/run-client.ts'
import { foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { readinessOfSources } from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { decodeDeliveredReceipt, latestFinalDelivery } from '../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import type { SelectableSession } from '../lib/harness/client-load-select.ts'
import { selectBoundSession } from '../lib/harness/client-load-select.ts'
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
interface BoundSessionCandidate extends SelectableSession {
  readonly sessionId: string
  readonly slug: string
  readonly events: readonly unknown[]
  readonly logPath: string
  readonly marker: string | null
  readonly tailAskPending: boolean
}
interface UnboundSessionCandidate {
  sessionId: string
  title: string
}
interface DeliveredSessionTarget {
  sessionId: string
  title: string
  slug: string
  path: string
  eventCount: number
  tail: number
}
export interface ClientLoadReferenceInput {
  root: string
  sessionsRoot: string
  sessionGroup: string
}
export interface FileFaceOptions {
  delivered?: boolean
}
export function prepareClientLoadReference({ root, sessionsRoot, sessionGroup }: ClientLoadReferenceInput) {
  const hasTurns = (events: readonly unknown[]): boolean => events.some(j => asRecord(j)?.type === 'turn/end')
  const isTopLevel = (events: readonly unknown[]): boolean => {
    const sessionEvent = events.find(j => asRecord(j)?.type === 'session')
    return asRecord(sessionEvent)?.delegationDepth === 0
  }
  const lastTitleOf = (events: readonly unknown[]): string | null => {
    const titles = events.filter(j => asRecord(j)?.type === 'session/title')
    const lastTitle = titles[titles.length - 1]
    const value = asRecord(asRecord(lastTitle)?.data)?.title
    return typeof value === 'string' ? value : null
  }
  const unboundCandidates: UnboundSessionCandidate[] = []
  const candidates: BoundSessionCandidate[] = []
  const deliveredSessions: DeliveredSessionTarget[] = []
  const titleCounts = new Map<string, number>()
  let scanned = 0
  for (const { logPath, m, sessionId } of readdirSync(join(sessionsRoot, sessionGroup))
    .map((d) => {
      const entryLogPath = resolveSessionLog(join(sessionsRoot, sessionGroup, d))
      let mtime = 0
      try { if (entryLogPath) mtime = statSync(entryLogPath).mtimeMs } catch { /* 缺席日志不作为候选 */ }
      return { logPath: entryLogPath, m: mtime, sessionId: d }
    })
    .sort((a, b) => b.m - a.m)) {
    if (m === 0 || logPath === null) continue
    const { readable, events } = readSessionEvents(logPath)
    if (!readable || !hasTurns(events) || !isTopLevel(events)) continue
    const title = lastTitleOf(events)
    if (title === null || title.trim() === '') continue
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1)
    const windowedEvents = clientHistoryWindow(events)
    const header = asRecord(events[0])
    const workspaceRoot = header?.type === 'session' && typeof header.cwd === 'string' ? header.cwd : undefined
    const slug = sessionBundleOf(windowedEvents, workspaceRoot)
    const assistantTexts = events.filter(e => asRecord(e)?.type === 'assistant/message')
      .map((e) => {
        const content = asRecord(asRecord(asRecord(e)?.data)?.message)?.content
        if (!Array.isArray(content)) return ''
        return content
          .filter(c => asRecord(c)?.type === 'text')
          .map(c => asRecord(c)?.text)
          .filter(text => typeof text === 'string')
          .join(' ').trim()
      })
      .filter(t => t.length >= 40)
    const lastAssistantText = assistantTexts[assistantTexts.length - 1]
    const marker = lastAssistantText === undefined ? null : lastAssistantText.slice(0, 24)
    // 尾窗挂起谓词（BUG-003 合流：回边盘侧真值 = deriveAnchors 直调——锚点判型走 lib 同一
    const probeTitled = title === '渐进面探针会话'
    const stillHot = Date.now() - m < 30 * 60_000
    const windowed = windowedEvents
    const delivery = latestFinalDelivery(windowed, join(root, 'research-workspace'))
    if (slug !== undefined && delivery !== null && !probeTitled && !stillHot && deliveredSessions.length < 8) {
      let tail = Number.POSITIVE_INFINITY
      for (let i = windowed.length - 1; i >= 0; i--) {
        if (latestFinalDelivery([windowed[i]]) !== null) { tail = windowed.length - 1 - i; break }
      }
      deliveredSessions.push({ sessionId, title, slug, path: delivery.path, eventCount: events.length, tail })
    }
    if (slug !== undefined) {
      if (!probeTitled && !stillHot) {
        const sessionEvent = events.find(j => asRecord(j)?.type === 'session')
        const rawPreset = asRecord(sessionEvent)?.agentPreset
        candidates.push({
          sessionId,
          title,
          slug,
          events,
          logPath,
          eventCount: events.length,
          marker,
          tailAskPending: foldHitlPending(windowedEvents).pending,
          agentPreset: typeof rawPreset === 'string' ? rawPreset : '',
        })
      }
    } else if (unboundCandidates.length < 5) {
      unboundCandidates.push({ sessionId, title })
    }
    scanned++
    if (candidates.length >= 5 && unboundCandidates.length >= 1 && deliveredSessions.length >= 3) break
    if (scanned >= 150) break
  }
  // （BUG-001 同族：期望随绑定态漂移——第三例即短会话被绑定）。地板按事件数划线，取最新
  const RICH_FLOOR = 60
  deliveredSessions.sort((a, b) => a.tail - b.tail)
  const boundSession = selectBoundSession(candidates, titleCounts, RICH_FLOOR)
  const bundleBaseOf = (slug: string): string | null => {
    for (const base of [
      join(root, 'research-workspace', `drt_${slug}`),
      join(root, 'research-workspace', 'archive', `drt_${slug}`),
      join(root, 'research-workspace', '_abandoned', `drt_${slug}`),
    ]) {
      if (existsSync(base)) return base
    }
    return null
  }
  const fileFaceOf = (slug: string, opts: FileFaceOptions = {}) => {
    const base = bundleBaseOf(slug)
    if (base === null) return null
    const names = new Set(readdirSync(base))
    const evidenceCount = existsSync(join(base, 'evidence')) ? readdirSync(join(base, 'evidence')).filter(f => isEvidenceCardName(f)).length : 0
    const questionText = names.has('question.md') ? readFileSync(join(base, 'question.md'), 'utf8') : null
    const rawLine = questionText?.split('\n').find(l => l.trim() !== '' && !l.startsWith('#')) ?? null
    const flatLine = rawLine !== null ? rawLine.replace(/\*\*/g, '').replace(/`/g, '').trim() : null
    const firstLine = flatLine === null ? null : flatLine.slice(0, 72)
    const questionLine = flatLine === null || flatLine === '' ? null : flatLine.length > 72 ? `${flatLine.slice(0, 72)}…` : flatLine
    const reviewText = names.has('review.md') ? readFileSync(join(base, 'review.md'), 'utf8') : null
    const declarationText = names.has('review') && existsSync(join(base, 'review', 'readiness.json'))
      ? readFileSync(join(base, 'review', 'readiness.json'), 'utf8')
      : null
    const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir: names.has('review') })
    const reviewFail = reading.source === 'declaration' || reading.source === 'prose'
      ? (reading.pass ? false : true)
      : null
    const versions = existsSync(join(base, 'final')) ? latestRunVersion(readdirSync(join(base, 'final'))) : 0
    let receiptDelivered = false
    if (names.has('delivered.json')) {
      try {
        const parsedReceipt: unknown = JSON.parse(readFileSync(join(base, 'delivered.json'), 'utf8'))
        receiptDelivered = decodeDeliveredReceipt(parsedReceipt).ok
      } catch {
        receiptDelivered = false
      }
    }
    const delivered = opts.delivered ?? receiptDelivered
    // 步态盘侧真值（BUG-001 / BUG-512）：done/current 期望随磁盘文件与交付态走；
    const steps = deriveSteps({
      question: names.has('question.md') ? 'present' : 'absent',
      team: names.has('question.md') ? 'present' : 'absent',
      leads: names.has('leads.md') ? 'present' : 'absent',
      evidence: evidenceCount,
      findings: names.has('findings.md') ? 'present' : 'absent',
      review: names.has('review.md') ? 'present' : 'absent',
      final: names.has('final.md') ? 'present' : 'absent',
    }, undefined, { delivered })
    return { base, evidenceCount, delivered: names.has('final.md'), hasQuestion: names.has('question.md'), firstLine, questionLine, steps, reviewFail, versions }
  }
  return { boundSession, unboundCandidates, deliveredSessions, fileFaceOf }
}
