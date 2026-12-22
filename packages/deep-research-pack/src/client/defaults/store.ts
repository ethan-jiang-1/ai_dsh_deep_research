/**
 * client/defaults/store — 项目研究默认的按 session 读/写状态（按钮与面板共用同一份）。
 *
 * 读：workspaceFiles 读 `research-defaults.json`（missingOk）+ `method-library.md`；
 * 写：唯一路径 = `remote.commands.execute('/research-defaults …')`；面板不直写。
 * 「自动」= 文件/字段缺席；本 store 不物化默认值：无文件就是 auto，unset 后回 auto。
 *
 * 纯折算住 `research-defaults 折算件`（keyless 测）；本文件只做状态机与 remote 接线。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  DEFAULTS_FILE,
  DEFAULTS_AXES,
  emptyDefaults,
  parseCommandOutcome,
  parseDefaults,
  resolveMethodDefaultState,
  sanitizePatch,
  type DefaultsProblem,
} from '../../lib/workspace/research-defaults.ts'
import { foldLibrary } from '../../lib/method-library/library-fold.ts'
import type {
  CommandRemoteResult,
  DefaultsOutcome,
  DefaultsSnapshot,
  DefaultsStore,
  DefaultsStoreDeps,
} from '../contract/defaults-contract.ts'
export {
  useDefaults,
  type CommandExecutionLike,
  type CommandRemoteResult,
  type DefaultsExecute,
  type DefaultsListDir,
  type DefaultsOutcome,
  type DefaultsReadLibrary,
  type DefaultsReadText,
  type DefaultsSnapshot,
  type DefaultsStore,
  type DefaultsStoreDeps,
} from '../contract/defaults-contract.ts'

const initialSnapshot = (): DefaultsSnapshot => ({
  phase: 'loading',
  value: emptyDefaults(),
  problems: [],
  warnings: [],
  methodDefault: null,
  methodConflict: false,
  methodRead: 'absent',
  methodCount: 0,
  revision: 0,
  pending: false,
  outcome: null,
})

const EMPTY = initialSnapshot()

const outcomeOf = (result: CommandRemoteResult): DefaultsOutcome => {
  if (!result.ok) return { kind: 'error', code: 'io', detail: String(result.error) }
  const text = result.value.result.text ?? ''
  const parsed = parseCommandOutcome(text)
  if (parsed.ok) {
    return {
      kind: 'ok',
      ...parsed.revision === undefined ? {} : { revision: parsed.revision },
    }
  }
  return {
    kind: 'error',
    code: parsed.code ?? 'error',
    ...parsed.revision === undefined ? {} : { revision: parsed.revision },
    ...text === '' ? {} : { detail: text },
  }
}

/**
 * 创建 store（一个 client 插件实例一份）。
 * @param deps - 读/列/库/命令闭包。
 * @returns store。
 */
