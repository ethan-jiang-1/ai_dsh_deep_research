// checks/lib/shared/plan-card.ts —— HITL1「计划确认卡」的识别与字数口径（唯一语义源）。
//
import { argsObjectOf, classifyHitlCard } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { textOfStrict } from './unknown-readers.ts'
export const PLAN_CARD_MARK = '按计划开跑'
export const PLAN_CARD_LIMIT = 200
export interface PlanCard {
  seq: number | null
  id: string | null
  header: string
  questionChars: number
  overLimit: boolean
}
const asRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isPlanCardQuestion = (q: unknown): boolean => classifyHitlCard([q]) === 'hitl1_plan'
export { isPlanCardQuestion }
export function planCardsOf(logText: unknown): PlanCard[] {
  const out: PlanCard[] = []
  if (typeof logText !== 'string' || logText === '') return out
  for (const line of logText.split('\n')) {
    if (!line.includes('ask_user_question')) continue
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
      const chars = textOfStrict(q.question).length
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
