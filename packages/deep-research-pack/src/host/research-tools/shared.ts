/**
 * Host 共享辅助：research-tools 五支 Lead 窄工具与 Scout 窄工具共用鉴权、安全读与单行清洗。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { defineTool, ToolRunContext } from '@deepseek-ai/dsh-tools'

/** 注入 `defineTool`（仅由研究工具插件入口值导入可选 peer `@deepseek-ai/dsh-tools`）。 */
export type DefineToolFn = typeof defineTool
import type { ClaimCoverageIo } from '../claim-coverage.ts'
import { safeWorkspaceFilePath } from '../../method-library-io.ts'
import { errnoCodeOf, requireAuthorizedToolCaller } from '../tool-tx.ts'
import { LENS_IDS } from '../../lib/run/topics-schema.ts'

/** 宿主 `sessionQuery.observeSession` 返回的最小只读观察句柄。 */
export interface SessionObservationLike {
  readonly header: Readonly<Record<string, unknown>>
  readonly data: { readEvents(): Promise<readonly unknown[]> }
  [Symbol.dispose](): void
}

/** 宿主 `sessionQuery` 最小服务面。 */
export interface SessionQueryLike {
  observeSession(
    sessionId: string,
    options?: { readonly projectionMode?: 'none' | 'full'; readonly signal?: AbortSignal },
  ): Promise<SessionObservationLike>
}

export const LEAD_PRESETS: ReadonlySet<string> = new Set(['lead'])

export function requireTopLevelLeadSession(
  ctx: Context,
  exec: ToolRunContext,
  toolName: string,
): { readonly cwd: string; readonly sessionId: string } {
  const { cwd, sessionId } = requireAuthorizedToolCaller(ctx, exec, {
    allowedPresets: LEAD_PRESETS,
    codePrefix: 'RT',
    toolName,
    requireTopLevel: true,
    unauthorizedMessage: `[RT_UNAUTHORIZED_PRESET] ${toolName} 只允许顶层 Lead 会话调用`,
    missingCwdMessage: `[RT_MISSING_CWD] ${toolName} 需要带有效 cwd 的顶层 Lead 会话`,
  })
  return { cwd, sessionId }
}

export function readSafeExistingText(cwd: string, relPath: string): string | null {
  const abs = safeWorkspaceFilePath(cwd, relPath, { createDir: false })
  if (!existsSync(abs)) return null
  return readFileSync(abs, 'utf8')
}

export function readSafeExistingUtf8(cwd: string, relPath: string, label: string): string | null {
  const abs = safeWorkspaceFilePath(cwd, relPath, { createDir: false })
  if (!existsSync(abs)) return null
  const bytes = readFileSync(abs)
  const text = bytes.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(bytes)) {
    throw new Error(`[RT_INVALID_ENCODING] ${label} 不是合法 UTF-8；拒绝把字节与字符串重编码混用后冻结`)
  }
  return text
}

export async function readObservedSession(
  sessionQuery: SessionQueryLike,
  sessionId: string,
): Promise<{ readonly header: Readonly<Record<string, unknown>>; readonly events: readonly unknown[] }> {
  const observation = await sessionQuery.observeSession(sessionId, { projectionMode: 'none' })
  try {
    return {
      header: observation.header,
      events: await observation.data.readEvents(),
    }
  } finally {
    observation[Symbol.dispose]()
  }
}

export function singleLineText(raw: string): string {
  return raw.replace(/\s+/gu, ' ').trim()
}

export function localTodayIso(): string {
  const now = new Date()
  const y = String(now.getFullYear())
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function formatToolErrorReason(error: unknown, maxLen = 180): string {
  return (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, maxLen)
}

export function lensIdListOf(raw: readonly string[] | undefined, field: string, where: string): string[] {
  const out: string[] = []
  for (const item of raw ?? []) {
    const id = item.trim()
    if (id === '') continue
    if (!LENS_IDS.includes(id)) {
      throw new Error(`[RT_INVALID_LENS] ${where}.${field} 的 lens「${id}」不是真实 lens id（${LENS_IDS.join('/')}）`)
    }
    if (!out.includes(id)) out.push(id)
  }
  return out
}

function relWithinCwd(cwd: string, absPath: string): string {
  const rel = relative(cwd, absPath).replaceAll('\\', '/')
  if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
    throw new Error(`${absPath} 解析到工作区外，拒绝读写`)
  }
  return rel
}

function assertParentSegmentsNoSymlink(cwd: string, rel: string): void {
  let cursor = cwd
  for (const seg of rel.split('/').slice(0, -1)) {
    if (seg === '' || seg === '.') continue
    cursor = join(cursor, seg)
    try {
      if (lstatSync(cursor).isSymbolicLink()) {
        throw new Error(`${rel} 父目录含 symlink，拒绝读写`)
      }
    } catch (err) {
      if (errnoCodeOf(err) === 'ENOENT') break
      throw err
    }
  }
}

/** 工作区安全 `ClaimCoverageIo`：防越界、防父目录/叶子 symlink，供冻结与 HTML 导出共用。 */
export function safeClaimCoverageIo(cwd: string): ClaimCoverageIo {
  return {
    existsSync(absPath: string): boolean {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      let st
      try {
        st = lstatSync(absPath)
      } catch (err) {
        if (errnoCodeOf(err) === 'ENOENT') {
          safeWorkspaceFilePath(cwd, rel, { createDir: false })
          return false
        }
        throw err
      }
      if (st.isSymbolicLink()) {
        throw new Error(`${rel} 是 symlink，拒绝读写（工作区文件必须是普通文件）`)
      }
      if (st.isDirectory()) {
        const base = realpathSync(cwd)
        const real = realpathSync(absPath)
        if (real !== base && !real.startsWith(`${base}${sep}`)) {
          throw new Error(`${rel} 解析到工作区外，拒绝读写`)
        }
        return true
      }
      if (st.isFile()) {
        safeWorkspaceFilePath(cwd, rel, { createDir: false })
        return true
      }
      throw new Error(`${rel} 不是普通文件，拒绝读写`)
    },
    readTextSync(absPath: string): string | null {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      const safe = safeWorkspaceFilePath(cwd, rel, { createDir: false })
      if (!existsSync(safe)) return null
      return readFileSync(safe, 'utf8')
    },
  }
}
