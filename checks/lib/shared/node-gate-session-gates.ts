// node-gate-session-gates.ts — session-bound HITL and present gates (keyless pure logic).
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, posix, resolve } from 'node:path'
import { portableBundlePath } from './path-hygiene.ts'
import { finalVersionsIn } from './final-version.ts'
import { planCardsOf } from './plan-card.ts'
import { HITL_CONTRACT_DATE, PRE_CONTRACT_NOTE, decisionsLines, isPreContract, readinessOfBundle } from './node-gate-contracts.ts'
import { epochDateOf } from '../../../packages/deep-research-pack/src/host/bundle-date.ts'
import { localDateStr as toDateStr } from './local-date.ts'
import { askKindOf } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { bareBundleSlugOf, briefVersionOf, bundleDirOf, finalPathOf, finalVersionOf, readableVersionOf } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { RUN_SLUG } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { isHitl2DecisionMention, isHitl2Mention } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { argsObjectOf, OwnSessionJournal, toolWritePathsOf, writeBundleSlugsOf, WRITE_TOOLS } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { isRecord, textOf } from './unknown-readers.ts'
import { durableAgentPresetFromJsonl } from './agent-preset.ts'

/** 会话日志读取器（zstd 解压由驱动壳注入；返回 null = 不可读）。 */
export type SessionLogReader = (path: string) => string | null

/** 一条绑定会话（sessionId + group 目录 + 日志绝对路径）。 */
export interface WitnessBoundSession {
  sessionId: string
  group: string
  logPath: string
}

/** 一次 present 见证（`deliverables/presented` 的 files[].path 归一后）。 */
export interface WitnessPresent {
  path: string
  version: number | null
  sessionId: string
  callId: string | null
  turn: unknown
  time: number | null
}

/** 一次 `bundle_freeze_delivery` 成功冻结见证（来自 `tool/result` 的 `meta` 载荷）。 */
export interface WitnessFreeze {
  version: number
  callId: string
  finalSha256: string
  readableSha256: string | null
  bundle: string
  sessionId: string
  time: number | null
}

/** 一次 HITL2 答复见证（callId 绑定 ask）。 */
export interface WitnessReply {
  callId: unknown
  label: string
  proxy: boolean
  time: number | null
  askTime: number | null
}

/** 最新交付审阅 ask 的身份（callId + 事件时间）。 */
export interface WitnessAsk {
  callId: unknown
  time: number | null
}

/** `scanWitnessLogs` 的单遍扫描结果（门②/③共用同一份语料事实）。 */
export interface WitnessScan {
  logs: number
  boundLogs: number
  presented: WitnessPresent[]
  freezes: WitnessFreeze[]
  replies: WitnessReply[]
  stalePresented: number
  staleReplies: number
  boundSessions: WitnessBoundSession[]
  latestAsk: WitnessAsk | undefined
  latestReply: WitnessReply | null
}

/** present 见证三态（FOUND / NONE / UNATTESTED）。 */
export interface PresentedStatus {
  status: 'FOUND' | 'NONE' | 'UNATTESTED'
  detail: string
  events: WitnessPresent[]
  logs: number
  boundLogs: number
  stale: number
}

/** HITL2 答复见证三态。 */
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

/** 单门结果（status + 人话 detail；detail 可缺席 = 该门无附加说明）。 */
export interface SessionGateVerdict {
  status: string
  detail: string | undefined
}

/** 单日志的见证事实（`witnessFactsOfLog` 的产物）。 */
export interface WitnessLogFacts {
  slugs: string[]
  presented: Array<{ path: string, callId: unknown, turn: unknown, time: number | null }>
}

/** 纯日志 reader：.jsonl 直读；.zstd 报线索后按空语料继续（''，判据偏红方向——红必须带线索）。
 *  zstd CLI 解压由驱动壳注入，本模块零子进程。 */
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
  // 真实语料里路径相对 workspace 根（`research-workspace/drt_<slug>/final.md`）或绝对路径；
  // 原始路径按 `(?:^|/)drt_<slug>/final…` 精确匹配，bundle 内绝对路径另走 portableBundlePath。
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

