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

test('loading 期间 set/unset/clear 不发 command（防首帧误写）', async () => {
  const { store, state } = harness({
    files: { s1: JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }) },
    entries: { s1: [{ type: 'file', name: DEFAULTS }] },
  })
  assert.equal(store.getSnapshot(S1).phase, 'loading')
  await store.setPatch(S1, { effort: 'standard' })
  await store.unset(S1, ['effort'])
  await store.clear(S1)
  assert.equal(state.commands.length, 0)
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
