// 请求面 pin：把录制日志里**模型可见的大段输入**抽成可读 sidecar，日志只留 `{{tools}}` / `{{system}}` 令牌。
// 为什么：`request/header.tools` 是整个工具 schema 数组（本场景 16–29 条、9–20 KB/份，压成单行），改一个
import { isRecord } from './unknown-readers.ts'
export const SYSTEM_TOKEN = '{{system}}'
export const TOOLS_TOKEN = '{{tools}}'
export const PIN_FILES = Object.freeze({
  system: 'system-prompt.expected.txt',
  tools: 'tool-schemas.expected.json',
})
export interface ReplayEvent {
  type?: string
  seq?: number
  data?: ReplayEventData
}
export type ReplayEventData = {
  reason?: unknown
  header?: { tools?: unknown } & Record<string, unknown>
  message?: {
    source?: { kind?: string }
    content?: unknown
  } & Record<string, unknown>
} & Record<string, unknown>
export interface ReplayPins {
  system: string[]
  tools: Record<string, unknown[]>
}
export interface ReplayPinsInput {
  system?: readonly string[] | null
  tools?: Record<string, unknown[]>
}
function fail(rule: string): never { throw new Error(`replay-pins: ${rule}`) }
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)
const isArrayLike = (value: readonly unknown[]): boolean => Array.isArray(value)
const errorMessageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
const textOf = (value: unknown, rule: string): string => typeof value === 'string' ? value : fail(rule)
const isEventObject = (value: unknown): value is ReplayEvent => {
  if (!isRecord(value)) return false
  const { type, seq, data } = value
  if (type !== undefined && typeof type !== 'string') return false
  if (seq !== undefined && typeof seq !== 'number') return false
  if (data === undefined) return true
  if (!isRecord(data)) return false
  const { header, message } = data
  if (header !== undefined && !isRecord(header)) return false
  if (message !== undefined && !isRecord(message)) return false
  return true
}
function parseEventLine(line: string, label: string): ReplayEvent {
  let parsed: unknown
  try { parsed = JSON.parse(line) } catch (error) { fail(`${label}: ${errorMessageOf(error)}`) }
  if (!isEventObject(parsed)) fail(`${label}: event must be a JSON object`)
  return parsed
}
const textBlocksOf = (value: unknown): Record<string, unknown>[] | null => {
  if (!isUnknownArray(value) || value.length === 0) return null
  const out: Record<string, unknown>[] = []
  for (const block of value) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') return null
    out.push(block)
  }
  return out
}
const isTokenizedTextBlocks = (value: unknown): value is Record<string, unknown>[] =>
  isUnknownArray(value) && value.length > 0
  && value.every(block => isRecord(block) && block.type === 'text' && block.text === SYSTEM_TOKEN)
const SYSTEM_BLOCK_MARKER = '<!-- system/message block '
const SYSTEM_BLOCK_RE = /\n<!-- system\/message block (\d+) -->\n\n/g
const isSystemPrompt = (event: ReplayEvent | null | undefined) => event?.type === 'system/message'
  && event.data?.message?.source?.kind === 'system-prompt'
