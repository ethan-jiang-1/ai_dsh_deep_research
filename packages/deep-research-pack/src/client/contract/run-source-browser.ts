/**
 * run-source-browser.ts —— `RunSource` 的浏览器适配器（run-context 的 client 半）。
 *
 * 只做三件事：把 `remote.workspaceFiles` 的 wire 结果翻译成 run-context 的 Entry/Page/version；
 * 位置规则、同名优先级、读策略、翻页全在 `run-context 折算件`，本件不重复。
 *
 * 失败映射：`workspace-file/not-found` → missing；其它错误（通道、权限、非文本、超限）→ unreadable。
 * 空目录/空文件是 `ok` 的空值——目录缺失与目录为空必须分开，否则 openRun 会把「根还没建」误判成
 * 「根存在且为空」。
 *
 * 路径语义：`list` 收工作区相对路径（vendor 限制在工作区内）；`read`/`stat` 同时接受相对与绝对，
 * 但 run-context 只传相对基址拼出的路径。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Entry, Outcome, Page, RunSource } from '../../lib/run/bundle.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { resolveWorkspaceFileLocation, type WorkspaceFileLocation } from './workspace-files.ts'

/** `remote.workspaceFiles` 的结构性子集（list/read/stat + 可选 readBytes；测试可传裸对象）。 */
export interface WorkspaceFilesLike {
  list(sessionId: SessionId, location: WorkspaceFileLocation, signal: AbortSignal): Promise<RemoteResult>
  read(
    sessionId: SessionId,
    location: WorkspaceFileLocation,
    options: { readonly offset?: number; readonly limit?: number },
    signal: AbortSignal,
  ): Promise<RemoteResult>
  readBytes?(
    sessionId: SessionId,
    location: WorkspaceFileLocation,
    options: { readonly range?: { readonly offset?: number; readonly length?: number }; readonly baseFile?: string },
    signal: AbortSignal,
  ): Promise<RemoteResult>
  stat(sessionId: SessionId, location: WorkspaceFileLocation, signal: AbortSignal): Promise<RemoteResult>
}

interface RemoteResult {
  readonly ok: boolean
  readonly value?: unknown
  readonly error?: { readonly code?: unknown }
}

/** 未传 signal 的调用用一个永不 abort 的 signal（RunSource 的 signal 是可选的）。 */
const NEVER_ABORTED = new AbortController().signal

const missing = (): Outcome<never> => ({ ok: false, reason: 'missing' })
const unreadable = (detail: string): Outcome<never> => ({ ok: false, reason: 'unreadable', detail })

function codeOf(result: RemoteResult): string {
  return typeof result.error?.code === 'string' ? result.error.code : ''
}

function bytesOf(raw: unknown): Uint8Array | null {
  if (raw instanceof Uint8Array) return raw
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw)
  if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
  if (Array.isArray(raw) && raw.every(byte => typeof byte === 'number' && byte >= 0 && byte <= 255)) {
    return Uint8Array.from(raw as number[])
  }
  return null
}

function failureOf(result: RemoteResult, what: string): Outcome<never> {
  return codeOf(result) === 'workspace-file/not-found' ? missing() : unreadable(`${what}: ${codeOf(result) || 'unknown'}`)
}

function entryOf(raw: unknown): Entry | null {
  const record = asRecord(raw)
  if (record === null) return null
  if (typeof record.name !== 'string') return null
  const type = record.type === 'directory' ? 'directory' : record.type === 'file' ? 'file' : 'other'
  return {
    name: record.name,
    type,
    ...(typeof record.mtimeMs === 'number' ? { mtimeMs: record.mtimeMs } : {}),
  }
}

/**
 * 浏览器 RunSource 工厂。
 * @param files - `scoped.remote.workspaceFiles`（或测试假件）。
 * @param sessionId - 当前会话（workspaceFiles 的授权单位）。
 * @param root - 工作目录快照，或每次请求求值的根解析器（会话 cd 后立即生效）。
 * @returns `RunSource`（list/read/version）。
 */
