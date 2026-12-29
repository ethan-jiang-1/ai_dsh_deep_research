/**
 * journal-wire.ts —— journal wire 事件的入参/正文解析共享核（零依赖叶模块）。
 *
 * 来源：五文件六处手抄的「JSON 字符串或对象 + 截断容错」解析家族收敛（2026-10-13 结构重构）——
 * 同一 wire 形态多处实现是漂移病：vendor schema 变形时要逐一找齐改漏即红。收敛后各消费方
 * 保留自己的**失败哨兵**（null / undefined / false / 0 / 'unknown'——共享核统一返回 null，
 * 消费方薄包装在原地翻译），行为由各 1:1 keyless 回归钉住。
 *
 * 刻意不收的：hitl-fold 的 resultTextOf/resultBlockText（嵌套 tool-result 块 + 递归语义，
 * 与本模块的平铺 text 项骨架不同）与各文件私有的 EventLike 最小形状（= 各折算自己读哪些
 * 字段的局部契约，非逻辑重复）。
 */

import { extractApplyPatchPaths } from './patch-targets.ts'
import { parseStrictJson } from '../shared/json-strict.ts'
import { asRecord } from '../shared/text-fold.ts'

/** 细粒度 HITL 卡片判型（单一事实源，供投影、hitl-fold 与外部 MCP HitlResolver 共用）。 */
export type HitlCardKind = 'hitl1_intake' | 'hitl1_plan' | 'hitl2_delivery' | 'clarification'

