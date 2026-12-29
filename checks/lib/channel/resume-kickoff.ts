// resume-kickoff.ts — `run-kickoff --session` 续跑注入的决策与写盘时序（BUG-505 的机制落点）。
//
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { findSessionDir, readSessionEvents, resolveSessionLog } from '../shared/session-log.ts'
import { reconcileInjectedMessage } from './inject-reconcile.ts'
import { foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { parseAskQuestions, isDeliveryReviewCard } from './ask-drive.ts'
import { attributionBundleOf, closingProvenanceRow, appendDecisionsRow } from '../shared/hitl-provenance.ts'
import { askIndefiniteOf, bundleDirOf } from '../shared/run-state.ts'
import { localDateStr } from '../shared/local-date.ts'
import { isRecord } from '../shared/unknown-readers.ts'
export const RESUME_POLL_ATTEMPTS = 8
export const RESUME_POLL_MS = 3000
export interface ClosingRowDecision {
  closing: { cardKey: string, bundleDir: string, slug: string } | null
  notice: string | null
}
export interface ResumeKickoffInput {
  sessionId: string
  prompt: string
  home: string
  workspaceRoot: string
  rpc: (endpoint: string, payload: object) => Promise<unknown>
  sleep?: ((ms: number) => Promise<void>) | undefined
  attempts?: number | undefined
  intervalMs?: number | undefined
  now?: (() => number) | undefined
  date?: (() => string) | undefined
}
export interface ResumeKickoffResult {
  code: 0 | 1 | 2
  landed: boolean
  refused: boolean
  closing: { cardKey: string, bundleDir: string, slug: string } | null
  notices: string[]
}
const defaultSleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
export function sessionLogOf({ home, sessionId }: { home: string, sessionId: string }): string | null {
  if (typeof home !== 'string' || home === '') return null
  const dir = findSessionDir(join(home, 'sessions'), sessionId)
  return dir === null ? null : resolveSessionLog(dir)
}
export function closingRowOf({ events, workspaceRoot }: { events: readonly unknown[], workspaceRoot: string }): ClosingRowDecision {
  const lastAsk = [...events].reverse().find((e): e is Record<string, unknown> =>
    isRecord(e) && e.type === 'tool/call' && isRecord(e.data) && e.data.name === 'ask_user_question')
  const askArgs = lastAsk !== undefined && isRecord(lastAsk.data) ? lastAsk.data.arguments : undefined
  const questions = parseAskQuestions(askArgs)
  const askText = typeof askArgs === 'string'
    ? askArgs
    : JSON.stringify(askArgs ?? {})
  const cardKey = isDeliveryReviewCard(questions, askText) ? 'anchor-2' : 'anchor-1'
  const slug = attributionBundleOf(events, workspaceRoot)
  if (slug === null) return { closing: null, notice: 'run-kickoff: 记账跳过——归属未定（该会话尚无 write/edit 命中任何 bundle）' }
  const name = `drt_${slug.replace(/^drt_/, '')}`
  const dir = bundleDirOf(workspaceRoot, name)
  if (dir !== null && existsSync(join(dir, 'question.md'))) return { closing: { cardKey, bundleDir: dir, slug: name }, notice: null }
  return { closing: null, notice: `run-kickoff: 记账跳过——三位置找不到 ${name} 的 question.md` }
}
export async function resumeKickoff({
  sessionId,
  prompt,
  home,
  workspaceRoot,
  rpc,
  sleep = defaultSleep,
  attempts = RESUME_POLL_ATTEMPTS,
  intervalMs = RESUME_POLL_MS,
  now = () => Date.now(),
  date = () => localDateStr(),
}: ResumeKickoffInput): Promise<ResumeKickoffResult> {
  const notices: string[] = []
  const note = (message: string): void => { notices.push(message) }
  const logPath = sessionLogOf({ home, sessionId })
  const read = logPath === null ? { readable: false, events: [] } : readSessionEvents(logPath)
  if (logPath !== null && !read.readable) {
    note('run-kickoff: 拒绝注入——会话日志存在但损坏或不可读，无法确认是否处于活等待（timeout:-1）')
    return { code: 2, landed: false, refused: true, closing: null, notices }
  }
  const events = Array.isArray(read.events) ? read.events : []
  const pending = foldHitlPending(events).pending
  const indefinite = pending && askIndefiniteOf(events) === true
  if (indefinite) {
    note('run-kickoff: 拒绝注入——该会话的挂起问询是活等待（timeout:-1）：挂起的回合永不收尾，'
      + '文本注入只会 splice 进 next-turn、永不被消费（guides/run-ops.md §3）。')
    note('run-kickoff: 处方 = 用真浏览器作答（node --import tsx/esm tools/channel/hitl-answer.ts --port <p> --token <t>），'
      + '或让 lead 重发一张 timed 卡；本次未发送 prompt，bundle 零改动（§Decisions 未写）。')
    return { code: 2, landed: false, refused: true, closing: null, notices }
  }
  let closing: ResumeKickoffResult['closing'] = null
  if (pending) {
    const row = closingRowOf({ events, workspaceRoot })
    closing = row.closing
    if (row.notice !== null) note(row.notice)
  } else if (events.length > 0) {
    note('run-kickoff: 记账跳过——该会话当前无挂起问询（foldHitlPending=false）')
  }
  const sinceMs = now() - 1000
  if (logPath === null) {
    note(`run-kickoff: ⚠ 找不到会话日志（会话 ${sessionId.slice(0, 12)}… 不在 ${join(home, 'sessions')} 下）——注入已发出但**未对账**`)
  }
  await rpc('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] },
  })
  note(`run-kickoff: prompt 已送入已存会话 ${sessionId.slice(0, 8)}…（续跑）`)
  let landed = false
  for (let i = 0; i < attempts && !landed; i += 1) {
    if (logPath !== null) {
      const polled = readSessionEvents(logPath)
      if (polled.readable && reconcileInjectedMessage({ events: polled.events, text: prompt, sinceMs }).landed) landed = true
    }
    if (!landed && i < attempts - 1) await sleep(intervalMs)
  }
  if (landed && closing !== null) {
    try {
      const row = closingProvenanceRow({ cardKey: closing.cardKey, text: prompt, date: date() })
      appendDecisionsRow({
        bundle: closing.bundleDir,
        row,
        journalNote: `**挂起问询由操作侧自由文本关闭（记账行已落 §Decisions）**：${closing.cardKey}`,
      })
      note(`run-kickoff: 关闭挂起的记账行已落 §Decisions（${closing.cardKey} → bundle ${closing.slug}）`)
    } catch (error) {
      note(`run-kickoff: ⚠ 记账行落地失败（${String(error).slice(0, 120)}）——请人工按记账纪律补记`)
    }
  }
  return { code: landed ? 0 : 1, landed, refused: false, closing, notices }
}
