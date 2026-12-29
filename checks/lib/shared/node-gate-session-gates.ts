// node-gate-session-gates.ts — session-bound HITL and present gates (keyless pure logic).
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, posix, resolve } from 'node:path'
import { portableBundlePath } from './path-hygiene.ts'
import { finalVersionsIn } from './final-version.ts'
import { planCardsOf } from './plan-card.ts'
import { HITL_CONTRACT_DATE, PRE_CONTRACT_NOTE, decisionsLines, isPreContract, readinessOfBundle } from './node-gate-contracts.ts'
import { epochDateOf, toDateStr } from '../gates/schema-scan-core.ts'
import { askKindOf } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { bareBundleSlugOf, briefVersionOf, bundleDirOf, finalPathOf, finalVersionOf, readableVersionOf } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { RUN_SLUG } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { isHitl2DecisionMention, isHitl2Mention } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { argsObjectOf, OwnSessionJournal, toolWritePathsOf, writeBundleSlugsOf, WRITE_TOOLS } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { isRecord, textOf } from './unknown-readers.ts'
import { durableAgentPresetFromJsonl } from './agent-preset.ts'
export type SessionLogReader = (path: string) => string | null
export interface WitnessBoundSession {
  sessionId: string
  group: string
  logPath: string
}
export interface WitnessPresent {
  path: string
  version: number | null
  sessionId: string
  callId: string | null
  turn: unknown
  time: number | null
}
export interface WitnessReply {
  callId: unknown
  label: string
  proxy: boolean
  time: number | null
  askTime: number | null
}
export interface WitnessAsk {
  callId: unknown
  time: number | null
}
export interface WitnessScan {
  logs: number
  boundLogs: number
  presented: WitnessPresent[]
  replies: WitnessReply[]
  stalePresented: number
  staleReplies: number
  boundSessions: WitnessBoundSession[]
  latestAsk: WitnessAsk | undefined
  latestReply: WitnessReply | null
}
export interface PresentedStatus {
  status: 'FOUND' | 'NONE' | 'UNATTESTED'
  detail: string
  events: WitnessPresent[]
  logs: number
  boundLogs: number
  stale: number
}
export interface RepliesStatus {
  status: 'FOUND' | 'NONE' | 'UNATTESTED'
  detail: string
  replies: WitnessReply[]
  logs: number
  boundLogs: number
  stale: number
  latestAsk: WitnessAsk | undefined
  latestReply: WitnessReply | null
}
export interface SessionGateVerdict {
  status: string
  detail: string | undefined
}
export interface WitnessLogFacts {
  slugs: string[]
  presented: Array<{ path: string, callId: unknown, turn: unknown, time: number | null }>
}
export const emptyOnUnreadableLogReader: SessionLogReader = (p) => {
  if (p.endsWith('.zstd')) {
    console.error(`node-gate-core: ${p} 是压缩日志——纯 reader 不解压，按空语料继续（判据偏红方向）；zstd 读取由驱动壳注入（checks/run-gates/node-gate.ts）`)
    return ''
  }
  return readFileSync(p, 'utf8')
}
/**
 * 旧场（无 run.md）的 present 见证：只认 present 的 `files[].path`（以及单个 `path`/`file`）
 * 经 `portableBundlePath` 归一到本 bundle 的 `final.md` / `final/vN.md`。整段载荷子串不再算——
 * 别的 bundle 的 present 在 note 里提一句本 slug 不能冒充路径（BUG-168）。
 * @param {string} sessionsRoot
 * @param {string} slug
 * @param {(path: string) => string | null} [readLog]
 * @param {string | null} [bundleDir]
 */