const HITL2_CARD_TEXT_RE = /定稿（按现稿交付）|按现稿定稿|finalize|deliver as[- ]is/i
const HITL2_NEGATION_RE = /(?:不|未|勿|暂|先不|do not|don't|dont|never|not|no)\s*$/i
const HITL1_PLAN_TEXT_RE = /按计划开跑|修订计划|run as planned|revise plan/i
const HITL1_INTAKE_TEXT_RE = /研究类型|research type/i

function extractOptionLabels(question: Record<string, unknown>): string[] {
  const opts = question.options
  if (!Array.isArray(opts)) return []
  const labels: string[] = []
  for (const opt of opts) {
    if (typeof opt === 'string' && opt.trim() !== '') {
      labels.push(opt.trim())
      continue
    }
    const rec = asRecord(opt)
    if (typeof rec?.label === 'string' && rec.label.trim() !== '') labels.push(rec.label.trim())
  }
  return labels
}

function matchesPositivePattern(text: string, re: RegExp): boolean {
  const m = re.exec(text)
  if (m === null) return false
  return !HITL2_NEGATION_RE.test(text.slice(0, m.index))
}

/**
 * 细粒度判定 `ask_user_question` 参数（或 SDK `questions` 数组）所属的深研 HITL 卡片类型。
 * 结构化 `question.id` 优先，其次按正向选项 `label`（含否定前缀过滤）匹配；
 * `HITL2` 绝不扫散文 `prompt`/`description`（防 BUG-1038）；无法归类时返回 `'clarification'`。
 */
export function classifyHitlCard(input: unknown): HitlCardKind {
  const obj = argsObjectOf(input)
  const questions: readonly unknown[] = Array.isArray(input)
    ? input
    : (obj !== null && Array.isArray(obj.questions) ? obj.questions : [])
  const ids = new Set<string>()
  const optionLabels: string[] = []
  const headersAndPrompts: string[] = []
  const headersOnly: string[] = []
  for (const q of questions) {
    const rec = asRecord(q)
    if (rec === null) continue
    if (typeof rec.id === 'string' && rec.id.trim() !== '') ids.add(rec.id.trim())
    optionLabels.push(...extractOptionLabels(rec))
    if (typeof rec.header === 'string' && rec.header.trim() !== '') {
      headersOnly.push(rec.header.trim())
      headersAndPrompts.push(rec.header.trim())
    }
    if (typeof rec.prompt === 'string' && rec.prompt.trim() !== '') headersAndPrompts.push(rec.prompt.trim())
    if (typeof rec.question === 'string' && rec.question.trim() !== '') headersAndPrompts.push(rec.question.trim())
  }
  if (ids.has('hitl2_delivery')) return 'hitl2_delivery'
  if (ids.has('hitl1_plan')) return 'hitl1_plan'
  if (ids.has('research_type')) return 'hitl1_intake'

  if (optionLabels.some(label => matchesPositivePattern(label, HITL2_CARD_TEXT_RE))) return 'hitl2_delivery'
  if (headersOnly.some(h => /^(?:交付审阅|HITL2)\b/i.test(h))) return 'hitl2_delivery'
  if (optionLabels.some(label => HITL1_PLAN_TEXT_RE.test(label))) return 'hitl1_plan'
  if (headersAndPrompts.some(t => HITL1_INTAKE_TEXT_RE.test(t)) || optionLabels.some(l => HITL1_INTAKE_TEXT_RE.test(l))) {
    return 'hitl1_intake'
  }
  return 'clarification'
}

/** 真实 DSH 写文件 wire 工具名闭集（DSH 上游 wire 契约；供 bundle-bind / research-projection / research-turn / node-gate 共用）。 */
export const WRITE_TOOLS: ReadonlySet<string> = new Set(['write', 'edit', 'apply_patch', 'multiedit', 'str_replace_editor'])

/** 深研 8 支受控窄写工具闭集（供会话写绑定、投影与状态面重扫共用，保持 WRITE_TOOLS 仅承载通用文件写工具）。 */
export const RESEARCH_WRITE_TOOLS: ReadonlySet<string> = new Set([
  'evidence_write_card',
  'protocol_commit',
  'claims_submit',
  'findings_commit_index',
  'leads_commit_index',
  'review_record_verdicts',
  'review_submit_readiness',
  'bundle_freeze_delivery',
])

/** 影响研究控制面状态页签的窄写工具子集（由 RESEARCH_WRITE_TOOLS 单源派生）。 */
export const RESEARCH_CONTROL_WRITE_TOOLS: ReadonlySet<string> = new Set(
  [...RESEARCH_WRITE_TOOLS].filter(name => name !== 'evidence_write_card' && name !== 'leads_commit_index'),
)

/** 任意会写入 run bundle 的工具（通用文件写工具 ∪ 深研窄写工具）。 */
export function isBundleWriteTool(name: string): boolean {
  return WRITE_TOOLS.has(name) || RESEARCH_WRITE_TOOLS.has(name)
}

/** 真实 DSH 工具参数路径字段闭集（排除 content/pattern 等正文）。 */
export const TOOL_PATH_FIELDS = ['file_path', 'path', 'paths', 'filePath', 'file'] as const

/** wire 入参（JSON 字符串或对象）→ 对象形态。截断 JSON（流式前缀）/ 非对象 → null。
 *  数组按对象放行（与原手抄家族一致——查不存在的键得 undefined，不特殊拒数组；
 *  需要拒数组的消费方如 tool-card.parseArgsObject 在自己包装里加检）。 */
export function argsObjectOf(args: unknown): Record<string, unknown> | null {
  let obj: unknown = args
  if (typeof args === 'string') {
    const strict = parseStrictJson(args)
    if (!strict.ok) return null
    obj = strict.value
  }
  if (typeof obj !== 'object' || obj === null) return null
  return obj as Record<string, unknown>
}

/** 从写文件工具调用提取受影响的全部非空目标路径列表（`apply_patch` 返回补丁声明的所有目标路径，去重保序）。 */
export function toolWritePathsOf(toolName: string, argsRaw: unknown): readonly string[] {
  const args = argsObjectOf(argsRaw)
  if (args === null) return []
  if (toolName === 'apply_patch') {
    const patchRaw = typeof args.input === 'string'
      ? args.input
      : typeof args.patch === 'string'
        ? args.patch
        : ''
    return extractApplyPatchPaths(patchRaw)
  }
  const seen = new Set<string>()
  const out: string[] = []
  const collected: string[] = []
  if (toolName === 'multiedit' && Array.isArray(args.edits)) {
    for (const edit of args.edits) {
      if (typeof edit !== 'object' || edit === null) continue
      const rec = edit as Record<string, unknown>
      for (const field of TOOL_PATH_FIELDS) {
        if (field in rec) toolArgPathsOf(rec[field], collected)
      }
    }
  }
  for (const field of TOOL_PATH_FIELDS) {
    if (field in args) toolArgPathsOf(args[field], collected)
  }
  for (const item of collected) {
    const trimmed = item.trim()
    if (trimmed !== '' && !seen.has(trimmed)) {
      seen.add(trimmed)
      out.push(trimmed)
    }
  }
  return out
}

/** 从工具调用参数（JSON 字符串或对象）提取首个非空真实路径字段（BUG-474 / BUG-774 兼容 apply_patch）。 */
export function primaryPathOfToolArgs(argsRaw: unknown): string | null {
  const args = argsObjectOf(argsRaw)
  if (args === null) return null
  for (const key of TOOL_PATH_FIELDS) {
    const val = args[key]
    if (typeof val === 'string' && val.trim() !== '') return val.trim()
    if (Array.isArray(val)) {
      const first = val.find((item): item is string => typeof item === 'string' && item.trim() !== '')
      if (first !== undefined) return first.trim()
    }
  }
  const patchRaw = typeof args.input === 'string'
    ? args.input
    : typeof args.patch === 'string'
      ? args.patch
      : ''
  if (patchRaw !== '') {
    const patchPaths = extractApplyPatchPaths(patchRaw)
    if (patchPaths[0] !== undefined) return patchPaths[0]
  }
  return null
}

/** 从 call 的 arguments（JSON 字符串或对象）取字段原值；截断 JSON / 非对象 / 字段缺席 → null。 */
export function argValueOf(args: unknown, key: string): unknown {
  const obj = argsObjectOf(args)
  if (obj === null || !Object.hasOwn(obj, key)) return null
  return obj[key] ?? null
}

/** 提取 call 的对象参数中的字符串路径列表，并解析首个合法 `drt_<slug>/` 标识。 */
export function toolArgPathsOf(
  value: unknown,
  out: string[],
  fields: readonly string[] = TOOL_PATH_FIELDS,
): void {
  if (typeof value === 'string') { out.push(value); return }
  if (Array.isArray(value)) { for (const item of value) toolArgPathsOf(item, out, fields); return }
  if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      if (fields.includes(key)) toolArgPathsOf(nested, out, fields)
    }
  }
}

