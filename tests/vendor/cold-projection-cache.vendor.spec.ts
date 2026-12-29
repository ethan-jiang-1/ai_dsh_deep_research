// cold-projection-cache.vendor.spec.ts — 真实 DSH W2 栈下冷会话投影缓存对账契约测试（先红后绿）。
//
// 装配真实 Storage + storage-json + storage-domain + SessionStore + JsonlPersistence +
// PersistedSessionDataService + SessionProjectionRegistry + SessionProjectionCache +
// title / sessionListMetadata / agentPreset 官方投影单元 + pack Host apply。
// 覆盖 8 类边界：
//   1) 过期 researchRun.ver === 1 部分缓存命中 → 冷折升级至 ver === 2 落盘并推送经 summaryKeys() 过滤的 api-session/added；
//   2) 负对照：满血 ver === 2 缓存 → 0 次 sessionData.open、0 次 cache.write；
//   3) 同记录内 meta.researchRun.seq < maxSiblingSeq 滞后 → 冷折补齐升级；
//   4) 预设切换 standard → lead（冻结 header.agentPreset === 'standard'，缓存 agentPreset === 'lead'）→ 冷折升级；
//   5) 外部 standard 会话含第三方插件缓存行 → 0 次 open、0 次 cache.write、第三方行完好保留；
//   6) 中断回合（openRead 补入非持久 closers，seq > persistedEventCount）→ 推 api-session/added 但 0 次 cache.write；
//   7) appReady 启动栅栏 → 未 commit 前不读不写缓存，commit 后再对账；
//   8) origin: 'rewind'（带 parentSession）照常对账，origin: 'subagent' / 'side' 跳过。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import {
  SESSION_FORMAT_VERSION,
  SessionId,
  SessionLogOffset,
  SessionSeq,
  type SessionHeader,
} from '../../vendor/dsh/packages/core/session/src/index.ts'
import SessionStore from '../../vendor/dsh/packages/core/session-store/src/index.ts'
import SessionProjectionRegistry from '../../vendor/dsh/packages/session/session-projection/src/index.ts'
import Storage from '../../vendor/dsh/packages/storage/storage/src/index.ts'
import {
  apply as storageJsonApply,
  Config as storageJsonConfig,
  inject as storageJsonInject,
  name as storageJsonName,
} from '../../vendor/dsh/packages/storage/storage-json/src/index.ts'
import {
  apply as storageDomainApply,
  Config as storageDomainConfig,
  inject as storageDomainInject,
  name as storageDomainName,
} from '../../vendor/dsh/packages/storage/storage-domain/src/index.ts'
import SessionProjectionCache from '../../vendor/dsh/packages/session/session-projection-cache/src/index.ts'
import { projectionCacheDomainSpec } from '../../vendor/dsh/packages/session/session-projection-cache/src/spec.ts'
import PersistedSessionDataService from '../../vendor/dsh/packages/session/session-data-persisted/src/index.ts'
import type { ReadonlySessionData, SessionData, SessionDataReadOptions, SessionDataWriteOptions } from '../../vendor/dsh/packages/core/session-data/src/data.ts'
import * as JsonlPersistence from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { projectKey } from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts'
import { titleProjectionDefinition } from '../../vendor/dsh/packages/session/session-title/src/index.ts'
import { agentPresetProjectionDefinition } from '../../vendor/dsh/packages/preset/agent-preset-registry/src/session.ts'
import { sessionListMetadataDefinition } from '../../vendor/dsh/packages/session-query/session-query/src/list-metadata.ts'
import { apply, inject } from '../../packages/deep-research-pack/src/index.ts'

const contexts: Context[] = []
const roots: string[] = []

afterEach(async () => {
  while (contexts.length > 0) {
    const ctx = contexts.pop()
    await ctx?.fiber.dispose()
  }
  while (roots.length > 0) {
    const root = roots.pop()
    if (root !== undefined) await rm(root, { recursive: true, force: true })
  }
})

async function flushAsync(ticks = 12): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await new Promise<void>(resolve => setTimeout(resolve, 10))
  }
}