export function browserRunSource(
  files: WorkspaceFilesLike,
  sessionId: SessionId,
  root?: string | (() => string | undefined),
): RunSource {
  const rootNow = (): string | undefined => (typeof root === 'function' ? root() : root)
  const displayRoot = rootNow()
  const locationOf = (path: string): {
    readonly ok: true
    readonly location: WorkspaceFileLocation
  } | {
    readonly ok: false
    readonly detail: string
  } => resolveWorkspaceFileLocation(rootNow(), path)
  return {
    ...(typeof displayRoot === 'string' && displayRoot.trim() !== '' ? { root: displayRoot } : {}),
    async list(dir, opts) {
      // workspaceFiles.list 拒绝空路径（gateway/bad-request）；`''` = 工作区根，映射成 `.`。
      const target = dir === '' ? '.' : dir
      const location = locationOf(target)
      if (!location.ok) return unreadable(`list ${target}: ${location.detail}`)
      let result: RemoteResult
      try {
        result = await files.list(sessionId, location.location, opts?.signal ?? NEVER_ABORTED)
      } catch (cause) {
        return unreadable(`list ${target}: ${String(cause)}`)
      }
      if (!result.ok) return failureOf(result, `list ${target}`)
      const value = asRecord(result.value)
      if (value === null) return unreadable(`list ${target}: malformed value`)
      const rawEntries = value.entries
      if (!Array.isArray(rawEntries)) return unreadable(`list ${target}: missing entries`)
      const entries: Entry[] = []
      for (const raw of rawEntries) {
        const entry = entryOf(raw)
        if (entry !== null) entries.push(entry)
      }
      return { ok: true, value: entries }
    },
    async read(path, opts) {
      const location = locationOf(path)
      if (!location.ok) return unreadable(`read ${path}: ${location.detail}`)
      let result: RemoteResult
      try {
        result = await files.read(sessionId, location.location, { offset: opts.offset, limit: opts.limit }, opts.signal ?? NEVER_ABORTED)
      } catch (cause) {
        return unreadable(`read ${path}: ${String(cause)}`)
      }
      if (!result.ok) return failureOf(result, `read ${path}`)
      const record = asRecord(result.value)
      if (record === null) return unreadable(`read ${path}: malformed value`)
      if (typeof record.text !== 'string' || typeof record.lines !== 'number' || typeof record.eof !== 'boolean') {
        return unreadable(`read ${path}: malformed page`)
      }
      const page: Page = {
        text: record.text,
        lines: record.lines,
        eof: record.eof,
        ...(typeof record.version === 'string' ? { version: record.version } : {}),
      }
      return { ok: true, value: page }
    },
    async readBytes(path, opts) {
      if (typeof files.readBytes !== 'function') return unreadable(`readBytes ${path}: unavailable`)
      const location = locationOf(path)
      if (!location.ok) return unreadable(`readBytes ${path}: ${location.detail}`)
      let result: RemoteResult
      try {
        result = await files.readBytes(sessionId, location.location, {}, opts?.signal ?? NEVER_ABORTED)
      } catch (cause) {
        return unreadable(`readBytes ${path}: ${String(cause)}`)
      }
      if (!result.ok) return failureOf(result, `readBytes ${path}`)
      const value = result.value
      if (typeof value !== 'object' || value === null) return unreadable(`readBytes ${path}: malformed value`)
      const data = bytesOf(Reflect.get(value, 'data'))
      return data === null ? unreadable(`readBytes ${path}: malformed bytes`) : { ok: true, value: data }
    },
    async version(path, opts) {
      const location = locationOf(path)
      if (!location.ok) return unreadable(`stat ${path}: ${location.detail}`)
      let result: RemoteResult
      try {
        result = await files.stat(sessionId, location.location, opts?.signal ?? NEVER_ABORTED)
      } catch (cause) {
        return unreadable(`stat ${path}: ${String(cause)}`)
      }
      if (!result.ok) return failureOf(result, `stat ${path}`)
      const value = asRecord(result.value)
      if (value === null) return unreadable(`stat ${path}: malformed value`)
      const version = value.version
      return typeof version === 'string' ? { ok: true, value: version } : unreadable(`stat ${path}: missing version`)
    },
  }
}
