// events.ts — 会话事件 wire-shape 构造工厂（文件级支援件，非语料组）。
// 家 = tests/fixtures/（tests/AGENTS「支援件住 lib/、fixtures/（glob 之外，import 不注册测试）」；
// 负例留证 2026-10-21：把 toolCall 产出的 type 改错值（'tool/call' → 'tool/callx'）→
import { writeFileSync } from 'node:fs'
import { zstdCompressSync } from 'node:zlib'
import { sessionFormatCatalog } from '../../vendor/dsh/packages/session/session-format-catalog/src/index.ts'
import type { SessionFormatEvent, SessionFormatJsonValue } from '../../vendor/dsh/packages/session/session-format/src/index.ts'
export { sessionFormatCatalog }
export type CanonicalEventEnvelope = {
  readonly type: string
  readonly seq: number
  readonly time: number
  readonly data: { readonly [key: string]: SessionFormatJsonValue }
}
export function assertCanonicalEvent<T extends SessionFormatEvent>(event: T): T {
  sessionFormatCatalog.encodeCurrentEvent(event)
  return event
}
export function canonicalTurnStart(opts: { readonly seq?: number; readonly time: number; readonly turn?: number }): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'turn/start',
    seq: opts.seq ?? 1,
    time: opts.time,
    data: { turn: opts.turn ?? 1 },
  })
}
export function canonicalTurnEnd(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly reason:
    | { readonly kind: 'completed' | 'blocked' | 'max-tokens' | 'interrupted' }
    | { readonly kind: 'error'; readonly error: { readonly message: string; readonly code: string; readonly status?: number } }
}): CanonicalEventEnvelope {
  const reason: { readonly [key: string]: SessionFormatJsonValue } = opts.reason.kind === 'error'
    ? {
      kind: 'error',
      error: {
        message: opts.reason.error.message,
        code: opts.reason.error.code,
        ...(opts.reason.error.status !== undefined ? { status: opts.reason.error.status } : {}),
      },
    }
    : { kind: opts.reason.kind }
  return assertCanonicalEvent({
    type: 'turn/end',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      turn: opts.turn ?? 1,
      reason,
    },
  })
}
export function canonicalStepStart(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'step/start',
    seq: opts.seq ?? 1,
    time: opts.time,
    data: { turn: opts.turn ?? 1, step: opts.step ?? 1 },
  })
}
export function canonicalStepEnd(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'step/end',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: { turn: opts.turn ?? 1, step: opts.step ?? 1 },
  })
}
export function canonicalToolCall(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly callId: string
  readonly name: string
  readonly argumentsJson?: string
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'tool/call',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      turn: opts.turn ?? 1,
      step: opts.step ?? 1,
      callId: opts.callId,
      name: opts.name,
      arguments: opts.argumentsJson ?? '{}',
    },
  })
}
export function canonicalToolResult(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly messageId?: string
  readonly callId: string
  readonly text?: string
  readonly contentBlocks?: readonly { readonly [key: string]: SessionFormatJsonValue }[]
  readonly isError?: boolean
  readonly error?: { readonly name: string; readonly code: string }
}): CanonicalEventEnvelope {
  const innerContent: SessionFormatJsonValue[] = opts.contentBlocks !== undefined
    ? [...opts.contentBlocks]
    : (opts.text !== undefined ? [{ type: 'text', text: opts.text }] : [])
  const message: { [key: string]: SessionFormatJsonValue } = {
    id: opts.messageId ?? `m-${opts.callId}`,
    role: 'tool',
    toolCallId: opts.callId,
    content: innerContent,
    source: { kind: 'tool', callId: opts.callId },
    ...(opts.isError !== undefined ? { isError: opts.isError } : {}),
  }
  const data: { [key: string]: SessionFormatJsonValue } = {
    turn: opts.turn ?? 1,
    step: opts.step ?? 1,
    message,
    ...(opts.error !== undefined ? { error: { name: opts.error.name, code: opts.error.code } } : {}),
  }
  return assertCanonicalEvent({
    type: 'tool/result',
    seq: opts.seq ?? 3,
    time: opts.time,
    data,
  })
}
export function canonicalLlmRetry(opts: {
  readonly seq?: number
  readonly time: number
  readonly turn?: number
  readonly step?: number
  readonly retryId?: string
  readonly provider?: string
  readonly retry?: number
  readonly maxRetries?: number
  readonly delayMs?: number
  readonly message: string
  readonly code: string
}): CanonicalEventEnvelope {
  return assertCanonicalEvent({
    type: 'llm/retry',
    seq: opts.seq ?? 2,
    time: opts.time,
    data: {
      retryId: opts.retryId ?? 'r1',
      turn: opts.turn ?? 1,
      step: opts.step ?? 1,
      provider: opts.provider ?? 'deepseek-official',
      mode: 'normal',
      policyKey: 'default',
      retry: opts.retry ?? 1,
      maxRetries: opts.maxRetries ?? 3,
      delayMs: opts.delayMs ?? 1000,
      failure: { message: opts.message, code: opts.code },
    },
  })
}
export interface ToolCallOptions {
  name?: string
  callId?: string
  arguments?: unknown
  time?: number | string
}
export interface ToolResultOptions {
  callId?: string
  text?: string
  isError?: boolean
  error?: unknown
  time?: number | string
}
export function toolCall({ name, callId, arguments: args, time }: ToolCallOptions = {}) {
  const data: { callId?: string; name?: string; arguments?: string } = {}
  if (callId !== undefined) data.callId = callId
  if (name !== undefined) data.name = name
  if (args !== undefined) data.arguments = typeof args === 'string' ? args : JSON.stringify(args)
  return { type: 'tool/call' as const, ...(time !== undefined ? { time } : {}), data }
}
export function toolResult({ callId, text, isError, error, time }: ToolResultOptions = {}) {
  const message: {
    role: 'tool'
    toolCallId?: string
    isError?: boolean
    content: Array<{ type: 'text'; text: string | undefined }>
  } = { role: 'tool', ...(callId !== undefined ? { toolCallId: callId } : {}), content: [{ type: 'text', text }] }
  if (isError) message.isError = true
  const data: { message: typeof message; error?: unknown } = { message }
  if (error !== undefined) data.error = error
  return { type: 'tool/result' as const, ...(time !== undefined ? { time } : {}), data }
}
export function zstdFrame(payload: string | Buffer): Buffer {
  return zstdCompressSync(typeof payload === 'string' ? Buffer.from(payload) : payload)
}
export function writeZstdLog(filePath: string, frames: Array<string | Buffer | ReadonlyArray<unknown>>): string {
  writeFileSync(filePath, Buffer.concat(frames.map((fr) => {
    if (Buffer.isBuffer(fr)) return fr
    if (typeof fr === 'string') return zstdFrame(fr)
    return zstdFrame(`${fr.map(line => (typeof line === 'string' ? line : JSON.stringify(line))).join('\n')}\n`)
  })))
  return filePath
}