interface StoredCacheDoc {
  version: number
  record: {
    identity: Record<string, unknown>
    rows: Record<string, { ver: number; seq: number; val: unknown }>
  }
}

const cacheFileOf = (root: string, id: string): string =>
  join(root, 'session_projcache', 'sessions', `${id}.json`)

async function writeSessionJsonl(
  root: string,
  header: SessionHeader,
  events: readonly Record<string, unknown>[],
): Promise<void> {
  const dir = join(root, 'sessions', projectKey(header.cwd ?? '/ws'), header.id)
  await mkdir(dir, { recursive: true })
  const lines = [JSON.stringify({ type: 'session', ...header }), ...events.map(ev => JSON.stringify(ev))]
  await writeFile(join(dir, 'session.v4.jsonl'), `${lines.join('\n')}\n`, 'utf8')
}

async function writeCacheDoc(
  root: string,
  header: SessionHeader,
  rows: Record<string, { ver: number; seq: number; val: unknown }>,
): Promise<void> {
  const dir = join(root, 'session_projcache', 'sessions')
  await mkdir(dir, { recursive: true })
  const doc: StoredCacheDoc = {
    version: projectionCacheDomainSpec.version,
    record: {
      identity: {
        formatVersion: header.version,
        createdAt: header.createdAt,
        ...(header.cwd === undefined ? {} : { cwd: header.cwd }),
        isSeeded: header.isSeeded,
        inheritedEventCount: 0,
      },
      rows,
    },
  }
  await writeFile(cacheFileOf(root, header.id), JSON.stringify(doc), 'utf8')
}

async function readCacheDoc(root: string, id: string): Promise<StoredCacheDoc> {
  return JSON.parse(await readFile(cacheFileOf(root, id), 'utf8')) as StoredCacheDoc
}

function makeHeader(
  id: string,
  overrides: Partial<SessionHeader> = {},
): SessionHeader {
  return {
    version: SESSION_FORMAT_VERSION,
    id: SessionId(id),
    createdAt: 1_790_000_000_000,
    cwd: '/ws/research',
    isSeeded: false,
    delegationDepth: 0,
    agentPreset: 'lead',
    ...overrides,
  }
}

function deliveredEvents(slug: string, title: string, extraPreset?: string): Record<string, unknown>[] {
  const events: Record<string, unknown>[] = []
  let seq = 0
  if (extraPreset !== undefined) {
    events.push({ type: 'agent-preset/selected', seq, time: 1_790_000_000_050, data: { agentPreset: extraPreset } })
    seq += 1
  }
  const userSeq = seq
  events.push({
    type: 'user/message',
    seq,
    time: 1_790_000_000_100,
    data: {
      role: 'user',
      id: `u-${slug}`,
      content: [{ type: 'text', text: `请调研 ${title}` }],
      source: { kind: 'user' },
    },
    surfaceOp: 'append',
  })
  seq += 1
  events.push({
    type: 'session/title',
    seq,
    time: 1_790_000_000_200,
    data: { title, messageSeqs: [userSeq], source: { kind: 'fallback' } },
  })
  seq += 1
  events.push({ type: 'turn/start', seq, time: 1_790_000_000_300, data: { turn: 1 } })
  seq += 1
  events.push({ type: 'step/start', seq, time: 1_790_000_000_350, data: { turn: 1, step: 1 } })
  seq += 1
  const callId = `call-present-${slug}`
  const deliveredPath = `drt_${slug}/final/readable-v1.md`
  events.push({
    type: 'assistant/message',
    seq,
    time: 1_790_000_000_380,
    data: {
      turn: 1,
      step: 1,
      message: {
        role: 'assistant',
        id: `a-${slug}`,
        content: [{
          type: 'tool-call',
          id: callId,
          name: 'present',
          arguments: JSON.stringify({ path: deliveredPath }),
        }],
        source: { kind: 'model', provider: 'test', model: 'test' },
      },
      stream: [],
    },
    surfaceOp: 'append',
  })
  seq += 1
  events.push({
    type: 'tool/call',
    seq,
    time: 1_790_000_000_400,
    data: {
      turn: 1,
      step: 1,
      callId,
      name: 'present',
      arguments: JSON.stringify({ path: deliveredPath }),
    },
  })
  const callSeq = seq
  seq += 1
  events.push({
    type: 'tool/result',
    seq,
    time: 1_790_000_000_500,
    data: {
      turn: 1,
      step: 1,
      message: {
        role: 'tool',
        id: `tr-${slug}`,
        toolCallId: callId,
        source: { kind: 'tool', callId },
        content: [{ type: 'text', text: 'ok' }],
        isError: false,
      },
    },
    sourceEventSeqs: [callSeq],
    surfaceOp: 'append',
  })
  seq += 1
  events.push({
    type: 'deliverables/presented',
    seq,
    time: 1_790_000_000_600,
    data: { callId, turn: 1, files: [{ path: deliveredPath }] },
  })
  seq += 1
  events.push({ type: 'step/end', seq, time: 1_790_000_000_650, data: { turn: 1, step: 1 } })
  seq += 1
  events.push({ type: 'turn/end', seq, time: 1_790_000_000_700, data: { turn: 1, reason: { kind: 'completed' } } })
  return events
}

