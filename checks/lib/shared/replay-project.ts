// checks/lib/shared/replay-project.ts — fixture 投影：让入库 fixture 成为归一化**不动点**。
//
// 规则正本 = vendor `@deepseek-ai/dsh-session-snapshot`（vendor/dsh/snapshots/AGENTS.md：
// "Committed sessions are normalization fixed points … Fix fixtures, not normalizers"；
// 包 README「Record, replay, and refresh」+ note 2026-08-18-session-snapshot-envelope-projection）：
//   · 正文行剥顶层 `seq`/`time` 包络（header 不动）——回放器 parseSessionLog 接受「投影态」并自补
//     稠密 seq / 零时间（vendor llm-replay/src/index.ts parseSessionFixture）。为什么剥：插一个事件会让
//     后面所有行重编号，评审 diff 描述的是存储机制而不是行为变化；
//   · header：`id` → `{{session:1}}`、`createdAt` → 0、`cwd` → `{{cwd}}`（回放器 normalizeProjectedHeader
//     还原 cwd 做校验；live 会话的 cwd 来自 session/create，不来自 fixture）；
//   · 易变身份（含 uuid 片段的字符串）→ 首见序**带类型**令牌 `{{session:N}}`/`{{message:N}}`/`{{id:N}}`，
//     同值同令牌（保关系）；非 uuid 形的 id（DeepSeek `call_…`）不令牌化——回放器原样回放，C 层按它锚定；
//   · 位置根（会话 cwd / DSH_HOME / 仓根 / GUI 端口）→ **精确串**替换为 `{{cwd}}`/`{{dsh-home}}`/`{{repo-root}}`/
//     `{{gui-port}}`（长根优先）。这是「带类型的身份」而不是句式正则：上游改句式不断、非位置文本一字不动；
//   · time-context 正文 → `time-context:turn=N;step=M`（墙钟物理上不可复现，只比结构；整体替换、幂等）。
//
// 写入侧（tools/record/record-role-fixture + migrate-replay-fixtures）与比对侧（replay-request B 层对 **live**
// 日志）共用本件：fixture 已是投影态 ⟹ 再投影逐字节不变（守卫 = tests/run/harness/replay-project.spec）。
// 此前 replay-request.normalizeRuntime 的 5 条句式正则因此退役——它们存在的原因正是 fixture 里带着易变值。
//
// 边界（必须一起读）：投影只改**存储形状**，不证明侧车内容正确——那一层由 B 层对着真 replay 的实得请求逐字全等承担。
// 本件不触碰 `{{system}}`/`{{tools}}` pin（形态 = shared/replay-pins，两层正交：pin 动两个登记面，投影动其余全部）。
import { isRecord } from './unknown-readers.ts'

/** 位置令牌（字面量与 vendor 同名者保持同名；改名即与上游形态脱钩）。 */
export const POSITION_TOKENS = Object.freeze({
  cwd: '{{cwd}}',
  dshHome: '{{dsh-home}}',
  repoRoot: '{{repo-root}}',
  guiPort: '{{gui-port}}',
})

/** 位置根表的一项：`[源串, 令牌]`（长根优先）。 */
type PositionRoot = readonly [string, string]

/** 录制日志的事件对象：JSON 树的一层，字段随事件类型而变，消费点按形态现判。 */
type LogEvent = Record<string, unknown>

/** fail-loud 的唯一出口（函数声明 + `never` 返回，守卫后的收窄在 TS 里才成立；行为 = 抛错）。 */
function fail(rule: string): never { throw new Error(`replay-project: ${rule}`) }

const UUID_FRAGMENT_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const CANONICAL_TOKEN_RE = /^\{\{(session|message|id):([1-9]\d*)\}\}$/
const ID_KEY_RE = /(?:^id$|Id$|Ids$)/
/** 事件 `data` 槽 → 记录（非对象 = 空，同 `?? {}` 口径）。 */
const dataOf = (value: unknown): Record<string, unknown> => {
  const data = isRecord(value) ? value.data : undefined
  return isRecord(data) ? data : {}
}

