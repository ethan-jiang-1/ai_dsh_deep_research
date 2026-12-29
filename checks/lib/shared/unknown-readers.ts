// unknown-readers.ts —— 外部数据边界（JSON / CLI / env / 子进程输出 / RPC 载荷）的唯一收窄正本。
//
// 为什么单独成件（ts-03 严格面收口的副产物）：脚本面全量转严格 TS 后，每一处 `unknown` 边界都要
// 就地收窄；分片作业各自写了一模一样的 `isRecord` / `textOf` / `fieldOf`（实测 40+ 份副本，
// `jscpd` 把脚本面扫出 51 处克隆，其中大半就是这一族）。这些副本一旦语义漂移（有的把数组当记录、
// 有的把对象 stringify 成 `[object Object]`），后果是**静默错数据**而不是报错。本模块把它们收敛成
// 一份带判据的正本，任何脚本面边界收窄一律从这里 import，不再就地抄。
//
// 2026-12-08 补记：各入口曾因「就差一个分支」各留一份 `textOf` 近似实现（严格抛错 / null 字面量 /
// 纯字符串），jscpd 把它们两两判成克隆。处置 = 把差异收进同一族的具名变体（见下），调用方只留 import；
// 「某处语义不同」不再等于「就地再写一份」——先看这里有没有对应变体，没有就加变体并钉测试。
//
// 语义约定（改这里等于改全仓边界语义，必须先想清楚）：
// - `isRecord`：只认「非 null、非数组的对象」；数组与标量一律 false。
// - `recordOf`：`isRecord` 的 null 版（非记录 → null），调用方决定 fail-loud 还是降级。
// - `objectOf`：宽松版——非 null 对象**或数组**原样（数组也按键可读）；只服务历史语义明确
//   「数组也算记录」的调用方，新代码用 `recordOf`。
// - `fieldOf`：读一个字段，返回 `unknown`；不做任何形状假设。
// - `textOf`：字符串原样；数字/布尔/bigint 显式 `String`；null/undefined 空串；
//   **对象走 `JSON.stringify`**（绝不产出 `[object Object]`，也无法序列化时退空串）。
// - `textOfStrict`：与 `textOf` 同口径，但不可序列化（循环引用 / 含 BigInt 的对象）时**抛出**——
//   证据/校验面宁可炸也不静默吞数据（`textOf` 就是它套「降级空串」的外壳）。
// - `textOfOrNull`：字符串原样，其余取 `JSON.stringify` 文本（null → `'null'`，保留 JSON 的 null
//   字面量；undefined 等无文本 → 空串；不可序列化照抛）。用途：null 是合法值的 RPC/JSON 载荷。
// - `textOfString`：只认字符串，非字符串 → `undefined`（区分「非字符串」与空串）；
//   `textOfStringOrEmpty` 是它的空串版（非字符串 → `''`，标量/对象一律不当正文）。
// - `arrayOf`：数组原样（元素保持 unknown）；非数组 → 空数组（只读视图，防空语料读法）。
// - `stringsOf`：字符串数组原样过滤非字符串项；非数组 → 空数组。
// - `numberOf`：有限数字原样；数字字符串按 `Number` 解析且必须有限；其余 null。

