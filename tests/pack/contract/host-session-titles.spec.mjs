// host-session-titles.spec.mjs — BUG-514 Host 半插件无「未命名」和解契约（冷缓存自愈 + 非空无标题补写 + turn/end 活会话兜底）。
//
// 负例留证 2026-12-03：BUG-514——移除 src/index.ts 中 sessionQuery/sessionProjectionCache 冷和解与
// sessionTitle turn/end 兜底后，缺 cache 的 s-titled/s-blank 与无标题 s-untitled-turn 均未被修复/推送红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { apply, inject } from '../../../packages/deep-research-pack/src/index.ts'

function flushAsync() {
  return new Promise((resolve) => setTimeout(resolve, 25))
}

test('BUG-514 host-session-titles ①：冷缓存缺失时用 coldSnapshot 恢复标题与 blank 判定，非空无标题持久化补写并推送 api-session/added', async () => {
  const ctx = new Context()
  try {
    const records = [
      // ① 缓存缺失、日志已有 session/title（如 session-ad99c7ef / e2e00001）
      {
        header: { id: 's-cached-miss-titled', formatVersion: 4, createdAt: 1000, cwd: '/ws/research-workspace', agentPreset: 'lead' },
        formatStatus: 'current',
      },
      // ② 缓存缺失、零回合空壳（seq<=3）→ coldSnapshot 标 blank: true，绝不 rename、绝不误报未命名
      {
        header: { id: 's-blank-shell', formatVersion: 4, createdAt: 2000, cwd: '/ws/research-workspace', agentPreset: 'lead' },
        formatStatus: 'current',
      },
      // ③ 非空（turn/start 已跑）却缺 session/title → coldSnapshot + rename 补标题并推 api-session/added
      {
        header: { id: 's-untitled-turn', formatVersion: 4, createdAt: 3000, cwd: '/ws/research-workspace', agentPreset: 'analyst' },
        formatStatus: 'current',
      },
    ]
    const inspectedById = {
      's-cached-miss-titled': {
        meta: records[0].header,
        inheritedEventCount: 0,
        events: [
          { type: 'session', version: 4 },
          { type: 'user/message', seq: 0, data: { content: [{ type: 'text', text: '问题' }] } },
          { type: 'session/title', seq: 1, data: { title: 'E2E 审查缺省' } },
          { type: 'turn/start', seq: 2 },
        ],
      },
      's-blank-shell': {
        meta: records[1].header,
        inheritedEventCount: 0,
        events: [{ type: 'session', version: 4 }, { type: 'permission/preset', seq: 0 }],
      },
      's-untitled-turn': {
        meta: records[2].header,
        inheritedEventCount: 0,
        events: [
          { type: 'session', version: 4 },
          { type: 'agent/inbox/spliced', seq: 1, data: { inserted: [{ content: [{ type: 'text', text: '团队任务启动指令' }] }] } },
          { type: 'turn/start', seq: 2 },
          { type: 'turn/end', seq: 3 },
        ],
      },
    }

    const cacheStore = new Map()
    const coldCalls = []
    const renamed = []
    const addedEvents = []

    /** @type {any} */
    const rawCtx = ctx
    rawCtx.on('api-session/added', (summary) => addedEvents.push(summary))
    ctx.provide('sessionQuery', { listSessions: async () => records })
    ctx.provide('sessionProjectionCache', {
      cachedSnapshot: (header) => cacheStore.get(header.id),
      coldSnapshot: (meta, _inherited, events) => {
        coldCalls.push(meta.id)
        const hasTurn = events.some((e) => e.type === 'turn/start')
        const titleEv = events.findLast((e) => e.type === 'session/title')
        const snap = {
          asOfSeq: events.length,
          values: {
            sessionListMetadata: { blank: !hasTurn, lastPromptAt: hasTurn ? meta.createdAt + 10 : null },
            ...(titleEv ? { title: titleEv.data.title } : {}),
          },
        }
        cacheStore.set(meta.id, snap)
        return snap
      },
    })
    ctx.provide('sessionController', {
      inspect: async (id) => inspectedById[id],
      rename: async ({ sessionId, title }) => {
        renamed.push({ sessionId, title })
        const prev = cacheStore.get(sessionId)
        cacheStore.set(sessionId, {
          asOfSeq: (prev?.asOfSeq ?? 0) + 1,
          values: { ...prev?.values, title },
        })
        return { title, seq: (prev?.asOfSeq ?? 0) + 1 }
      },
    })

    const fiber = rawCtx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.deepEqual(coldCalls, ['s-cached-miss-titled', 's-blank-shell', 's-untitled-turn'])
    assert.deepEqual(renamed, [{ sessionId: 's-untitled-turn', title: '团队任务启动指令' }])
    assert.equal(cacheStore.get('s-blank-shell')?.values?.sessionListMetadata?.blank, true)
    assert.equal(cacheStore.get('s-cached-miss-titled')?.values?.title, 'E2E 审查缺省')
    assert.deepEqual(addedEvents.map((s) => s.sessionId), ['s-cached-miss-titled', 's-untitled-turn'])
    assert.equal(addedEvents[1].projections.values.title, '团队任务启动指令')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('BUG-514 host-session-titles ②：活会话 turn/end 缺标题时兜底命名，已有标题与 subagent 均不篡改', async () => {
  const ctx = new Context()
  try {
    const liveTitles = new Map([['s-has-title', { title: '已有标题' }]])
    const liveRenames = []
    ctx.provide('sessionTitle', {
      get: (session) => liveTitles.get(session.id),
      rename: (session, title) => {
        liveRenames.push({ id: session.id, title })
        liveTitles.set(session.id, { title })
        return { title, eventSeq: 10 }
      },
    })

    /** @type {any} */
    const rawCtx = ctx
    const fiber = rawCtx.plugin({ inject: [...inject], apply })
    await fiber.await()

    // 1. 无标题 top-level 会话 turn/end → 从盘上 presets/ 读取名册标签兜底命名
    const noTitleSession = {
      id: 's-no-title',
      header: { id: 's-no-title', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'scout' },
      snapshotEvents: () => [{ type: 'user/message', data: { content: [{ type: 'image', mediaId: 'm1' }] } }, { type: 'turn/start' }],
    }
    rawCtx.emit('session/event', noTitleSession, { type: 'turn/end', seq: 3 })
    assert.deepEqual(liveRenames, [{ id: 's-no-title', title: 'Deep Research Scout · research-workspace' }])

    // 2. 已有标题会话 → 不重命名
    rawCtx.emit('session/event', {
      id: 's-has-title',
      header: { id: 's-has-title', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'lead' },
      snapshotEvents: () => [],
    }, { type: 'turn/end', seq: 4 })

    // 3. subagent 会话 → 不干涉
    rawCtx.emit('session/event', {
      id: 's-child',
      header: { id: 's-child', createdAt: 1, cwd: '/tmp/research-workspace', parentSession: 's-no-title', agentPreset: 'analyst' },
      snapshotEvents: () => [{ type: 'turn/start' }],
    }, { type: 'turn/end', seq: 2 })

    // 4. 占位「方法编辑」会话一旦切为 lead / 有 goal，turn/end 自动升级为研究课题名
    liveTitles.set('method-coach-hijack', { title: '方法编辑' })
    rawCtx.emit('session/event', {
      id: 'method-coach-hijack',
      header: { id: 'method-coach-hijack', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'method-editor' },
      snapshotEvents: () => [
        { type: 'agent-preset/selected', data: { agentPreset: 'lead' } },
        { type: 'goal/change', data: { goal: { objective: '完成「2026年工业自动化格局」研究报告' } } },
        { type: 'turn/start' },
      ],
    }, { type: 'turn/end', seq: 6 })

    // 5. 纯 method-editor 访谈会话保留「方法编辑」不动
    liveTitles.set('method-coach-pure', { title: '方法编辑' })
    rawCtx.emit('session/event', {
      id: 'method-coach-pure',
      header: { id: 'method-coach-pure', createdAt: 1, cwd: '/tmp/research-workspace', agentPreset: 'method-editor' },
      snapshotEvents: () => [{ type: 'user/message', data: { content: [{ type: 'text', text: '访谈开始' }] } }, { type: 'turn/start' }],
    }, { type: 'turn/end', seq: 4 })

    assert.equal(liveRenames.length, 2)
    assert.deepEqual(liveRenames[1], { id: 'method-coach-hijack', title: '2026年工业自动化格局' })
  } finally {
    await ctx.fiber.dispose()
  }
})

test('BUG-514 host-session-titles ③：sessionController.inspect 报历史 v4 校验错时，从多帧 zstd 原日志恢复标题与投影缓存', async () => {
  const fakeHome = mkdtempSync(join(tmpdir(), 'bug514-zstd-'))
  const prevHome = process.env.DSH_HOME
  process.env.DSH_HOME = fakeHome
  const ctx = new Context()
  try {
    const sessDir = join(fakeHome, 'sessions', '--tmp-ws--', 's-corrupt-v4')
    mkdirSync(sessDir, { recursive: true })
    const header = { id: 's-corrupt-v4', formatVersion: 4, createdAt: 4000, cwd: '/tmp/ws', agentPreset: 'lead' }
    const frame1 = zstdCompressSync(Buffer.from(JSON.stringify({ type: 'session', version: 4, id: header.id, createdAt: 4000, cwd: header.cwd }) + '\n', 'utf8'))
    const frame2 = zstdCompressSync(Buffer.from([
      JSON.stringify({ type: 'user/message', seq: 0, time: 4001, data: { content: [{ type: 'text', text: '问题' }] } }),
      JSON.stringify({ type: 'session/title', seq: 1, time: 4002, data: { title: '历史 v4 恢复标题' } }),
      JSON.stringify({ type: 'turn/start', seq: 2, time: 4003 }),
    ].join('\n') + '\n', 'utf8'))
    writeFileSync(join(sessDir, 'session.v4.jsonl.zstd'), Buffer.concat([frame1, frame2]))

    const cacheStore = new Map()
    const addedEvents = []
    /** @type {any} */
    const rawCtx = ctx
    rawCtx.on('api-session/added', (summary) => addedEvents.push(summary))
    ctx.provide('sessionQuery', { listSessions: async () => [{ header, formatStatus: 'current' }] })
    ctx.provide('sessionProjectionCache', {
      cachedSnapshot: (meta) => cacheStore.get(meta.id),
      coldSnapshot: (meta, _inherited, events) => {
        const titleEv = events.findLast((e) => e.type === 'session/title')
        const hasTurn = events.some((e) => e.type === 'turn/start')
        const snap = {
          asOfSeq: events.length,
          values: {
            sessionListMetadata: { blank: !hasTurn, lastPromptAt: hasTurn ? 4003 : null },
            ...(titleEv ? { title: titleEv.data.title } : {}),
          },
        }
        cacheStore.set(meta.id, snap)
        return snap
      },
    })
    ctx.provide('sessionController', {
      inspect: async () => { throw new Error('SESSION_QUERY_CORRUPT_SESSION') },
      rename: async () => { throw new Error('should not call remote rename on corrupt log') },
    })

    const fiber = rawCtx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.equal(cacheStore.get('s-corrupt-v4')?.values?.title, '历史 v4 恢复标题')
    assert.deepEqual(addedEvents.map((s) => s.sessionId), ['s-corrupt-v4'])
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
  const warnings = []
  assert.equal(readRawSessionFallback('missing-session', { onWarn: (msg, detail) => warnings.push({ msg, detail }) }), undefined)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0].msg, /sessions root unavailable/)

  const customHome = mkdtempSync(join(tmpdir(), 'bug514-dsh-home-path-'))
  const ctx = new Context()
  try {
    const sessDir = join(customHome, 'sessions', '--tmp-ws--', 's-custom-home')
    mkdirSync(sessDir, { recursive: true })
    const header = { id: 's-custom-home', formatVersion: 4, createdAt: 5000, cwd: '/tmp/ws', agentPreset: 'lead' }
    writeFileSync(join(sessDir, 'session.v4.jsonl'), [
      JSON.stringify({ type: 'session', version: 4, id: header.id, createdAt: 5000, cwd: header.cwd }),
      JSON.stringify({ type: 'session/title', seq: 0, time: 5001, data: { title: 'dshHomePath 隔离恢复' } }),
      '{bad-json-line',
      JSON.stringify({ type: 'turn/start', seq: 1, time: 5002 }),
    ].join('\n') + '\n')

    const cacheStore = new Map()
    const hostWarns = []
    let listCalls = 0
    const rawCtx = /** @type {any} */ (ctx)
    rawCtx.logger = { warn: (m) => hostWarns.push(String(m)), info: () => {} }
    const provideQuery = () => rawCtx.plugin({
      name: 'test-session-query',
      apply(subCtx) {
        subCtx.provide('sessionQuery', {
          listSessions: async () => {
            listCalls += 1
            return [{ header, formatStatus: 'current' }]
          },
        })
      },
    })
    let queryFiber = provideQuery()
    await queryFiber.await()
    ctx.provide('dshHomePath', (...segments) => join(customHome, ...segments))
    ctx.provide('sessionProjectionCache', {
      cachedSnapshot: (meta) => cacheStore.get(meta.id),
      coldSnapshot: (meta, _inherited, events) => {
        const titleEv = events.findLast((e) => e.type === 'session/title')
        const snap = {
          asOfSeq: events.length,
          values: {
            sessionListMetadata: { blank: false, lastPromptAt: 5002 },
            ...(titleEv ? { title: titleEv.data.title } : {}),
          },
        }
        cacheStore.set(meta.id, snap)
        return snap
      },
    })
    ctx.provide('sessionController', {
      inspect: async () => { throw new Error('SESSION_QUERY_CORRUPT_SESSION') },
      rename: async () => { throw new Error('should not rename') },
    })

    const fiber = rawCtx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await flushAsync()

    assert.equal(listCalls, 1)
    assert.equal(cacheStore.get('s-custom-home')?.values?.title, 'dshHomePath 隔离恢复')
    assert.ok(hostWarns.some((w) => w.includes('malformed JSONL lines')), '损坏 JSONL 行须产生诊断 warn')

    // 重载 sessionQuery 服务时，effect 重挂不得被 stale started 锁死
    cacheStore.clear()
    await queryFiber.dispose()
    queryFiber = provideQuery()
    await queryFiber.await()
    await flushAsync()
    assert.equal(listCalls, 2)
    assert.equal(cacheStore.get('s-custom-home')?.values?.title, 'dshHomePath 隔离恢复')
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
  const safeTypes = new Set(safe.map((e) => e.type))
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
    assert.ok(recovered.events.some((e) => e.type === 'deliverables/presented'), 'BUG-589：skippable frame 之后的第二帧必须成功解压恢复')
  } finally {
    rmSync(fakeHome, { recursive: true, force: true })
  }
})