/** 日志首行 session header（缺席/坏行 → null）。 */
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

/** 日志首行 session header 的 cwd（缺席/坏行 → null：旧夹具/旧场不按 cwd 过滤）。 */
const leadLogCwdOf = (text: string): string | null => leadLogHeaderOf(text)?.cwd ?? null

/** 同一工作区的两种拼写（symlink/相对路径）归一到 realpath；不可解析回退 resolve。 */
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

/** 事件的本地日期；时间戳缺失/非法 → null（不猜）。 */
const eventDateOf = (e: unknown): string | null => (isRecord(e) && typeof e.time === 'number' && Number.isFinite(e.time) ? toDateStr(new Date(e.time)) : null)

/** 见证事件解析：只解析含关键词的行（保留 session / session/end-seed 以裁除继承前缀；坏行跳过不炸）。 */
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

/**
 * 单个日志的见证事实（给"按 slug 反查会话"的缓存面用；判据与 scanWitnessLogs 同源，不另立一套）：
 * 绑定 slug 集 + 全部 `deliverables/presented` 的原始文件路径（按 slug 过滤留给调用方）。
 * @param {string} text 日志全文。@returns {{slugs:string[], presented:Array<{path:string, callId?:string, turn?:unknown, time:number|null}>}|null}
 *          null = 非 lead 顶层会话（子 agent 永不为本 run 作证）。
 */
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

import { approvalLabelOf } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
export { approvalLabelOf }

/** 从答复正文递归收标签（真实形状 = `{answers:[{id,selected:[…]}]}`；顶层 selected 兼容保留）。 */
const collectLabels = (o: unknown, labels: string[]): void => {
  if (o === null || typeof o !== 'object') return
  if (isRecord(o)) {
    if (Array.isArray(o.selected)) labels.push(...o.selected.map(String))
    else if (typeof o.selected === 'string') labels.push(o.selected)
    if (typeof o.custom === 'string' && o.custom.trim() !== '') labels.push(o.custom)
  }
  for (const v of Object.values(o)) if (v !== null && typeof v === 'object') collectLabels(v, labels)
}