/** 事件正文块清单：缺席 = 空数组；非数组形态 fail-loud（正文形态不猜）。 */
const contentOf = (value: unknown): readonly unknown[] => {
  const content = dataOf(value).content
  if (content === undefined || content === null) return []
  if (!Array.isArray(content)) fail(`data.content 非数组（${typeof content}）——事件正文形态不可猜`)
  return content
}

/**
 * 位置根表：`[源串, 令牌]` 对，**长根优先**（cwd ⊂ 仓根；dev 形态下 DSH_HOME 也 ⊂ 仓根；CI 的 temp home 不在仓根下，
 * 照样入表）。空值跳过；端口只在 loopback URL 里以精确串 `127.0.0.1:<port>` 出现。
 * @param places 会话 cwd / DSH_HOME / 仓根 / GUI 端口（缺省/空值不入表）。
 * @returns `[源串, 令牌]` 对（长根优先）。
 */
export function positionRoots({
  cwd,
  dshHome,
  repoRoot,
  guiPort,
}: {
  cwd?: string | null
  dshHome?: string | null
  repoRoot?: string | null
  guiPort?: number | null
} = {}): Array<[string, string]> {
  const pairs: Array<[string, string]> = []
  const add = (source: unknown, token: string): void => {
    if (typeof source === 'string' && source.trim() !== '') pairs.push([source, token])
  };
  add(cwd, POSITION_TOKENS.cwd)
  add(dshHome, POSITION_TOKENS.dshHome)
  add(repoRoot, POSITION_TOKENS.repoRoot)
  if (typeof guiPort === 'number' && Number.isInteger(guiPort) && guiPort > 0) {
    pairs.push([`127.0.0.1:${guiPort}`, `127.0.0.1:${POSITION_TOKENS.guiPort}`])
  }
  return pairs.sort((left, right) => right[0].length - left[0].length)
}

/**
 * 精确根替换（长根优先）。幂等：令牌文本里不含任何源根。
 * @param text
 * @param roots `positionRoots(...)`
 */
export function projectText(text: string, roots: readonly PositionRoot[]): string {
  let out = text
  for (const [source, token] of roots) out = out.split(source).join(token)
  return out
}

/**
 * time-context 正文 → 结构令牌。0.3.0 起正文包在 `<system-reminder>` 里，且新增「浏览器时区」与
 * 「距上一模型可见消息时长」两行；只把墙钟替换为 `{{time}}`、时长替换为 `{{elapsed}}`，其余措辞
 * 保真（静态文案变了 B 层照样抓）。旧 `time-context:turn=N;step=M` 形态原样返回（幂等）。
 * @param text
 */
export function projectTimeContext(text: string): string {
  const wrapper = /^<system-reminder>\n([\s\S]*?)\n<\/system-reminder>(\n?)$/.exec(text)
  const body = wrapper?.[1] ?? text
  const m = /^Time sampled while preparing turn (\d+), step (\d+): [^\n]*\n([\s\S]*)$/.exec(body)
  if (m === null) return text
  const rest = (m[3] ?? '').replace(/^(Elapsed since the preceding [^:\n]+: ).*$/m, '$1{{elapsed}}.')
  const canonical = `Time sampled while preparing turn ${m[1] ?? ''}, step ${m[2] ?? ''}: {{time}}\n${rest}`
  return wrapper === null ? canonical : `<system-reminder>\n${canonical}\n</system-reminder>${wrapper[2] ?? ''}`
}