function interruptedEvents(slug: string, title: string): Record<string, unknown>[] {
  return [
    {
      type: 'user/message',
      seq: 0,
      time: 1_790_000_000_100,
      data: {
        role: 'user',
        id: `u-int-${slug}`,
        content: [{ type: 'text', text: `中断调研 ${title}` }],
        source: { kind: 'user' },
      },
      surfaceOp: 'append',
    },
    {
      type: 'session/title',
      seq: 1,
      time: 1_790_000_000_200,
      data: { title, messageSeqs: [0], source: { kind: 'fallback' } },
    },
    { type: 'turn/start', seq: 2, time: 1_790_000_000_300, data: { turn: 1 } },
    { type: 'step/start', seq: 3, time: 1_790_000_000_350, data: { turn: 1, step: 1 } },
  ]
}

const staleRrRow = (seq: number) => ({
  ver: 1,
  seq,
  val: {
    schemaVersion: 1,
    writeSlug: null,
    readSlug: null,
    kickoffSeen: false,
    pendingAskCallId: null,
    hitlKind: null,
    deliveredPath: null,
    cwd: '/ws/research',
    deliveredTurn: null,
    reopenedAt: null,
    updatedAt: 1_790_000_000_000,
  },
})

const freshRrRow = (seq: number, slug: string) => ({
  ver: 2,
  seq,
  val: {
    schemaVersion: 1,
    writeSlug: slug,
    readSlug: slug,
    kickoffSeen: false,
    pendingAskCallId: null,
    hitlKind: null,
    deliveredPath: `drt_${slug}/final/readable-v1.md`,
    cwd: '/ws/research',
    deliveredTurn: 1,
    reopenedAt: null,
    inheritedEventCount: 0,
    updatedAt: 1_790_000_000_600,
  },
})