function presentInLogs(
  sessionsRoot: string,
  slug: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  bundleDir: string | null = null,
): boolean {
  if (!bundleDir || !sessionsRoot || !existsSync(sessionsRoot) || !slug) return false
  const bare = slug.replace(/^drt_/, '')
  const target = new RegExp(`^drt_${escapeRe(bare)}/final(?:/v\\d+)?\\.md$`)
  const rawTarget = new RegExp(`(?:^|/)drt_${escapeRe(bare)}/final(?:/v\\d+)?\\.md$`)
  const pathsOf = (args: Record<string, unknown>): string[] => {
    const out: string[] = []
    if (Array.isArray(args.files)) {
      for (const file of args.files) {
        if (typeof file === 'string') out.push(file)
        else if (isRecord(file)) {
          for (const key of ['path', 'file', 'file_path', 'filePath']) {
            const value = file[key]
            if (typeof value === 'string') out.push(value)
          }
        }
      }
    }
    for (const key of ['path', 'file', 'file_path', 'filePath']) {
      const value = args[key]
      if (typeof value === 'string') out.push(value)
    }
    return out
  }
  const walk = (dir: string): boolean => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) { if (walk(p)) return true; continue }
      if (!/\.jsonl(\.zstd)?$/.test(ent.name)) continue
      const text = readLog(p)
      if (!text) continue
      for (const line of text.split('\n')) {
        if (!line.includes('"type":"tool/call"') && !line.includes('"type":"tool-call"')) continue
        if (!line.includes('"present"')) continue
        let e: unknown
        try { e = JSON.parse(line) } catch { continue }
        const d: unknown = isRecord(e) ? (e.data ?? e) : undefined
        if (!isRecord(d) || d.name !== 'present') continue
        const args = argsObjectOf(d.arguments)
        if (args === null) continue
        for (const raw of pathsOf(args)) {
          const normalized = raw.replace(/\\/g, '/')
          if (!normalized.split('/').includes('..') && rawTarget.test(normalized)) return true
          const label = portableBundlePath(raw, bundleDir)
          if (label !== null && target.test(label)) return true
        }
      }
    }
    return false
  }
  return walk(sessionsRoot)
}
const isLeadLog = (text: string): boolean => {
  const first = text.split('\n', 1)[0] ?? ''
  let header: unknown
  try { header = JSON.parse(first) } catch { return false }
  if (!isRecord(header) || header.type !== 'session' || (header.delegationDepth ?? 0) !== 0) return false
  // BUG-890：统一委托 durableAgentPresetFromJsonl（header init + 逐条 agent-preset/selected apply）。
  return durableAgentPresetFromJsonl(text) === 'lead'
}
const leadLogHeaderOf = (text: string): {
  readonly cwd: string | null
  readonly sessionHeader: { readonly isSeeded?: unknown; readonly origin?: unknown }
} | null => {
  try {
    const h: unknown = JSON.parse(text.split('\n', 1)[0] ?? '')
    if (!isRecord(h) || h.type !== 'session') return null
    const cwd = typeof h.cwd === 'string' && h.cwd.trim() !== '' ? h.cwd : null
    return {
      cwd,
      sessionHeader: { isSeeded: h.isSeeded, origin: h.origin },
    }
  } catch { return null }
}
const leadLogCwdOf = (text: string): string | null => leadLogHeaderOf(text)?.cwd ?? null
const sameWorkspacePath = (a: string, b: string): boolean => {
  const norm = (value: string): string => {
    try { return realpathSync(value) } catch { return resolve(value) }
  }
  return norm(a) === norm(b)
}
const hasLogFiles = (root: string): boolean => {
  if (!root || !existsSync(root)) return false
  const walk = (dir: string): boolean => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) { if (walk(p)) return true; continue }
      if (/\.jsonl(\.zstd)?$/.test(ent.name)) return true
    }
    return false
  }
  return walk(root)
}
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 变更类工具正本直接复用 pack `journal-wire.ts#WRITE_TOOLS`（BUG-774）。 */
const eventDateOf = (e: unknown): string | null => (isRecord(e) && typeof e.time === 'number' && Number.isFinite(e.time) ? toDateStr(new Date(e.time)) : null)
function witnessEventsOf(text: string): unknown[] {
  const out: unknown[] = []
  for (const line of text.split('\n')) {
    if (
      !line.includes('"session"')
      && !line.includes('session/end-seed')
      && !line.includes('"tool/call"')
      && !line.includes('"tool/result"')
      && !line.includes('deliverables/presented')
      && !line.includes('user-question-reply')
    ) continue
    try { out.push(JSON.parse(line)) } catch { /* 坏行跳过 */ }
  }
  return out
}
export function witnessFactsOfLog(text: string): WitnessLogFacts | null {
  if (!isLeadLog(text)) return null
  const header = leadLogHeaderOf(text)
  const rawEvents = witnessEventsOf(text)
  const journal = OwnSessionJournal.of(rawEvents, header?.sessionHeader ?? null)
  const events = journal.ownEvents
  const cwd = header?.cwd ?? null
  const slugs = [...writeBundleSlugsOf(journal, RUN_SLUG, {
    ...(cwd ? { workspaceRoot: cwd } : {}),
  })]
  const presented: WitnessLogFacts['presented'] = []
  for (const e of events) {
    if (!isRecord(e) || e.type !== 'deliverables/presented') continue
    const data = isRecord(e.data) ? e.data : {}
    for (const f of Array.isArray(data.files) ? data.files : []) {
      presented.push({
        path: (isRecord(f) && typeof f.path === 'string' ? f.path : '').replace(/\\/g, '/'),
        callId: data.callId,
        turn: data.turn,
        time: typeof e.time === 'number' ? e.time : null,
      })
    }
  }
  return { slugs, presented }
}
/** 变更类工具正本直接复用 pack `journal-wire.ts#WRITE_TOOLS`（BUG-774）；写绑定直接复用 `writeBundleSlugsOf`。 */
const APPROVAL_LABEL_RE = /定稿|finalize|deliver as[- ]is/i
/** 否定/继续调研的前缀与整句标记：`不定稿`、`未定稿`、`继续调研`、`do not finalize` 等（英文否定词带单词边界，防误杀 note: finalize，BUG-1112）。 */
const APPROVAL_NEGATION_PREFIX_RE = /(?:不|未|没|别|勿|暂|暂缓|推迟|先不|待|稍后|是否|继续|重新|再|取消|停止|拒绝|反对|否决|\b(?:do not|don't|dont|never|not|no|defer|postpone|without|cancel|stop|hold|pending|reject|decline|refuse|later)\b)/i
const APPROVAL_CONTINUE_RE = /(?:继续调研|继续研究|再调研|重新调研|暂不|先不|暂缓|稍后|待定|是否|pending|hold off|on hold|\blater\b)/i
/**
 * HITL2 选项标签 → 是否构成「批准定稿」。
 * 只认肯定式：`按现稿定稿（Recommended）` 通过；`不定稿（继续调研）`、`do not finalize`、
 * `finalize? no`、`定稿吗？`、`finalize later` 一律不通过（2026-12-14 复盘 + BUG-1112）。
 * @param label - 用户实际选中的标签（可为空串）。
 * @returns 原标签（通过）或 null（不构成批准）。
 */
export function approvalLabelOf(label: string): string | null {
  const text = label.trim()
  if (text === '') return null
  // BUG-1112：疑问句与暂缓标记一律不构成批准定稿。
  if (/[?？]|吗|是否/.test(text)) return null
  const match = APPROVAL_LABEL_RE.exec(text)
  if (match === null) return null
  const prefix = text.slice(0, match.index)
  const suffix = text.slice(match.index + match[0].length)
  if (APPROVAL_NEGATION_PREFIX_RE.test(prefix)) return null
  if (APPROVAL_CONTINUE_RE.test(text)) return null
  // BUG-873 / BUG-1059 / BUG-1112：中文后缀否定（定稿不行/先修改）、布尔否（finalize: false）、暂缓与英文 reject/decline 判非批准。
  if (/\b(?:no|not|never|reject|decline|refuse|false|deferred|postponed|later)\b|不行|不可以|不可行|拒绝|反对|否决|不同意|暂缓|稍后/i.test(suffix)) return null
  return label
}
const collectLabels = (o: unknown, labels: string[]): void => {
  if (o === null || typeof o !== 'object') return
  if (isRecord(o)) {
    if (Array.isArray(o.selected)) labels.push(...o.selected.map(String))
    else if (typeof o.selected === 'string') labels.push(o.selected)
    if (typeof o.custom === 'string' && o.custom.trim() !== '') labels.push(o.custom)
  }
  for (const v of Object.values(o)) if (v !== null && typeof v === 'object') collectLabels(v, labels)
}
export function scanWitnessLogs(
  sessionsRoot: string,
  slug: string,
  { readLog = emptyOnUnreadableLogReader, contract = null, workspaceRoot = null }: {
    readLog?: SessionLogReader | undefined
    contract?: string | null | undefined
    /** BUG-897：给定则按 header.cwd 做工作区归属（另一工作区同名 slug 的答复不作证）。 */
    workspaceRoot?: string | null | undefined
  } = {},
): WitnessScan {
  const out: WitnessScan = {
    logs: 0,
    boundLogs: 0,
    presented: [],
    replies: [],
    stalePresented: 0,
    staleReplies: 0,
    boundSessions: [],
    latestAsk: undefined,
    latestReply: null,
  }
  const bare = slug.replace(/^drt_/, '')
  if (!sessionsRoot || !bare || !existsSync(sessionsRoot)) return out
  // （BUG-433：只 present 读者版的交付曾被判「present 缺席」RED）。
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) { walk(p); continue }
      if (!/\.jsonl(\.zstd)?$/.test(ent.name)) continue
      const text = readLog(p)
      if (!text) continue
      out.logs++
      if (!isLeadLog(text)) continue
      const header = leadLogHeaderOf(text)
      const rawEvents = witnessEventsOf(text)
      const journal = OwnSessionJournal.of(rawEvents, header?.sessionHeader ?? null)
      const events = journal.ownEvents
      const cwd = header?.cwd ?? leadLogCwdOf(text)
      if (!writeBundleSlugsOf(journal, RUN_SLUG, {
        ...(cwd ? { workspaceRoot: cwd } : {}),
      }).has(bare)) continue
      // BUG-897 / BUG-1058：绑定键必须是 (workspaceRoot, slug)；缺失 cwd 亦 fail-closed 跳过。
      if (workspaceRoot !== null && workspaceRoot !== '') {
        if (cwd === null || !sameWorkspacePath(cwd, workspaceRoot)) continue
      }
      out.boundLogs++
      const sessionId = basename(dirname(p))
      const group = basename(dirname(dirname(p)))
      if (!out.boundSessions.some(item => item.sessionId === sessionId)) {
        out.boundSessions.push({ sessionId, group, logPath: p })
      }
      const asks = new Map<unknown, { args: string, time: number | null }>()
      for (const e of events) {
        if (!isRecord(e) || e.type !== 'tool/call' || !isRecord(e.data) || e.data.name !== 'ask_user_question') continue
        const rawArgs = e.data.arguments
        const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? '')
        if (askKindOf(argsObjectOf(rawArgs ?? '')) === 'hitl2') {
          asks.set(e.data.callId, { args, time: typeof e.time === 'number' ? e.time : null })
        }
      }
      // 只认最新一条交付审阅 ask：更早 ask 的答复不得为更新的版本作证（BUG-075）。
      for (const [askKey, info] of asks) {
        const current = out.latestAsk
        if (current === undefined || (info.time ?? 0) >= (current.time ?? 0)) out.latestAsk = { callId: askKey, time: info.time }
      }
      for (const e of events) {
        if (!isRecord(e)) continue
        const data = isRecord(e.data) ? e.data : {}
        if (e.type === 'deliverables/presented') {
          const date = eventDateOf(e)
          for (const f of Array.isArray(data.files) ? data.files : []) {
            const path = (isRecord(f) && typeof f.path === 'string' ? f.path : '').replace(/\\/g, '/')
            const canonical = finalPathOf(path)
            if (canonical === null) continue
            const bundleDir = bundleDirOf(canonical)
            if (bundleDir === null || bareBundleSlugOf(bundleDir.replace(/\/+$/, '')) !== bare) continue
            const fileName = canonical.slice(canonical.lastIndexOf('/') + 1)
            const version = finalVersionOf(fileName) ?? readableVersionOf(fileName) ?? briefVersionOf(fileName)
            if (contract !== null && date !== null && date < contract) { out.stalePresented++; continue }
            out.presented.push({
              path,
              version,
              sessionId: basename(dirname(p)),
              callId: typeof data.callId === 'string' ? data.callId : null,
              turn: data.turn,
              time: typeof e.time === 'number' ? e.time : null,
            })
          }
          continue
        }
        if (asks.size === 0) continue
        if (e.type === 'tool/result') {
          const message = isRecord(data.message) ? data.message : {}
          const callId = message.toolCallId
          if (callId !== undefined && asks.has(callId)) {
            const askInfo = asks.get(callId) ?? { args: '', time: null }
            const content = (Array.isArray(message.content) ? message.content : [])
              .map(item => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
              .join('\n')
            let parsed: unknown = null
            try { parsed = JSON.parse(content) } catch { /* 文本答复 */ }
            const labels: string[] = []
            collectLabels(parsed, labels)
            const label = labels.map(approvalLabelOf).find((item): item is string => item !== null)
            if (label !== undefined) {
              const date = eventDateOf(e)
              if (contract !== null && date !== null && date < contract) out.staleReplies++
              else out.replies.push({
                callId,
                label,
                proxy: /代理模拟|hitl-answer|代理代答/.test(content + askInfo.args),
                time: typeof e.time === 'number' ? e.time : null,
                askTime: askInfo.time,
              })
            }
          }
        }
        const items: readonly unknown[] = Array.isArray(data.inserted) ? data.inserted : (data.source !== undefined ? [data] : [])
        for (const item of items) {
          const source = isRecord(item) && isRecord(item.source) ? item.source : undefined
          if (source?.kind !== 'user-question-reply') continue
          if (!asks.has(source.callId)) continue
          if (source.outcome !== undefined && source.outcome !== 'answered') continue
          const askInfo = asks.get(source.callId) ?? { args: '', time: null }
          const date = eventDateOf(e)
          if (contract !== null && date !== null && date < contract) { out.staleReplies++; continue }
          const contentEntries: readonly unknown[] = isRecord(item) && Array.isArray(item.content) ? item.content : []
          const content = contentEntries
            .map(entry => (isRecord(entry) && typeof entry.text === 'string' ? entry.text : ''))
            .join('\n')
          let parsed: unknown = null
          try { parsed = JSON.parse(content) } catch { /* 文本答复 */ }
          const labels: string[] = []
          collectLabels(parsed, labels)
          if (labels.length === 0 && content.trim() !== '') labels.push(content.trim())
          const label = labels.map(approvalLabelOf).find((entry): entry is string => entry !== null)
          if (label === undefined) continue
          out.replies.push({
            callId: source.callId,
            label,
            proxy: /代理模拟|hitl-answer|代理代答/.test(content + askInfo.args),
            time: typeof e.time === 'number' ? e.time : null,
            askTime: askInfo.time,
          })
        }
      }
    }
  }
  walk(sessionsRoot)
  if (out.latestAsk !== undefined) {
    const latestAsk = out.latestAsk
    out.latestReply = out.replies.filter(reply => reply.callId === latestAsk.callId).at(-1) ?? null
  }
  return out
}
function presentedStatusOf(scan: WitnessScan): PresentedStatus {
  if (scan.logs === 0) return { status: /** @type {'UNATTESTED'} */ ('UNATTESTED'), detail: '会话语料缺席——present 无证据', events: [], logs: 0, boundLogs: 0, stale: 0 }
  const base = { events: [], logs: scan.logs, boundLogs: scan.boundLogs, stale: scan.stalePresented }
  if (scan.presented.length > 0) {
    return { ...base, status: /** @type {'FOUND'} */ ('FOUND'), events: scan.presented, detail: `deliverables/presented ${scan.presented.length} 条（绑定本 bundle 的 lead 会话 ${scan.boundLogs} 个）` }
  }
  if (scan.stalePresented > 0) return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: `会话语料在场，但有 ${scan.stalePresented} 条 present 早于契约纪元——本 run 无有效见证` }
  if (scan.boundLogs === 0) return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: '会话语料在场，但无绑定本 bundle 的 lead 会话——present 无归属（跨 run 会话不得作证）' }
  return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: '会话语料在场，但无指向本 bundle 的 deliverables/presented 事件' }
}
function repliesStatusOf(scan: WitnessScan): RepliesStatus {
  if (scan.logs === 0) return { status: /** @type {'UNATTESTED'} */ ('UNATTESTED'), detail: '会话语料缺席——HITL2 答复无证据', replies: [], logs: 0, boundLogs: 0, stale: 0, latestAsk: undefined, latestReply: null }
  const base = { replies: [], logs: scan.logs, boundLogs: scan.boundLogs, stale: scan.staleReplies, latestAsk: scan.latestAsk, latestReply: scan.latestReply ?? null }
  if (scan.replies.length > 0) {
    return { ...base, status: /** @type {'FOUND'} */ ('FOUND'), replies: scan.replies, detail: `user-question-reply ${scan.replies.length} 条（绑定本 bundle 的 lead 会话 ${scan.boundLogs} 个）` }
  }
  if (scan.staleReplies > 0) return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: `会话语料在场，但有 ${scan.staleReplies} 条答复早于契约纪元——本 run 无有效见证` }
  if (scan.boundLogs === 0) return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: '会话语料在场，但无绑定本 bundle 的 lead 会话——HITL2 答复无归属（跨 run 会话不得作证）' }
  return { ...base, status: /** @type {'NONE'} */ ('NONE'), detail: '会话语料在场，但无绑定本 bundle 的 callId 答复（选定定稿）' }
}
export function presentedInLogs(
  sessionsRoot: string,
  slug: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  opts: { contract?: string | null | undefined; workspaceRoot?: string | null | undefined } = {},
): PresentedStatus {
  return presentedStatusOf(scanWitnessLogs(sessionsRoot, slug, { readLog, contract: opts.contract ?? null, workspaceRoot: opts.workspaceRoot ?? null }))
}
export function hitl2ReplyInLogs(
  sessionsRoot: string,
  slug: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  opts: { contract?: string | null | undefined; workspaceRoot?: string | null | undefined } = {},
): RepliesStatus {
  return repliesStatusOf(scanWitnessLogs(sessionsRoot, slug, { readLog, contract: opts.contract ?? null, workspaceRoot: opts.workspaceRoot ?? null }))
}
/**
 * 门①（HITL 锚点门，可导入；keyless；BUG-006 实证反证）。
 * 判据 = **写过本 bundle 方向契约文件**（会话日志含指向 `drt_<slug>/question.md` 的
 * write 调用）的会话里，带 **HITL1 签名**（问卡含「研究类型」——persona 三问之首，问卡
 * id 可变故认 header/题面词）的 ask_user_question 调用 ≥ 1。绑定语义 = HITL1 与立项
 * 同场的合同本身；两轮真 bundle 实拍否定更宽的绑定（sibling 预检的提及/读取都会把
 * 邻场与历史场次的 ask 串进来——时间锚也漏历史场次）。
 * 零例外合同（persona「ask 调用硬约束」同日落地）——无豁免形态。
 * 断代：交付日 < HITL_CONTRACT_DATE → PRE-CONTRACT 不计红（run bundle 是交付记录）。
 * @param {string} bundleDir @param {string} sessionsRoot @param {string | undefined} [hitlDate] @param {(path: string) => string | null} [readLog]
 * @returns {{ status: 'PASS'|'RED'|'N/A'|'PRE-CONTRACT'|'UNATTESTED', detail: string }}
 */
