/**
 * bundle-bind.ts —— 会话 → run bundle 绑定折算（RFC right-pane-ux-debt：状态页签只跟
 * 本会话自己的 run——不显示别家数据）。纯函数，keyless 单测。
 *
 * 信号面：journal 里 `tool/call` 事件的参数路径（write/edit/read/glob/grep 等调用天然携带
 * bundle 内路径 `drt_<slug>/…`；恢复会话"继续 drt_x"的读取同理可绑）。**只认工具调用**，
 * 不扫用户消息文本——问句里顺带提到别的 bundle 不构成绑定（只有真的在 bundle 里动手才算）。
 */

import { askKindOf } from '../../events/hitl-fold.ts'
import { argsObjectOf, extractSlugFromToolArgs, failedToolCallIdsOf, isBundleWriteTool, ownSessionEventsOf } from '../../events/journal-wire.ts'
import { RUN_SLUG } from './run-context.ts'

/** journal 事件的最小形状（wire 事件；只取折算要用的字段）。 */
interface BindEventLike {
  readonly type?: unknown
  readonly data?: { readonly callId?: unknown; readonly name?: unknown; readonly arguments?: unknown } | undefined
}

/** 会话 → run bundle 绑定（含绑定强度——RFC cockpit-flow-face G4：read 弱绑定防错绑）。 */
interface SessionBinding {
  readonly slug: string | undefined
  /** write = 有写命中（可信）；read = 仅有读命中（立项预检等读取也会命中，挂起期不可作渐进面依据）。 */
  readonly boundBy: 'write' | 'read' | undefined
  /**
   * 立项轨道信号（BUG-001）：本会话 journal 里出现过立项语义动作——`ask_user_question`
   * 调用（HITL1 三问）或 `skill` 调用加载 `research-brief`（persona 规定的开工第一步）。
   * 出现即本会话在开**新** run——仅读绑定到旧 bundle 时渐进面须抑制（"这场还没开始"），
   * 与恢复会话（"继续 drt_x"——无立项动作、直接读目标 bundle）区分。
   */
  readonly kickoffSeen: boolean
}

/** 从工具参数的真实路径字段里找 `drt_<slug>/`（路径段边界；content/pattern 正文不参与）。
 *  解析核 = journal-wire.extractSlugFromToolArgs；给了 workspaceRoot 就只认根锚定的 slug，
 *  避免祖先目录的 drt_* 抢走绑定。本件哨兵 = undefined（缺/截断不算绑定）。 */
export function slugInArgs(name: string, args: unknown, workspaceRoot?: string): string | undefined {
  return extractSlugFromToolArgs(
    name,
    args,
    RUN_SLUG,
    workspaceRoot === undefined ? {} : { workspaceRoot },
  ) ?? undefined
}

/** 立项语义动作判定（BUG-001）：ask_user_question 调用，或 skill 调用加载 research-brief。 */
function isKickoffCall(name: string, args: unknown): boolean {
  // 只有 HITL1 三问（判型 = askKindOf：结构化 id `research_type` 优先、语言无关）是新 run 开工；
  // HITL2 交付审阅/未知 ask 不是（BUG-096）。旧实现只认中文字面「研究类型」——结构化 id / 英文
  // 题面（文档推荐形态）的立项窗口抑制失效，上一场 run 被当本场（BUG-427）。
  if (name === 'ask_user_question') return askKindOf(args) === 'hitl1'
  if (name !== 'skill') return false
  const obj = argsObjectOf(args)
  return obj !== null && obj.name === 'research-brief'
}

/**
 * 折算：journal 事件序列 → 本会话绑定的 run bundle（含绑定强度 + 立项轨道信号）。
 * **写强读弱**：任一 write/edit 命中 → 取最新写命中（boundBy: write）；否则取最新读命中
 * （boundBy: read）。实测根因（2026-09-28 首跑）：立项预检 read 旧 bundle 也会命中路径——
 * 读绑定在挂起期不可作渐进面依据（消费方据此抑制），写命中后自然纠正。BUG-001（2026-09-30
 * 用户报告）补第二窗口：非挂起期的立项窗口（预检读取 → ask 发出前 / ask 拍板后 → 落笔前）
 * 同样错呈旧 run——kickoffSeen 让消费方把整个立项轨道的仅读绑定都抑制掉。
 * @param events 按 wire 顺序的事件。@returns 绑定（slug 如 `selfhosted-ai-gateway`；无绑定 → undefined）。
 */
export function sessionBindingOf(
  events: readonly unknown[],
  workspaceRoot?: string,
  sessionHeader?: { readonly isSeeded?: unknown; readonly origin?: unknown } | null,
): SessionBinding {
  const ownEvents = ownSessionEventsOf(events, sessionHeader)
  // 对齐 research-projection：崩溃恢复的 TOOL_OUTCOME_UNKNOWN 可能已落盘，不作确定失败剔除。
  const failedCallIds = failedToolCallIdsOf(ownEvents, { includeUnknownOutcome: false })
  let writeSlug: string | undefined
  let readSlug: string | undefined
  let kickoffSeen = false
  for (const event of ownEvents) {
    if (typeof event !== 'object' || event === null) continue
    const e = event as BindEventLike
    if (e.type !== 'tool/call') continue
    const name = typeof e.data?.name === 'string' ? e.data.name : ''
    if (isKickoffCall(name, e.data?.arguments)) kickoffSeen = true
    const callId = typeof e.data?.callId === 'string' && e.data.callId !== '' ? e.data.callId : null
    const isWriteTool = isBundleWriteTool(name)
    if (callId !== null && isWriteTool && failedCallIds.has(callId)) continue
    const slug = slugInArgs(name, e.data?.arguments, workspaceRoot)
    if (slug === undefined) continue
    if (isWriteTool) writeSlug = slug
    else readSlug = slug
  }
  if (writeSlug !== undefined) return { slug: writeSlug, boundBy: 'write', kickoffSeen }
  if (readSlug !== undefined) return { slug: readSlug, boundBy: 'read', kickoffSeen }
  return { slug: undefined, boundBy: undefined, kickoffSeen }
}

/**
 * 折算：journal 事件序列 → 本会话绑定的 run bundle slug（兼容壳 = sessionBindingOf().slug）。
 * @param events 按 wire 顺序的事件。@returns slug（如 `dsh-release-watch`）；无绑定 → undefined。
 */
export function sessionBundleOf(events: readonly unknown[], workspaceRoot?: string): string | undefined {
  return sessionBindingOf(events, workspaceRoot).slug
}
