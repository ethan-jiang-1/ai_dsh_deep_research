// host-session-titles.spec.ts — BUG-514 Host 半插件无「未命名」和解契约（冷缓存自愈 + 非空无标题补写 + turn/end 活会话兜底）。
//
// 负例留证 2026-12-03：BUG-514——移除 src/index.ts 中 sessionQuery/sessionProjectionCache 冷和解与
// sessionTitle turn/end 兜底后，缺 cache 的 s-titled/s-blank 与无标题 s-untitled-turn 均未被修复/推送红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import {
  type Session,
  type SessionEvent,
  type SessionHeader,
  SessionLogOffset,
  SessionSeq,
} from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { SessionSummary } from '../../../vendor/dsh/packages/api/session-controller/src/types.ts'
import type { ProjectionSnapshot } from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import type { ReadonlySessionData, SessionData, SessionDataReadOptions, SessionDataWriteOptions } from '../../../vendor/dsh/packages/core/session-data/src/data.ts'
import type { TodoItem } from '../../../vendor/dsh/packages/todo/tool-todo/src/types.ts'
import type { SessionRecord } from '../../../vendor/dsh/packages/session-query/session-query/src/index.ts'
import type {} from '../../../vendor/dsh/packages/session/session-projection-cache/src/index.ts'
import type {} from '../../../vendor/dsh/packages/session/session-title/src/index.ts'
import { AttachmentId } from '../../../vendor/dsh/packages/attachment/attachment/src/index.ts'
import { sessionListMetadataDefinition } from '../../../vendor/dsh/packages/session-query/session-query/src/list-metadata.ts'
import { titleProjectionDefinition } from '../../../vendor/dsh/packages/session/session-title/src/index.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/index.ts'
import { toSessionEvents } from '../../../packages/deep-research-pack/src/host/dsh-seam.ts'
import type { SessionEventLike, SessionHeaderLike } from '../../../packages/deep-research-pack/src/session-title-fallback.ts'
import { createDshHostBench, createUserMessage, SessionId } from '../dsh-host-bench-helpers.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

function mockHeader(fields: {
  id: string
  createdAt: number
  cwd?: string
  agentPreset?: string
  parentSession?: string
}): SessionHeader {
  return stubAs<SessionHeader>({
    id: SessionId(fields.id),
    version: 4,
    createdAt: fields.createdAt,
    ...(fields.cwd !== undefined ? { cwd: fields.cwd } : {}),
    ...(fields.agentPreset !== undefined ? { agentPreset: fields.agentPreset } : {}),
    ...(fields.parentSession !== undefined ? { parentSession: SessionId(fields.parentSession) } : {}),
  })
}

function mockSession(
  fields: Parameters<typeof mockHeader>[0],
  events: readonly SessionEventLike[],
): Session {
  const header = mockHeader(fields)
  return Object.assign(
    stubAs<Session>({
      id: header.id,
      header,
    }),
    {
      snapshotEvents: () => [...toSessionEvents(events)],
    },
  )
}

function mockTurnEndEvent(seq: number): SessionEvent {
  return {
    type: 'turn/end',
    seq: SessionSeq(seq),
    time: 1000,
    data: { turn: 1, reason: { kind: 'completed' } },
  }
}

function flushAsync() {
  return new Promise(resolve => setTimeout(resolve, 25))
}