export function hitlAskGate(
  bundleDir: string,
  sessionsRoot: string,
  hitlDate?: string | null,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
): SessionGateVerdict {
  const qPath = join(bundleDir, 'question.md')
  if (!existsSync(qPath)) {
    return { status: 'N/A', detail: 'question.md 不在场——门①无对象（方向契约未立，不越界判交互面）' }
  }
  if (!hasLogFiles(sessionsRoot)) {
    return { status: 'UNATTESTED', detail: '会话语料缺席——门①无法核对 HITL1 锚点（无证据 ≠ PASS）' }
  }
  const bindMark = `${basename(bundleDir)}/question.md`
  const bindSlug = bindMark.split('/')[0] ?? ''
  let asks = 0
  let hitl1Signed = 0
  let writerSessions = 0
  let planCards = 0
  const planCardOver: number[] = []
  if (sessionsRoot && existsSync(sessionsRoot)) {
    const scan = (dir: string): void => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, ent.name)
        if (ent.isDirectory()) { scan(p); continue }
        if (!/\.jsonl(\.zstd)?$/.test(ent.name)) continue
        const text = readLog(p)
        if (!text || (!text.includes('ask_user_question') && !text.includes(bindSlug))) continue
        // BUG-1058：HITL1 锚点只认 Lead 顶层会话，subagent/worker 日志不得作证。
        if (!isLeadLog(text)) continue
        let sessionWrites = false
        let sessionAsks = 0
        let sessionSigned = 0
        for (const line of text.split('\n')) {
          if (!line.includes('"tool/call"')) continue
          let e: unknown
          try { e = JSON.parse(line) } catch { continue }
          const d: unknown = isRecord(e) ? (e.data ?? e) : undefined
          if (!isRecord(d) || typeof d.name !== 'string') continue
          if (d.name === 'ask_user_question') {
            sessionAsks++
            // 中文字面「研究类型」，英文/结构化 id 的合规 HITL1 卡判 RED（BUG-432；同文件门③早有英文兜底）。
            if (askKindOf(argsObjectOf(d.arguments)) === 'hitl1') sessionSigned++
            continue
          }
          if (!WRITE_TOOLS.has(d.name) || sessionWrites) continue
          // BUG-805：只认结构化写路径（write/edit/apply_patch），不拿整个 arguments 字符串找子串——
          const acceptedParents = new Set([bindSlug, bindSlug.startsWith('drt_') ? bindSlug : `drt_${bindSlug}`])
          sessionWrites = toolWritePathsOf(d.name, d.arguments).some((target) => {
            const segments = posix.normalize(target.replaceAll('\\', '/')).replace(/^\.\//, '').split('/')
            return segments.at(-1) === 'question.md' && acceptedParents.has(segments.at(-2) ?? '')
          })
        }
        if (!sessionWrites) continue
        writerSessions++
        asks += sessionAsks
        hitl1Signed += sessionSigned
        const cards = planCardsOf(text)
        planCards += cards.length
        for (const c of cards) if (c.overLimit) planCardOver.push(c.questionChars)
      }
    }
    scan(sessionsRoot)
  }
  const pre = isPreContract(bundleDir, hitlDate, HITL_CONTRACT_DATE)
  if (hitl1Signed === 0) {
    return {
      status: pre ? 'PRE-CONTRACT' : 'RED',
      detail: `写过 question.md 的会话 ${writerSessions} 个、ask ${asks} 次，但 HITL1 签名（研究类型问）0 次——两 HITL 锚点之首缺失（BUG-006 形态：快路径自我豁免；persona 契约 = 任何研究请求先 HITL1，零例外）` +
        (pre ? PRE_CONTRACT_NOTE : ''),
    }
  }
  return { status: 'PASS', detail: `写过 question.md 的会话 ${writerSessions} 个：HITL1 签名 ask ${hitl1Signed} 次（总 ask ${asks} 次）——锚点在场` + planCardNote(planCards, planCardOver) }
}
function planCardNote(planCards: number, planCardOver: readonly number[]): string {
  if (planCardOver.length > 0) {
    return `；⚠ WARN 计划确认卡正文超 ≤200 字纪律：${planCardOver.map(n => `${n} 字`).join(' / ')}`
      + '（口径 = ask 的 question 字段全长；先记账不拦交付——升硬门的前置 = 措辞收紧后遵守率改善）'
  }
  return planCards > 0 ? `；计划确认卡正文合规（${planCards} 张 ≤200 字）` : ''
}
export { isHitl2DecisionMention, isHitl2Mention }
export function hitl2RowGate(
  bundleDir: string,
  sessionsRoot: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  witness: WitnessScan | null = null,
): { gate: SessionGateVerdict, rows: string[] } {
  const finalDir = join(bundleDir, 'final')
  const versionFiles = finalVersionsIn(finalDir).map(n => `v${n}.md`)
  const qPath = join(bundleDir, 'question.md')
  const qText = existsSync(qPath) ? readFileSync(qPath, 'utf8') : null
  const dec = qText ? decisionsLines(qText) : []
  const mentions = dec.filter(l => isHitl2Mention(l))
  const epoch = epochDateOf(bundleDir)
  const hasRun = epoch !== null
  const contract = epoch === null || epoch === '' ? null : epoch
  let gate: SessionGateVerdict
  if (versionFiles.length === 0) {
    gate = { status: 'N/A', detail: 'final/ 版本记账不在场——门③无对象（bundle 未到交付段；显式标注，不静默跳过）' }
  } else if (!qText) {
    gate = { status: 'RED', detail: 'final/ 记账在场但 question.md 缺席——方向契约文件失踪，fail-loud（不静默跳过）' }
  } else if (mentions.length === 0) {
    gate = { status: 'RED', detail: `final/ 记账在场（${versionFiles.join(', ')}）但 §Decisions 无任何 HITL2 记录行——人读记录缺席（G8 形态）` }
  } else if (!hasRun) {
    gate = { status: 'UNATTESTED', detail: '无 run.md 契约纪元——门③无结构化见证面（旧场不做证据推断；重新验收先补契约纪元）' }
  } else if (contract === null) {
    gate = { status: 'RED', detail: 'run.md 契约纪元缺失/非法——门③见证无下界，不采信历史答复（修正 = 补 created/contract）' }
  } else {
    // 散文行只要求在场，不判 pending / 决策词——词表判型已删除（BUG-140/149 的类）。
    const scan = witness ?? scanWitnessLogs(sessionsRoot, basename(bundleDir), { readLog, contract, workspaceRoot: dirname(bundleDir) })
    const reply = repliesStatusOf(scan)
    if (reply.status === 'UNATTESTED') {
      gate = { status: 'UNATTESTED', detail: `§Decisions 有 ${mentions.length} 条 HITL2 记录行，但会话语料缺席——事件链无证据（无证据 ≠ PASS）` }
    } else if (reply.status !== 'FOUND') {
      gate = {
        status: 'RED',
        detail: `§Decisions 有 ${mentions.length} 条 HITL2 记录行，但${reply.stale > 0 ? ` ${reply.stale} 条答复早于契约纪元、` : ''}会话语料无**绑定本 bundle 的 lead 会话**里 callId 绑定的答复（选定定稿）——文本行不能自证，跨 run 答复不作证`,
      }
    } else if (reply.latestAsk === undefined) {
      gate = { status: 'RED', detail: 'HITL2 记录行在场，但绑定会话里没有交付审阅 ask——答复无对象，不能自证' }
    } else if (reply.latestReply === null) {
      gate = { status: 'RED', detail: `HITL2 记录行在场，但最新交付审阅 ask（callId ${textOf(reply.latestAsk.callId)}）未答复——更早 ask 的答复不能为更新的版本作证（G8 形态）` }
    } else if (typeof reply.latestReply.time !== 'number' || !Number.isFinite(reply.latestReply.time)) {
      gate = { status: 'RED', detail: 'HITL2 答复缺可读 time（数值毫秒）——事件链顺序无法证明，不作批准' }
    } else if (
      typeof reply.latestReply.askTime !== 'number'
      || !Number.isFinite(reply.latestReply.askTime)
      || reply.latestReply.time < reply.latestReply.askTime
    ) {
      // BUG-1059：答复时间早于 ask.time（倒序）或 askTime 不可读，无法证成因果顺序。
      gate = { status: 'RED', detail: 'HITL2 答复时间早于对应 ask（或 ask 缺可读 time）——事件链顺序非法，不作批准' }
    } else {
      const r = reply.latestReply
      gate = { status: 'PASS', detail: `HITL2 事件链在场：最新 ask callId ${textOf(r.callId)} 选定「${r.label}」${r.proxy ? '（代理模拟，已显式标记）' : ''}` }
    }
  }
  return { gate, rows: mentions }
}
export function presentGate(
  bundleDir: string,
  sessionsRoot: string,
  hitl2Rows: readonly string[],
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  witness: WitnessScan | null = null,
): SessionGateVerdict {
  const slug = basename(bundleDir)
  const finalPath = join(bundleDir, 'final.md')
  const readiness = readinessOfBundle(bundleDir)
  if (!existsSync(finalPath)) {
    return { status: 'N/A', detail: 'final.md 当前版不在场——门②无对象' }
  }
  if (['missing', 'invalid', 'mismatch', 'ambiguous'].includes(readiness.source)) {
    return { status: 'RED', detail: readiness.detail }
  }
  if (!readiness.pass) {
    return { status: 'N/A', detail: '终局 readiness 非 PASS（声明/散文）——HITL2 前置未达成，交付门②无对象' }
  }
  const epoch = epochDateOf(bundleDir)
  const newContract = epoch !== null
  const contract = epoch === '' ? null : epoch
  if (newContract && contract === null) return { status: 'RED', detail: 'run.md 契约纪元缺失/非法（schema 需 created，旧形态需合法 contract）——见证不能无下界采信' }
  if (newContract) {
    const scan = witness ?? scanWitnessLogs(sessionsRoot, slug, { readLog, contract, workspaceRoot: dirname(bundleDir) })
    const found = presentedStatusOf(scan)
    if (found.status === 'UNATTESTED') return { status: 'UNATTESTED', detail: found.detail }
    if (found.status !== 'FOUND') return { status: 'RED', detail: found.detail }
    const versioned = found.events.filter(e => e.version !== null && existsSync(join(bundleDir, 'final', `v${e.version}.md`)))
    if (versioned.length === 0) {
      return { status: 'RED', detail: 'deliverables/presented 在场，但未指向在场的 final/vN（present 指 final.md 或版本账缺席——不可变快照不成立）' }
    }
    const newest = Math.max(...finalVersionsIn(join(bundleDir, 'final')))
    const newestPresent = versioned.filter(e => e.version === newest)
    if (newestPresent.length === 0) {
      const seen = [...new Set(versioned.map(e => `v${e.version}`))].join(' / ')
      return { status: 'RED', detail: `final/ 最新版本是 v${newest}，但 present 只指向 ${seen}——最新版本未交付（版本配对失败）` }
    }
    const timeOf = (e: WitnessPresent | WitnessReply | null): number => (typeof e?.time === 'number' ? e.time : -Infinity)
    const hit = newestPresent.reduce((a, b) => (timeOf(b) > timeOf(a) ? b : a))
    const reply = scan.replies.reduce<WitnessReply | null>((a, b) => (timeOf(b) > timeOf(a) ? b : a), null)
    if (!Number.isFinite(timeOf(hit))) {
      return { status: 'RED', detail: 'deliverables/presented 缺可读 time（数值毫秒）——事件链顺序无法证明，不作交付见证' }
    }
    if (reply !== null && !Number.isFinite(timeOf(reply))) {
      return { status: 'RED', detail: 'HITL2 答复缺可读 time（数值毫秒）——present 与答复的先后无法证明' }
    }
    if (reply !== null && timeOf(hit) < timeOf(reply)) {
      return { status: 'RED', detail: `present（${new Date(timeOf(hit)).toISOString()}）早于 HITL2 答复（${new Date(timeOf(reply)).toISOString()}）——交付事件链顺序不成立（ask → answer → present）` }
    }
    const label = portableBundlePath(hit.path, bundleDir)
    if (label === null) return { status: 'RED', detail: 'deliverables/presented 指向 bundle 外——交付副本必须在 bundle 内（不可移交；先把文件放进 final/ 再 present）' }
    return { status: 'PASS', detail: `deliverables/presented 指向 ${label}（callId ${hit.callId ?? '—'}）——绑定会话 + 不可变快照` }
  }
  const inLog = presentInLogs(sessionsRoot, slug, readLog, bundleDir)
  const relayRow = hitl2Rows.find(l => /操作侧/.test(l))
  if (inLog) return { status: 'PASS', detail: '会话日志含指向本 bundle 的 present 声明（旧场无 run.md，按 epoch 豁免结构化事件）' }
  if (relayRow) return { status: 'PASS-RELAY', detail: '日志无 present 调用，但 §Decisions 拍板行显式标注操作侧补齐（旧场 epoch 豁免）——放行带注' }
  return { status: 'RED', detail: 'final.md + readiness PASS 在场，但日志无 present 调用、拍板行也无操作侧补齐标注——静默缺席（G8 形态）' }
}