/** 递归提取 tool/result 或消息内容块内的纯文本（兼容字符串与嵌套 `tool-result` 块）。 */
export function resultBlockText(block: unknown): string {
  if (typeof block !== 'object' || block === null) return ''
  const value = argsObjectOf(block)
  if (value === null) return ''
  if (typeof value.text === 'string') return value.text
  if (value.type !== 'tool-result') return ''
  if (typeof value.content === 'string') return value.content
  return Array.isArray(value.content) ? value.content.map(resultBlockText).join('') : ''
}

/** 可选路径锚定：有 workspaceRoot 时只认它下面的 `drt_<slug>/…`，避免祖先目录的 `drt_*` 抢走 slug。 */
export interface SlugExtractionOptions {
  readonly workspaceRoot?: string
  /** 由调用方注入「这个 slug 确实是 bundle」的判据（纯函数不碰文件系统）。 */
  readonly isBundle?: (slug: string) => boolean
}

/** 会话头里决定 seeded/fork 继承前缀是否存在的两个字段。 */
export interface SessionHeaderLike {
  readonly isSeeded?: unknown
  readonly origin?: unknown
}

/** 兼容旧名；不再承载 `sessionHeader`——头部现在只经 `OwnSessionJournal.of(events, header)` 进入。 */
export type LatestWriteBundleSlugOptions = SlugExtractionOptions

/**
 * 本会话自有事件的不透明值对象（SessionJournal 深 Seam）。
 *
 * 构造时**必须**同时传入原始事件与 `sessionHeader`（没有头就显式传 null）；构造器内部唯一一次
 * 调用 `ownSessionEventsOf` 裁除 seeded/fork 继承前缀。下游 `latestWriteBundleSlugOf` /
 * `writeBundleSlugsOf` / `extractFetchedUrlsFromEvents` 只接收本对象，不再接收裸 `events[]`
 * 或可选的 `sessionHeader`——漏传头部在编译期报错，而不是靠散文提醒。
 */
export class OwnSessionJournal {
  readonly #ownEvents: readonly unknown[]

  private constructor(ownEvents: readonly unknown[]) {
    this.#ownEvents = ownEvents
  }

  /** 已按会话头裁除 seeded/fork 继承前缀的自有事件切片（只读）。 */
  get ownEvents(): readonly unknown[] {
    return this.#ownEvents
  }

  /** 唯一构造成员：把 rawEvents + 已鉴权会话头变成裁切后的自有事件视图（`header = null` 时若首条为 `session` 事件仍按其裁切，否则原样保留）。 */
  static of(events: readonly unknown[], header: SessionHeaderLike | null): OwnSessionJournal {
    return new OwnSessionJournal(ownSessionEventsOf(events, header))
  }
}

/** 纯词法折叠 `/` / `.` / `..`（保留盘符与绝对根；不碰文件系统，保持浏览器端可用）。 */
function collapseSlashPath(raw: string): string {
  const normalized = raw.replaceAll('\\', '/')
  const drive = /^([A-Za-z]):\//.exec(normalized)
  const absolute = normalized.startsWith('/')
  const prefix = drive !== null ? `${drive[1]}:/` : absolute ? '/' : ''
  const body = drive !== null ? normalized.slice(3) : absolute ? normalized.slice(1) : normalized
  const parts: string[] = []
  for (const part of body.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { parts.pop(); continue }
    parts.push(part)
  }
  return prefix + parts.join('/')
}