const isHeader = (event: ReplayEvent | null | undefined) => event?.type === 'request/header' && event.data?.header !== undefined
const toolsOf = (event: ReplayEvent) => event.data?.header?.tools
const reasonOf = (event: ReplayEvent | null | undefined) => {
  const reason = event?.data?.reason
  if (typeof reason !== 'string' || reason.trim() === '') {
    fail('request/header 缺 data.reason——侧车按 reason 分键，无键的 header 无法声明/还原')
  }
  return reason
};
export function pinEvents(events: readonly ReplayEvent[]): { events: ReplayEvent[], pins: ReplayPins } {
  if (!isArrayLike(events) || events.length === 0) fail('events must be a nonempty array')
  const tools: Record<string, unknown[]> = {}
  let system: string[] | undefined
  const pinned = events.map((event): ReplayEvent => {
    if (isHeader(event)) {
      const reason = reasonOf(event)
      const catalog = toolsOf(event)
      if (catalog === TOOLS_TOKEN) fail(`request/${reason}: 已是 ${TOOLS_TOKEN} 令牌——pinEvents 只吃未令牌化的原始录制`)
      if (!isUnknownArray(catalog) || catalog.length === 0) fail(`request/${reason}: tools 缺省或为空，无可 pin 的工具表`)
      const existing = tools[reason]
      if (existing !== undefined && JSON.stringify(existing) !== JSON.stringify(catalog)) {
        fail(`request/${reason}: 同一 reason 出现两份不同的工具表——本仓侧车按 reason 分键，先扩展形态再录制`)
      }
      tools[reason] = catalog
      return { ...event, data: { ...event.data, header: { ...event.data?.header, tools: TOOLS_TOKEN } } }
    }
    if (isSystemPrompt(event)) {
      const parts = event.data?.message?.content
      const blocks = textBlocksOf(parts)
      if (blocks === null) {
        fail('system-prompt 必须是 text 块数组——多块按块序存 sidecar，非文本块尚无约定，先扩展形态再录制')
      }
      const texts = blocks.map(block => block.text as string)
      if (texts.some(text => text === SYSTEM_TOKEN)) fail(`system-prompt 已是 ${SYSTEM_TOKEN} 令牌——pinEvents 只吃未令牌化的原始录制`)
      if (texts.join('').trim() === '') fail('system-prompt 正文为空，无可 pin 的 persona')
      if (system === undefined) system = texts
      else if (JSON.stringify(system) !== JSON.stringify(texts)) fail('同一次录制出现两条内容不同的 system-prompt——本仓侧车只支持单条，先扩展形态再录制')
      return {
        ...event,
        data: {
          ...event.data,
          message: { ...event.data?.message, content: blocks.map(block => ({ ...block, text: SYSTEM_TOKEN })) },
        },
      }
    }
    return event
  });
  if (system === undefined) fail('录制里没有 system-prompt 注入——缺 persona 面 pin 会让 B·persona 无从比对')
  if (Object.keys(tools).length === 0) fail('录制里没有携带工具表的 request/header——tools pin 无对象')
  return { events: pinned, pins: { system, tools } }
}
export function parseEvents(logText: unknown): ReplayEvent[] {
  const numbered = textOf(logText, 'log must be JSONL text').split('\n').map((line, index) => ({ line, index })).filter(({ line }) => line.trim() !== '')
  if (numbered.length === 0) fail('日志为空')
  return numbered.map(({ line, index }): ReplayEvent => parseEventLine(line, `line ${index + 1}`))
}
export function serializeEvents(events: readonly ReplayEvent[]): string {
  return `${events.map(event => JSON.stringify(event)).join('\n')}\n`
}
export function pinLog(logText: unknown): { log: string, pins: ReplayPins } {
  const lines = textOf(logText, 'log must be JSONL text').split('\n')
  const positions: number[] = []
  const original: ReplayEvent[] = []
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue
    positions.push(index)
    original.push(parseEventLine(line, `line ${index + 1}`))
  }
  if (original.length === 0) fail('日志为空')
  const { events, pins } = pinEvents(original)
  const out = [...lines]
  positions.forEach((lineIndex, k) => { if (events[k] !== original[k]) out[lineIndex] = JSON.stringify(events[k]) })
  return { log: out.join('\n'), pins }
}
export function serializeToolsPin(tools: unknown): string {
  if (!isRecord(tools) || Object.keys(tools).length === 0) fail('tools pin must be a nonempty object keyed by header reason')
  return `${JSON.stringify(tools, null, 2)}\n`
}
export function parseToolsPin(text: unknown, label = 'tools pin'): Record<string, unknown[]> {
  const body = textOf(text, `${label}: must be text`)
  let parsed: unknown
  try { parsed = JSON.parse(body) } catch (error) { fail(`${label}: ${errorMessageOf(error)}`) }
  if (!isRecord(parsed) || Object.keys(parsed).length === 0) fail(`${label}: must be a nonempty object keyed by header reason`)
  const catalogs: Record<string, unknown[]> = {}
  for (const [reason, catalog] of Object.entries(parsed)) {
    if (!isUnknownArray(catalog) || catalog.length === 0) fail(`${label}: ${reason} must be a nonempty tool array`)
    for (const [index, tool] of catalog.entries()) {
      if (!isRecord(tool) || typeof tool.name !== 'string' || tool.name.trim() === '') {
        fail(`${label}: ${reason}[${index}] must be a tool object with a name`)
      }
    }
    catalogs[reason] = catalog
  }
  return catalogs
}
export function serializeSystemPin(system: unknown): string {
  if (!isUnknownArray(system) || system.length === 0) fail('system pin must be a nonempty string array (one entry per system-prompt text block)')
  const blocks: string[] = []
  for (const block of system) {
    if (typeof block !== 'string') fail('system pin blocks must be strings')
    if (block.includes(SYSTEM_BLOCK_MARKER)) fail('system pin block contains the sidecar block-marker syntax; extend the sidecar format before recording')
    blocks.push(block)
  }
  if (blocks.join('').trim() === '') fail('system pin must contain the system prompt text')
  const first = blocks[0]
  if (first === undefined) fail('system pin must contain at least one block')
  const body = first + blocks.slice(1).map((text, index) => `\n<!-- system/message block ${index + 2} -->\n\n${text}`).join('')
  return `${body}\n`
}
export function parseSystemPin(text: unknown, label = 'system pin'): string[] {
  const body = textOf(text, `${label}: must be text`)
  if (!body.endsWith('\n')) fail(`${label}: must end with exactly one trailing newline (the prompt text itself does not)`)
  const content = body.slice(0, -1)
  const blocks: string[] = []
  let last = 0
  let expected = 2
  for (const match of content.matchAll(SYSTEM_BLOCK_RE)) {
    const index = match.index
    const number = Number(match[1])
    if (number !== expected) fail(`${label}: system block marker out of order (expected ${expected}, got ${String(match[1])})`)
    blocks.push(content.slice(last, index))
    last = index + match[0].length
    expected += 1
  }
  blocks.push(content.slice(last))
  if (blocks.join('').trim() === '') fail(`${label}: must contain the system prompt text`)
  return blocks
}
export function restoreEvents<T extends ReplayEvent>(events: readonly T[], pins: ReplayPinsInput | null = null): T[] {
  if (!isArrayLike(events)) fail('events must be an array')
  const declaredSystem = pins?.system ?? null
  const declaredTools = pins?.tools ?? {}
  const usedReasons = new Set<string>()
  let usedSystem = 0
  const restored = events.map((event): T => {
    if (isHeader(event)) {
      const catalog = toolsOf(event)
      if (catalog !== TOOLS_TOKEN) {
        if (!isUnknownArray(catalog)) {
          fail(`request/header 的 tools 既不是数组也不是 ${TOOLS_TOKEN}（实得 ${JSON.stringify(catalog).slice(0, 60)}）`)
        }
        return event
      }
      const reason = reasonOf(event)
      const pinned = declaredTools[reason]
      if (pinned === undefined) fail(`request/${reason} 用了 ${TOOLS_TOKEN}，但场景声明没有该 reason 的 tools pin——先补声明再跑`)
      usedReasons.add(reason)
      return { ...event, data: { ...event.data, header: { ...event.data?.header, tools: structuredClone(pinned) } } }
    }
    if (isSystemPrompt(event)) {
      const parts = event.data?.message?.content
      if (!isTokenizedTextBlocks(parts)) return event
      if (declaredSystem === null) fail(`${SYSTEM_TOKEN} 令牌缺 system pin——场景声明必须提供 ${PIN_FILES.system}`)
      if (parts.length !== declaredSystem.length) {
        fail(`system-prompt 令牌块数 ${parts.length} 与 ${PIN_FILES.system} 块数 ${declaredSystem.length} 不一致——侧车陈旧，重录或补侧车`)
      }
      usedSystem += 1
      return {
        ...event,
        data: {
          ...event.data,
          message: {
            ...event.data?.message,
            content: parts.map((block, index) => {
              const text = declaredSystem[index]
              if (text === undefined) fail(`system-prompt 第 ${index + 1} 块缺 sidecar 正文——侧车陈旧，重录或补侧车`)
              return { ...block, text }
            }),
          },
        },
      }
    }
    return event
  });
  if (declaredSystem !== null && usedSystem === 0) fail(`声明了 ${PIN_FILES.system} 却没有任何 ${SYSTEM_TOKEN} 令牌——侧车陈旧，重录或删声明`)
  for (const reason of Object.keys(declaredTools)) {
    if (!usedReasons.has(reason)) fail(`声明了 ${PIN_FILES.tools} 的 ${reason} 却没有任何 ${TOOLS_TOKEN} 令牌——侧车陈旧，重录或删声明`)
  }
  return restored
}
