// 负例留证 2026-12-09：BUG-740——clear 回执残留删除前 revision；红配方：回执改回 host 返回的旧 revision → 本例红。
// defaults-store.spec.ts — 项目默认 client store 的状态机（keyless）。
//
// 保障面（issue A1/A2/A5/A6/A7 的 UI 数据路径）：刷新读两文件、无文件 = auto、按钮/面板
// 共用快照、写只经 host command（set/unset/clear 的 payload 与 revision）、stale/io/invalid
// 回执、两 session 隔离、方法库默认/冲突。组件渲染归 client-load.entry；这里只测状态机。
//
// 红证：把 setPatch 的 expectedRevision 去掉、unset 不送 revision、或 refresh 不按 session
// 分桶 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  createDefaultsStore,
  type CommandRemoteResult,
  type DefaultsExecute,
  type DefaultsStoreDeps,
} from '../../../../packages/deep-research-pack/src/client/defaults/store.ts'
import { watchMethodLibraryMutations } from '../../../../packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts'
import type { FollowTarget, JournalFrame } from '../../../../packages/deep-research-pack/src/client/contract/status-types.ts'
import type { MethodLibraryReadResult } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'

const DEFAULTS = 'research-defaults.json'
const S1 = SessionId('s1')
const S2 = SessionId('s2')

interface HarnessState {
  files: Record<string, string | null | undefined>
  entries: Record<string, readonly { readonly type: string; readonly name: string }[] | null | undefined>
  libraries: Record<string, MethodLibraryReadResult | undefined>
  commands: Array<{ readonly sid: SessionId; readonly line: string }>
  execute: DefaultsExecute | null
}

function harness(initial: Partial<HarnessState> = {}) {
  const state: HarnessState = {
    files: {},
    entries: {},
    libraries: {},
    commands: [],
    execute: null,
    ...initial,
  }
  const deps: DefaultsStoreDeps = {
    readText: async (sid: SessionId) => state.files[sid] ?? null,
    listDir: async (sid: SessionId) => {
      const entry = state.entries[sid]
      return entry === undefined ? [] : entry
    },
    readLibrary: async (sid: SessionId) => state.libraries[sid] ?? { kind: 'absent' },
    execute: async (sid: SessionId, line: string): Promise<CommandRemoteResult> => {
      state.commands.push({ sid, line })
      if (state.execute !== null) return state.execute(sid, line)
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=1' } } }
    },
  }
  const store = createDefaultsStore(deps)
  return { store, state }
}

const flush = async () => { await new Promise(resolve => setTimeout(resolve, 0)) }

test('无文件 = auto：refresh 零 command；快照 ready / 空值 / 方法缺席', async () => {
  const { store, state } = harness()
  await store.refresh(S1)
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.phase, 'ready')
  assert.equal(snapshot.value.effort, undefined)
  assert.equal(snapshot.problems.length, 0)
  assert.equal(snapshot.methodRead, 'absent')
  assert.equal(snapshot.methodDefault, null)
  assert.equal(state.commands.length, 0)
})

test('BUG-740 clear 成功后回执 revision 取刷新后值，不残留删除前 vN', async () => {
  const { store, state } = harness({
    files: { s1: JSON.stringify({ schema: 1, revision: 11, effort: 'deep' }) },
  })
  state.execute = async (sid: SessionId, line: string): Promise<CommandRemoteResult> => {
    state.commands.push({ sid, line })
    if (line.startsWith('/research-defaults clear')) {
      state.files[sid] = null
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=11' } } }
    }
    return { ok: true, value: { result: { kind: 'success', text: 'ok revision=12' } } }
  }
  await store.refresh(S1)
  assert.equal(store.getSnapshot(S1).revision, 11)
  await store.clear(S1)
  await flush()
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.revision, 0, '清除后文件缺席，revision 归 0')
  assert.equal(snapshot.outcome?.kind, 'ok')
  assert.equal(snapshot.outcome?.revision, 0, '回执不得残留删除前 revision')
})