test('BUG-514 host-session-titles ①：冷缓存缺失时用 coldSnapshot 恢复标题与 blank 判定，非空无标题持久化补写并推送 api-session/added', async () => {
  const ctx = new Context()
  try {
    const h0 = mockHeader({ id: 's-cached-miss-titled', createdAt: 1000, cwd: '/ws/research-workspace', agentPreset: 'lead' })
    const h1 = mockHeader({ id: 's-blank-shell', createdAt: 2000, cwd: '/ws/research-workspace', agentPreset: 'lead' })
    const h2 = mockHeader({ id: 's-untitled-turn', createdAt: 3000, cwd: '/ws/research-workspace', agentPreset: 'analyst' })
    const records: SessionRecord[] = [
      // ① 缓存缺失、日志已有 session/title（如 session-ad99c7ef / e2e00001）
      {
        header: h0,
        live: false,
        persisted: true,
        formatStatus: 'current',
      },
      // ② 缓存缺失、零回合空壳（seq<=3）→ coldSnapshot 标 blank: true，绝不 rename、绝不误报未命名
      {
        header: h1,
        live: false,
        persisted: true,
        formatStatus: 'current',
      },
      // ③ 非空（turn/start 已跑）却缺 session/title → coldSnapshot + rename 补标题并推 api-session/added
      {
        header: h2,
        live: false,
        persisted: true,
        formatStatus: 'current',
      },
    ]
    const inspectedById: Record<string, { meta: SessionHeader; inheritedEventCount: number; events: readonly SessionEvent[] }> = {
      's-cached-miss-titled': {
        meta: h0,
        inheritedEventCount: 0,
        events: toSessionEvents([
          { type: 'session', seq: 0 },
          { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '问题' }] } },
          { type: 'session/title', seq: 1, data: { title: 'E2E 审查缺省' } },
          { type: 'turn/start', seq: 2 },
        ]),
      },
      's-blank-shell': {
        meta: h1,
        inheritedEventCount: 0,
        events: toSessionEvents([{ type: 'session', seq: 0 }, { type: 'permission/preset', seq: 0 }]),
      },
      's-untitled-turn': {
        meta: h2,
        inheritedEventCount: 0,
        events: toSessionEvents([
          { type: 'session', seq: 0 },
          { type: 'agent/inbox/spliced', seq: 1, data: { inserted: [{ content: [{ type: 'text', text: '团队任务启动指令' }] }] } },
          { type: 'turn/start', seq: 2 },
          { type: 'turn/end', seq: 3 },
        ]),
      },
    }

    const cacheStore = new Map<string, ProjectionSnapshot>()
    const coldCalls: string[] = []
    const disposedIds: string[] = []
    const renamed: Array<{ sessionId: string; title: string }> = []
    const addedEvents: SessionSummary[] = []

    ctx.on('api-session/added', (summary) => { addedEvents.push(summary) })
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => records,
      observeSession: async (id) => {
        const entry = inspectedById[id]
        assert.ok(entry !== undefined)
        return stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
          source: 'prepared',
          header: entry.meta,
          inheritedEventCount: SessionLogOffset(entry.inheritedEventCount),
          data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({ readEvents: async () => entry.events }),
          cursor: SessionSeq(entry.events.length - 1),
          [Symbol.dispose]() { disposedIds.push(id) },
        })
      },
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: header => cacheStore.get(header.id),
      getProjections: (subject: { readonly header?: { readonly id?: string } }) => {
        const id = String(subject.header?.id)
        coldCalls.push(id)
        const entry = inspectedById[id]
        assert.ok(entry !== undefined)
        const events = entry.events
        const hasTurn = events.some(e => e.type === 'turn/start')
        const titleEv = events.findLast((e): e is Extract<(typeof events)[number], { type: 'session/title' }> => e.type === 'session/title')
        const snap: ProjectionSnapshot = {
          asOfSeq: SessionSeq(events.length),
          meta: {},
          values: {
            sessionListMetadata: { blank: !hasTurn, lastPromptAt: hasTurn ? (entry.meta.createdAt + 10) : null },
            ...(titleEv?.data?.title !== undefined ? { title: titleEv.data.title } : {}),
          },
        }
        cacheStore.set(id, snap)
        return snap
      },
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: async (id: unknown) => {
        const entry = inspectedById[String(id)]
        assert.ok(entry !== undefined)
        return { header: entry.meta } as never
      },
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async ({ sessionId, title }) => {
        renamed.push({ sessionId, title })
        const prev = cacheStore.get(sessionId)
        const seq = SessionSeq((prev?.asOfSeq ?? 0) + 1)
        const nextSnap: ProjectionSnapshot = {
          asOfSeq: seq,
          meta: {},
          values: { ...prev?.values, title },
        }
        cacheStore.set(sessionId, nextSnap)
        ctx.emit('api-session/added', stubAs<SessionSummary>({
          sessionId: SessionId(sessionId),
          agentAvailable: true,
          projections: { kind: 'sequenced', ...nextSnap },
        }))
        return stubAs<Awaited<ReturnType<Context['sessionController']['rename']>>>({ title, seq })
      },
    }))

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.deepEqual(coldCalls, ['s-cached-miss-titled', 's-blank-shell', 's-untitled-turn'])
    assert.deepEqual(disposedIds, ['s-untitled-turn'], '只有需要补标题的会话才经 observeSession 取事件；租约必须经 Symbol.dispose 释放')
    assert.deepEqual(renamed, [], 'BUG-881：冷对账不得再 sessionController.rename（会 resume 泄漏 Agent）')
    assert.equal(cacheStore.get('s-blank-shell')?.values?.sessionListMetadata?.blank, true)
    assert.equal(cacheStore.get('s-cached-miss-titled')?.values?.title, 'E2E 审查缺省')
    assert.deepEqual(addedEvents.map(s => s.sessionId), ['s-cached-miss-titled', 's-untitled-turn'])
    const secondAdded = addedEvents[1]
    assert.ok(secondAdded !== undefined)
    assert.equal(secondAdded.projections?.values?.title, '团队任务启动指令')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('BUG-514 host-session-titles ②：活会话 turn/end 缺标题时兜底命名，已有标题与 subagent 均不篡改', async () => {
  const ctx = new Context()
  try {
    type LiveTitle = NonNullable<ReturnType<Context['sessionTitle']['get']>>
    const liveTitles = new Map<string, LiveTitle>([['s-has-title', stubAs<LiveTitle>({ title: '已有标题' })]])
    const liveRenames: Array<{ id: string; title: string }> = []
    ctx.provide('sessionTitle', stubAs<Context['sessionTitle']>({
      get: session => liveTitles.get(session.id),
      rename: (session, title) => {
        liveRenames.push({ id: session.id, title })
        const snap = stubAs<LiveTitle>({ title, eventSeq: SessionSeq(10) })
        liveTitles.set(session.id, snap)
        return snap
      },
    }))

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()

    // 1. 无标题 top-level 会话 turn/end → 从盘上 presets/ 读取名册标签兜底命名
    const noTitleSession = mockSession(
      { id: 's-no-title', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'scout' },
      [{ type: 'user/message', data: { content: [{ type: 'image', mediaId: 'm1' }] } }, { type: 'turn/start' }],
    )
    ctx.emit('session/event', noTitleSession, mockTurnEndEvent(3))
    await Promise.resolve()
    assert.deepEqual(liveRenames, [{ id: 's-no-title', title: 'Deep Research Scout · research-workspace' }])

    // 2. 已有标题会话 → 不重命名
    ctx.emit('session/event', mockSession(
      { id: 's-has-title', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'lead' },
      [],
    ), mockTurnEndEvent(4))

    // 3. subagent 会话 → 不干涉
    ctx.emit('session/event', mockSession(
      { id: 's-child', createdAt: 1, cwd: '/tmp/research-workspace', parentSession: 's-no-title', agentPreset: 'analyst' },
      [{ type: 'turn/start' }],
    ), mockTurnEndEvent(2))

    // 4. 占位「方法编辑」会话一旦切为 lead / 有 goal，turn/end 自动升级为研究课题名
    liveTitles.set('method-coach-hijack', stubAs<LiveTitle>({ title: '方法编辑' }))
    ctx.emit('session/event', mockSession(
      { id: 'method-coach-hijack', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'method-editor' },
      [
        { type: 'agent-preset/selected', data: { agentPreset: 'lead' } },
        { type: 'goal/change', data: { goal: { objective: '完成「2026年工业自动化格局」研究报告' } } },
        { type: 'turn/start' },
      ],
    ), mockTurnEndEvent(6))

    // 5. 纯 method-editor 访谈会话保留「方法编辑」不动
    liveTitles.set('method-coach-pure', stubAs<LiveTitle>({ title: '方法编辑' }))
    ctx.emit('session/event', mockSession(
      { id: 'method-coach-pure', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'method-editor' },
      [{ type: 'user/message', data: { content: [{ type: 'text', text: '访谈开始' }] } }, { type: 'turn/start' }],
    ), mockTurnEndEvent(4))
    await Promise.resolve()

    assert.equal(liveRenames.length, 2)
    assert.deepEqual(liveRenames[1], { id: 'method-coach-hijack', title: '2026年工业自动化格局' })
  } finally {
    await ctx.fiber.dispose()
  }
})