/** 首见序身份令牌化（vendor identity.ts 单日志核心：header session id、message id、`*Id`/`id` 键上的 uuid 片段值）。 */
function tokenizeIdentities(records: readonly LogEvent[]): LogEvent[] {
  const tokenByValue = new Map<string, string>()
  const nextByKind = new Map<string, number>()
  const claim = (value: unknown, kind: string, always = false): void => {
    if (typeof value !== 'string' || value === '' || tokenByValue.has(value)) return;
    const canonical = CANONICAL_TOKEN_RE.exec(value)
    if (!always && canonical === null && !UUID_FRAGMENT_RE.test(value)) return
    if (canonical !== null) {
      const canonicalKind = canonical[1]
      if (canonicalKind === undefined) return
      nextByKind.set(canonicalKind, Math.max(nextByKind.get(canonicalKind) ?? 0, Number(canonical[2])))
      tokenByValue.set(value, value)
      return;
    }
    const next = (nextByKind.get(kind) ?? 0) + 1
    nextByKind.set(kind, next)
    tokenByValue.set(value, `{{${kind}:${next}}}`)
  };
  const messageIdOf = (value: unknown): string | undefined => (isRecord(value) && typeof value.id === 'string' && typeof value.role === 'string'
    && Array.isArray(value.content) && isRecord(value.source) ? value.id : undefined)
  const collect = (value: unknown): void => {
    if (typeof value === 'string') return
    if (Array.isArray(value)) { for (const item of value) collect(item); return }
    if (!isRecord(value)) return
    const messageId = messageIdOf(value)
    if (messageId !== undefined) claim(messageId, 'message')
    for (const [key, item] of Object.entries(value)) {
      if (ID_KEY_RE.test(key)) claim(item, 'id')
      collect(item)
    }
  }
  const header = records[0]
  if (header?.type === 'session') claim(header.id, 'session', true)
  for (const record of records) collect(record)
  const replacements = [...tokenByValue].sort(([left], [right]) => right.length - left.length)
  const replace = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const exact = tokenByValue.get(value)
      if (exact !== undefined) return exact
      let out = value
      for (const [source, token] of replacements) out = out.split(source).join(token)
      return out
    }
    if (Array.isArray(value)) return value.map(item => replace(item))
    if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]))
    return value
  };
  // 树根恒为对象（`replace` 的 fromEntries 分支），非对象根原样保留以保形。
  const replaceEvent = (record: LogEvent): LogEvent => {
    const projected = replace(record)
    return isRecord(projected) ? projected : record
  };
  return records.map(replaceEvent)
}

/** 递归把 JSON 树里的每个字符串过一遍 fn（对象/数组结构不变）。 */
const mapStrings = (value: unknown, fn: (text: string) => string): unknown => {
  if (typeof value === 'string') return fn(value)
  if (Array.isArray(value)) return value.map(item => mapStrings(item, fn))
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStrings(item, fn)]))
  return value
};

/** 事件对象 → 同层事件对象（树根恒为对象：逐键投影，键序不变）。 */
const mapEventStrings = (event: LogEvent, fn: (text: string) => string): LogEvent => {
  const out: LogEvent = {}
  for (const [key, item] of Object.entries(event)) out[key] = mapStrings(item, fn)
  return out
}

const isTimeContext = (event: unknown): boolean => {
  const source = dataOf(event).source
  return isRecord(event) && event.type === 'user/message' && isRecord(source) && source.kind === 'time-context'
}

/** runtime-context 事件（录制时注入的位置环境句）。 */
const isRuntimeContext = (event: unknown): boolean => {
  const source = dataOf(event).source
  return isRecord(event) && event.type === 'user/message' && isRecord(source) && source.kind === 'runtime-context'
}

/** 正文块 → 其 `text` 槽的字符串形态（非对象块 = 空串，同原 `part?.text ?? ''` + `RegExp.exec` 的 ToString 口径）。 */
const partText = (part: unknown): string => {
  const text = isRecord(part) ? part.text : undefined
  if (typeof text === 'string') return text
  // 非字符串槽按 JSON 显式序列化（Object 默认 toString 只会拼成 `[object Object]`）。
  return text === undefined || text === null ? '' : JSON.stringify(text)
}

/**
 * 日志文本 → 事件清单（空行跳过；坏行 fail-loud）。
 * @param logText
 */