/**
 * 单遍扫描：本 bundle **绑定 lead 会话**里的 present 与 HITL2 答复见证（D28）。
 * 绑定 = 该 lead 顶层会话写过 `drt_<slug>/`（bundle-bind 写强信号）——别的 run 的会话、
 * 子 agent 会话、只在用户消息里被提及，都不构成见证。`contract` = 契约纪元
 * （YYYY-MM-DD）：早于它的事件不计（删后重开同名 slug 不继承旧见证）。
 * @param {string} sessionsRoot @param {string} slug @param {{ readLog?: (path: string) => string | null, contract?: string | null }} [opts]
 * @returns {{logs:number, boundLogs:number, presented:Array, replies:Array, stalePresented:number, staleReplies:number, boundSessions:Array<{sessionId:string, group:string, logPath:string}>, latestAsk?:any, latestReply?:any}}
 */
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
    freezes: [],
    replies: [],
    stalePresented: 0,
    staleReplies: 0,
    boundSessions: [],
    latestAsk: undefined,
    latestReply: null,
  }
  const bare = slug.replace(/^drt_/, '')
  if (!sessionsRoot || !bare || !existsSync(sessionsRoot)) return out
  // 终稿族词法单一正本 = pack finalPathOf（含 readable.md / readable-vN.md）；门禁不得比驾驶舱更窄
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
      const freezeCalls = new Set<string>()
      for (const e of events) {
        if (!isRecord(e) || e.type !== 'tool/call' || !isRecord(e.data)) continue
        if (e.data.name === 'bundle_freeze_delivery' && typeof e.data.callId === 'string' && e.data.callId !== '') {
          freezeCalls.add(e.data.callId)
          continue
        }
        if (e.data.name !== 'ask_user_question') continue
        const rawArgs = e.data.arguments
        const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? '')
        // 交付审阅卡的识别面：历史 header（交付审阅 / HITL2）+ 产品当前 header/选项（审阅与拍板 / 定稿（按现稿交付））；大小写不敏感。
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
            // bundleDirOf 带尾 `/`；bareBundleSlugOf 只认 `drt_x` / `x` 形态。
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
        if (e.type === 'tool/result') {
          const message = isRecord(data.message) ? data.message : {}
          const callId = message.toolCallId
          if (typeof callId === 'string' && freezeCalls.has(callId) && message.isError !== true && data.error === undefined) {
            const meta = isRecord(data.meta)
              ? data.meta
              : (isRecord(data.value) ? data.value : (isRecord(message.presentationMeta) ? message.presentationMeta : null))
            const date = eventDateOf(e)
            if (
              meta !== null
              && (contract === null || date === null || date >= contract)
              && typeof meta.version === 'number' && Number.isSafeInteger(meta.version) && meta.version > 0
              && typeof meta.finalSha256 === 'string' && meta.finalSha256.trim() !== ''
              && typeof meta.bundle === 'string' && bareBundleSlugOf(meta.bundle.replace(/\/+$/, '')) === bare
            ) {
              const freezeCallId = typeof meta.freezeCallId === 'string' && meta.freezeCallId.trim() !== ''
                ? meta.freezeCallId.trim()
                : callId
              const readableSha256 = typeof meta.readableSha256 === 'string' && meta.readableSha256.trim() !== ''
                ? meta.readableSha256.trim()
                : null
              out.freezes.push({
                version: meta.version,
                callId: freezeCallId,
                finalSha256: meta.finalSha256.trim(),
                readableSha256,
                bundle: meta.bundle,
                sessionId: basename(dirname(p)),
                time: typeof e.time === 'number' ? e.time : null,
              })
            }
          }
        }
        if (asks.size === 0) continue
        // timed ask 的真实答复形态（2026-10-23 实测）：UI 提交后，答案落在
        // `tool/result` 的 message.content JSON 里，不生成 user-question-reply 的 inbox splice。
        // 这也是 callId 绑定的用户答复；只认同一 ask callId + `answers[].selected`。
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

/** 扫描结果 → present 见证三态（FOUND / NONE / UNATTESTED）。 */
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

/** 扫描结果 → HITL2 答复见证三态。 */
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

/**
 * 门② 的结构化见证：`deliverables/presented` 的 files[].path（D28 新 run 用）。
 * 只认**绑定本 bundle 的 lead 顶层会话**；路径精确 `drt_<slug>/final[/vN].md`（前缀 slug 不算）；
 * 早于契约纪元的 present 不计（不继承旧 run 的见证）。
 * @param sessionsRoot 会话根。@param slug bundle 名。@param readLog 会话日志读取器（缺省 = 不可读即空）。
 * @param opts.contract 契约纪元（早于它的见证不计）；缺省 null = 不设纪元。
 * @returns 门② 的结构化见证（status/detail + 计数）。
 */
export function presentedInLogs(
  sessionsRoot: string,
  slug: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  opts: { contract?: string | null | undefined; workspaceRoot?: string | null | undefined } = {},
): PresentedStatus {
  return presentedStatusOf(scanWitnessLogs(sessionsRoot, slug, { readLog, contract: opts.contract ?? null, workspaceRoot: opts.workspaceRoot ?? null }))
}