export function createDefaultsStore(deps: DefaultsStoreDeps): DefaultsStore {
  const states = new Map<SessionId, DefaultsSnapshot>()
  const snapshots = new Map<SessionId, DefaultsSnapshot>()
  const listeners = new Set<() => void>()
  const controllers = new Map<SessionId, AbortController>()
  const inFlight = new Map<SessionId, Promise<void>>()
  const sequences = new Map<SessionId, number>()
  const writeQueues = new Map<SessionId, Promise<void>>()
  /** 在飞写计数（与 refresh 独立）：并发 refresh 不得用旧快照回退 pending（BUG-797）。 */
  const pendingWrites = new Map<SessionId, number>()
  let disposed = false
  const isDisposed = (): boolean => disposed

  const notify = (): void => {
    for (const listener of [...listeners]) {
      try { listener() } catch { /* @silent-catch: 订阅者失败不阻断其他订阅者 */ }
    }
  }

  const stateOf = (sessionId: SessionId): DefaultsSnapshot => states.get(sessionId) ?? EMPTY

  const setState = (sessionId: SessionId, next: DefaultsSnapshot): void => {
    if (disposed) return
    states.set(sessionId, next)
    snapshots.set(sessionId, next)
    notify()
  }

  const patchState = (sessionId: SessionId, patch: Partial<DefaultsSnapshot>): void => {
    setState(sessionId, { ...stateOf(sessionId), ...patch })
  }

  const refresh = (sessionId: SessionId, force = false): Promise<void> => {
    if (disposed) return Promise.resolve()
    const existing = inFlight.get(sessionId)
    if (!force && existing !== undefined) return existing
    const sequence = (sequences.get(sessionId) ?? 0) + 1
    sequences.set(sessionId, sequence)
    controllers.get(sessionId)?.abort()
    const controller = new AbortController()
    controllers.set(sessionId, controller)
    const signal = controller.signal
    const task = (async (): Promise<void> => {
      try {
        const [text, library, entries] = await Promise.all([
          deps.readText(sessionId, DEFAULTS_FILE, signal, 200, true).catch(() => null),
          deps.readLibrary(sessionId, 'method-library.md', signal).catch(() => ({ kind: 'error' as const, detail: 'read failed' })),
          deps.listDir(sessionId, '.', signal).catch(() => null),
        ])
        if (isDisposed() || signal.aborted || sequences.get(sessionId) !== sequence) return

        // 列表与读文本双 null = 工作区通道不可达，不能当「文件缺席 = 自动」（BUG-092）。
        const channelDown = entries === null && text === null
        const exists = entries === null
          ? text !== null
          : entries.some(entry => entry.name === DEFAULTS_FILE && entry.type === 'file')
        const parsed = parseDefaults(text)
        const unreadable = channelDown || (text === null && exists)
        const problems: readonly DefaultsProblem[] = unreadable
          ? [{ field: 'file', code: 'io', detail: channelDown ? 'workspace unreachable' : `${DEFAULTS_FILE} exists but could not be read` }]
          : parsed.problems
        const methodRead: 'ok' | 'absent' | 'error' = library.kind === 'ok' ? 'ok' : library.kind
        const methodEntries = library.kind === 'ok' ? foldLibrary(library.text) : []
        const methodState = library.kind === 'ok'
          ? resolveMethodDefaultState(library.text)
          : { methodDefault: null, methodDefaults: [], conflict: false }
        const phase: DefaultsSnapshot['phase'] = unreadable ? 'unreadable' : 'ready'
        // 提交点读最新状态（不是 await 前快照）：并发写期间的 outcome 不得被 refresh 回退。
        const latest = stateOf(sessionId)
        const nextOutcome = latest.outcome !== null
          && latest.outcome.kind === 'ok'
          && latest.outcome.revision !== undefined
          && latest.outcome.revision !== parsed.value.revision
          ? null
          : latest.outcome
        const next: DefaultsSnapshot = {
          phase,
          value: parsed.value,
          problems,
          warnings: parsed.warnings,
          methodDefault: methodState.methodDefault,
          methodConflict: methodState.conflict,
          methodRead,
          methodCount: methodEntries.length,
          revision: parsed.value.revision,
          pending: (pendingWrites.get(sessionId) ?? 0) > 0,
          outcome: nextOutcome,
        }
        setState(sessionId, next)
      } finally {
        if (sequences.get(sessionId) === sequence) inFlight.delete(sessionId)
        if (controllers.get(sessionId) === controller) controllers.delete(sessionId)
      }
    })()
    inFlight.set(sessionId, task)
    return task
  }

  /** 同会话写串行化：pending 期间的第二次写排队，不静默丢弃（BUG-107）。 */
  const enqueueWrite = (sessionId: SessionId, task: () => Promise<void>): Promise<void> => {
    if (disposed) return Promise.resolve()
    const previous = writeQueues.get(sessionId) ?? Promise.resolve()
    const next = previous.catch(() => { /* @silent-catch: serialize subsequent writes regardless of prior failure */ }).then(task)
    writeQueues.set(sessionId, next)
    void next.finally(() => { if (writeQueues.get(sessionId) === next) writeQueues.delete(sessionId) })
    return next
  }

  const runWrite = async (sessionId: SessionId, line: string): Promise<void> => {
    pendingWrites.set(sessionId, (pendingWrites.get(sessionId) ?? 0) + 1)
    patchState(sessionId, { pending: true, outcome: null })
    let finalOutcome: DefaultsOutcome | undefined
    try {
      let result: CommandRemoteResult
      try {
        result = await deps.execute(sessionId, line)
      } catch (error) {
        finalOutcome = { kind: 'error', code: 'io', detail: String(error) }
        return
      }
      if (isDisposed()) return
      const outcome = outcomeOf(result)
      if (outcome.kind === 'error') console.error('[defaults] write failed', outcome.code ?? 'error', outcome.detail ?? '')
      if (outcome.kind === 'ok' || outcome.code === 'stale') {
        await refresh(sessionId, true)
        if (isDisposed()) return
      }
      // clear 的 host 回执带的是删除前 revision；成功写后以刷新到的 revision 为准（BUG-740）。
      finalOutcome = outcome.kind === 'ok'
        ? { ...outcome, revision: stateOf(sessionId).revision }
        : outcome
    } finally {
      const left = Math.max(0, (pendingWrites.get(sessionId) ?? 1) - 1)
      if (left === 0) pendingWrites.delete(sessionId)
      else pendingWrites.set(sessionId, left)
      if (!isDisposed()) patchState(sessionId, { pending: left > 0, ...(finalOutcome === undefined ? {} : { outcome: finalOutcome }) })
    }
  }

  const ensureReady = async (sessionId: SessionId): Promise<boolean> => {
    if (stateOf(sessionId).phase === 'loading') await refresh(sessionId)
    return stateOf(sessionId).phase !== 'loading'
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot(sessionId) {
      if (sessionId === undefined) return EMPTY
      return snapshots.get(sessionId) ?? EMPTY
    },
    cachedSessionIds() {
      return [...snapshots.keys()]
    },
    async refresh(sessionId, options) {
      await refresh(sessionId, options?.force === true)
    },
    async setPatch(sessionId, patch, options) {
      await enqueueWrite(sessionId, async () => {
        if (!(await ensureReady(sessionId))) {
          patchState(sessionId, { outcome: { kind: 'error', code: 'io', detail: 'defaults still loading' } })
          return
        }
        // BUG-934 / BUG-1052：函数形式在**执行时**（前一次写完成后的最新快照）求值，
        // 返回 null 时按 options.unsetAxis（默认 source）发送 unset。
        const resolved = typeof patch === 'function' ? patch(stateOf(sessionId)) : patch
        if (resolved === null) {
          const revision = stateOf(sessionId).revision
          const axis = options?.unsetAxis ?? 'source'
          await runWrite(sessionId, `/research-defaults unset ${axis} revision=${revision}`)
          return
        }
        const sanitized = sanitizePatch(resolved)
        if (sanitized.problems.length > 0) {
          patchState(sessionId, {
            outcome: {
              kind: 'error',
              code: 'invalid',
              detail: sanitized.problems.map(item => `${item.field}:${item.code}`).join(','),
            },
          })
          return
        }
        const revision = stateOf(sessionId).revision
        await runWrite(sessionId, `/research-defaults set ${JSON.stringify({ expectedRevision: revision, patch: sanitized.patch })}`)
      })
    },
    async unset(sessionId, fields) {
      await enqueueWrite(sessionId, async () => {
        if (!(await ensureReady(sessionId))) {
          patchState(sessionId, { outcome: { kind: 'error', code: 'io', detail: 'defaults still loading' } })
          return
        }
        const valid = fields.filter(field => (DEFAULTS_AXES as readonly string[]).includes(field))
        if (valid.length === 0) return
        const revision = stateOf(sessionId).revision
        await runWrite(sessionId, `/research-defaults unset ${valid.join(',')} revision=${revision}`)
      })
    },
    async clear(sessionId) {
      await enqueueWrite(sessionId, async () => {
        if (!(await ensureReady(sessionId))) {
          patchState(sessionId, { outcome: { kind: 'error', code: 'io', detail: 'defaults still loading' } })
          return
        }
        const revision = stateOf(sessionId).revision
        await runWrite(sessionId, `/research-defaults clear revision=${revision}`)
      })
    },
    dispose() {
      disposed = true
      for (const controller of controllers.values()) controller.abort()
      controllers.clear()
      inFlight.clear()
      listeners.clear()
      states.clear()
      snapshots.clear()
      writeQueues.clear()
      pendingWrites.clear()
      sequences.clear()
    },
  }
}
