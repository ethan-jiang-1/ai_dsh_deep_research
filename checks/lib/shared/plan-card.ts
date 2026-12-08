// checks/lib/shared/plan-card.ts —— HITL1「计划确认卡」的识别与字数口径（唯一语义源）。
//
// 为什么单独成模块：同一判据曾有两版实现——node-gate 门①（交付时逐 bundle 记账，WARN）与
// 运行态的一次性标定扫描器（跨场分布）。两版各写一份"哪张 ask 是计划卡、正文多长"，正是
// readiness 终局判定刚踩过的**漂移**形态（见 notes/implemented/bug-fix/2026-10-11-review-readiness-terminal-rule.md）。
// 收成一处后：口径（= ask 的 `question` 字段全长）、标签（= options 里出现「按计划开跑」）与
// 阈值（≤200 字）只有一份，消费方 = 门禁（判严重级）与投影工具（判分布）。
//
// 严重级语义住消费方：门①把超限记为 **WARN**（不拦交付），理由与升格条件 =
// notes/implemented/process/2026-10-11-plan-card-length-warn.md。

// 入参解析正本 = pack `journal-wire.ts` 的 argsObjectOf（2026-11-03 卫生审计 D2-4）。
import { argsObjectOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'

/** 计划卡的签名标签（HITL1 第二段卡的固定选项之一）——比"正文含计划字样"稳。 */
export const PLAN_CARD_MARK = '按计划开跑'

/** 字数上限（skill §6 纪律：计划要点 ≤200 字）。口径 = `ask` 的 `question` 字段全长。 */
export const PLAN_CARD_LIMIT = 200

/** 单张计划确认卡的抽取结果（`seq` = 日志行序，`questionChars` = 正文全长）。 */
export interface PlanCard {
  seq: number | null
  id: string | null
  header: string
  questionChars: number
  overLimit: boolean
}

/** JSON 值 → 文本：字符串原样；原始值走 `String`；null/undefined 空串；对象显式 JSON 序列化
 *  （`String({})` 会静默给 `[object Object]`，问题全文长度不能这么吞）。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value === null || value === undefined) return ''
  return JSON.stringify(value)
}

/** 把 JSON 值收窄成可按键读取的对象（字符串/数字/数组外的原始值不算）。 */
const asRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isPlanCardQuestion = (q: unknown): boolean => {
  if (!asRecord(q)) return false
  const options: unknown[] = Array.isArray(q.options) ? q.options : []
  return options.some((option) => {
    if (!asRecord(option)) return false
    return textOf(option.label).includes(PLAN_CARD_MARK)
  })
}

export { isPlanCardQuestion }

/**
 * 从会话日志全文里抽出全部**计划确认卡**（逐行解析 `tool/call`；畸形行容忍，不 throw）。
 *
 * @param logText 会话日志全文（已解压）
 * @returns 出现序；`questionChars` = `question` 字段全长（口径正本）；`overLimit` = 超 `PLAN_CARD_LIMIT`。
 */
export function planCardsOf(logText: unknown): PlanCard[] {
  const out: PlanCard[] = []
  if (typeof logText !== 'string' || logText === '') return out
  for (const line of logText.split('\n')) {
    if (!line.includes('ask_user_question') || !line.includes(PLAN_CARD_MARK)) continue
    let event: unknown
    try { event = JSON.parse(line) } catch { continue }
    if (!asRecord(event)) continue
    const rawData = event.data
    const d = asRecord(rawData) ? rawData : event
    if (d.name !== 'ask_user_question') continue
    const payload = argsObjectOf(d.arguments)
    if (payload === null) continue
    const questions: unknown[] = Array.isArray(payload.questions) ? payload.questions : []
    for (const q of questions) {
      if (!asRecord(q) || !isPlanCardQuestion(q)) continue
      const chars = textOf(q.question).length
      out.push({
        seq: typeof event.seq === 'number' ? event.seq : null,
        id: typeof q.id === 'string' ? q.id : null,
        header: typeof q.header === 'string' ? q.header : '',
        questionChars: chars,
        overLimit: chars > PLAN_CARD_LIMIT,
      })
    }
  }
  return out
}