/** 从绑定本 bundle 的 lead 顶层会话提取 `bundle_freeze_delivery` 成功冻结见证。 */
export function freezesInLogs(
  sessionsRoot: string,
  slug: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  opts: { contract?: string | null | undefined; workspaceRoot?: string | null | undefined } = {},
): { status: 'FOUND' | 'NONE' | 'UNATTESTED'; freezes: WitnessFreeze[]; logs: number; boundLogs: number } {
  const scan = scanWitnessLogs(sessionsRoot, slug, { readLog, contract: opts.contract ?? null, workspaceRoot: opts.workspaceRoot ?? null })
  const status: 'FOUND' | 'NONE' | 'UNATTESTED' = scan.logs === 0
    ? 'UNATTESTED'
    : (scan.freezes.length > 0 ? 'FOUND' : 'NONE')
  return { status, freezes: scan.freezes, logs: scan.logs, boundLogs: scan.boundLogs }
}

/**
 * 门③ 的结构化见证：`user-question-reply`（callId 绑定 ask 的 §Decisions 拍板行）。
 * 只认**绑定本 bundle 的 lead 顶层会话**；要求 outcome=answered 且选定标签含「定稿」；代理标记随行。
 * @param sessionsRoot 会话根。@param slug bundle 名。@param readLog 会话日志读取器（缺省 = 不可读即空）。
 * @param opts.contract 契约纪元（早于它的答复不计）；缺省 null = 不设纪元。
 * @returns 门③ 的结构化见证（status/detail + 计数）。
 */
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
  // 计划确认卡正文字数记账（HITL1 第二段，skill §6 纪律 = question 字段全长 ≤200 字）。
  // 识别与口径住 `checks/lib/shared/plan-card.ts`（唯一语义源，与跨场投影工具同源——防两版判据漂移）。
  // 严重级 = **WARN**（记账不拦交付）：存量标定 2/2 超限（461 / 246 字），硬门会拦下每一场交付；
  // 升硬门的前置 = 措辞收紧后连续 ≥3 场达标（判据与升格条件 = notes/implemented/process/2026-10-11-plan-card-length-warn.md）。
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
            // 判型正本 = pack askKindOf（结构化 id `research_type` 优先、语言无关）；旧实现只认
            // 中文字面「研究类型」，英文/结构化 id 的合规 HITL1 卡判 RED（BUG-432；同文件门③早有英文兜底）。
            if (askKindOf(argsObjectOf(d.arguments)) === 'hitl1') sessionSigned++
            continue
          }
          if (d.name === 'protocol_commit' && !sessionWrites) {
            const pArgs = argsObjectOf(d.arguments)
            const rawBundle = typeof pArgs?.bundle === 'string' ? pArgs.bundle.trim().replaceAll('\\', '/').replace(/\/+$/, '') : ''
            const bundleBase = rawBundle === '' ? '' : posix.basename(rawBundle)
            const acceptedParents = new Set([bindSlug, bindSlug.startsWith('drt_') ? bindSlug : `drt_${bindSlug}`])
            if (pArgs?.status === 'approved' && (bundleBase === '' || acceptedParents.has(bundleBase))) {
              sessionWrites = true
            }
            continue
          }
          if (!WRITE_TOOLS.has(d.name) || sessionWrites) continue
          // BUG-805：只认结构化写路径（write/edit/apply_patch），不拿整个 arguments 字符串找子串——
          // 否则无关会话只要在 content 正文里提到 `drt_demo/question.md` 就被当成 writer。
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

/** 计划确认卡字数 WARN 注记（判据与升格条件见 ①卡 ①-c 行；口径 = ask 的 question 字段全长）。 */
function planCardNote(planCards: number, planCardOver: readonly number[]): string {
  if (planCardOver.length > 0) {
    return `；⚠ WARN 计划确认卡正文超 ≤200 字纪律：${planCardOver.map(n => `${n} 字`).join(' / ')}`
      + '（口径 = ask 的 question 字段全长；先记账不拦交付——升硬门的前置 = 措辞收紧后遵守率改善）'
  }
  return planCards > 0 ? `；计划确认卡正文合规（${planCards} 张 ≤200 字）` : ''
}