test('文件在场：值/revision/方法默认/冲突进快照；两 session 不串', async () => {
  const library = '## 格局调研（2026-11-12，源自 对话）〔默认偏好〕\n- 找来源: a\n'
  const conflict = '## 一〔默认偏好〕\n- 找来源: a\n\n## 二〔默认偏好〕\n- 找来源: b\n'
  const { store, state } = harness({
    files: {
      s1: JSON.stringify({ schema: 1, revision: 3, effort: 'deep', output: { audience: '决策层' } }),
      s2: JSON.stringify({ schema: 1, revision: 1, effort: 'standard' }),
    },
    entries: {
      s1: [{ type: 'file', name: DEFAULTS }],
      s2: [{ type: 'file', name: DEFAULTS }],
    },
    libraries: {
      s1: { kind: 'ok', text: library },
      s2: { kind: 'ok', text: conflict },
    },
  })
  await store.refresh(S1)
  await store.refresh(S2)
  const one = store.getSnapshot(S1)
  const two = store.getSnapshot(S2)
  assert.equal(one.value.effort, 'deep')
  assert.equal(one.value.output?.audience, '决策层')
  assert.equal(one.revision, 3)
  assert.equal(one.methodDefault, '格局调研')
  assert.equal(one.methodConflict, false)
  assert.equal(two.value.effort, 'standard')
  assert.equal(two.revision, 1)
  assert.equal(two.methodDefault, '一')
  assert.equal(two.methodConflict, true)
  assert.equal(state.commands.length, 0)
})

test('setPatch：带 expectedRevision 的 set；成功后 refresh 读回新值', async () => {
  const { store, state } = harness()
  await store.refresh(S1)
  state.execute = async () => {
    state.files.s1 = JSON.stringify({ schema: 1, revision: 1, effort: 'deep' })
    state.entries.s1 = [{ type: 'file', name: DEFAULTS }]
    return { ok: true, value: { result: { kind: 'success', text: 'ok revision=1 effort=deep' } } }
  }
  await store.setPatch(S1, { effort: 'deep' })
  assert.equal(state.commands.length, 1)
  const [cmd0] = state.commands
  assert.ok(cmd0 !== undefined)
  const line = cmd0.line
  assert.match(line, /^\/research-defaults set /)
  const payload: unknown = JSON.parse(line.slice('/research-defaults set '.length))
  assert.deepEqual(payload, { expectedRevision: 0, patch: { effort: 'deep' } })
  await flush()
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.value.effort, 'deep')
  assert.equal(snapshot.revision, 1)
  assert.equal(snapshot.outcome?.kind, 'ok')
  assert.equal(snapshot.pending, false)
})

test('stale：错误码保留 + refresh 读当前 revision；不重试、不覆盖文件', async () => {
  const { store, state } = harness({
    files: { s1: JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }) },
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  await store.refresh(S1)
  state.execute = async () => {
    state.files.s1 = JSON.stringify({ schema: 1, revision: 5, effort: 'deep' })
    return { ok: true, value: { result: { kind: 'error', text: 'error stale revision=5' } } }
  }
  await store.setPatch(S1, { effort: 'standard' })
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.outcome?.kind, 'error')
  assert.equal(snapshot.outcome?.code, 'stale')
  assert.equal(snapshot.outcome?.revision, 5)
  assert.equal(snapshot.value.revision, 5)
  assert.equal(snapshot.value.effort, 'deep')
  assert.equal(state.commands.length, 1)
})

