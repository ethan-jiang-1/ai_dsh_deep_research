/**
 * host-fixture-helpers.ts — 零强转（zero cast）Host 侧类型化测试夹具构造器。
 *
 * 目标：替代 `tests/pack/` 内重复手抄的本地局部类型强转助手，
 * 仅使用真实 `vendor/dsh` 构造器与完整结构字面量，零 `as any` / `as unknown` / `as { ... }` / `as never`。
 */
import { SESSION_FORMAT_VERSION, SessionId, type SessionHeader } from '../../vendor/dsh/packages/core/session/src/index.ts'
import type { SessionSummary } from '../../vendor/dsh/packages/api/session-controller/src/types.ts'
import type { SessionRecord } from '../../vendor/dsh/packages/session-query/session-query/src/index.ts'
import { WorkspaceId, type Workspace } from '../../vendor/dsh/packages/workspace/workspace/src/index.ts'
import type { ModuleLoaderV2 } from '../../vendor/dsh/vendor/loader/src/internal.ts'
import { brandString } from '../../vendor/dsh/packages/util/brand/src/index.ts'

/** 构造合法 `SessionHeader`（使用真实 `SESSION_FORMAT_VERSION` 与 branded `SessionId`）。 */
export function makeSessionHeader(fields: {
  readonly id: string
  readonly createdAt?: number
  readonly cwd?: string
  readonly agentPreset?: string
  readonly parentSession?: string
  readonly origin?: SessionHeader['origin']
  readonly isSeeded?: boolean
}): SessionHeader {
  return {
    version: SESSION_FORMAT_VERSION,
    id: SessionId(fields.id),
    createdAt: fields.createdAt ?? 1_000,
    ...(fields.cwd !== undefined ? { cwd: fields.cwd } : {}),
    ...(fields.agentPreset !== undefined ? { agentPreset: fields.agentPreset } : {}),
    ...(fields.parentSession !== undefined ? { parentSession: SessionId(fields.parentSession) } : {}),
    ...(fields.origin !== undefined ? { origin: fields.origin } : {}),
    isSeeded: fields.isSeeded ?? false,
  }
}

/** 构造合法 `SessionSummary`（Host 侧）。 */
export function makeHostSessionSummary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    agentAvailable: false,
    sessionId: SessionId('sess-host-1'),
    updatedAt: 1_000,
    running: false,
    blank: false,
    ...overrides,
  }
}

/** 构造合法 `SessionRecord`。 */
export function makeSessionRecord(
  header: SessionHeader,
  overrides: Partial<Omit<SessionRecord, 'header'>> = {},
): SessionRecord {
  return {
    header,
    live: false,
    persisted: true,
    formatStatus: 'current',
    ...overrides,
  }
}

/** 可断言的轻量 logger 替身（匹配 `info` / `warn` / `error` / `debug` 方法）。 */
interface RecordedHostLogger {
  readonly entries: Array<{ readonly level: 'info' | 'warn' | 'error' | 'debug'; readonly message: string }>
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
  debug(...args: unknown[]): void
}

/** 创建记录所有调用行的 Host logger 替身（格式化变长参数，避免丢失上下文）。 */
export function makeHostLogger(): RecordedHostLogger {
  const entries: Array<{ readonly level: 'info' | 'warn' | 'error' | 'debug'; readonly message: string }> = []
  const push = (level: 'info' | 'warn' | 'error' | 'debug') => (...args: unknown[]): void => {
    const message = args.map(arg => (typeof arg === 'string' ? arg : String(arg))).join(' ')
    entries.push({ level, message })
  }
  return {
    entries,
    info: push('info'),
    warn: push('warn'),
    error: push('error'),
    debug: push('debug'),
  }
}

/** 构造完整满足 `Workspace` 接口的零强转测试替身（未实现的变更方法直接抛错）。 */
export function makeWorkspaceStub(fields: {
  readonly id?: string
  readonly path: string
  readonly title?: string
  readonly defaultEnvironmentId?: string
}): Workspace {
  const now = new Date(1_000).toISOString()
  return {
    id: WorkspaceId(fields.id ?? 'ws-stub'),
    defaultEnvironmentId: brandString<Workspace['defaultEnvironmentId']>(fields.defaultEnvironmentId ?? 'env-stub'),
    title: fields.title ?? fields.path,
    createdAt: now,
    updatedAt: now,
    sessionIds: [],
    getSessionHeaders: () => [],
    setTitle: () => Promise.reject(new Error('makeWorkspaceStub: setTitle is not implemented')),
    attachSession: () => Promise.reject(new Error('makeWorkspaceStub: attachSession is not implemented')),
    insertSessionBefore: () => Promise.reject(new Error('makeWorkspaceStub: insertSessionBefore is not implemented')),
    detachSession: () => Promise.reject(new Error('makeWorkspaceStub: detachSession is not implemented')),
  } satisfies Workspace
}

/** 构造完整满足 `ModuleLoaderV2` 接口的零强转 Loader 替身（仅白名单 `import` 生效，其余方法抛错）。 */
export function makeModuleLoaderV2Stub(
  importImpl: ModuleLoaderV2['import'],
): ModuleLoaderV2 {
  return {
    version: 'v2',
    loadCache: new Map(),
    import: importImpl,
    register: () => { throw new Error('makeModuleLoaderV2Stub: register is not implemented') },
    getOrCreateModuleJob: () => Promise.reject(new Error('makeModuleLoaderV2Stub: getOrCreateModuleJob is not implemented')),
    resolveSync: () => { throw new Error('makeModuleLoaderV2Stub: resolveSync is not implemented') },
    load: () => Promise.reject(new Error('makeModuleLoaderV2Stub: load is not implemented')),
  } satisfies ModuleLoaderV2
}