test('BUG-514 host-session-titles ③：sessionQuery.observeSession 报历史 v4 校验错时，从多帧 zstd 原日志恢复标题与投影缓存', async () => {
  const fakeHome = mkdtempSync(join(tmpdir(), 'bug514-zstd-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = fakeHome
  const ctx = new Context()
  try {
    const sessDir = join(fakeHome, 'sessions', '--tmp-ws--', 's-corrupt-v4')
    mkdirSync(sessDir, { recursive: true })
    const header = mockHeader({ id: 's-corrupt-v4', createdAt: 4000, cwd: '/tmp/ws', agentPreset: 'lead' })
    const frame1 = zstdCompressSync(Buffer.from(JSON.stringify({ type: 'session', version: 4, id: header.id, createdAt: 4000, cwd: header.cwd }) + '\n', 'utf8'))
    const frame2 = zstdCompressSync(Buffer.from([
      JSON.stringify({ type: 'user/message', seq: 0, time: 4001, data: { content: [{ type: 'text', text: '问题' }] } }),
      JSON.stringify({ type: 'session/title', seq: 1, time: 4002, data: { title: '历史 v4 恢复标题' } }),
      JSON.stringify({ type: 'turn/start', seq: 2, time: 4003 }),
    ].join('\n') + '\n', 'utf8'))
    writeFileSync(join(sessDir, 'session.v4.jsonl.zstd'), Buffer.concat([frame1, frame2]))

    const addedEvents: SessionSummary[] = []
    ctx.on('api-session/added', summary => addedEvents.push(summary))
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [{ header, live: false, persisted: true, formatStatus: 'current' }],
      observeSession: async () => { throw new Error('SESSION_QUERY_CORRUPT_SESSION') },
    }))
    // 0.3.0：冷读面是 sessionProjections.getProjectionsFromCache + sessionData.open；损坏日志两路都抛错 → 走 raw fallback。
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => { throw new Error('SESSION_DATA_CORRUPT') },
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: async () => { throw new Error('SESSION_DATA_CORRUPT') },
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { throw new Error('should not call remote rename on corrupt log') },
    }))

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.deepEqual(addedEvents.map(s => s.sessionId), ['s-corrupt-v4'])
    assert.equal(addedEvents[0]?.projections?.values?.title, '历史 v4 恢复标题')
  } finally {
    await ctx.fiber.dispose()
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(fakeHome, { recursive: true, force: true })
  }
})

