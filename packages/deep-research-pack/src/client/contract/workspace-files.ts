// workspace-files.ts — workspaceFiles 读面闭包（bundle 渐进面数据通道）。
//
// 从 client/index.ts 拆出（2026-11-03 审计 P4）。失败降级语义是**合同**，不是实现细节：
//   · `workspace-file/not-found` = 目录/文件尚未产出（run 早期）→ 合法空态；
//   · 其他错误码/通道异常 → 打 console（冒烟可抓）+ 返回 null，不静默吞。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isAbsoluteWorkspacePath, resolveWorkspacePath } from '@deepseek-ai/dsh-util-workspace-path'
import { joinMethodLibraryPages, type MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'

type ReadPage = { readonly text: string; readonly lines: number; readonly eof: boolean }

/** WorkspaceFiles Remote 的 location 形状（本轮只发本地请求，不带 hostId）。 */
export interface WorkspaceFileLocation {
  readonly path: string
  readonly hostId?: string
}

/** 一次路径解析结果；失败时 detail 直接进入 UI/日志，不把相对路径发给 RPC。 */
export type WorkspaceFileLocationResult =
  | { readonly ok: true; readonly location: WorkspaceFileLocation }
  | { readonly ok: false; readonly detail: string }

/**
 * 把 run-context 的相对路径解析成 WorkspaceFiles 要求的绝对 location。
 * @param root - 当前请求解析出的工作目录（可以是绝对路径；缺省 = 未取到）。
 * @param path - run-context 传的相对路径，或调用方已经给出的绝对路径。
 * @returns 绝对 location，或缺根/仍相对的显式错误。
 */
export function resolveWorkspaceFileLocation(root: string | undefined, path: string): WorkspaceFileLocationResult {
  const normalizedRoot = typeof root === 'string' && root.trim() !== '' ? root : undefined
  const resolved = (path === '' || path === '.') && normalizedRoot !== undefined
    ? normalizedRoot
    : resolveWorkspacePath(normalizedRoot, path)
  if (!isAbsoluteWorkspacePath(resolved)) {
    const rootDetail = normalizedRoot === undefined ? 'working directory unknown' : `working directory=${JSON.stringify(normalizedRoot)}`
    return { ok: false, detail: `workspaceFiles path is not absolute (path=${JSON.stringify(path)}, ${rootDetail})` }
  }
  return { ok: true, location: { path: resolved } }
}

/** `remote.workspaceFiles` 的最小结构面（vendor 返回 RemoteResult）。 */
export interface WorkspaceFilesRemote {
  list(sessionId: SessionId, location: WorkspaceFileLocation, signal: AbortSignal): Promise<
    | { readonly ok: true; readonly value: { readonly entries: readonly { readonly type: string; readonly name: string }[] } }
    | { readonly ok: false; readonly error: unknown }
  >
  read(
    sessionId: SessionId,
    location: WorkspaceFileLocation,
    options: { readonly offset: number; readonly limit: number },
    signal: AbortSignal,
  ): Promise<
    | { readonly ok: true; readonly value: ReadPage }
    | { readonly ok: false; readonly error: unknown }
  >
}

const codeOf = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null) return undefined
  const code: unknown = Reflect.get(error, 'code')
  return typeof code === 'string' ? code : undefined
}
const isCancelled = (signal: AbortSignal, error?: unknown): boolean => signal.aborted || codeOf(error) === 'gateway/cancelled'