async function bootStack(
  root: string,
  records: readonly SessionHeader[],
  options: { readonly deferAppReady?: boolean } = {},
) {
  const ctx = new Context()
  contexts.push(ctx)
  let resolveReconcile: () => void = () => {}
  const reconcileDone = new Promise<void>((resolve) => { resolveReconcile = resolve })
  Object.assign(ctx, {
    logger: {
      info: (msg: string) => {
        if (msg.includes('cold title reconcile')) resolveReconcile()
      },
      warn: () => {},
    },
  })
  const readyListeners: Array<() => void> = []
  let readyCommitted = !options.deferAppReady
  if (options.deferAppReady) {
    ctx.provide('appReady', {
      onReady: (listener: () => void) => {
        if (readyCommitted) {
          listener()
          return () => {}
        }
        readyListeners.push(listener)
        return () => {
          const idx = readyListeners.indexOf(listener)
          if (idx >= 0) readyListeners.splice(idx, 1)
        }
      },
    })
  }
  await ctx.plugin(Storage)
  await ctx.plugin({ name: storageJsonName, inject: storageJsonInject, apply: storageJsonApply, Config: storageJsonConfig }, { root })
  await ctx.plugin({ name: storageDomainName, inject: storageDomainInject, apply: storageDomainApply, Config: storageDomainConfig }, { backend: 'json' })
  await ctx.plugin(SessionStore)
  await ctx.plugin(JsonlPersistence, { root: join(root, 'sessions'), compression: 'none' })
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.sessionProjections.register(titleProjectionDefinition)
  await ctx.sessionProjections.register(sessionListMetadataDefinition)
  await ctx.sessionProjections.register(agentPresetProjectionDefinition)
  await ctx.plugin(SessionProjectionCache, { writeEveryEvents: 100, writeIntervalMs: 60_000 })

  const openCalls: string[] = []
  const origOpen = ctx.sessionData.open.bind(ctx.sessionData)
  function wrappedOpen(id: SessionId, opts: SessionDataWriteOptions): Promise<SessionData>
  function wrappedOpen(id: SessionId, opts: SessionDataReadOptions): Promise<ReadonlySessionData>
  function wrappedOpen(id: SessionId, opts: SessionDataWriteOptions | SessionDataReadOptions): Promise<SessionData | ReadonlySessionData> {
    openCalls.push(`${String(id)}:${opts.mode}`)
    if (opts.mode === 'write') return origOpen(id, opts)
    return origOpen(id, opts)
  }
  ctx.sessionData.open = wrappedOpen

  const cacheWrites: string[] = []
  const origWrite = ctx.sessionProjectionCache.write.bind(ctx.sessionProjectionCache)
  ctx.sessionProjectionCache.write = async (subject) => {
    cacheWrites.push(String(subject.id))
    return origWrite(subject)
  }

  const added: Array<{ sessionId: string; projectionKeys: string[]; researchRun: unknown }> = []
  ctx.on('api-session/added', (summary: {
    sessionId: string
    projections?: { values?: Record<string, unknown> }
  }) => {
    const values = summary.projections?.values ?? {}
    added.push({
      sessionId: summary.sessionId,
      projectionKeys: Object.keys(values).sort(),
      researchRun: values.researchRun,
    })
  })

  ctx.provide('sessionQuery', {
    listSessions: async () => records.map(header => ({ header, live: false, persisted: true, formatStatus: 'current' })),
    observeSession: async (id: SessionId) => {
      const data = await origOpen(id, { mode: 'read' })
      return {
        source: 'prepared',
        header: data.header,
        inheritedEventCount: SessionLogOffset(data.inheritedEventCount),
        data,
        cursor: SessionSeq(Math.max(0, data.seq - 1)),
        [Symbol.dispose]() {},
      }
    },
  })
  ctx.provide('sessionController', {
    rename: async () => { throw new Error('reconcileColdSessions must never call sessionController.rename') },
  })

  const commitAppReady = (): void => {
    readyCommitted = true
    while (readyListeners.length > 0) readyListeners.shift()?.()
  }

  const pluginFiber = ctx.plugin({ inject: [...inject], apply })
  await pluginFiber.await()
  return { ctx, openCalls, cacheWrites, added, commitAppReady, reconcileDone }
}