test('unset / clear：送 revision；错误 command 只置回执，不抛', async () => {
  const { store, state } = harness({
    files: { s1: JSON.stringify({ schema: 1, revision: 2, effort: 'deep' }) },
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  await store.refresh(S1)
  state.execute = async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=3' } } })
  await store.unset(S1, ['effort'])
  await store.clear(S1)
  const [cmd0, cmd1] = state.commands
  assert.ok(cmd0 !== undefined && cmd1 !== undefined)
  assert.equal(cmd0.line, '/research-defaults unset effort revision=2')
  assert.equal(cmd1.line, '/research-defaults clear revision=2')

  state.execute = async () => ({ ok: false, error: { code: 'gateway/down' } })
  await store.clear(S1)
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.outcome?.kind, 'error')
  assert.equal(snapshot.outcome?.code, 'io')
  assert.equal(snapshot.pending, false)
})

test('invalid patch：本地拒绝，不发 command；invalid 文件进 problems、按钮 invalid', async () => {
  const { store, state } = harness()
  await store.refresh(S1)
  const invalidPatch: object = { effort: 'bogus' }
  await store.setPatch(S1, invalidPatch)
  assert.equal(state.commands.length, 0)
  assert.equal(store.getSnapshot(S1).outcome?.code, 'invalid')

  const bad = harness({
    files: { s1: '{"schema":1,"effort":"bogus"}' },
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  await bad.store.refresh(S1)
  const snapshot = bad.store.getSnapshot(S1)
  assert.ok(snapshot.problems.length > 0)
  assert.equal(snapshot.phase, 'ready')
})

test('文件在但读不回 → phase unreadable；不把故障当空态', async () => {
  const { store } = harness({
    files: {},
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  await store.refresh(S1)
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.phase, 'unreadable')
  assert.ok(snapshot.problems.some(item => item.code === 'io'))
})

test('loading 期间 set/unset/clear 先等待加载再发 command（不静默丢弃，BUG-797）', async () => {
  const { store, state } = harness({
    files: { s1: JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }) },
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  assert.equal(store.getSnapshot(S1).phase, 'loading')
  await store.setPatch(S1, { effort: 'standard' })
  await store.unset(S1, ['effort'])
  await store.clear(S1)
  assert.equal(store.getSnapshot(S1).phase, 'ready')
  assert.equal(state.commands.length, 3, 'loading 期间的写必须等待加载后执行，而不是静默丢弃')
  assert.equal(store.getSnapshot(S1).pending, false)
})

// 负例留证 2026-11-12：BUG-092——双 null 被当 auto；BUG-107——pending 期间第二次写被静默丢。
// 还原法：exists/unreadable 不区分 channelDown；runWrite 恢复 `if (pending) return`。
test('BUG-092 工作区不可达（listDir + readText 双 null）→ unreadable，不是 auto', async () => {
  const { store } = harness({ files: { s1: null }, entries: { s1: null } })
  await store.refresh(S1)
  const snapshot = store.getSnapshot(S1)
  assert.equal(snapshot.phase, 'unreadable')
  assert.ok(snapshot.problems.some(item => item.code === 'io'))
})

test('BUG-107 pending 期间的第二次写排队执行，不丢改动', async () => {
  const { store, state } = harness()
  await store.refresh(S1)
  let release!: () => void
  const gate = new Promise<void>((resolve) => { release = resolve })
  state.execute = async () => {
    await gate
    return { ok: true, value: { result: { kind: 'success', text: 'ok revision=1' } } }
  }
  const first = store.setPatch(S1, { effort: 'deep' })
  await flush()
  const second = store.setPatch(S1, { output: { audience: '决策层' } })
  await flush()
  assert.equal(state.commands.length, 1, '第二次写应排队而非并发')
  release()
  await first
  await second
  assert.equal(state.commands.length, 2, '排队后的第二次写必须执行')
})

test('并发 refresh 合并在飞读请求（防多组件同帧挂载互掐 abort 引发 ERR_ABORTED）；写后刷新仍强制读新值', async () => {
  const sid = S1
  let readCalls = 0
  let abortedCount = 0
  const resolvers: Array<() => void> = []
  let fileContent = JSON.stringify({ schema: 1, revision: 1, effort: 'deep' })
  const store = createDefaultsStore({
    readText: (_sid: SessionId, _path: string, signal: AbortSignal) => new Promise((resolve) => {
      readCalls += 1
      signal.addEventListener('abort', () => { abortedCount += 1 }, { once: true })
      resolvers.push(() =>{  resolve(fileContent) })
    }),
    listDir: async () => [{ type: 'file', name: DEFAULTS }],
    readLibrary: async () => ({ kind: 'absent' }),
    execute: async () => {
      fileContent = JSON.stringify({ schema: 1, revision: 2, effort: 'standard' })
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })

  // 两个组件（如 DefaultsButton + InheritedBaselineCard）同帧挂载触发 refresh
  const p1 = store.refresh(sid)
  const p2 = store.refresh(sid)
  assert.equal(readCalls, 1, '在飞期间的第二次并发 refresh 必须复用同一次读请求')
  assert.equal(abortedCount, 0, '并发 refresh 不得 abort 首次在飞请求')
  resolvers.shift()?.()
  await Promise.all([p1, p2])
  assert.equal(store.getSnapshot(sid).value.effort, 'deep')

  // 写后刷新（force=true）即使存在在飞只读请求，也必须发起新读拿到写后最新值
  const staleRead = store.refresh(sid)
  const writePromise = store.setPatch(sid, { effort: 'standard' })
  await flush()
  while (resolvers.length > 0) resolvers.shift()?.()
  await Promise.all([staleRead, writePromise])
  assert.equal(store.getSnapshot(sid).value.effort, 'standard', '写后强制刷新必须拿到写入后的新值')
})

// 负例留证 2026-12-13：BUG-781——defaultsStore 未向外部写库通知暴露强制刷新、工作区跨会话联动与流式 tool/result 监听，
// 导致 Lead 调用 lead_method_library_* 或 Method Editor UI 落盘后顶部 DefaultsButton 与面板徽章长期显示陈旧默认方法；
// 红配方：去掉 refresh({ force: true })、cachedSessionIds() 或 watchMethodLibraryMutations → 本组断言全红。
test('BUG-781 defaultsStore 暴露 refresh({ force: true }) 与 cachedSessionIds()，支持外部强制刷新在飞与多会话名单', async () => {
  let readSeq = 0
  const pendingResolvers: Array<() => void> = []
  let libContent: MethodLibraryReadResult = { kind: 'absent' }
  const store = createDefaultsStore({
    readText: async () => null,
    listDir: async () => [],
    readLibrary: () => new Promise((resolve) => {
      const idx = ++readSeq
      if (idx === 1) {
        pendingResolvers.push(() => { resolve({ kind: 'absent' }) })
        return
      }
      resolve(libContent)
    }),
    execute: async () => ({ ok: true, value: { result: { kind: 'success', text: 'ok revision=0' } } }),
  })

  const initialInFlight = store.refresh(S1)
  libContent = { kind: 'ok', text: '## 默认新法（2026-12-13，对话）〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n' }
  await store.refresh(S1, { force: true })
  pendingResolvers.shift()?.()
  await initialInFlight

  assert.equal(store.getSnapshot(S1).methodDefault, '默认新法', 'force=true 必须穿透在飞刷新并落地最新默认方法')
  assert.deepEqual(store.cachedSessionIds(), [S1], 'cachedSessionIds 必须列出已缓存会话')
  await store.refresh(S2)
  assert.deepEqual([...store.cachedSessionIds()].sort(), [S1, S2].sort())
})

test('BUG-781 watchMethodLibraryMutations：按 history/live tool/call + 非错 tool/result 刷新同工作区缓存会话，错误与历史帧不误触，dispose 退订', async () => {
  const mutated: SessionId[] = []
  let mountedSession: SessionId | undefined = S1
  const listeners = new Set<() => void>()
  const mounted = {
    getSnapshot: () => mountedSession,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
  const queues = new Map<SessionId, {
    push: (frame: JournalFrame) => void
    signal?: AbortSignal
  }>()
  const follow = async function* (
    target: FollowTarget,
    signal: AbortSignal,
  ): AsyncGenerator<JournalFrame> {
    const sid: SessionId = typeof target === 'string' ? target : target.childSessionId
    const buffer: JournalFrame[] = []
    let wake: (() => void) | null = null
    queues.set(sid, {
      signal,
      push: (frame) => { buffer.push(frame); wake?.(); wake = null },
    })
    while (!signal.aborted) {
      if (buffer.length > 0) {
        yield buffer.shift()!
        continue
      }
      await new Promise<void>((resolve) => {
        wake = resolve
        signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
    }
  }

  const dispose = watchMethodLibraryMutations({
    follow,
    mounted,
    isObserverOnly: sid => sid === SessionId('sub-1'),
    onMutated: (sid) => { mutated.push(sid) },
  })
  await flush()
  const s1Queue = queues.get(S1)
  assert.ok(s1Queue !== undefined)

  // 1) history 里已完成的 tool/result 不得误触；但 history 里未结算的 method_library_* tool/call 须进映射
  s1Queue.push({
    kind: 'history',
    events: [
      { type: 'tool/call', data: { callId: 'hist-done', name: 'lead_method_library_save', turn: 1 } },
      { type: 'tool/result', data: { message: { isError: false, source: { callId: 'hist-done' } } } },
      { type: 'tool/call', data: { callId: 'hist-pending', name: 'lead_method_library_set_default', turn: 1 } },
    ],
  })
  await flush()
  assert.deepEqual(mutated, [], 'history 里的 tool/result 不得触发刷新')

  // 2) live tool/result 命中 history pending tool/call → 触发刷新
  s1Queue.push({
    kind: 'event',
    event: { type: 'tool/result', data: { message: { isError: false, source: { callId: 'hist-pending' } } } },
  })
  await flush()
  assert.deepEqual(mutated, [S1])

  // 3) live tool/call + 失败 tool/result（isError / data.error）与无关工具（web_search）全部不触发
  s1Queue.push({ kind: 'event', event: { type: 'tool/call', data: { callId: 'live-err', name: 'lead_method_library_save', turn: 2 } } })
  s1Queue.push({ kind: 'event', event: { type: 'tool/result', data: { message: { isError: true, source: { callId: 'live-err' } } } } })
  s1Queue.push({ kind: 'event', event: { type: 'tool/call', data: { callId: 'live-other', name: 'web_search', turn: 2 } } })
  s1Queue.push({ kind: 'event', event: { type: 'tool/result', data: { message: { isError: false, source: { callId: 'live-other' } } } } })
  // 3b) 同族失败形态：data.isError / 块级 isError / 字符串 error 都不得触发刷新
  for (const [callId, result] of [
    ['live-data-err', { isError: true, source: { callId: 'live-data-err' } }],
    ['live-block-err', { content: [{ type: 'text', text: 'x', isError: true }], source: { callId: 'live-block-err' } }],
  ] as const) {
    s1Queue.push({ kind: 'event', event: { type: 'tool/call', data: { callId, name: 'lead_method_library_save', turn: 2 } } })
    s1Queue.push({ kind: 'event', event: { type: 'tool/result', data: { message: result } } })
  }
  s1Queue.push({ kind: 'event', event: { type: 'tool/call', data: { callId: 'live-str-err', name: 'method_library_save', turn: 2 } } })
  s1Queue.push({ kind: 'event', event: { type: 'tool/result', data: { message: { source: { callId: 'live-str-err' } }, error: 'failed' } } })
  await flush()
  assert.deepEqual(mutated, [S1], '失败结果或非方法库工具不得触发 defaultsStore 刷新')

  // 4) live method_library_remove 成功 + dispose 后停流不再触发
  s1Queue.push({ kind: 'event', event: { type: 'tool/call', data: { callId: 'live-rm', name: 'method_library_remove', turn: 3 } } })
  s1Queue.push({ kind: 'event', event: { type: 'tool/result', data: { message: { isError: false, source: { callId: 'live-rm' } } } } })
  await flush()
  assert.deepEqual(mutated, [S1, S1])

  // observer-only 会话切屏不打开流
  mountedSession = SessionId('sub-1')
  for (const l of listeners) l()
  await flush()
  assert.equal(queues.get(SessionId('sub-1')), undefined)

  dispose()
  assert.equal(s1Queue.signal?.aborted, true, 'dispose 后必须中止当前 follow 流')
})

// 负例留证 2026-12-13：BUG-797——refresh 用 await 前快照回写 pending/outcome，失败写后并发 refresh 把
// pending 卡回 true；dispose 未清快照/在飞写继续读盘。红配方：恢复 `pending: current.pending` 并去掉
// disposed 守卫 → 下方 pending/cachedSessionIds/readsAfterDispose 断言红。
test('BUG-797：并发 refresh 不回退 pending；dispose 后清空快照且不再读盘', async () => {
  const s1 = SessionId('s-def-1')
  let failCount = 0
  let releaseRead2: (() => void) | undefined
  let rejectExec: ((error: Error) => void) | undefined
  const store = createDefaultsStore({
    readText: async () => {
      failCount += 1
      if (failCount === 2) await new Promise<void>((resolve) => { releaseRead2 = resolve })
      return null
    },
    readLibrary: async () => ({ kind: 'absent' }),
    listDir: async () => [],
    execute: async () => await new Promise((_resolve, reject) => { rejectExec = reject }),
  })
  await store.refresh(s1)
  const writePromise = store.setPatch(s1, { effort: 'standard' })
  await flush()
  const refreshPromise = store.refresh(s1, { force: true })
  rejectExec?.(new Error('boom'))
  await writePromise
  assert.equal(store.getSnapshot(s1).pending, false, '失败写结算后不得卡在 pending')
  releaseRead2?.()
  await refreshPromise
  assert.equal(store.getSnapshot(s1).pending, false, '并发 refresh 晚到不得把 pending 回写成 true')

  let disposed = false
  let readsAfterDispose = 0
  let releaseExecute: (() => void) | undefined
  const store2 = createDefaultsStore({
    readText: async () => { if (disposed) readsAfterDispose += 1; return null },
    readLibrary: async () => ({ kind: 'absent' }),
    listDir: async () => [],
    execute: async () => {
      await new Promise<void>((resolve) => { releaseExecute = resolve })
      return { ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } }
    },
  })
  await store2.refresh(s1)
  const inFlight = store2.setPatch(s1, { effort: 'quick' })
  await flush()
  disposed = true
  store2.dispose()
  assert.deepEqual(store2.cachedSessionIds(), [], 'dispose 后不得残留快照/缓存会话')
  releaseExecute?.()
  await inFlight
  assert.equal(readsAfterDispose, 0, 'dispose 后结算的在飞写不得再触发读盘')
})

// 负例留证 2026-12-13：BUG-795——流结束后 followed 永不复位；重连 history 里的新成功写回执一律
// onSuccess=null 吞掉。红配方：删掉 finally 复位与 history 增量扫描 → 下方 followCount/mutated 断言红。
test('BUG-795：流结束后可重订；重连 history 的新成功回执触发一次、旧回执不重复', async () => {
  const mutated: SessionId[] = []
  const listeners = new Set<() => void>()
  let followCount = 0
  const framesPerFollow: JournalFrame[][] = [
    [{ kind: 'history', events: [
      { type: 'tool/call', data: { callId: 'old-1', name: 'lead_method_library_save' } },
      { type: 'tool/result', data: { message: { isError: false, source: { callId: 'old-1' } } } },
    ] }],
    [{ kind: 'history', events: [
      { type: 'tool/call', data: { callId: 'old-1', name: 'lead_method_library_save' } },
      { type: 'tool/result', data: { message: { isError: false, source: { callId: 'old-1' } } } },
      { type: 'tool/call', data: { callId: 'new-1', name: 'method_library_set_default' } },
      { type: 'tool/result', data: { message: { isError: false, source: { callId: 'new-1' } } } },
    ] }],
    [],
  ]
  const follow = async function* (_target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    const frames = framesPerFollow[followCount] ?? []
    followCount += 1
    for (const frame of frames) {
      if (signal.aborted) return
      yield frame
    }
  }
  const dispose = watchMethodLibraryMutations({
    follow,
    mounted: {
      getSnapshot: () => S1,
      subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    },
    onMutated: (sid) => { mutated.push(sid) },
  })
  await flush()
  assert.equal(followCount, 1, '初次挂载开一条流')
  assert.deepEqual(mutated, [], '首次 history 是既往基线，不误触')
  for (const listener of listeners) listener()
  await flush()
  assert.equal(followCount, 2, '流正常结束后再 sync 必须能重订（followed 已复位）')
  assert.deepEqual(mutated, [S1], '重连 history 中仅新成功回执触发一次')
  for (const listener of listeners) listener()
  await flush()
  assert.equal(followCount, 3, '再次同步仍可重订')
  assert.deepEqual(mutated, [S1], '已见回执与空 history 不重复触发')
  dispose()
})

// 负例留证 2026-12-16：BUG-823——watchMethodLibraryMutations 在流 clean end 后只在 mounted.subscribe 切换时才重订，
// 同会话在屏期间从不安排去抖重订，后续外部写库事件丢失（红）；还原 → 绿。
test('BUG-823：mutation watcher 流优雅关闭后在同会话在屏下自动去抖重订并收后续 live 写回执', async () => {
  const mutated: SessionId[] = []
  const errors: string[] = []
  let followCount = 0
  let closeFirstStream: (() => void) | undefined
  const follow = async function* (_target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    const attempt = ++followCount
    yield { kind: 'history', events: [] }
    if (attempt === 1) {
      await new Promise<void>((resolve) => {
        closeFirstStream = resolve
        signal.addEventListener('abort', () => { resolve() }, { once: true })
      })
      return
    }
    yield { kind: 'event', event: { type: 'tool/call', data: { callId: 'live-2', name: 'lead_method_library_save' } } }
    yield { kind: 'event', event: { type: 'tool/result', data: { message: { isError: false, source: { callId: 'live-2' } } } } }
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => { resolve() }, { once: true })
    })
  }
  const dispose = watchMethodLibraryMutations({
    follow,
    mounted: { getSnapshot: () => S1, subscribe: () => () => {} },
    onMutated: (sid) => { mutated.push(sid) },
    onError: (msg) => { errors.push(msg) },
    resubscribeDelayMs: 25,
  })
  try {
    await flush()
    assert.equal(followCount, 1)
    // 负控：流保持打开超过去抖时间 → 绝不多余重订
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(followCount, 1, '负控：流仍打开时不得触发多余重订')
    // clean end 优雅关闭第一条流
    closeFirstStream?.()
    await new Promise(resolve => setTimeout(resolve, 80))
    assert.equal(followCount, 2, 'BUG-823：clean end 后同会话在屏必须自动去抖重订')
    assert.deepEqual(mutated, [S1], 'BUG-823：重订后的第 2 条流应能收到后续 live 写回执')
    assert.deepEqual(errors, [], 'clean end 不应触发 console.error')
  } finally {
    dispose()
  }

  // 负控/邻接：流抛错时只记一次 onError，不陷入紧密自旋重订；session 切换仍可重订
  let errAttempts = 0
  const errMsgs: string[] = []
  const errListeners = new Set<() => void>()
  let activeSid = S1
  const errFollow = async function* (_target: FollowTarget, signal: AbortSignal): AsyncGenerator<JournalFrame> {
    errAttempts += 1
    yield { kind: 'history', events: [] }
    if (errAttempts === 1) throw new Error('stream failed')
    await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
  }
  const errDispose = watchMethodLibraryMutations({
    follow: errFollow,
    mounted: {
      getSnapshot: () => activeSid,
      subscribe: (l) => { errListeners.add(l); return () => { errListeners.delete(l) } },
    },
    onMutated: () => {},
    onError: (msg) => { errMsgs.push(msg) },
    resubscribeDelayMs: 25,
  })
  try {
    await new Promise(resolve => setTimeout(resolve, 60))
    assert.equal(errAttempts, 1, '负控：error 路径不得无界自动自旋重订')
    assert.equal(errMsgs.length, 1, '负控：error 路径必须恰记一次 error')
    activeSid = S2
    for (const l of errListeners) l()
    await flush()
    assert.equal(errAttempts, 2, '会话切换后仍可正常重订')
  } finally {
    errDispose()
  }
})

// 负例留证 2026-12-20：BUG-888——watchMethodLibraryMutations 的 clean-end 分支无退避无上限，
// 对流立即结束的 follow 每 150ms（测试用 1ms）无限重订；修复后指数退避并在 max 次后停止。
test('BUG-888 mutation watcher clean-end：有界重订，额度耗尽后停止；切会话重新武装', async () => {
  let followCount = 0
  let activeSession = S1
  const listeners = new Set<() => void>()
  const follow = async function* (_target: FollowTarget, _signal: AbortSignal): AsyncGenerator<JournalFrame> {
    followCount += 1
    yield { kind: 'history', events: [] }
  }
  const dispose = watchMethodLibraryMutations({
    follow,
    mounted: {
      getSnapshot: () => activeSession,
      subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    },
    onMutated: () => {},
    resubscribeDelayMs: 1,
  })
  try {
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal(followCount, 6, '初次 + 5 次重订后必须停（默认 maxCleanEndResubscribes=5）')
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.equal(followCount, 6, 'cap 之后同会话 mounted 事件也不得再点火')
    activeSession = S2
    for (const listener of listeners) listener()
    await new Promise(resolve => setTimeout(resolve, 10))
    assert.ok(followCount > 6, '切会话必须重新武装 watcher（负控：正常重连仍工作）')
  } finally {
    dispose()
  }
})
