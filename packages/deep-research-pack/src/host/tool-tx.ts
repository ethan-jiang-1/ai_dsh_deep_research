/**
 * tool-tx.ts — Host 窄工具共享边界深模块（HostToolBoundary）。
 *
 * 将 RS6 的四项机械防线（统一日志、errno 提取、YAML 标量防注入、调用方鉴权与
 * 默认裁除 seeded/forked 继承前缀的事件读取）收敛到单一深 Seam，并重导出成组原子冻结事务
 * `commitFrozenFiles`，避免 `research-tools` / `evidence-tool` / `review-readiness-tool`
 * 各自重复手抄并发生漂移。
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { resolveAssemblyCaller } from './assembly-preset.ts'
import { getOptionalHostService } from './dsh-seam.ts'
import { extractFetchedUrlsFromEvents, OwnSessionJournal } from '../lib/events/journal-wire.ts'
import { SINGLE_LINE_CONTROL_RE, YAML_UNSAFE_SCALAR_HEAD_RE } from '../lib/run/evidence-matrix.ts'
import { safeWorkspaceFilePath } from '../method-library-io.ts'

export { commitFrozenFiles, type FreezeTransactionFile, type FreezeTransactionOps } from './freeze-transaction.ts'

/** 鉴权通过的调用方会话基础信息。 */
export interface AuthorizedToolCaller {
  readonly cwd: string
  readonly preset: string
  readonly sessionId: string
  readonly header: { readonly isSeeded?: unknown; readonly origin?: unknown; readonly cwd?: unknown }
}

/** 鉴权并读取会话事件后的安全视图（仅暴露经 `OwnSessionJournal.of` 裁除继承前缀后的自有事件）。 */
export interface AuthorizedToolSession extends AuthorizedToolCaller {
  /** 已按会话头裁除 seeded/fork 继承前缀的自有事件（下游只接受这个不透明值对象）。 */
  readonly journal: OwnSessionJournal
}

/** 鉴权选项（错误码与文案按工具前缀定制以维持既定契约）。 */
export interface AuthorizeToolCallerOptions {
  readonly allowedPresets: ReadonlySet<string>
  readonly codePrefix: string
  readonly toolName: string
  readonly requireTopLevel?: boolean
  readonly unauthorizedMessage?: string | ((preset: string | null) => string)
  readonly missingCwdMessage?: string
}

/** 以统一 `[deep-research:<tag>]` 前缀写入宿主 logger（无 logger 时静默跳过）。 */
export function logHostTool(ctx: Context, tag: string, level: 'info' | 'warn', message: string): void {
  const rawLogger: unknown = Reflect.get(ctx, 'logger')
  if (typeof rawLogger !== 'object' || rawLogger === null) return
  const line = `[deep-research:${tag}] ${message}`
  const method: unknown = Reflect.get(rawLogger, level)
  if (typeof method === 'function') Reflect.apply(method, rawLogger, [line])
}

/** 从未知错误对象安全提取字符串型 errno `code`。 */
export function errnoCodeOf(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined
}

/** 校验待写入 YAML frontmatter 的单行标量字段（复用 `evidence-matrix` 单源正则）。 */
export function assertSafeYamlScalar(
  value: string,
  field: string,
  codePrefix: string,
  opts: { readonly forbidHash?: boolean; readonly checkUnsafeHead?: boolean } = {},
): void {
  if (SINGLE_LINE_CONTROL_RE.test(value)) {
    throw new Error(`[${codePrefix}_INVALID_ARGS] ${field} 不得包含换行或控制字符`)
  }
  const trimmed = value.trim()
  if ((opts.forbidHash === true && trimmed.includes('#')) || (opts.checkUnsafeHead === true && YAML_UNSAFE_SCALAR_HEAD_RE.test(trimmed))) {
    throw new Error(`[${codePrefix}_INVALID_ARGS] ${field} 含 YAML 不安全字符：${trimmed}`)
  }
}