function slugOfDrtName(name: string): string | null {
  return /^drt_([^/\s]+)$/.exec(name)?.[1] ?? null
}

/** workspaceRoot 锚定版 slug 提取：只认根下（或 archive/_abandoned 下）的第一段 `drt_<slug>/…`；
 *  workspaceRoot 自身是 `drt_<slug>` bundle 时，也允许把根内路径归到该 bundle（经 isBundle 校验）。 */
function anchoredSlugFromPath(
  raw: string,
  workspaceRoot: string,
  isBundle?: (slug: string) => boolean,
): string | null {
  const rawPath = raw.trim().replaceAll('\\', '/')
  const rootPath = workspaceRoot.trim().replaceAll('\\', '/')
  if (rawPath === '' || rootPath === '') return null
  const absolute = rawPath.startsWith('/') || /^[A-Za-z]:\//.test(rawPath)
  const rootNorm = collapseSlashPath(rootPath)
  let rel: string
  if (absolute) {
    const normalized = collapseSlashPath(rawPath)
    const rootPrefix = rootNorm === '/' ? '' : rootNorm.replace(/\/+$/, '')
    const fold = (value: string): string => (/^[A-Za-z]:\//.test(value) ? value.toLowerCase() : value)
    if (fold(normalized) !== fold(rootNorm) && !fold(normalized).startsWith(`${fold(rootPrefix)}/`)) return null
    rel = normalized.slice(rootPrefix.length).replace(/^\/+/, '')
  } else {
    if (rawPath.split('/').includes('..')) return null
    rel = rawPath.replace(/^(?:\.\/)+/, '')
  }
  const parts = rel.split('/').filter(part => part !== '' && part !== '.')
  if (parts.length === 0) return null
  const start = parts[0] === 'archive' || parts[0] === '_abandoned' ? 1 : 0
  const childSlug = parts.length > start + 1 ? slugOfDrtName(parts[start] ?? '') : null
  if (childSlug !== null && (isBundle === undefined || isBundle(childSlug))) return childSlug
  const rootSlug = slugOfDrtName(rootNorm.split('/').pop() ?? '')
  if (rootSlug !== null && (isBundle === undefined || isBundle(rootSlug))) return rootSlug
  return null
}

function rootSlugOf(slugRe: RegExp, options: SlugExtractionOptions): string | null {
  if (options.workspaceRoot === undefined || options.workspaceRoot.trim() === '') return null
  const rootSlug = slugOfDrtName(collapseSlashPath(options.workspaceRoot.trim().replaceAll('\\', '/')).split('/').pop() ?? '')
  if (rootSlug !== null && slugRe.test(rootSlug) && (options.isBundle === undefined || options.isBundle(rootSlug))) {
    return rootSlug
  }
  return null
}

/** 从一组工具参数路径中提取首个匹配 `RUN_SLUG_RE` 的 `drt_<slug>` 标识。
 *  无 workspaceRoot 时保持历史全局匹配；有 workspaceRoot 时只用根锚定的解析。 */
export function extractSlugFromToolArgs(
  name: string,
  args: unknown,
  slugRe: RegExp,
  options: SlugExtractionOptions = {},
): string | null {
  const obj = argsObjectOf(args)
  if (obj === null) {
    return RESEARCH_WRITE_TOOLS.has(name) ? rootSlugOf(slugRe, options) : null
  }
  if (RESEARCH_WRITE_TOOLS.has(name)) {
    const rawBundle = typeof obj.bundle === 'string' ? obj.bundle.trim() : ''
    if (rawBundle !== '') {
      const normalizedBundle = rawBundle.replaceAll('\\', '/').replace(/\/+$/, '')
      const slug = options.workspaceRoot !== undefined && options.workspaceRoot.trim() !== ''
        ? anchoredSlugFromPath(`${normalizedBundle}/_`, options.workspaceRoot, options.isBundle)
        : (slugOfDrtName(normalizedBundle.split('/').pop() ?? '')
          ?? (/(?:^|\/)drt_([^/\s]+)(?:\/|$)/.exec(normalizedBundle)?.[1] ?? null))
      if (slug !== null && slugRe.test(slug) && (options.isBundle === undefined || options.isBundle(slug))) {
        return slug
      }
      return null
    }
    return rootSlugOf(slugRe, options)
  }
  // BUG-1230：写工具统一走 toolWritePathsOf（multiedit 的 args.edits[] 等），
  // 不再只为 apply_patch 特判——否则投影的 slug 提取会漏掉整类写工具。
  const paths: string[] = WRITE_TOOLS.has(name) ? [...toolWritePathsOf(name, obj)] : []
  if (!WRITE_TOOLS.has(name)) {
    for (const field of TOOL_PATH_FIELDS) if (field in obj) toolArgPathsOf(obj[field], paths)
  }
  if (name === 'glob' && typeof obj.pattern === 'string') paths.push(obj.pattern)
  for (const raw of paths) {
    const slug = options.workspaceRoot !== undefined && options.workspaceRoot.trim() !== ''
      ? anchoredSlugFromPath(raw, options.workspaceRoot, options.isBundle)
      : (() => {
        const match = /(?:^|[\\/])drt_([^\\/\s]+)[\\/]/.exec(raw.replace(/\\/g, '/'))
        return match?.[1] ?? null
      })()
    if (slug === null || !slugRe.test(slug)) continue
    if (options.isBundle !== undefined && !options.isBundle(slug)) continue
    return slug
  }
  return null
}

function resolveCandidateSlug(raw: string, slugRe: RegExp, options: SlugExtractionOptions): string | null {
  const slug = options.workspaceRoot !== undefined && options.workspaceRoot.trim() !== ''
    ? anchoredSlugFromPath(raw, options.workspaceRoot, options.isBundle)
    : (/(?:^|[\\/])drt_([^\\/\s]+)[\\/]/.exec(raw.replace(/\\/g, '/'))?.[1] ?? null)
  if (slug !== null && slugRe.test(slug) && (options.isBundle === undefined || options.isBundle(slug))) {
    return slug
  }
  return null
}

/**
 * 从深研窄写工具的 `tool/result` 提取目标 bundle slug（结构化 `presentationMeta` 优先；
 * 仅无元数据且纯文本中只出现唯一合法 slug 时才兜底，避免报错文案提及其他 bundle 误绑）。
 */
export function extractSlugFromResearchToolResult(
  data: Record<string, unknown>,
  slugRe: RegExp,
  options: SlugExtractionOptions = {},
): string | null {
  const msg = asRecord(data.message)
  const meta = asRecord(msg?.presentationMeta) ?? asRecord(data.value) ?? asRecord(data.result)
  if (meta !== null) {
    const metaCandidates: string[] = []
    if (typeof meta.bundle === 'string' && meta.bundle.trim() !== '') metaCandidates.push(`${meta.bundle.trim().replace(/\/+$/, '')}/_`)
    if (typeof meta.path === 'string' && meta.path.trim() !== '') metaCandidates.push(meta.path.trim())
    for (const raw of metaCandidates) {
      const resolved = resolveCandidateSlug(raw, slugRe, options)
      if (resolved !== null) return resolved
    }
  }
  const plain = toolResultPlainText(msg)
  if (plain === '') return null
  const uniqueSlugs = new Set<string>()
  for (const m of plain.matchAll(/(?:archive\/|_abandoned\/)?drt_[A-Za-z0-9._-]+\/[^\s）)」』"']*/g)) {
    const resolved = resolveCandidateSlug(m[0], slugRe, options)
    if (resolved !== null) uniqueSlugs.add(resolved)
  }
  return uniqueSlugs.size === 1 ? [...uniqueSlugs][0] ?? null : null
}

function recordPendingResearchCall(
  pendingUnknown: Set<string>,
  data: Record<string, unknown>,
  slugRe: RegExp,
  options: SlugExtractionOptions,
  onSlug: (slug: string, callId: string | null) => void,
): void {
  if (typeof data.name !== 'string' || !isBundleWriteTool(data.name)) return
  const callId = typeof data.callId === 'string' && data.callId !== '' ? data.callId : null
  const slug = extractSlugFromToolArgs(data.name, data.arguments, slugRe, options)
  if (slug !== null) onSlug(slug, callId)
  else if (callId !== null && RESEARCH_WRITE_TOOLS.has(data.name)) pendingUnknown.add(callId)
}

function consumePendingResearchResult(
  pendingUnknown: Set<string>,
  callId: string,
  data: Record<string, unknown>,
  slugRe: RegExp,
  options: SlugExtractionOptions,
): string | null {
  if (!pendingUnknown.has(callId)) return null
  pendingUnknown.delete(callId)
  return toolResultFailed(data) ? null : extractSlugFromResearchToolResult(data, slugRe, options)
}

function walkToolEvents(
  events: readonly unknown[],
  onCall: (data: Record<string, unknown>) => void,
  onResult: (callId: string, data: Record<string, unknown>) => void,
): void {
  for (const event of events) {
    const e = asRecord(event)
    if (e === null) continue
    const data = asRecord(e.data)
    if (data === null) continue
    if (e.type === 'tool/call') {
      onCall(data)
    } else if (e.type === 'tool/result') {
      const callId = toolResultCallIdOf(data)
      if (callId !== null) onResult(callId, data)
    }
  }
}

/**
 * 从事件序列里取最后一次写文件工具命中的 `drt_<slug>`（会话→当前 run 的弱绑定核心）。
 * 识别 `WRITE_TOOLS` 与 `RESEARCH_WRITE_TOOLS`（不扫用户文案）；绑定只信**已配对的成功 tool/result**：
 * 被拒/失败的写与缺 result 的旧日志（含 TOOL_OUTCOME_UNKNOWN）不更新绑定（fail-closed）；
 * seeded/fork 会话先经 ownSessionEventsOf 裁掉继承前缀。
 */
export function latestWriteBundleSlugOf(
  journal: OwnSessionJournal,
  slugRe: RegExp,
  options: SlugExtractionOptions = {},
): string | undefined {
  const pending = new Map<string, string>()
  const pendingResearchUnknown = new Set<string>()
  let found: string | undefined
  walkToolEvents(
    journal.ownEvents,
    (data) => {
      recordPendingResearchCall(pendingResearchUnknown, data, slugRe, options, (slug, callId) => {
        if (callId !== null) pending.set(callId, slug)
      })
    },
    (callId, data) => {
      const slug = pending.get(callId)
      if (slug !== undefined) {
        pending.delete(callId)
        if (!toolResultFailed(data)) found = slug
        return
      }
      const inferred = consumePendingResearchResult(pendingResearchUnknown, callId, data, slugRe, options)
      if (inferred !== null) found = inferred
    },
  )
  return found
}

/** 收集事件流中所有已失败（`isError === true` 或 `error != null`）的 `tool/result` callId 集合。
 *  `includeUnknownOutcome=false` 时排除崩溃恢复的 `TOOL_OUTCOME_UNKNOWN`（对齐 `research-projection` 不回滚可能已落盘的写）。 */
export function failedToolCallIdsOf(
  events: readonly unknown[],
  options?: { readonly includeUnknownOutcome?: boolean },
): ReadonlySet<string> {
  const includeUnknown = options?.includeUnknownOutcome ?? true
  const failed = new Set<string>()
  for (const event of events) {
    const e = asRecord(event)
    if (e === null || e.type !== 'tool/result') continue
    const data = asRecord(e.data)
    if (data === null || !toolResultFailed(data)) continue
    if (!includeUnknown && isToolOutcomeUnknown(data)) continue
    const callId = toolResultCallIdOf(data)
    if (callId !== null) failed.add(callId)
  }
  return failed
}

/**
 * 本会话所有有效写过（write/edit/apply_patch 等及深研窄写工具）命中的 bundle slug 集；供 Lead 归属核验。
 * 入参 `journal` 已由 `OwnSessionJournal.of(events, header)` 裁除 seeded/fork 继承前缀；
 * 带 `callId` 且已配对到失败 `tool/result` 的写入不建立归属（无 `tool/result` 的合成夹具仍兼容）。
 */
export function writeBundleSlugsOf(
  journal: OwnSessionJournal,
  slugRe: RegExp,
  options: SlugExtractionOptions = {},
): ReadonlySet<string> {
  const ownEvents = journal.ownEvents
  const failedCallIds = failedToolCallIdsOf(ownEvents)
  const pendingResearchUnknown = new Set<string>()
  const slugs = new Set<string>()
  walkToolEvents(
    ownEvents,
    (data) => {
      recordPendingResearchCall(pendingResearchUnknown, data, slugRe, options, (slug, callId) => {
        if (callId === null || !failedCallIds.has(callId)) slugs.add(slug)
      })
    },
    (callId, data) => {
      const inferred = consumePendingResearchResult(pendingResearchUnknown, callId, data, slugRe, options)
      if (inferred !== null) slugs.add(inferred)
    },
  )
  return slugs
}

export function toolResultCallIdOf(data: Record<string, unknown>): string | null {
  const message = asRecord(data.message)
  const direct = message?.toolCallId
  if (typeof direct === 'string' && direct !== '') return direct
  const fromSource = asRecord(message?.source)?.callId
  if (typeof fromSource === 'string' && fromSource !== '') return fromSource
  return typeof data.callId === 'string' && data.callId !== '' ? data.callId : null
}

export function isToolOutcomeUnknown(data: Record<string, unknown> | undefined): boolean {
  return asRecord(data?.error)?.code === 'TOOL_OUTCOME_UNKNOWN'
}

function toolResultFailed(data: Record<string, unknown>): boolean {
  const message = asRecord(data.message)
  if (message?.isError === true) return true
  return data.error !== undefined && data.error !== null
}

/** 解码后的轻量 journal 事件信封（供 activity-fold / member-activity 共享）。 */
export type DecodedJournalEnvelope =
  | {
    readonly kind: 'tool/call'
    readonly name: string
    readonly args: unknown
    readonly searchQueries: string | null
    readonly time: string | undefined
  }
  | {
    readonly kind: 'assistant/message'
    readonly data: Record<string, unknown> | undefined
    readonly time: string | undefined
  }
  | {
    readonly kind: 'tool/result'
    readonly message: Record<string, unknown> | null
    readonly time: string | undefined
  }

/** 将未知 journal 事件解码为三类关心信封（其余噪音事件返回 null）。 */
export function readJournalToolEnvelope(event: unknown): DecodedJournalEnvelope | null {
  if (typeof event !== 'object' || event === null) return null
  const raw = argsObjectOf(event)
  if (raw === null) return null
  const time = typeof raw.time === 'string' ? raw.time : undefined
  const data = typeof raw.data === 'object' && raw.data !== null && !Array.isArray(raw.data)
    ? argsObjectOf(raw.data) ?? undefined
    : undefined
  if (raw.type === 'tool/call') {
    const name = typeof data?.name === 'string' ? data.name : ''
    const args = data?.arguments
    return {
      kind: 'tool/call',
      name,
      args,
      searchQueries: name === 'web_search' ? formatWebSearchQueries(args) : null,
      time,
    }
  }
  if (raw.type === 'assistant/message') {
    return { kind: 'assistant/message', data, time }
  }
  if (raw.type === 'tool/result') {
    const msg = typeof data?.message === 'object' && data.message !== null && !Array.isArray(data.message)
      ? argsObjectOf(data.message)
      : null
    return { kind: 'tool/result', message: msg, time }
  }
  return null
}

/** 格式化 `web_search` 的 `queries` 参数为单行摘要文本；为空时返回 null。 */
export function formatWebSearchQueries(args: unknown, maxLen = 40): string | null {
  const list = normalizeQueries(argValueOf(args, 'queries'))
  if (list.length === 0) return null
  return list.join(' · ').slice(0, maxLen)
}

/** web_search 的 queries 归一（wire 权威形状 = queries 数组，vendor tool-web search schema；
 *  非字符串与纯空白项剔除；非数组 → 空数组）。 */
export function normalizeQueries(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((q): q is string => typeof q === 'string' && q.trim() !== '') : []
}

/** content 数组（wire 消息/结果体的标准形状）里 type=text 项的文本收集；非数组 → 空数组。
 *  只做收集——拼接/剥前缀/截断等后处理语义归各消费方。 */
export function contentTextParts(content: unknown): readonly string[] {
  if (!Array.isArray(content)) return []
  const parts: string[] = []
  for (const c of content) {
    if (typeof c === 'object' && c !== null && (c as { type?: unknown }).type === 'text') {
      const t = (c as { text?: unknown }).text
      if (typeof t === 'string') parts.push(t)
    }
  }
  return parts
}

/**
 * vendor `agentPreset` Session projection 的唯一 shared 折叠正本：
 * `init: initialHeader?.agentPreset ?? first session event header.agentPreset`，随后每条
 * `agent-preset/selected` 覆盖（last selected wins）。空字符串与非字符串忽略。
 * 正本语义对齐 DSH agentPreset Session projection 协议（BUG-876/890/891/943）。
 * @param events - 会话事件流（可含或不含首行 `session` 事件）。
 * @param initialHeader - 可选已知会话头；缺省时从 `events` 中首个 `type === 'session'` 读取。
 * @returns 当前 durable preset id；缺席时返回 `null`。
 */
export function durableAgentPresetOf(
  events: readonly unknown[],
  initialHeader?: { readonly agentPreset?: unknown } | null,
): string | null {
  let preset: string | null = null
  let headerSeen = false
  if (initialHeader !== undefined && initialHeader !== null) {
    headerSeen = true
    preset = typeof initialHeader.agentPreset === 'string' && initialHeader.agentPreset !== ''
      ? initialHeader.agentPreset
      : null
  }
  for (const event of events) {
    const rec = asRecord(event)
    if (rec === null) continue
    if (rec['type'] === 'session' && !headerSeen) {
      headerSeen = true
      const rawPreset = rec['agentPreset']
      preset = typeof rawPreset === 'string' && rawPreset !== '' ? rawPreset : null
      continue
    }
    if (rec['type'] !== 'agent-preset/selected') continue
    const data = asRecord(rec['data'])
    if (data === null) continue
    const next = data['agentPreset']
    if (typeof next === 'string' && next !== '') preset = next
  }
  return preset
}

/**
 * 裁剪 seeded fork / rewind 会话的继承前缀，仅保留本会话自有事件（唯一 shared 正本，BUG-852/903/929/940）。
 * 边界 = `session/end-seed` 且 `data.inherited === true`；若会话被标为 seeded/rewind 却缺该标记，
 * fail-closed 返回空数组 `[]`，防止把继承的历史事件误判为本会话产出。
 * @param events - 原始会话事件流。
 * @param initialHeader - 可选已知会话头；缺省时从 `events[0]` 的 `session` 事件判定。
 * @returns 属于本会话自身生命周期的事件切片。
 */
export function ownSessionEventsOf(
  events: readonly unknown[],
  initialHeader?: { readonly isSeeded?: unknown; readonly origin?: unknown } | null,
): readonly unknown[] {
  const firstRec = asRecord(events[0])
  const header = initialHeader !== undefined && initialHeader !== null
    ? initialHeader
    : (firstRec !== null && firstRec['type'] === 'session' ? firstRec : null)
  if (header === null || (header['isSeeded'] !== true && header['origin'] !== 'rewind')) return events
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const rec = asRecord(events[i])
    if (rec === null || rec['type'] !== 'session/end-seed') continue
    const data = asRecord(rec['data'])
    if (data !== null && data['inherited'] === true) {
      return events.slice(i + 1)
    }
  }
  return []
}

/** timed 落定标记（tool-result 顶层 JSON 信封带 `pending: true`，拒绝自由文本子串误判——BUG-1151）。 */
export function isTimedPendingResultText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{')) return false
  try {
    const parsed: unknown = JSON.parse(trimmed)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      && (parsed as Record<string, unknown>).pending === true
  } catch {
    return false
  }
}

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '')
}