/**
 * 一行 §Decisions 是否是 HITL2 的**记录行**（人读副本；不参与交付决策）。
 * 两条已文档化形态：① 字面 `HITL2`；② 代理代答 provenance 行（`hitl-answer` 驱动，行内点明「交付审阅」
 * 且带「代理模拟」标记）。决策由门③ 的事件链判（D51），记录行只要求在场。
 * @param {string} line
 */
export { isHitl2DecisionMention, isHitl2Mention }

/**
 * 门③：final/ 版本记账在场 → §Decisions 须含 HITL2 拍板行（从 gateBundle 内联提函数——
 * 与其余各门同构；rows 供门② 的操作侧补齐判定复用，单一来源）。
 * @param {string} bundleDir @param {string} sessionsRoot @param {(path: string) => string | null} [readLog] @param {any} [witness]
 * @returns {{ gate: { status: string, detail: string }, rows: string[] }}
 */
export function hitl2RowGate(
  bundleDir: string,
  sessionsRoot: string,
  readLog: SessionLogReader = emptyOnUnreadableLogReader,
  witness: WitnessScan | null = null,
): { gate: SessionGateVerdict, rows: string[] } {
  const finalDir = join(bundleDir, 'final')
  // 只认版本副本 `vN.md`；`readable.md`/`readable-vN.md` 是读者版，不是版本记账。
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
    // 旧场（无 run.md）没有结构化见证面：不给 PASS，也不判 RED——「无证据 ≠ 通过」（exit 2 语义）。
    // 新契约 run 一律走下面的事件链；旧 bundle 要重新验收，先补 run.md 契约纪元。
    gate = { status: 'UNATTESTED', detail: '无 run.md 契约纪元——门③无结构化见证面（旧场不做证据推断；重新验收先补契约纪元）' }
  } else if (contract === null) {
    // fail-closed（D51）：run.md 在场但纪元非法 = 没有下界，不能把任意历史答复当本 run 的拍板。
    gate = { status: 'RED', detail: 'run.md 契约纪元缺失/非法——门③见证无下界，不采信历史答复（修正 = 补 created/contract）' }
  } else {
    // 决策 = 事件链（D51）：绑定本 bundle 的 lead 会话里，最新交付审阅 ask 必须拿到 callId 绑定的答复。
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
      // 2026-12-14 复盘：缺/非数值 time 的答复无法锚定到 ask 之后，不能当拍板证据。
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

/**
 * 门②：final.md 当前版 + review readiness PASS → present 声明在日志（或显式操作侧补齐记账）。
 * 从 gateBundle 内联提函数（与其余各门同构）；hitl2Rows 由门③ 供给（操作侧补齐行的唯一来源）。
 * @param {string} bundleDir @param {string} sessionsRoot @param {string[]} hitl2Rows @param {(path: string) => string | null} [readLog] @param {any} [witness]
 */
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
  // 声明缺席 / 非法 / 与散文不一致 = 判据坏，不是「前置未达成」——fail-closed 红，不降级成 N/A。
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
    // 版本配对（D51）：present 必须指向最新版本账；v2 在场而只 present v1 = 新版本未交付（不读 §Decisions 散文）。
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
      // 2026-12-14 复盘：present 缺 time 时顺序与纪元下界都不可证——fail-closed，不静默跳过。
      return { status: 'RED', detail: 'deliverables/presented 缺可读 time（数值毫秒）——事件链顺序无法证明，不作交付见证' }
    }
    if (reply !== null && !Number.isFinite(timeOf(reply))) {
      return { status: 'RED', detail: 'HITL2 答复缺可读 time（数值毫秒）——present 与答复的先后无法证明' }
    }
    if (reply !== null && timeOf(hit) < timeOf(reply)) {
      return { status: 'RED', detail: `present（${new Date(timeOf(hit)).toISOString()}）早于 HITL2 答复（${new Date(timeOf(reply)).toISOString()}）——交付事件链顺序不成立（ask → answer → present）` }
    }
    // present 的原始路径是绝对路径（vendor 语义）；bundle 外 = 不可移交，拒收且不回显本机路径。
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