export function parseProjectLog(logText: string): LogEvent[] {
  return logText.split('\n')
    .filter(line => line.trim() !== '')
    .map((line, index): LogEvent => {
      let parsed: unknown
      try { parsed = JSON.parse(line) } catch (error) { fail(`line ${index + 1}: ${error instanceof Error ? error.message : String(error)}`) }
      if (!isRecord(parsed)) fail(`line ${index + 1}: 事件必须是 JSON 对象`)
      return parsed
    })
}

/**
 * 完整投影：剥包络 + header 身份 + time-context 结构化 + 身份令牌 + 位置根。
 * 幂等：已是投影态的日志再投影逐字节不变。
 * @param logText 原始持久化 JSONL（或已投影 JSONL）
 * @param roots positionRoots(...)
 */
export function projectLog(logText: string, roots: readonly PositionRoot[]): { log: string, header: LogEvent, events: LogEvent[] } {
  const [rawHeader, ...body] = parseProjectLog(logText)
  if (rawHeader === undefined) fail('日志为空')
  if (rawHeader.type !== 'session') fail('首行必须是 session header')
  const header: LogEvent = { ...rawHeader, createdAt: 0 }
  const events: LogEvent[] = body.map((event) => {
    // 剥包络用删键而不是解构 rest：解构会留下 seq/time 两个未使用绑定（pack-lint no-unused-vars）。
    const rest: LogEvent = { ...event }
    delete rest.seq
    delete rest.time
    if (!isTimeContext(rest)) return rest
    const data = dataOf(rest)
    const source = data.source
    const rawSections = isRecord(source) ? source.sections : undefined
    const sections = Array.isArray(rawSections)
      ? (rawSections as readonly unknown[]).map(section => (
        isRecord(section) && typeof section.text === 'string' ? { ...section, text: projectTimeContext(section.text) } : section
      ))
      : null
    return {
      ...rest,
      data: {
        ...data,
        ...(sections === null || !isRecord(source) ? {} : { source: { ...source, sections } }),
        content: contentOf(rest).map(part => (
          isRecord(part) && part.type === 'text' && typeof part.text === 'string' ? { ...part, text: projectTimeContext(part.text) } : part
        )),
      },
    }
  });
  // 身份令牌化 1:1 保长（逐条映射），首项缺省回落到投影前 header 只为类型收窄——运行时不可达。
  const [projectedHeader = header, ...projectedEvents] = tokenizeIdentities([header, ...events])
    .map(record => mapEventStrings(record, text => projectText(text, roots)))
  return {
    log: [projectedHeader, ...projectedEvents].map(event => JSON.stringify(event)).join('\n') + '\n',
    header: projectedHeader,
    events: projectedEvents,
  }
}

const hasUuidFragment = (value: unknown): boolean => typeof value === 'string' && UUID_FRAGMENT_RE.test(value) && CANONICAL_TOKEN_RE.exec(value) === null

/**
 * 身份位置清单：与 tokenizeIdentities 的 claim 范围**同一定义**（header.id、message.id、`id`/`*Id`/`*Ids` 键）。
 * 只在这些位置判「残留 uuid」——`replayState.blocks[].signature` 一类 captured-source 字段按 vendor 纪律
 * 原样保留（"Never redact arbitrary user or tool text merely because it resembles an identifier"）。
 */
function identityPositions(records: readonly LogEvent[]): string[] {
  const out: string[] = []
  const collect = (value: unknown): void => {
    if (typeof value === 'string' || value === null || typeof value !== 'object') return
    if (Array.isArray(value)) { for (const item of value) collect(item); return }
    if (!isRecord(value)) return
    if (typeof value.id === 'string' && typeof value.role === 'string' && Array.isArray(value.content) && isRecord(value.source)) out.push(value.id)
    for (const [key, item] of Object.entries(value)) {
      if (ID_KEY_RE.test(key) && typeof item === 'string') out.push(item)
      collect(item)
    }
  }
  for (const record of records) collect(record)
  return out
}