function toolResultPlainText(message: Record<string, unknown> | null): string {
  if (message === null) return ''
  if (typeof message.content === 'string') return message.content
  return contentTextParts(message.content).join('\n')
}

/**
 * 从会话事件流提取已配对结果的 `web_fetch` URL 集合（成/败分列）与成功 `read` 路径集合。
 * 供 `evidence_write_card` 写前核真（fail-closed：seeded/forked 继承前缀先经 `ownSessionEventsOf` 裁除，
 * 搜索列表出现、失败抓取或缺少 `Fetched ` 头的响应均不进入 `fetchedOk`，与 `evidence-audit-core` 同口径）。
 */
export function extractFetchedUrlsFromEvents(
  journal: OwnSessionJournal,
): {
  readonly fetchedOk: ReadonlySet<string>
  readonly fetchFailed: ReadonlySet<string>
  readonly readPaths: ReadonlySet<string>
} {
  const ownEvents = journal.ownEvents
  const pendingFetch = new Map<string, string>()
  const pendingRead = new Map<string, string>()
  const fetchedOk = new Set<string>()
  const fetchFailed = new Set<string>()
  const readPaths = new Set<string>()
  for (const event of ownEvents) {
    const rec = asRecord(event)
    if (rec === null) continue
    const data = asRecord(rec.data)
    if (data === null) continue
    if (rec.type === 'tool/call') {
      const callId = typeof data.callId === 'string' && data.callId.trim() !== '' ? data.callId : null
      if (callId === null) continue
      const toolName = data.name
      if (toolName === 'web_fetch') {
        const url = argValueOf(data.arguments, 'url')
        if (typeof url === 'string' && url.trim() !== '') pendingFetch.set(callId, stripTrailingSlash(url))
      } else if (toolName === 'read') {
        const path = primaryPathOfToolArgs(data.arguments)
        if (path !== null) pendingRead.set(callId, path)
      }
      continue
    }
    if (rec.type !== 'tool/result') continue
    const callId = toolResultCallIdOf(data)
    if (callId === null) continue
    const fetchUrl = pendingFetch.get(callId)
    if (fetchUrl !== undefined) {
      pendingFetch.delete(callId)
      const body = toolResultPlainText(asRecord(data.message))
      if (toolResultFailed(data) || body.trimStart().startsWith('Error:')) fetchFailed.add(fetchUrl)
      else if (body.includes('Fetched ')) fetchedOk.add(fetchUrl)
      else fetchFailed.add(fetchUrl)
      continue
    }
    const readPath = pendingRead.get(callId)
    if (readPath !== undefined) {
      pendingRead.delete(callId)
      if (!toolResultFailed(data)) readPaths.add(readPath)
    }
  }
  return { fetchedOk, fetchFailed, readPaths }
}