test('W2 真实 SessionProjectionCache：ver:1 部分命中升级、负控 0 open/write、seq 滞后、preset 切换、外部零碰触、中断回合禁写、appReady 栅栏、rewind/subagent/side 分流', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cold-proj-w2-'))
  roots.push(root)

  const hStale = makeHeader('s-stale-v1')
  const hFresh = makeHeader('s-fresh-v2')
  const hLag = makeHeader('s-seq-lag')
  const hSwitched = makeHeader('s-switched-lead', { agentPreset: 'standard' })
  const hForeign = makeHeader('s-foreign-std', { agentPreset: 'standard' })
  const hInterrupted = makeHeader('s-interrupted')
  const hRewind = makeHeader('s-rewind-top', { parentSession: SessionId('s-fresh-v2'), origin: 'rewind' })
  const hSub = makeHeader('s-sub-skip', { parentSession: SessionId('s-fresh-v2'), origin: 'subagent' })
  const hSide = makeHeader('s-side-skip', { origin: 'side' })

  const evStale = deliveredEvents('stale-v1', '过期缓存真报告')
  const evFresh = deliveredEvents('fresh-v2', '满血缓存真报告')
  const evLag = deliveredEvents('seq-lag', '滞后缓存真报告')
  const evSwitched = deliveredEvents('switched-lead', '标准切主编真报告', 'lead')
  const evForeign = deliveredEvents('foreign-std', '外部标准会话')
  const evInterrupted = interruptedEvents('int-1', '中断未收尾会话')
  const evRewind = deliveredEvents('rewind-top', '回卷顶层真报告')
  const evSub = deliveredEvents('sub-skip', '子代理')
  const evSide = deliveredEvents('side-skip', '侧聊')

  await writeSessionJsonl(root, hStale, evStale)
  await writeSessionJsonl(root, hFresh, evFresh)
  await writeSessionJsonl(root, hLag, evLag)
  await writeSessionJsonl(root, hSwitched, evSwitched)
  await writeSessionJsonl(root, hForeign, evForeign)
  await writeSessionJsonl(root, hInterrupted, evInterrupted)
  await writeSessionJsonl(root, hRewind, evRewind)
  await writeSessionJsonl(root, hSub, evSub)
  await writeSessionJsonl(root, hSide, evSide)

  const lastSeqOf = (evs: readonly Record<string, unknown>[]): number => evs.length - 1
  await writeCacheDoc(root, hStale, {
    title: { ver: 1, seq: lastSeqOf(evStale), val: '过期缓存真报告' },
    agentPreset: { ver: 1, seq: lastSeqOf(evStale), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evStale), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evStale)),
  })
  await writeCacheDoc(root, hFresh, {
    title: { ver: 1, seq: lastSeqOf(evFresh), val: '满血缓存真报告' },
    agentPreset: { ver: 1, seq: lastSeqOf(evFresh), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evFresh), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: freshRrRow(lastSeqOf(evFresh), 'fresh-v2'),
  })
  await writeCacheDoc(root, hLag, {
    title: { ver: 1, seq: lastSeqOf(evLag), val: '滞后缓存真报告' },
    agentPreset: { ver: 1, seq: lastSeqOf(evLag), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evLag), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: freshRrRow(2, 'seq-lag'),
  })
  await writeCacheDoc(root, hSwitched, {
    title: { ver: 1, seq: lastSeqOf(evSwitched), val: '标准切主编真报告' },
    agentPreset: { ver: 1, seq: lastSeqOf(evSwitched), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evSwitched), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evSwitched)),
  })
  await writeCacheDoc(root, hForeign, {
    title: { ver: 1, seq: lastSeqOf(evForeign), val: '外部标准会话' },
    agentPreset: { ver: 1, seq: lastSeqOf(evForeign), val: 'standard' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evForeign), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    'foreign-plugin/custom': { ver: 3, seq: lastSeqOf(evForeign), val: { keep: 'intact' } },
  })
  await writeCacheDoc(root, hInterrupted, {
    title: { ver: 1, seq: lastSeqOf(evInterrupted), val: '中断未收尾会话' },
    agentPreset: { ver: 1, seq: lastSeqOf(evInterrupted), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evInterrupted), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evInterrupted)),
  })
  await writeCacheDoc(root, hRewind, {
    title: { ver: 1, seq: lastSeqOf(evRewind), val: '回卷顶层真报告' },
    agentPreset: { ver: 1, seq: lastSeqOf(evRewind), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evRewind), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evRewind)),
  })
  await writeCacheDoc(root, hSub, {
    title: { ver: 1, seq: lastSeqOf(evSub), val: '子代理' },
    agentPreset: { ver: 1, seq: lastSeqOf(evSub), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evSub), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evSub)),
  })
  await writeCacheDoc(root, hSide, {
    title: { ver: 1, seq: lastSeqOf(evSide), val: '侧聊' },
    agentPreset: { ver: 1, seq: lastSeqOf(evSide), val: 'lead' },
    sessionListMetadata: { ver: 1, seq: lastSeqOf(evSide), val: { blank: false, lastPromptAt: 1_790_000_000_100 } },
    researchRun: staleRrRow(lastSeqOf(evSide)),
  })

  const { ctx, openCalls, cacheWrites, added, commitAppReady, reconcileDone } = await bootStack(
    root,
    [hStale, hFresh, hLag, hSwitched, hForeign, hInterrupted, hRewind, hSub, hSide],
    { deferAppReady: true },
  )

  // 7) appReady 未 commit 前：零打开、零写盘。
  await flushAsync(4)
  assert.equal(openCalls.length, 0, 'appReady 未就绪前不得提前 open 会话')
  assert.equal(cacheWrites.length, 0, 'appReady 未就绪前不得提前 write 缓存')

  commitAppReady()
  await Promise.race([
    reconcileDone,
    new Promise<never>((_, reject) => {
      setTimeout(() => { reject(new Error('reconcileColdSessions timed out')) }, 5_000)
    }),
  ])

  const summaryKeyList = [...ctx.sessionProjections.summaryKeys()].sort()

  // 1) ver:1 过期部分命中 → 冷折升级 ver:2 并推送 summaryKeys 过滤后的 api-session/added。
  const staleDoc = await readCacheDoc(root, hStale.id)
  assert.equal(staleDoc.record.rows.researchRun?.ver, 2, '过期 ver:1 的 researchRun 必须冷折升级为 ver:2')
  const staleAdded = added.find(ev => ev.sessionId === hStale.id)
  assert.ok(staleAdded !== undefined, '升级后的冷会话必须广播 api-session/added')
  assert.deepEqual(staleAdded.projectionKeys, summaryKeyList, 'api-session/added 必须严格按 summaryKeys() 过滤')
  assert.ok(staleAdded.researchRun !== null && typeof staleAdded.researchRun === 'object', 'api-session/added 必须携带 researchRun 对象')
  assert.equal(Reflect.get(staleAdded.researchRun, 'phase'), 'delivered')
  assert.equal(Reflect.get(staleAdded.researchRun, 'slug'), 'stale-v1')

  // 2) 负对照：满血 ver:2 → 零 open、零 write。
  assert.equal(openCalls.some(c => c.startsWith(`${hFresh.id}:`)), false, '满血 ver:2 会话不得重复 open')
  assert.equal(cacheWrites.includes(hFresh.id), false, '满血 ver:2 会话不得重复 write 缓存')

  // 3) seq 滞后 → 冷折补齐。
  const lagDoc = await readCacheDoc(root, hLag.id)
  assert.equal(lagDoc.record.rows.researchRun?.seq, lastSeqOf(evLag), '滞后的 researchRun.seq 必须追齐日志末尾')

  // 4) standard → lead 预设切换 → 仍被识别并对账。
  const switchedDoc = await readCacheDoc(root, hSwitched.id)
  assert.equal(switchedDoc.record.rows.researchRun?.ver, 2, 'header=standard 但缓存已切为 lead 的会话必须对账')

  // 5) 外部 standard 会话 → 零 open、零 write、第三方插件行完好保留。
  assert.equal(openCalls.some(c => c.startsWith(`${hForeign.id}:`)), false, '外部预设会话不得 open')
  assert.equal(cacheWrites.includes(hForeign.id), false, '外部预设会话不得 write（会抹掉其他 profile 行）')
  const foreignDoc = await readCacheDoc(root, hForeign.id)
  assert.deepEqual(foreignDoc.record.rows['foreign-plugin/custom'], { ver: 3, seq: lastSeqOf(evForeign), val: { keep: 'intact' } })

  // 6) 中断回合（含内存 non-durable closers）→ 推摘要但不 write 缓存。
  assert.equal(cacheWrites.includes(hInterrupted.id), false, '含非持久 closers 的中断回合严禁 write 缓存')
  assert.ok(added.some(ev => ev.sessionId === hInterrupted.id), '中断回合仍应向前端推送冷摘要')

  // 8) rewind 放行；subagent 与 side 跳过。
  const rewindDoc = await readCacheDoc(root, hRewind.id)
  assert.equal(rewindDoc.record.rows.researchRun?.ver, 2, 'origin=rewind 顶层会话必须放行对账')
  assert.equal(openCalls.some(c => c.startsWith(`${hSub.id}:`)), false, 'origin=subagent 必须跳过')
  assert.equal(openCalls.some(c => c.startsWith(`${hSide.id}:`)), false, 'origin=side 必须跳过')
})