/**
 * 固定点判据：逐类点名「为什么还不是投影态」（header 身份 / 包络 / 身份位置的 uuid / 位置根 / time-context）。
 * 空数组 = 不动点。用于入库守卫与迁移前红证。
 * @param logText
 * @param roots `positionRoots(...)`
 */
export function fixedPointViolations(logText: string, roots: readonly PositionRoot[]): string[] {
  const records = parseProjectLog(logText)
  const header = records[0]
  if (header === undefined) return ['日志为空']
  const body = records.slice(1)
  const issues: string[] = []
  if (header.type !== 'session') issues.push('首行不是 session header')
  if (header.id !== '{{session:1}}') issues.push(`header.id 残留 uuid 身份（${String(header.id).slice(0, 24)}…）`)
  if (header.createdAt !== 0) issues.push(`header.createdAt 未归零（${String(header.createdAt)}）`)
  if (typeof header.cwd !== 'string' || !header.cwd.includes(POSITION_TOKENS.cwd)) issues.push(`header.cwd 残留位置根（${String(header.cwd).slice(0, 40)}…）`)
  const stringsOf = (value: unknown, out: string[] = []): string[] => {
    if (typeof value === 'string') out.push(value)
    else if (Array.isArray(value)) for (const item of value) stringsOf(item, out)
    else if (isRecord(value)) for (const item of Object.values(value)) stringsOf(item, out)
    return out
  };
  body.forEach((event, index) => {
    if ('seq' in event || 'time' in event) issues.push(`正文行 ${index + 2} 残留 seq/time 包络`)
    if (!isTimeContext(event)) return
    const textParts = [...contentOf(event).map(part => partText(part))]
    const source = dataOf(event).source
    if (isRecord(source) && Array.isArray(source.sections)) {
      for (const section of source.sections) {
        if (isRecord(section) && typeof section.text === 'string') textParts.push(section.text)
      }
    }
    if (textParts.some(text => projectTimeContext(text) !== text)) {
      issues.push(`正文行 ${index + 2} time-context 正文未结构化`)
    }
  })
  for (const id of identityPositions(records)) {
    if (hasUuidFragment(id)) { issues.push(`身份位置残留 uuid（${id.slice(0, 24)}…）`); break }
  }
  for (const text of stringsOf(records)) {
    const hit = roots.find(([source]) => text.includes(source))
    if (hit !== undefined) { issues.push(`残留位置根 ${hit[1]}（${text.slice(0, 40)}…）`); break }
  }
  // GUI 端口槽：runtime-context 的「Web GUI URL」句是**唯一**的位置端口槽；它是字面量而根表没覆盖到
  // （例：某次录制用了非默认端口）⟹ 不是不动点。只查这一句——工具结果里抓回的页面正文可以合法含
  // `127.0.0.1:3080` 一类字面端口，那不是位置身份（实测 scout 的 web_fetch 结果即如此）。
  for (const event of records) {
    if (!isRuntimeContext(event)) continue
    for (const part of contentOf(event)) {
      const m = /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:([^"]+)"\.$/m.exec(partText(part))
      if (m !== null && m[1] !== POSITION_TOKENS.guiPort) issues.push(`runtime-context GUI 端口未令牌化（${m[1]}）——录制端口与根表不符`)
    }
  }
  return issues
}

/**
 * 从录制日志里读出录制时的 GUI 端口（runtime-context「Web GUI URL」句）；已是令牌或无此句 ⟹ null。
 * 迁移器用它在**每个 fixture 自己的录制事实**上建根表，而不是假设所有录制都用同一端口。
 * @param logText
 */
export function recordedGuiPort(logText: string): number | null {
  for (const event of parseProjectLog(logText)) {
    if (!isRuntimeContext(event)) continue
    for (const part of contentOf(event)) {
      const m = /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:(\d+)"\.$/m.exec(partText(part))
      if (m !== null) return Number(m[1])
    }
  }
  return null
}
