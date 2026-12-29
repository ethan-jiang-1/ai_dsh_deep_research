// unknown-readers.ts —— 外部数据边界（JSON / CLI / env / 子进程输出 / RPC 载荷）的唯一收窄正本。
//
// `jscpd` 把脚本面扫出 51 处克隆，其中大半就是这一族）。这些副本一旦语义漂移（有的把数组当记录、
// 纯字符串），jscpd 把它们两两判成克隆。处置 = 把差异收进同一族的具名变体（见下），调用方只留 import；
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
export function recordOf(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}
function isLooseRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
export function objectOf(value: unknown): Record<string, unknown> | null {
  return isLooseRecord(value) ? value : null
}
export function fieldOf(holder: unknown, key: string): unknown {
  return isRecord(holder) ? holder[key] : undefined
}
export function textOf(value: unknown): string {
  try {
    const text: unknown = textOfStrict(value)
    return typeof text === 'string' ? text : ''
  } catch {
    return ''
  }
}
export function textOfStrict(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value === null || value === undefined) return ''
  return JSON.stringify(value)
}
export function textOfOrNull(value: unknown): string {
  if (typeof value === 'string') return value
  const serialized: unknown = JSON.stringify(value)
  return typeof serialized === 'string' ? serialized : ''
}
export function textOfString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}
export function textOfStringOrEmpty(value: unknown): string {
  return textOfString(value) ?? ''
}
export function arrayOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}
export function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}
export function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}
export function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : textOf(error)
}
export function rpcFailureTextOf(body: unknown, stringify: (value: unknown) => string = textOf): string {
  const result = fieldOf(objectOf(body) ?? {}, 'result')
  const error = fieldOf(objectOf(result) ?? {}, 'error')
  const message = fieldOf(objectOf(error) ?? {}, 'message')
  if (message !== null && message !== undefined) return stringify(message)
  const serialized: unknown = JSON.stringify(body)
  return typeof serialized === 'string' ? serialized.slice(0, 200) : ''
}
export function sessionIdOfCreated(created: unknown): unknown {
  const record = objectOf(created)
  if (record === null) return undefined
  return record['id'] ?? record['sessionId']
}