/** 非 null、非数组的对象 → `Record<string, unknown>`。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `isRecord` 的 null 版：非记录一律 null（调用方自行决定 fail-loud 或降级）。 */
export function recordOf(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

/** 宽松记录判据：非 null 对象（**数组也算**——数组按键可读，形状由调用方自担）。 */
export function isLooseRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** 宽松记录读取：非 null 对象或数组原样；null/原始值 → null。
 *  与 `recordOf` 的唯一差别 = 数组；新代码一律用 `recordOf`（数组不该当记录读），
 *  只有历史语义明确要求「数组也算记录」的调用方才用本函数。 */
export function objectOf(value: unknown): Record<string, unknown> | null {
  return isLooseRecord(value) ? value : null
}

/** 读一个字段（不做形状假设；缺字段与非法形状都返回 `undefined`）。 */
export function fieldOf(holder: unknown, key: string): unknown {
  return isRecord(holder) ? holder[key] : undefined
}

/** unknown → 文本：字符串原样；标量显式 String；空值空串；对象显式 JSON 序列化；
 *  不可序列化（循环引用 / 含 BigInt 的对象 / function / symbol）降级空串——诊断文本宁可缺失也不炸。
 *  语义 = `textOfStrict` 的降级外壳（两处必须是同一口径，改一处等于改另一处）。 */
export function textOf(value: unknown): string {
  try {
    const text: unknown = textOfStrict(value)
    return typeof text === 'string' ? text : ''
  } catch {
    return ''
  }
}

/** `textOf` 的严格版：字符串原样；数字/布尔/bigint 显式 `String`；null/undefined 空串；
 *  其余显式 JSON 序列化（`JSON.stringify` 失败时**抛出**，不静默吞成空串）。
 *  用途：证据/校验面要「形状不对就炸」，不能把不可序列化的载荷读成空正文。 */
export function textOfStrict(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value === null || value === undefined) return ''
  return JSON.stringify(value)
}

/** `textOf` 的 JSON 字面量口径：字符串原样，其余一律取 `JSON.stringify` 的文本
 *  （null → `'null'`——「有值且为 null」不是缺值；undefined / function / symbol 无文本 → 空串）。
 *  与 `textOf` 的差别：null 落 `'null'`，且标量也走 JSON（NaN/Infinity → `'null'`、BigInt 抛出）；
 *  与 `textOfStrict` 的差别：标量不先 String 化。用途：RPC/JSON 载荷里 null 是合法值、
 *  不能被读成空正文的场合。 */
export function textOfOrNull(value: unknown): string {
  if (typeof value === 'string') return value
  const serialized: unknown = JSON.stringify(value)
  return typeof serialized === 'string' ? serialized : ''
}

/** 只认字符串：非字符串 → `undefined`（区分「非字符串」与空串；不做任何隐式转换）。 */
export function textOfString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/** 只认字符串：非字符串 → 空串（标量/对象一律不当正文，绝不落 `[object Object]`）。 */
export function textOfStringOrEmpty(value: unknown): string {
  return textOfString(value) ?? ''
}

/** unknown → 只读数组视图：数组原样（元素保持 `unknown`）；非数组 → 空数组。 */
export function arrayOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

/** unknown → 字符串数组：数组内只保留字符串项；非数组空数组。 */
export function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** unknown → 有限数字：数字直取；数字字符串解析（须有限）；其余 null。 */
export function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** 任意 throw 值（catch 边界）→ 诊断文本：`Error` 取 `message`，其余标量/对象走 `textOf`。 */
export function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : textOf(error)
}

/** RPC 失败响应体 → 错误文案：`{result:{error:{message}}}` 取 message（`stringify` 变体注入）；
 *  缺席则退回 200 字符 JSON 截断（与历史实现逐字保形）。 */
export function rpcFailureTextOf(body: unknown, stringify: (value: unknown) => string = textOf): string {
  const result = fieldOf(objectOf(body) ?? {}, 'result')
  const error = fieldOf(objectOf(result) ?? {}, 'error')
  const message = fieldOf(objectOf(error) ?? {}, 'message')
  if (message !== null && message !== undefined) return stringify(message)
  const serialized: unknown = JSON.stringify(body)
  return typeof serialized === 'string' ? serialized.slice(0, 200) : ''
}

/** `session/create` 返回的会话 id（历史两种形态：`id` / `sessionId`；非对象/非字符串 = null）。 */
export function sessionIdOfCreated(created: unknown): string | null {
  const record = objectOf(created)
  if (record === null) return null
  const id = record['id']
  if (typeof id === 'string') return id
  const sessionId = record['sessionId']
  return typeof sessionId === 'string' ? sessionId : null
}