/** 最小结构化执行上下文（兼容真实 `ToolRunContext` 与零强转契约测试替身）。 */
export interface ToolCallerExecLike {
  readonly agent?: {
    readonly ctx?: unknown
    readonly session?: {
      readonly id?: unknown
      readonly header?: {
        readonly cwd?: unknown
        readonly agentPreset?: unknown
        readonly origin?: unknown
        readonly isSeeded?: unknown
      }
      readEvents?(): Promise<readonly unknown[] | undefined>
    }
  }
}

/** 同步校验工具调用方的 preset、可选顶层身份（拦截 subagent）及非空 `cwd`。 */
export function requireAuthorizedToolCaller(
  ctx: Context,
  exec: ToolCallerExecLike,
  opts: AuthorizeToolCallerOptions,
): AuthorizedToolCaller {
  const agent = exec.agent
  const session = agent?.session
  const header = session?.header
  const caller = session === undefined || header === undefined ? undefined : resolveAssemblyCaller(ctx, exec)
  const preset = caller?.preset ?? null

  let isSubagent = header?.origin === 'subagent'
  if (opts.requireTopLevel === true && !isSubagent && agent !== undefined) {
    const subagents: unknown = getOptionalHostService(ctx, 'subagents')
    if (typeof subagents === 'object' && subagents !== null) {
      const rootOf: unknown = Reflect.get(subagents, 'rootOf')
      if (typeof rootOf === 'function') {
        try {
          const root: unknown = Reflect.apply(rootOf, subagents, [agent])
          if (root !== undefined && root !== agent) isSubagent = true
        } catch {
          /* @silent-catch: 无活跃根会话时回退 header.origin 判定 */
        }
      }
    }
  }

  if (
    session === undefined
    || header === undefined
    || preset === null
    || !opts.allowedPresets.has(preset)
    || (opts.requireTopLevel === true && isSubagent)
  ) {
    const msg = typeof opts.unauthorizedMessage === 'function'
      ? opts.unauthorizedMessage(preset)
      : (opts.unauthorizedMessage
        ?? `[${opts.codePrefix}_UNAUTHORIZED_PRESET] ${opts.toolName} 不允许当前预设调用（当前 preset=${preset ?? 'unknown'}）`)
    throw new Error(msg)
  }

  const cwd = header.cwd
  if (typeof cwd !== 'string' || cwd.trim() === '') {
    throw new Error(
      opts.missingCwdMessage ?? `[${opts.codePrefix}_MISSING_CWD] ${opts.toolName} 需要带有效 cwd 的会话`,
    )
  }

  const sessionId = typeof session.id === 'string' || typeof session.id === 'number'
    ? String(session.id)
    : ''
  return { cwd, preset, sessionId, header }
}

/** 异步校验工具调用方并读取本会话自有事件（自动经 `OwnSessionJournal.of` 裁除继承前缀）。 */
export async function readAuthorizedToolSession(
  ctx: Context,
  exec: ToolCallerExecLike,
  opts: AuthorizeToolCallerOptions,
): Promise<AuthorizedToolSession> {
  const caller = requireAuthorizedToolCaller(ctx, exec, opts)
  const session = exec.agent?.session
  const rawEvents = (typeof session?.readEvents === 'function'
    ? await session.readEvents()
    : undefined) ?? []
  return { ...caller, journal: OwnSessionJournal.of(rawEvents, caller.header) }
}

