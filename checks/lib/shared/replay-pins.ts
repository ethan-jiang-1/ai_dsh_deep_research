// 请求面 pin：把录制日志里**模型可见的大段输入**抽成可读 sidecar，日志只留 `{{tools}}` / `{{system}}` 令牌。
// 为什么：`request/header.tools` 是整个工具 schema 数组（本场景 16–29 条、9–20 KB/份，压成单行），改一个
// 工具描述产生的 JSONL diff 是"一行变了"——「刷新后每个 diff 人工过目」那条纪律事实上执行不了。抽成
// pretty-print 的 sidecar 后 diff 落到具体工具/字段上；比对面不减：还原后仍是逐字全等（见 replay-request）。
// 形态对齐 vendor `@deepseek-ai/dsh-session-snapshot`（README「Pinning request headers and system prompts」）：
// `request/header.tools` 存 `"{{tools}}"`、`system/message` 存 `"{{system}}"`；vendor 回放照旧读通（令牌只做
// 校验面物化，不参与脚本派生），故 pin 只改变**存储形状**，不改变回放语义、也不给回放加前提。
// 消费 = tools/record/record-role-fixture（录制即 pin）、snapshot-replay.entry（还原后逐字比）、
//        checks/lib/harness/replay-scene（声明加载）、tests/run/harness/replay-*（形状/同代反证）。

import { isRecord } from './unknown-readers.ts'

/** 系统提示令牌（vendor 同名字面量，改名即与上游形态脱钩）。 */
export const SYSTEM_TOKEN = '{{system}}'
/** 工具 schema 令牌（同上）。 */
export const TOOLS_TOKEN = '{{tools}}'

/** 侧车固定文件名：与 fixture 同目录（场景声明的 `case.pins` 指到它们）。
 *  system 侧车用 `.txt` 而**不是** `.md`：它装的是模型可见的 persona 正文（含 `<path/to/image.png>`
 *  这类占位符与 markdown 语法），不是文档——用 `.md` 会让 md-links/md-anchors 把模型文本当文档链接
 *  去解析（实测：五种角色的同名 `.md` 一落地即 10 条"链接不可解析"假红）。 */
export const PIN_FILES = Object.freeze({
  system: 'system-prompt.expected.txt',
  tools: 'tool-schemas.expected.json',
})

/** 录制事件的 pin 面（其余字段按 `unknown` 透传；事件形状不可信，只在这里声明消费到的键）。 */
export interface ReplayEvent {
  type?: string
  seq?: number
  data?: ReplayEventData
}

/** 事件 `data` 的 pin 面：header.tools 与 system-prompt 正文是唯二被令牌化的面。 */
export type ReplayEventData = {
  reason?: unknown
  header?: { tools?: unknown } & Record<string, unknown>
  message?: {
    source?: { kind?: string }
    content?: unknown
  } & Record<string, unknown>
} & Record<string, unknown>

/** 一份录制的 pin：system 的每个 text 块正文（按块序）+ 按 header reason 分键的工具表。 */
export interface ReplayPins {
  system: string[]
  tools: Record<string, unknown[]>
}

/** restoreEvents 的声明入参（场景声明解析产物；两侧都可缺席）。 */
export interface ReplayPinsInput {
  system?: readonly string[] | null
  tools?: Record<string, unknown[]>
}

/** fail-loud 的唯一出口：函数声明 + `never` 返回，守卫后的收窄在 TS 里才成立（行为 = 抛错，未变）。 */
function fail(rule: string): never { throw new Error(`replay-pins: ${rule}`) }
/** `Array.isArray` 的谓词版：只收成 `unknown[]`（元素仍 unknown，逐个验形后才准读）。 */
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)
/** 入参运行期校验（挡 JS 调用方）：只报错不收窄——`Array.isArray` 给的 `any[]` 会让其后的元素访问全变 any。 */
const isArrayLike = (value: readonly unknown[]): boolean => Array.isArray(value)
const errorMessageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)
// 保留本地 textOf（不迁 canonical）：本处非字符串一律 fail-loud（canonical 会降级序列化），语义不同。
/** 文本边界：非字符串 fail-loud（`String(对象)` 只会拼成 `[object Object]`，静默比错更糟）。 */
const textOf = (value: unknown, rule: string): string => typeof value === 'string' ? value : fail(rule)
/** 事件验形：只验本文件消费到的键（其余键按 `unknown` 透传）。 */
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
/** JSONL 单行 → 事件：`JSON.parse` 的 any 在边界收成 `unknown`，验形后才交出强类型。 */
function parseEventLine(line: string, label: string): ReplayEvent {
  let parsed: unknown
  try { parsed = JSON.parse(line) } catch (error) { fail(`${label}: ${errorMessageOf(error)}`) }
  if (!isEventObject(parsed)) fail(`${label}: event must be a JSON object`)
  return parsed
}
/** system-prompt 的 text 块列表：0.3.0 起一条 system/message 可携多个 section text 块，逐块验形。 */
const textBlocksOf = (value: unknown): Record<string, unknown>[] | null => {
  if (!isUnknownArray(value) || value.length === 0) return null
  const out: Record<string, unknown>[] = []
  for (const block of value) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') return null
    out.push(block)
  }
  return out
}
/** 还原侧的令牌块：pinEvents 写出的形态（每个块 `text` 恰为 `{{system}}`），其余字段原样透传。 */
const isTokenizedTextBlocks = (value: unknown): value is Record<string, unknown>[] =>
  isUnknownArray(value) && value.length > 0
  && value.every(block => isRecord(block) && block.type === 'text' && block.text === SYSTEM_TOKEN)