/** 建三个读闭包：listDir（渐进面）/ readLibrary（方法库全文，分页拼）/ readPreview（有界预览）。 */
export function createWorkspaceFiles(remote: WorkspaceFilesRemote, rootOf: (sessionId: SessionId) => string | undefined) {
  const listDir = async (sessionId: SessionId, path: string, signal: AbortSignal) => {
    if (signal.aborted) return null
    const location = resolveWorkspaceFileLocation(rootOf(sessionId), path)
    if (!location.ok) {
      console.error('[research-status] workspaceFiles.list 路径无法解析', JSON.stringify({ sessionId, path, detail: location.detail }))
      return null
    }
    try {
      const result = await remote.list(sessionId, location.location, signal)
      if (!result.ok) {
        if (isCancelled(signal, result.error)) return null
        // 例外：`workspace-file/not-found` = 目录尚未产出，是合法空态而非故障（2026-10-19 实测：
        // drt_* 无 evidence/ 目录，页签把正常空态当故障报红）。真故障仍 fail-loud。
        if (codeOf(result.error) === 'workspace-file/not-found') return []
        console.error('[research-status] workspaceFiles.list 失败', JSON.stringify({ path, error: result.error }))
        return null
      }
      return result.value.entries
    } catch (cause) {
      if (isCancelled(signal)) return null
      console.error('[research-status] workspaceFiles.list 抛错', String(cause))
      return null
    }
  }

  // limit 参数化（BUG-026）：默认 40 行 = 渐进面小读取的历史选择；库读传大限（多条目库 >40 行，
  // 写死会静默截断——vendor 契约 limit 上限 = 配置 maxLines，默认 5000）。
  const readLibrary = async (sessionId: SessionId, path: string, signal: AbortSignal): Promise<MethodLibraryReadResult> => {
    if (signal.aborted) return { kind: 'error', detail: 'read cancelled' }
    const location = resolveWorkspaceFileLocation(rootOf(sessionId), path)
    if (!location.ok) return { kind: 'error', detail: location.detail }
    const pages: { text: string; lines: number; eof: boolean }[] = []
    let offset = 1
    for (let pageIndex = 0; pageIndex < 20; pageIndex += 1) {
      try {
        const result = await remote.read(sessionId, location.location, { offset, limit: 1000 }, signal)
        if (!result.ok) {
          if (codeOf(result.error) === 'workspace-file/not-found') return { kind: 'absent' }
          return { kind: 'error', detail: errorDetailOf(result.error, 'workspace read failed') }
        }
        const page = result.value
        pages.push({ text: page.text, lines: page.lines, eof: page.eof })
        const text = joinMethodLibraryPages(pages)
        if (text !== null) return { kind: 'ok', text }
        if (page.lines === 0) return { kind: 'error', detail: 'workspace read returned an empty non-final page' }
        offset += page.lines
      } catch (cause) {
        if (isCancelled(signal)) return { kind: 'error', detail: 'read cancelled' }
        return { kind: 'error', detail: errorDetailOf(cause) }
      }
    }
    return { kind: 'error', detail: 'method-library.md exceeds 20000 lines' }
  }

  const readPreview = async (sessionId: SessionId, path: string, signal: AbortSignal, limit = 80) => {
    if (signal.aborted) return { kind: 'cancelled' as const }
    const location = resolveWorkspaceFileLocation(rootOf(sessionId), path)
    if (!location.ok) return { kind: 'error' as const, detail: location.detail }
    try {
      const result = await remote.read(sessionId, location.location, { offset: 1, limit }, signal)
      if (!result.ok) {
        if (isCancelled(signal, result.error)) return { kind: 'cancelled' as const }
        return codeOf(result.error) === 'workspace-file/not-found'
          ? { kind: 'absent' as const }
          : { kind: 'error' as const, detail: errorDetailOf(result.error, 'workspace read failed') }
      }
      const { text, eof } = result.value
      if (typeof text !== 'string' || typeof eof !== 'boolean') return { kind: 'error' as const, detail: 'workspace preview response was malformed' }
      return { kind: 'ok' as const, text, eof }
    } catch (cause) {
      return isCancelled(signal)
        ? { kind: 'cancelled' as const }
        : { kind: 'error' as const, detail: errorDetailOf(cause) }
    }
  }

  /**
   * 单文件读（渐进面 / 配置页签共用）：缺省 40 行；`missingOk` 区分合法空态与真故障。
   * 失败打 console（冒烟可抓）+ 返回 null，不抛——页面降级为空而不是砖。
   */
  const readText = async (
    sessionId: SessionId,
    path: string,
    signal: AbortSignal,
    limit = 40,
    missingOk = false,
  ): Promise<string | null> => {
    if (signal.aborted) return null
    const location = resolveWorkspaceFileLocation(rootOf(sessionId), path)
    if (!location.ok) {
      console.error('[research-status] workspaceFiles.read 路径无法解析', JSON.stringify({ sessionId, path, detail: location.detail }))
      return null
    }
    try {
      const result = await remote.read(sessionId, location.location, { offset: 1, limit }, signal)
      if (!result.ok) {
        if (isCancelled(signal, result.error)) return null
        if (missingOk && codeOf(result.error) === 'workspace-file/not-found') return null
        console.error('[research-status] workspaceFiles.read 失败', JSON.stringify({ path, error: result.error }))
        return null
      }
      const text: unknown = result.value.text
      return typeof text === 'string' ? text : null
    } catch (cause) {
      if (isCancelled(signal)) return null
      console.error('[research-status] workspaceFiles.read 抛错', String(cause))
      return null
    }
  }

  return { listDir, readLibrary, readPreview, readText }
}