function resolveFileUrlWithinCwd(cwd: string, sourceUrl: string, codePrefix: string): string {
  let rawPath = sourceUrl.replace(/^file:\/\//i, '')
  if (rawPath.startsWith('localhost/')) rawPath = rawPath.slice('localhost'.length)
  let decoded: string
  try {
    decoded = decodeURIComponent(rawPath)
  } catch {
    throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] file:// URL 编码非法：${sourceUrl}`)
  }
  if (decoded === '' || decoded.includes('\0')) {
    throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] file:// URL 路径为空或含非法字节：${sourceUrl}`)
  }
  const normalized = decoded.replaceAll('\\', '/')
  if (normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) {
    const cwdReal = realpathSync(cwd)
    let absCandidate = normalized
    try {
      absCandidate = realpathSync(normalized)
    } catch (error) {
      if (errnoCodeOf(error) !== 'ENOENT') {
        const reason = errnoCodeOf(error) ?? (error instanceof Error ? error.message : String(error))
        throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] 无法解析 file:// 目标（${reason}）：${sourceUrl}`)
      }
    }
    const rel = relative(cwdReal, absCandidate).replaceAll('\\', '/')
    if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
      throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] file:// 目标越出工作区，拒绝引用：${sourceUrl}`)
    }
    return safeWorkspaceFilePath(cwd, rel, { createDir: false })
  }
  return safeWorkspaceFilePath(cwd, normalized, { createDir: false })
}

function canonicalReadPath(cwd: string, rawPath: string): string | null {
  const abs = isAbsolute(rawPath) ? resolve(rawPath) : resolve(cwd, rawPath)
  try {
    return realpathSync(abs)
  } catch {
    return null
  }
}

/** 共享溯源校验：`http(s)://` 须在当前会话 `fetchedOk`；`file://` 须在目标 bundle 内且在 `readPaths` 中成功读取。 */
export function verifySourceProvenanceInSession(opts: {
  readonly cwd: string
  readonly bundleAbs: string
  readonly sourceUrl: string
  readonly journal: OwnSessionJournal
  readonly codePrefix: string
}): { readonly localBundleRel: string; readonly localSha256: string } | null {
  const { cwd, bundleAbs, sourceUrl, journal, codePrefix } = opts
  const trimmed = sourceUrl.trim()
  const { fetchedOk, fetchFailed, readPaths } = extractFetchedUrlsFromEvents(journal)
  if (/^https?:\/\//i.test(trimmed)) {
    const key = trimmed.replace(/\/+$/, '')
    if (fetchedOk.has(key)) return null
    if (fetchFailed.has(key)) {
      throw new Error(`[${codePrefix}_UNFETCHED_SOURCE_URL] source_url 的 web_fetch 返回失败，不可作为已取证来源：${trimmed}`)
    }
    throw new Error(
      `[${codePrefix}_UNFETCHED_SOURCE_URL] source_url 未在当前会话成功完成 web_fetch（搜索摘要不等于抓取）：${trimmed}`,
    )
  }
  if (/^file:\/\//i.test(trimmed)) {
    const safeTarget = resolveFileUrlWithinCwd(cwd, trimmed, codePrefix)
    if (!existsSync(safeTarget)) {
      throw new Error(`[${codePrefix}_UNREAD_LOCAL_SOURCE] 本地 file:// 来源不存在：${trimmed}`)
    }
    const targetReal = realpathSync(safeTarget)
    const readRealSet = new Set<string>()
    for (const p of readPaths) {
      const rp = canonicalReadPath(cwd, p)
      if (rp !== null) readRealSet.add(rp)
    }
    const bundleReal = realpathSync(bundleAbs)
    const relInBundle = relative(bundleReal, targetReal).replaceAll('\\', '/')
    if (relInBundle === '' || relInBundle === '..' || relInBundle.startsWith('../') || isAbsolute(relInBundle)) {
      throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] 本地 file:// 来源必须位于目标 run bundle 内：${trimmed}`)
    }
    if (!readRealSet.has(targetReal)) {
      throw new Error(`[${codePrefix}_UNREAD_LOCAL_SOURCE] 本地 file:// 来源未在当前会话通过 read 成功读取：${trimmed}`)
    }
    const sha256 = createHash('sha256').update(readFileSync(targetReal)).digest('hex')
    return { localBundleRel: relInBundle, localSha256: sha256 }
  }
  throw new Error(`[${codePrefix}_INVALID_SOURCE_URL] source_url 只支持 http://、https:// 或 file://：${trimmed}`)
}