/** 多块 sidecar 的块间标记：`<!-- system/message block N -->`（N 从 2 起，块序即序）。 */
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

/**
 * 从**未令牌化**的事件清单里抽出 pin：日志内的大段输入换成令牌，全文进 pins。
 * 严格（录制器侧单行道）：已是令牌、缺 reason、同 reason 两份不同工具表、多条不同 system-prompt
 * 都 fail-loud——半令牌化的日志没有"猜一半"的路径。
 * 返回的 events 里**未改动的元素保持同一引用**（pinLog 据此逐字保留原行）。
 * @param events 一份录制的完整事件清单（顺序 = 盘上顺序）
 */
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

/** JSONL 文本 → 事件清单（空行跳过；坏行 fail-loud，不静默丢事件）。 */
export function parseEvents(logText: unknown): ReplayEvent[] {
  const numbered = textOf(logText, 'log must be JSONL text').split('\n').map((line, index) => ({ line, index })).filter(({ line }) => line.trim() !== '')
  if (numbered.length === 0) fail('日志为空')
  return numbered.map(({ line, index }): ReplayEvent => parseEventLine(line, `line ${index + 1}`))
}

/** 事件清单 → JSONL 文本（每行一个事件 + 尾换行；与 DSH 会话日志逐行同形）。 */
export function serializeEvents(events: readonly ReplayEvent[]): string {
  return `${events.map(event => JSON.stringify(event)).join('\n')}\n`
}

/**
 * 录制日志文本 → (令牌化日志文本, pins)。**未被 pin 的行逐字保留**——只重写 header 与
 * system-prompt 两类事件行，其余事件一个字节都不动（重录后的 diff 收敛在这两类行 + 侧车）。
 */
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
  // 引用相等 = 该事件没被 pin（pinEvents 对未改动的元素原样返回），于是原文照搬。
  positions.forEach((lineIndex, k) => { if (events[k] !== original[k]) out[lineIndex] = JSON.stringify(events[k]) })
  return { log: out.join('\n'), pins }
}

/** tools 侧车文本：`{ <reason>: [schema…] }`，2 空格缩进 + 尾换行（人审 = 逐行 diff）。 */
export function serializeToolsPin(tools: unknown): string {
  if (!isRecord(tools) || Object.keys(tools).length === 0) fail('tools pin must be a nonempty object keyed by header reason')
  return `${JSON.stringify(tools, null, 2)}\n`
}

/** tools 侧车解析 + 形状校验（缺工具名/非数组一律拒绝——侧车坏了必须当场响）。 */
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

/**
 * system 侧车文本：单块 = 正文 + **恰一个**尾换行（旧形态，仍可读）；多块 = 第 1 块正文 +
 * 每后续块前插 `\n<!-- system/message block N -->\n\n` 标记 + 整篇尾换行（N 从 2 起）。
 * 标记不可出现在块正文中（fail-loud，不猜边界）；每块正文逐字节保留，restore 才能回原块序。
 */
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

/** system 侧车解析：尾换行缺失 = "可能被编辑器改写"，fail-loud 而不是猜正文边界；块标记必须连续。 */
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

/**
 * 比较侧还原：把 fixture 里的 `{{tools}}` / `{{system}}` 换成声明侧车里的全文。
 * 守卫（缺一即 throw，不返回"部分还原"的事件）：令牌无对应 pin / 声明了却没人用 / 无声明却带
 * 令牌 / 非数组工具表。**未被使用的 pin 也算错**——那意味着比对面少了一块而声明还在（假绿来源）。
 * @param events fixture 事件清单
 * @param pins 场景声明解析出的 pin
 * @returns 还原后的事件（不改写入参）
 */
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
      // 深拷贝：pin 是**共享的声明数据**（同一进程里可能被多个 case/多个用例还原）。
      // 直接把数组借给调用方，谁就地改一个工具描述就会污染后续所有还原——本仓已有这种写法
      // （replay-request.spec 的 schema 变异用例原地改 tools[0].description），当时只是侥幸没咬到。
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
