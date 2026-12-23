import { parseStrictJson } from '../shared/json-strict.ts'
import { stripFormatChars } from './library-fold.ts'

export type MethodLibraryAction = 'save' | 'save-and-set-default' | 'set-default' | 'clear-default' | 'remove'

export interface MethodLibraryOperationCommand {
  readonly operationId: string
  readonly action: MethodLibraryAction
  readonly name?: string | undefined
  readonly payloadHash?: string | undefined
}

const COMMAND_PREFIX = '【方法库操作】'
const COMMAND_ACTIONS: readonly MethodLibraryAction[] = ['save', 'save-and-set-default', 'set-default', 'clear-default', 'remove']

/** Format the UI-owned command marker carried by one Method Editor prompt. */
export function methodLibraryCommandText(command: MethodLibraryOperationCommand): string {
  return `${COMMAND_PREFIX}${JSON.stringify(command)}`
}

/** Parse one complete command marker from an accepted Method Editor prompt. */
export function parseMethodLibraryCommand(text: string): MethodLibraryOperationCommand | null {
  const line = text.split('\n').find(part => part.startsWith(COMMAND_PREFIX))
  if (line === undefined) return null
  // BUG-1087：拒收重复键命令 JSON，避免授权 claim 被后值替换。
  const strict = parseStrictJson(line.slice(COMMAND_PREFIX.length))
  if (!strict.ok) return null
  const value: unknown = strict.value
  if (!isRecord(value)
    || Object.keys(value).some(key => !['operationId', 'action', 'name', 'payloadHash'].includes(key))
    || typeof value['operationId'] !== 'string'
    || value['operationId'].length < 16
    || typeof value['action'] !== 'string'
    || !COMMAND_ACTIONS.includes(value['action'] as MethodLibraryAction)) return null
  const action = value['action'] as MethodLibraryAction
  const savesContent = action === 'save' || action === 'save-and-set-default'
  if (action === 'clear-default') {
    if (value['name'] !== undefined || value['payloadHash'] !== undefined) return null
  } else if (typeof value['name'] !== 'string' || value['name'].trim() === '') return null
  const payloadHash = value['payloadHash']
  if (savesContent) {
    if (typeof payloadHash !== 'string' || !/^[0-9a-f]{64}$/.test(payloadHash)) return null
  } else if (payloadHash !== undefined) return null
  return {
    operationId: value['operationId'],
    action,
    ...(typeof value['name'] === 'string' ? { name: stripFormatChars(value['name'].trim()) } : {}),
    ...(typeof payloadHash === 'string' ? { payloadHash } : {}),
  }
}

/** 判断未知值是否为非数组对象记录。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 将 JSON 对象文本严格解析为记录；语法错误、重复键或非对象返回 null。 */
export function parseJsonRecord(text: string): Record<string, unknown> | null {
  const strict = parseStrictJson(text)
  if (!strict.ok) return null
  return isRecord(strict.value) ? strict.value : null
}
