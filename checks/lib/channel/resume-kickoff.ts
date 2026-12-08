// resume-kickoff.ts — `run-kickoff --session` 续跑注入的决策与写盘时序（BUG-505 的机制落点）。
//
// 为什么存在：续跑注入有两个动作——把自由文本送进在飞会话，以及替「被关闭的挂起 HITL」写一条
// §Decisions 记账行。两者不是原子的：活等待（`timeout: -1`）的回合永不收尾，文本只会 splice 进
// next-turn、永不被消费（run-ops §3）；此时先写记账行 = 给未拍板的 run 伪造交付记录。故：
//   ① 活等待形态**在发送前**拒绝（exit 2，bundle 零改动）并给真浏览器处方；
//   ② 记账行只在「会话日志出现本条 user/message」之后落（送达是对账事实，不是 RPC 返回）。
//
// 分层：本模块持决策与时序，IO 可注入（rpc / sleep / now / date），CLI 只做参数搬运；keyless
// 契约测试 = tests/run/channel/resume-kickoff.spec.ts（假 rpc + 真临时日志 + 真 bundle 文件）。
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

export const RESUME_POLL_ATTEMPTS = 8
export const RESUME_POLL_MS = 3000

/** 挂起问询 → 记账归属（bundle + 卡型）；closing=null 时 notice 说明为何跳过。 */
export interface ClosingRowDecision {
  closing: { cardKey: string, bundleDir: string, slug: string } | null
  notice: string | null
}

/** `resumeKickoff` 输入（IO 全部可注入：rpc / sleep / now / date，CLI 只做参数搬运）。 */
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

/** `resumeKickoff` 结果：code 2 = 前置形态不允许（活等待/日志不可读），1 = 送达未对账，0 = 送达成立。 */
export interface ResumeKickoffResult {
  code: 0 | 1 | 2
  landed: boolean
  refused: boolean
  closing: { cardKey: string, bundleDir: string, slug: string } | null
  notices: string[]
}

/** 解析后的对象守卫（事件形状不可信：只做结构判定，不猜字段）。 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 缺省等待：真运行时 3s，测试注入 0。 */
const defaultSleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 定位目标会话的 canonical 日志（`DSH_HOME/sessions/<group>/<session-id>/`）。
 * @returns {string|null} 日志路径；会话目录/日志缺席 → null（调用方据此报「未对账」）。
 */
export function sessionLogOf({ home, sessionId }: { home: string, sessionId: string }): string | null {
  if (typeof home !== 'string' || home === '') return null
  const dir = findSessionDir(join(home, 'sessions'), sessionId)
  return dir === null ? null : resolveSessionLog(dir)
}

/**
 * 挂起问询 → 记账归属（bundle + 卡型）。判据源与会话日志同一份事件流。
 * @returns {{closing: {cardKey: string, bundleDir: string, slug: string}|null, notice: string|null}}
 */
export function closingRowOf({ events, workspaceRoot }: { events: readonly unknown[], workspaceRoot: string }): ClosingRowDecision {
  const lastAsk = [...events].reverse().find((e): e is Record<string, unknown> =>
    isRecord(e) && e.type === 'tool/call' && isRecord(e.data) && e.data.name === 'ask_user_question')
  const askArgs = lastAsk !== undefined && isRecord(lastAsk.data) ? lastAsk.data.arguments : undefined
  const questions = parseAskQuestions(askArgs)
  const askText = typeof askArgs === 'string'
    ? askArgs
    : JSON.stringify(askArgs ?? {})
  const cardKey = isDeliveryReviewCard(questions, askText) ? 'anchor-2' : 'anchor-1'
  const slug = attributionBundleOf(events)
  if (slug === null) return { closing: null, notice: 'run-kickoff: 记账跳过——归属未定（该会话尚无 write/edit 命中任何 bundle）' }
  const name = `drt_${String(slug).replace(/^drt_/, '')}`
  const dir = bundleDirOf(workspaceRoot, name)
  if (dir !== null && existsSync(join(dir, 'question.md'))) return { closing: { cardKey, bundleDir: dir, slug: name }, notice: null }
  return { closing: null, notice: `run-kickoff: 记账跳过——三位置找不到 ${name} 的 question.md` }
}

/**
 * 续跑注入：拒绝活等待 → 发送 → 对账 → （对账成立才）记账。
 * @param {object} o
 * @param {string} o.sessionId 目标会话 id（含 `session-` 前缀的日志目录名）。
 * @param {string} o.prompt 自由文本。
 * @param {string} o.home DSH home（会话日志根 = `<home>/sessions`）。
 * @param {string} o.workspaceRoot 研究工作区根（bundle 发现用）。
 * @param {(endpoint: string, payload: object) => Promise<unknown>} o.rpc 已鉴权的 RPC 调用。
 * @param {(ms: number) => Promise<void>} [o.sleep] 轮询等待。
 * @param {number} [o.attempts] 对账轮数（缺省 8）。
 * @param {number} [o.intervalMs] 轮询间隔（缺省 3000）。
 * @param {() => number} [o.now] 时钟（对账下界 = now() - 1000）。
 * @param {() => string} [o.date] 记账日期（本地日）。
 * @returns {Promise<{code: 0|1|2, landed: boolean, refused: boolean, closing: object|null, notices: string[]}>}
 *   code 2 = 前置形态不允许（活等待），1 = 送达未对账，0 = 送达成立。
 */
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
  const pending = foldHitlPending(events).pending === true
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
    note(`run-kickoff: ⚠ 找不到会话日志（会话 ${String(sessionId).slice(0, 12)}… 不在 ${join(home, 'sessions')} 下）——注入已发出但**未对账**`)
  }
  await rpc('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] },
  })
  note(`run-kickoff: prompt 已送入已存会话 ${String(sessionId).slice(0, 8)}…（续跑）`)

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