test('BUG-514 host-session-titles ④：优先使用 Host dshHomePath，缺 home 时绝不回落 ~/.dsh 并报 warn；service 重装重启对账', async () => {
  const { readRawSessionFallback } = await import('../../../packages/deep-research-pack/src/session-log-fallback.ts')
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const warnings: Array<{ msg: string; detail: unknown }> = []
  assert.equal(readRawSessionFallback('missing-session', { onWarn: (msg, detail) => { warnings.push({ msg, detail }) } }), undefined)
  assert.equal(warnings.length, 1)
  const firstWarning = warnings[0]
  assert.ok(firstWarning !== undefined)
  assert.match(firstWarning.msg, /sessions root unavailable/)

  const customHome = mkdtempSync(join(tmpdir(), 'bug514-dsh-home-path-'))
  const ctx = new Context()
  try {
    const sessDir = join(customHome, 'sessions', '--tmp-ws--', 's-custom-home')
    mkdirSync(sessDir, { recursive: true })
    const header = mockHeader({ id: 's-custom-home', createdAt: 5000, cwd: '/tmp/ws', agentPreset: 'lead' })
    writeFileSync(join(sessDir, 'session.v4.jsonl'), [
      JSON.stringify({ type: 'session', version: 4, id: header.id, createdAt: 5000, cwd: header.cwd }),
      JSON.stringify({ type: 'session/title', seq: 0, time: 5001, data: { title: 'dshHomePath 隔离恢复' } }),
      '{bad-json-line',
      JSON.stringify({ type: 'turn/start', seq: 1, time: 5002 }),
    ].join('\n') + '\n')

    const addedEvents: SessionSummary[] = []
    ctx.on('api-session/added', summary => addedEvents.push(summary))
    const hostWarns: string[] = []
    let listCalls = 0
    ctx.logger = stubAs<Context['logger']>({ warn: (m: unknown) => { hostWarns.push(String(m)) }, info: () => {} })
    const provideQuery = () => ctx.plugin({
      name: 'test-session-query',
      apply(subCtx: Context) {
        subCtx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
          listSessions: async () => {
            listCalls += 1
            return [{ header, live: false, persisted: true, formatStatus: 'current' }]
          },
          observeSession: async () => { throw new Error('SESSION_QUERY_CORRUPT_SESSION') },
        }))
      },
    })
    let queryFiber = provideQuery()
    await queryFiber.await()
    ctx.provide('dshHomePath', (...segments: string[]) => join(customHome, ...segments))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => { throw new Error('SESSION_DATA_CORRUPT') },
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: async () => { throw new Error('SESSION_DATA_CORRUPT') },
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { throw new Error('should not rename') },
    }))

    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.equal(listCalls, 1)
    assert.equal(addedEvents.length, 1)
    assert.equal(addedEvents[0]?.projections?.values?.title, 'dshHomePath 隔离恢复')
    assert.ok(hostWarns.some(w => w.includes('malformed JSONL lines')), '损坏 JSONL 行须产生诊断 warn')

    // 重载 sessionQuery 服务时，effect 重挂不得被 stale started 锁死
    await queryFiber.dispose()
    queryFiber = provideQuery()
    await queryFiber.await()
    await flushAsync()
    assert.equal(listCalls, 2)
    assert.equal(addedEvents.length, 2)
    assert.equal(addedEvents[1]?.projections?.values?.title, 'dshHomePath 隔离恢复')
  } finally {
    await ctx.fiber.dispose()
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(customHome, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-04：BUG-589——① decodeMultiFrameZstd 遇到 Zstd skippable frame(0x184D2A50..5F) 时直接 break，
// 丢弃后续压缩帧事件；② buildProjectionSafeEvents 过滤掉 tool/call、tool/result、deliverables/presented、agent-preset/selected、goal/change，
// 导致损坏日志冷重建后丢失研究运行态投影。
test('BUG-589 session-log-fallback：跳过 Zstd skippable 帧并保留研究投影事件（tool/call、deliverables/presented 等）', async () => {
  const { buildProjectionSafeEvents, readRawSessionFallback } = await import('../../../packages/deep-research-pack/src/session-log-fallback.ts')
  const header = { id: 's-zst-skip', formatVersion: 4, createdAt: 6000, cwd: '/tmp/ws', agentPreset: 'lead' }

  const events = [
    { type: 'agent-preset/selected', seq: 0, time: 6001, data: { agentPreset: 'lead' } },
    { type: 'goal/change', seq: 1, time: 6002, data: { goal: { objective: '评估固态电池量产进度' } } },
    { type: 'turn/start', seq: 2, time: 6003 },
    { type: 'tool/call', seq: 3, time: 6004, data: { name: 'write_file', arguments: { path: 'drt_ssb/question.md' } } },
    { type: 'tool/result', seq: 4, time: 6005, data: { toolName: 'write_file', isError: false } },
    { type: 'deliverables/presented', seq: 5, time: 6006, data: { files: [{ path: 'drt_ssb/final/v1.md' }] } },
    { type: 'turn/end', seq: 6, time: 6007 },
  ]
  const safe = buildProjectionSafeEvents(header, events, true)
  const safeTypes = new Set(safe.map(e => e.type))
  for (const requiredType of ['agent-preset/selected', 'goal/change', 'tool/call', 'tool/result', 'deliverables/presented']) {
    assert.ok(safeTypes.has(requiredType), `BUG-589：buildProjectionSafeEvents 必须保留 ${requiredType}`)
  }

  const fakeHome = mkdtempSync(join(tmpdir(), 'bug589-zstd-skip-'))
  try {
    const sessDir = join(fakeHome, 'sessions', '--tmp-ws--', header.id)
    mkdirSync(sessDir, { recursive: true })
    const frame1 = zstdCompressSync(Buffer.from(`${JSON.stringify({ type: 'session', version: 4, id: header.id, createdAt: 6000, cwd: header.cwd })}\n${JSON.stringify(events[0])}\n`))
    const skipPayload = Buffer.from('metadata-checkpoint')
    const skipHeader = Buffer.alloc(8)
    skipHeader.writeUInt32LE(0x184D2A52, 0)
    skipHeader.writeUInt32LE(skipPayload.length, 4)
    const frame2 = zstdCompressSync(Buffer.from(`${JSON.stringify(events[5])}\n`))
    writeFileSync(join(sessDir, 'session.v4.jsonl.zstd'), Buffer.concat([frame1, skipHeader, skipPayload, frame2]))

    const recovered = readRawSessionFallback(header.id, { dshHome: fakeHome })
    assert.ok(recovered !== undefined)
    assert.ok(recovered.events.some(e => e.type === 'deliverables/presented'), 'BUG-589：skippable frame 之后的第二帧必须成功解压恢复')
  } finally {
    rmSync(fakeHome, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-05：BUG-631——live turn/end 监听器在 session/event 发布栈内同步调用 sessionTitle.rename，
// 触发 Session.publicationEntry() 重入崩溃并 supersede 中止在途 LLM 命名。
// 红配方：在 session/event 内同步调用 scoped.sessionTitle.rename() → 本例红（warn 报错 + 标题未写入 / LLM 命名被中止）。
test('BUG-631 host-session-titles：真实 SessionStore + SessionTitleService 下 turn/end 异步兜底不重入崩溃，也不中止在途 LLM 命名', async () => {
  const bench = await createDshHostBench()
  try {
    const llm = bench.registerControlledLlmTitleProvider('test-llm')
    await bench.flush()

    // 场景1：image-only 首问 + turn/end → 不能同步重入崩溃，异步微任务后应落兜底标题
    const sImg = await bench.createSession('s-bug631-img', { meta: { cwd: '/tmp/ws', agentPreset: 'lead' } })
    sImg.append('user/message', createUserMessage({
      content: [{
        type: 'image',
        attachment: { attachmentId: AttachmentId('sha256:a1000000'), mediaType: 'image/png', bytes: 10, width: 100, height: 100, name: 'a1.png' },
      }],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    sImg.append('turn/start', { turn: 1 })
    sImg.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    await bench.flush()
    assert.deepEqual(bench.warns.filter(w => w.includes('live session title fallback failed')), [], '不得触发 session append 重入异常')
    assert.ok(bench.getTitle(sImg)?.title?.startsWith('Deep Research Lead'), `图消息 turn/end 后应完成兜底命名: ${bench.getTitle(sImg)?.title}`)

    // 场景2：占位「方法编辑」切换成 research 运行中触发自动 LLM 命名，turn/end 兜底不得中止在途 LLM 请求
    const sInFlight = await bench.createSession('s-bug631-inflight', { meta: { cwd: '/tmp/ws', agentPreset: 'method-editor' } })
    bench.appendCustomEvent(sInFlight, 'agent-preset/selected', { agentPreset: 'lead' })
    bench.appendCustomEvent(sInFlight, 'goal/change', { goal: { objective: '完成「量子计算」调研' } })
    sInFlight.append('user/message', createUserMessage({ content: [{ type: 'text', text: '启动研究' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
    void bench.refreshTitle(sInFlight).catch(() => {})
    await Promise.resolve()
    sInFlight.append('turn/start', { turn: 1 })
    sInFlight.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    await bench.flush()
    assert.equal(llm.abortedCount(), 0, 'turn/end 兜底不得 supersede 中止在途 LLM 命名请求')
    llm.resolveAll('LLM 自动归纳标题')
    await bench.flush()
    assert.equal(bench.getTitle(sInFlight)?.title, 'LLM 自动归纳标题', 'LLM 命名完成后应顺利生效（未被 fallback 锁死或中止）')

    // 场景3：turn/end 同步关闭/注销会话后，延迟微任务不得对已关闭会话写入标题
    const closedData = await bench.ctx.sessionData.create(SessionId('s-bug631-closed'), { cwd: '/tmp/ws', agentPreset: 'lead' })
    const sClosed = bench.sessions.prepare(closedData, { mode: 'create' })
    await closedData.flush()
    const detachClosed = bench.sessions.enter(sClosed)
    bench.sessions.announce(sClosed)
    sClosed.append('user/message', createUserMessage({
      content: [{
        type: 'image',
        attachment: { attachmentId: AttachmentId('sha256:a2000000'), mediaType: 'image/png', bytes: 10, width: 100, height: 100, name: 'a2.png' },
      }],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    sClosed.append('turn/start', { turn: 1 })
    sClosed.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    detachClosed()
    await bench.flush()
    assert.equal(bench.sessions.get(sClosed.id), undefined, 'detachClosed 应已将 sClosed 移出活 SessionStore')
    assert.equal(bench.getTitle(sClosed), undefined, '已注销/关闭会话绝不得被延迟微任务追加标题')
    assert.deepEqual(bench.warns.filter(w => w.includes('live session title fallback failed')), [], '关闭会话跳过兜底不得产生异常告警')
  } finally {
    await bench.dispose()
  }
})

// 负例留证 2026-12-05：BUG-633——buildProjectionSafeEvents 原样传递缺失 source 的旧格式 user/message，
// 触发 real coldSnapshot ZodError；且 fallback coldSnapshot 缺外层 try/catch 导致后续正常会话被跳过。
// 红配方：去掉 legacy user/message source 补齐或去掉 fallback coldSnapshot 隔离 → 本例红。
test('BUG-633 session-log-fallback & reconcileColdSessions：补齐缺失 source 的旧 user/message 且单条 fallback 失败不阻断后续对账', async () => {
  const { buildProjectionSafeEvents } = await import('../../../packages/deep-research-pack/src/session-log-fallback.ts')
  const { SessionProjectionRegistry } = await import('../../../vendor/dsh/packages/session/session-projection/src/index.ts')
  const header: SessionHeaderLike = { id: 's-legacy-633', createdAt: 1000, cwd: '/tmp/ws', agentPreset: 'lead' }
  const safe = buildProjectionSafeEvents(
    header,
    [
      { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '旧消息' }] } },
      { type: 'turn/start', seq: 1 },
    ],
    true,
  )
  const legacyUser = safe.find(e => e.type === 'user/message')
  const legacyData: unknown = legacyUser?.data
  const legacySource: unknown = typeof legacyData === 'object' && legacyData !== null ? Reflect.get(legacyData, 'source') : undefined
  assert.equal(typeof legacySource === 'object' && legacySource !== null ? Reflect.get(legacySource, 'kind') : undefined, 'user', 'buildProjectionSafeEvents 必须为缺失 source 的旧 user/message 补齐 { kind: "user" }')
  void SessionProjectionRegistry

  // 第二条健康记录即使在第一条 fallback coldSnapshot 抛错时仍须继续对账
  const ctx = new Context()
  try {
    const records: SessionRecord[] = [
      { header: mockHeader({ id: 's-bad-633', createdAt: 1000, cwd: '/ws', agentPreset: 'lead' }), live: false, persisted: true, formatStatus: 'current' },
      { header: mockHeader({ id: 's-good-633', createdAt: 2000, cwd: '/ws', agentPreset: 'lead' }), live: false, persisted: true, formatStatus: 'current' },
    ]
    const addedEvents: SessionSummary[] = []
    ctx.on('api-session/added', summary => addedEvents.push(summary))
    ctx.logger = stubAs<Context['logger']>({ warn: () => {}, info: () => {} })
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => records,
      observeSession: async (id) => {
        if (id === 's-bad-633') throw new Error('session bad 633 unreadable')
        const foundHeader = records.find(r => r.header.id === id)?.header
        return stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
          source: 'prepared',
          ...(foundHeader === undefined ? {} : { header: foundHeader }),
          inheritedEventCount: SessionLogOffset(0),
          data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({ readEvents: async () => toSessionEvents([{ type: 'turn/start', seq: 0 }]) }),
          cursor: SessionSeq(0),
          [Symbol.dispose]() {},
        })
      },
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: (subject: { readonly header?: { readonly id?: string } }) => {
        if (String(subject.header?.id) === 's-bad-633') throw new Error('fallback coldSnapshot boom')
        const snap: ProjectionSnapshot = { asOfSeq: SessionSeq(1), meta: {}, values: { sessionListMetadata: { blank: false, lastPromptAt: 2001 }, title: '好会话' } }
        return snap
      },
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: async (id: unknown) => {
        if (String(id) === 's-bad-633') throw new Error('SESSION_DATA_CORRUPT')
        const foundHeader = records.find(r => r.header.id === id)?.header
        return { header: foundHeader } as never
      },
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async ({ title }) => ({ title, seq: SessionSeq(2) }),
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.ok(addedEvents.some(e => e.sessionId === 's-good-633' && e.projections?.values?.title === '好会话'),
      '第一条会话对账失败不得阻断第二条会话对账')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-05：BUG-634——reconcileColdSessions 曾调 sessionController.rename 唤醒活会话并广播
// live 状态，随后又发 agentAvailable:false 缓存摘要覆盖（旧 BUG-634 两向告警）。
// 负例留证 2026-12-20：BUG-881——那条 rename 会 agents.resume() 永久泄漏活 Agent/写锁并把兜底钉成 user。
// 修复后冷对账不调 rename，改 sessionData.write open 直接追加 source:fallback 的 session/title，只发一次冷摘要。
test('BUG-634 BUG-881 reconcileColdSessions：不再 sessionController.rename 唤醒；写冷标题后只发一次冷摘要', async () => {
  const ctx = new Context()
  try {
    const header = mockHeader({ id: 's-bug634', createdAt: 1000, cwd: '/ws/proj', agentPreset: 'lead' })
    const emitted: Array<{ sessionId: string; agentAvailable: boolean; kind: string | undefined; title: unknown }> = []
    ctx.on('api-session/added', summary => emitted.push({ sessionId: summary.sessionId, agentAvailable: summary.agentAvailable, kind: summary.projections?.kind, title: summary.projections?.values?.title }))
    let disposed634 = 0
    let renameCalls = 0
    const appended: unknown[] = []
    const writeData = {
      header,
      seq: 2,
      inheritedEventCount: SessionLogOffset(0),
      append: (events: unknown[]) => appended.push(...events),
      flush: async () => {},
      close: async () => {},
      readonlyView: () => writeData,
    }
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [{ header, live: false, persisted: true, formatStatus: 'current' }],
      observeSession: async () => stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
        source: 'prepared',
        header,
        inheritedEventCount: SessionLogOffset(0),
        data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({
          readEvents: async () => toSessionEvents([
            { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '调研目标' }], source: { kind: 'user' } } },
            { type: 'turn/start', seq: 1 },
          ]),
        }),
        cursor: SessionSeq(1),
        [Symbol.dispose]() { disposed634 += 1 },
      }),
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => ({ asOfSeq: SessionSeq(2), meta: {}, values: { sessionListMetadata: { blank: false, lastPromptAt: 1002 } } }),
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: (async (_id: unknown, options?: { readonly mode?: string }) => (
        options?.mode === 'write' ? writeData : { header }
      )) as never,
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { renameCalls += 1; throw new Error('BUG-881：冷对账不得调用 rename') },
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.equal(disposed634, 1, 'observeSession 租约必须释放')
    assert.equal(renameCalls, 0, '冷对账不得 sessionController.rename（会 agents.resume 泄漏活 Agent）')
    assert.equal(appended.length, 1)
    const event = appended[0] as { type?: string; data?: { title?: string; messageSeqs?: unknown; source?: { kind?: string } } }
    assert.equal(event.type, 'session/title')
    assert.equal(event.data?.title, '调研目标')
    assert.deepEqual(event.data?.messageSeqs, [0])
    assert.equal(event.data?.source?.kind, 'fallback', '兜底标题必须是 fallback 可替换源，不得钉死 user')
    assert.deepEqual(emitted, [{ sessionId: 's-bug634', agentAvailable: false, kind: 'cached', title: '调研目标' }],
      `只发一次冷摘要，不得 rename 唤醒 live 后被二次覆盖: ${JSON.stringify(emitted)}`)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-16：BUG-813（2026-12-28 更新）——去掉 migration-required 低格式 ['title'] 零 open 分支则 s-lower-fmt 被 open（红）；
// 退回只判 snapshot === undefined 则 current 缺 researchRun 的 s-partial-fmt 漏补（红）；还原 → 绿。
test('BUG-813：migration-required 走低格式 [title] 零 open；current 缺 researchRun 部分缓存仍须冷折补齐', async () => {
  const ctx = new Context()
  try {
    const hLower = mockHeader({ id: 's-lower-fmt', createdAt: 1000, cwd: '/ws/proj', agentPreset: 'lead' })
    const hPartial = mockHeader({ id: 's-partial-fmt', createdAt: 1500, cwd: '/ws/proj', agentPreset: 'lead' })
    const hMiss = mockHeader({ id: 's-miss-fmt', createdAt: 2000, cwd: '/ws/proj', agentPreset: 'lead' })
    const openCalls: string[] = []
    const lowerKeyCalls: Array<readonly string[] | undefined> = []
    const infos: string[] = []
    Object.assign(ctx, {
      logger: {
        info: (m: string) => infos.push(m),
        warn: () => {},
      },
    })
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [
        { header: hLower, live: false, persisted: true, formatStatus: 'migration-required' },
        { header: hPartial, live: false, persisted: true, formatStatus: 'current' },
        { header: hMiss, live: false, persisted: true, formatStatus: 'current' },
      ],
      observeSession: async id => stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
        source: 'prepared',
        header: id === hLower.id ? hLower : (id === hPartial.id ? hPartial : hMiss),
        inheritedEventCount: SessionLogOffset(0),
        data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({
          readEvents: async () => toSessionEvents([
            { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '问题' }], source: { kind: 'user' } } },
            { type: 'session/title', seq: 1, data: { title: '未命中补读标题' } },
            { type: 'turn/start', seq: 2 },
          ]),
        }),
        cursor: SessionSeq(2),
        [Symbol.dispose]() {},
      }),
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: (header, keys, options) => {
        if (options?.acceptLowerFormatVersion === true) {
          lowerKeyCalls.push(keys === undefined ? undefined : [...keys])
        }
        if (header.id === hLower.id && options?.acceptLowerFormatVersion === true) {
          return {
            asOfSeq: SessionSeq(2),
            meta: {},
            values: { title: '低格式缓存标题', sessionListMetadata: { blank: false, lastPromptAt: 1001 } },
          }
        }
        if (header.id === hPartial.id && options?.acceptLowerFormatVersion !== true) {
          return {
            asOfSeq: SessionSeq(2),
            meta: {},
            values: { title: '部分缓存缺 researchRun', agentPreset: 'lead', sessionListMetadata: { blank: false, lastPromptAt: 1501 } },
          }
        }
        return undefined
      },
      getProjections: () => ({
        asOfSeq: SessionSeq(2),
        meta: {},
        values: { title: '未命中补读标题', sessionListMetadata: { blank: false, lastPromptAt: 2001 } },
      }),
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    type OpenStubOptions = SessionDataWriteOptions | SessionDataReadOptions
    function openStub(id: SessionId, options: SessionDataWriteOptions): Promise<SessionData>
    function openStub(id: SessionId, options: SessionDataReadOptions): Promise<ReadonlySessionData>
    function openStub(
      id: SessionId,
      options: OpenStubOptions,
    ): Promise<SessionData | ReadonlySessionData> {
      openCalls.push(String(id))
      if (options.mode === 'write') return Promise.reject(new Error('BUG-813 must not write-open'))
      return Promise.resolve(stubAs<ReadonlySessionData>({
        header: id === hLower.id ? hLower : (id === hPartial.id ? hPartial : hMiss),
      }))
    }
    ctx.provide('sessionData', stubAs<Context['sessionData']>({ open: openStub }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async ({ title }) => ({ title, seq: SessionSeq(3) }),
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.deepEqual(lowerKeyCalls, [['title']], 'BUG-813：migration-required 低格式缓存只允许读 [title]')
    assert.deepEqual(openCalls, ['s-partial-fmt', 's-miss-fmt'], 'BUG-813：migration-required 零 open，current 缺 researchRun 与完全 miss 均须冷折补齐')
    assert.ok(infos.some(line => /folded=2\b/.test(line) && !/warmed=/.test(line)), `BUG-813：冷对账日志应如实报告 folded=2（实际：${JSON.stringify(infos)}）`)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-16：BUG-814——把 coldSnapshotFromEvents 里 source.kind === 'user' 过滤去掉 →
// emitted[0].updatedAt 被 time-context(9500) 抬高而非 4001（红）；还原 → 绿。
test('BUG-814：coldSnapshotFromEvents 的 lastPromptAt 与官方 sessionListMetadata 一致（忽略非人类 user/message）', async () => {
  const ctx = new Context()
  try {
    const hDrift = mockHeader({ id: 's-drift-814', createdAt: 4000, cwd: '/ws/proj', agentPreset: 'lead' })
    const rawEvents = toSessionEvents([
      { type: 'user/message', seq: 0, time: 4001, data: { content: [{ type: 'text', text: '人类问题' }], source: { kind: 'user' } } },
      { type: 'session/title', seq: 1, time: 4002, data: { title: '真实标题' } },
      { type: 'turn/start', seq: 2, time: 4003, data: { turn: 1 } },
      { type: 'turn/end', seq: 3, time: 4004, data: { turn: 1, reason: { kind: 'completed' } } },
      { type: 'user/message', seq: 4, time: 9000, data: { content: [{ type: 'text', text: 'hook 提醒' }], source: { kind: 'hook' } } },
      { type: 'user/message', seq: 5, time: 9500, data: { content: [{ type: 'text', text: 'time-context' }], source: { kind: 'time-context' } } },
    ])
    // 官方 fold 作为黄金基准
    let officialMeta: { readonly blank: boolean; readonly lastPromptAt: number | null } = sessionListMetadataDefinition.init()
    let officialTitle: string | null = titleProjectionDefinition.init()
    for (const ev of rawEvents) {
      officialMeta = sessionListMetadataDefinition.apply(officialMeta, ev)
      officialTitle = titleProjectionDefinition.apply(officialTitle, ev)
    }
    assert.equal(officialMeta.lastPromptAt, 4001)

    const emitted: Array<{ sessionId: string; updatedAt: number; title: unknown }> = []
    ctx.on('api-session/added', s => emitted.push({ sessionId: s.sessionId, updatedAt: s.updatedAt, title: s.projections?.values?.title }))
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [{ header: hDrift, live: false, persisted: true, formatStatus: 'current' }],
      observeSession: async () => stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
        source: 'prepared',
        header: hDrift,
        inheritedEventCount: SessionLogOffset(0),
        data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({
          readEvents: async () => rawEvents,
        }),
        cursor: SessionSeq(5),
        [Symbol.dispose]() {},
      }),
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: async () => { throw new Error('SESSION_DATA_CORRUPT') },
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async ({ title }) => ({ title, seq: SessionSeq(6) }),
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.deepEqual(emitted, [{ sessionId: 's-drift-814', updatedAt: 4001, title: officialTitle }],
      `BUG-814：fallback 冷摘要 updatedAt 必须对齐官方 lastPromptAt=${officialMeta.lastPromptAt}，不得被非人类 user/message 抬高`)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-881——reconcileColdSessions 用 getProjections(data, undefined) 折冷会话后
// 不写 sessionProjectionCache（读操作没有写副作用，单测 mock 掩盖），并把 summary:false 投影（todos 等）
// 一并塞进 api-session/added 的 SessionSummary。修复后经官方 cache.write 落行，且 summary 只带 summaryKeys()。
test('BUG-881 冷 fold 写 sessionProjectionCache；summary 过滤 summary:false 投影', async () => {
  const ctx = new Context()
  try {
    const header = mockHeader({ id: 's-bug881-cache', createdAt: 1000, cwd: '/ws/proj', agentPreset: 'lead' })
    const added: SessionSummary[] = []
    ctx.on('api-session/added', summary => added.push(summary))
    const data = { header, inheritedEventCount: SessionLogOffset(0), seq: 2, readonlyView: () => data, getStates: () => ({}) }
    const snapshot: ProjectionSnapshot = {
      asOfSeq: SessionSeq(2),
      meta: {},
      values: {
        title: '缓存行测试',
        sessionListMetadata: { blank: false, lastPromptAt: 1001 },
        agentPreset: 'lead',
        // The summary-exclusion marker is type-only and does not exist on runtime values.
        todos: ([{ content: 'Test task', status: 'pending' }] satisfies TodoItem[]) as NonNullable<ProjectionSnapshot['values']['todos']>,
      },
    }
    const writes: unknown[] = []
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [{ header, live: false, persisted: true, formatStatus: 'current' }],
      observeSession: async () => { throw new Error('cache 命中/折叠路径不应 observe') },
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => ({ ...snapshot, asOfSeq: SessionSeq(2) }),
      summaryKeys: () => new Set(['title', 'sessionListMetadata', 'agentPreset', 'researchRun']),
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: (async () => data) as never,
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { throw new Error('BUG-881：冷对账不得 rename/resume') },
    }))
    ctx.provide('sessionProjectionCache', stubAs<Context['sessionProjectionCache']>({
      write: async (subject) => { writes.push(subject) },
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.equal(writes.length, 1, 'fold 后必须调用 sessionProjectionCache.write 落缓存行')
    const subject = writes[0] as { header?: { id?: string }; readonlyView?: () => unknown }
    assert.equal(subject.header?.id, 's-bug881-cache')
    assert.equal(subject.readonlyView?.(), data, '缓存写 subject 必须引冷读 data，走同一 state 快照')
    assert.equal(added.length, 1)
    const summaryValues = added[0]?.projections?.values as Record<string, unknown> | undefined
    assert.equal(summaryValues?.todos, undefined, 'summary:false 的 todos 不得泄进 api-session/added')
    assert.equal(added[0]?.projections?.values?.title, '缓存行测试')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-21：BUG-943——coldSnapshotFromEvents 只读 header.agentPreset，忽略 agent-preset/selected；
// header method-editor + selected lead 的冷会话摘要仍报 method-editor，占位标题「方法编辑」永不升级。
test('BUG-943：coldSnapshotFromEvents 折叠 agent-preset/selected（last wins），冷摘要 preset 与占位标题随之升级', async () => {
  const ctx = new Context()
  try {
    const hSelected = mockHeader({ id: 's-bug943-selected', createdAt: 1000, cwd: '/ws/research-workspace', agentPreset: 'method-editor' })
    const hNoSelected = mockHeader({ id: 's-bug943-header', createdAt: 2000, cwd: '/ws/research-workspace', agentPreset: 'method-editor' })
    const selectedEvents = toSessionEvents([
      { type: 'user/message', seq: 0, time: 1100, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '帮我研究工业自动化' }] } },
      { type: 'session/title', seq: 1, time: 1150, data: { title: '方法编辑', messageSeqs: [], source: { kind: 'user' } } },
      { type: 'agent-preset/selected', seq: 2, time: 1200, data: { agentPreset: 'lead' } },
      { type: 'turn/start', seq: 3, time: 1300, data: { turn: 1 } },
    ])
    const headerOnlyEvents = toSessionEvents([
      { type: 'user/message', seq: 0, time: 2100, data: { source: { kind: 'user' }, content: [{ type: 'text', text: '另一段问题' }] } },
      { type: 'session/title', seq: 1, time: 2150, data: { title: '方法编辑', messageSeqs: [], source: { kind: 'user' } } },
      { type: 'turn/start', seq: 2, time: 2300, data: { turn: 1 } },
    ])
    const added: SessionSummary[] = []
    ctx.on('api-session/added', summary => added.push(summary))
    const appended: unknown[] = []
    const writeDataOf = (header: SessionHeader) => {
      const writeData = {
        header,
        seq: 4,
        inheritedEventCount: SessionLogOffset(0),
        append: (events: unknown[]) => appended.push(...events),
        flush: async () => {},
        close: async () => {},
        readonlyView: () => writeData,
      }
      return writeData
    }
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [
        { header: hSelected, live: false, persisted: true, formatStatus: 'current' },
        { header: hNoSelected, live: false, persisted: true, formatStatus: 'current' },
      ],
      observeSession: async id => stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
        source: 'prepared',
        header: id === hSelected.id ? hSelected : hNoSelected,
        inheritedEventCount: SessionLogOffset(0),
        data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({
          readEvents: async () => (id === hSelected.id ? selectedEvents : headerOnlyEvents),
        }),
        cursor: SessionSeq(3),
        [Symbol.dispose]() {},
      }),
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => ({ asOfSeq: SessionSeq(4), meta: {}, values: { sessionListMetadata: { blank: false, lastPromptAt: 1100 } } }),
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: (async (id: unknown, options?: { readonly mode?: string }) => {
        if (options?.mode === 'write') return writeDataOf(id === hSelected.id ? hSelected : hNoSelected)
        throw new Error('v4 validation failed')
      }) as never,
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { throw new Error('BUG-943：冷对账不得 rename') },
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()

    const byId = new Map(added.map(summary => [String(summary.sessionId), summary]))
    const selected = byId.get('s-bug943-selected')
    assert.equal(selected?.projections?.values?.agentPreset, 'lead', 'selected lead 必须覆盖 header method-editor')
    assert.equal(selected?.projections?.values?.title, '帮我研究工业自动化', '占位标题必须升级为派生研究标题')
    assert.equal(appended.length, 1, '仅 selected 会话写一条 fallback session/title')
    const written = appended[0] as { type?: string; data?: { title?: string; source?: { kind?: string } } }
    assert.equal(written.type, 'session/title')
    assert.equal(written.data?.title, '帮我研究工业自动化')
    assert.equal(written.data?.source?.kind, 'fallback')

    const headerOnly = byId.get('s-bug943-header')
    assert.equal(headerOnly?.projections?.values?.agentPreset, 'method-editor', '负控：无 selected 时仍用 header')
    assert.equal(headerOnly?.projections?.values?.title, '方法编辑', '负控：无 selected 的占位标题不升级')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1022 — reconcileColdSessions 跳过 migration-required 的 write-open，不强行迁移旧版。
test('BUG-1022 reconcileColdSessions：formatStatus=migration-required 跳过 write-open 且不触发磁盘迁移', async () => {
  const ctx = new Context()
  try {
    const header = mockHeader({ id: 's-mig-1022', createdAt: 1000, cwd: '/ws/proj', agentPreset: 'lead' })
    let writeOpens = 0
    ctx.provide('sessionQuery', stubAs<Context['sessionQuery']>({
      listSessions: async () => [{ header, live: false, persisted: true, formatStatus: 'migration-required' }],
      observeSession: async () => stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>>({
        source: 'prepared',
        header,
        inheritedEventCount: SessionLogOffset(0),
        data: stubAs<Awaited<ReturnType<Context['sessionQuery']['observeSession']>>['data']>({
          readEvents: async () => toSessionEvents([
            { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '\u001b[31m旧会话问题\u001b[0m' }], source: { kind: 'user' } } },
            { type: 'turn/start', seq: 1 },
          ]),
        }),
        cursor: SessionSeq(1),
        [Symbol.dispose]() {},
      }),
    }))
    ctx.provide('sessionProjections', stubAs<Context['sessionProjections']>({
      getProjectionsFromCache: () => undefined,
      getProjections: () => ({ asOfSeq: SessionSeq(2), meta: {}, values: { sessionListMetadata: { blank: false, lastPromptAt: 1001 } } }),
      register: async () => ({ stateOf: () => ({}), readerFor: () => () => ({}), dispose: async () => {} }),
    }))
    ctx.provide('sessionData', stubAs<Context['sessionData']>({
      open: (async (_id: unknown, options?: { readonly mode?: string }) => {
        if (options?.mode === 'write') writeOpens += 1
        return { header }
      }) as never,
    }))
    ctx.provide('sessionController', stubAs<Context['sessionController']>({
      rename: async () => { throw new Error('must not rename') },
    }))
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    assert.equal(writeOpens, 0, 'migration-required 会话绝不得 write-open（会触发 vendor V4 自动迁移）')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1023 — buildProjectionSafeEvents 保留 session/end-seed { inherited: true }。
test('BUG-1023 buildProjectionSafeEvents：保留 session/end-seed 以便 ownSessionEventsOf 正常切分', async () => {
  const { buildProjectionSafeEvents } = await import('../../../packages/deep-research-pack/src/session-log-fallback.ts')
  const { ownSessionEventsOf } = await import('../../../packages/deep-research-pack/src/lib/events/journal-wire.ts')
  const header: SessionHeaderLike = { id: 's-fork-1023', createdAt: 1000, cwd: '/ws', agentPreset: 'lead' }
  const safe = buildProjectionSafeEvents(
    header,
    [
      { type: 'user/message', seq: 0, time: 1001, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'parent' }] } },
      { type: 'session/end-seed', seq: 1, time: 1002, data: { inherited: true } },
      { type: 'user/message', seq: 2, time: 1003, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'child' }] } },
    ],
    true,
  )
  assert.ok(safe.some(e => e.type === 'session/end-seed'), 'buildProjectionSafeEvents 必须保留 session/end-seed')
  const own = ownSessionEventsOf(safe, { isSeeded: true })
  assert.ok(own.some(e => (e as { type?: string }).type === 'user/message'), '经 ownSessionEventsOf 后须保留子会话事件')
})

// 负例留证 2026-12-22：BUG-1024 — agent-preset/selected 切入 lead 时对称开启 agentTeams（除非显式 team/mode:false）。
test('BUG-1024 host：空白会话 agent-preset/selected 切入 lead 时对称开启 agentTeams', async () => {
  const ctx = new Context()
  try {
    const enabledMap = new Map<string, boolean>()
    const session = mockSession(
      { id: 's-switch-1024', createdAt: 1000, cwd: '/ws', agentPreset: 'standard' },
      [],
    )
    const agent = { id: session.id, session }
    ctx.provide('agents', stubAs<Record<string, unknown>>({ get: (id: unknown) => (id === session.id ? agent : undefined) }))
    ctx.provide('agentTeams', {
      isEnabled: (a: unknown) => enabledMap.get(String((a as { id?: unknown }).id)) === true,
      setEnabled: async (a: unknown, flag: boolean) => { enabledMap.set(String((a as { id?: unknown }).id), flag) },
    })
    await ctx.plugin({ inject: [...inject], apply }).await()
    await flushAsync()
    ctx.emit('agent-preset/selected' as never, session.id, 'lead')
    await flushAsync()
    assert.equal(enabledMap.get(String(session.id)), true, '空白 standard 会话切入 lead 必须开启 agentTeams')
  } finally {
    await ctx.fiber.dispose()
  }
})
