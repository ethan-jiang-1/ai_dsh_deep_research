// DSH 0.2.2 崩溃恢复种盘、外科 LLM 回放与流中冻结屏障契约测试（Batch 2b 件 ④）。
// 直接复用 vendor/dsh 官方 JsonlSessionPersistence + dsh-llm-replay + Cordis prepend 流屏障（零手搓替身、零 sleep）：
//   1. `JsonlSessionPersistence` 种盘中断的 `tool/call`（无 `tool/result`），经真实 `agentLoop.resume()` 验证自动合成崩溃结果并闭合回合，并直连 `research-projection` / `run-state`；
//   2. `JsonlSessionPersistence` 种盘父 `subagent/catalog`（V4 version=3）与冷子会话，验证只读冷盘发现无需激活代理；
//   3. `installLlmReplay` 外科 `replay.override.json`（`patches`：`throw` + `accepted: true`、`{{fromRequest:<regex>}}` 动态替换、`hang` + `readyFile`）+ `childFiles` 首调绑定 + `assertConsumed()`（含未消费必红负控）；
//   4. Cordis `ctx.on('llm/stream', ..., { prepend: true })` 流中冻结屏障：首个 `text-delta` 后确定性冻结观测 `running` 态，释放后洁净收口。
// （多轮大规模 bundle 门禁 × 驾驶舱折算及静默区审计见 `tests/run/gates/bundle-scale-cross-check.spec.mjs`。）
//
// 负例留证 2026-12-07：
//   - 红配方 ①：跳过某条 replay 条目或漏绑 childFiles → `ReplayHandle.assertConsumed()` 立即抛错红；
//   - 红配方 ②：`{{fromRequest:...}}` 正则未命中请求文本 → `installLlmReplay` fail-loud 抛错红；
//   - 红配方 ③：去掉 `prepend: true` 流冻结屏障 → 无法在首 token 后确定性观测 mid-stream `running` 态。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LlmAdapter, ToolCallId, createMessage, createUserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { SESSION_FORMAT_VERSION, SessionId, SessionSeq } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { sessionFormatCatalog } from '../../../vendor/dsh/packages/session/session-format-catalog/src/index.ts'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { installLlmReplay } from '../../../vendor/dsh/packages/test-support/llm-replay/src/index.ts'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import {
  applyResearchRunEvent,
  foldResearchRunEvents,
  initialResearchRunState,
  projectResearchRunView,
} from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { runStateOf, sessionTitleOf } from '../../../checks/lib/shared/run-state.mjs'

/** @param {string} text */
function makeTextChunks(text) {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 12, outputTokens: text.length } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

/** @param {string} text @param {number} baseTime */
function makeEmbeddedStream(text, baseTime) {
  return makeTextChunks(text).map((chunk, idx) => ({ type: 'chunk', time: baseTime + idx, chunk }))
}

/** 构造一条最小合法的 V4 JSONL 会话日志文本（供 dsh-llm-replay 派生脚本）。
 * @param {{ id: string; createdAt: number; replies: readonly string[]; parentSession?: string; origin?: 'subagent'; delegationDepth?: number }} opts
 */
function buildV4ReplayJsonl(opts) {
  const header = /** @type {any} */ ({
    version: SESSION_FORMAT_VERSION,
    id: opts.id,
    createdAt: opts.createdAt,
    isSeeded: false,
    delegationDepth: opts.delegationDepth ?? 0,
    ...(opts.parentSession === undefined ? {} : { parentSession: opts.parentSession }),
    ...(opts.origin === undefined ? {} : { origin: opts.origin }),
  })
  /** @type {unknown[]} */
  const rows = [sessionFormatCatalog.encodeCurrentHeader(header, 0)]
  let seq = 0
  let time = opts.createdAt + 10
  for (let i = 0; i < opts.replies.length; i += 1) {
    const turn = i + 1
    const reply = opts.replies[i]
    rows.push(
      { type: 'turn/start', seq: seq++, time: time++, data: { turn } },
      { type: 'step/start', seq: seq++, time: time++, data: { turn, step: 1 } },
      {
        type: 'user/message',
        seq: seq++,
        time: time++,
        data: createUserMessage({ content: [{ type: 'text', text: `prompt-${turn}` }], source: { kind: 'user' } }),
        surfaceOp: 'append',
      },
      {
        type: 'assistant/message',
        seq: seq++,
        time: time++,
        data: {
          turn,
          step: 1,
          stream: makeEmbeddedStream(reply, time),
          message: createMessage({
            role: 'assistant',
            content: [{ type: 'text', text: reply }],
            source: { kind: 'model', provider: 'mock', model: 'mock' },
          }),
        },
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: seq++, time: time++, data: { turn, step: 1 } },
      { type: 'turn/end', seq: seq++, time: time++, data: { turn, reason: { kind: 'completed' } } },
    )
  }
  return `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`
}

class StaticTextAdapter extends LlmAdapter {
  /** @param {readonly string[]} replies */
  constructor(replies) {
    super()
    this.replies = [...replies]
  }

  /** @param {string} provider @param {string} model */
  resolveModel(provider, model) {
    return Promise.resolve({ provider, id: model, name: model })
  }

  /** @param {any} options @returns {AsyncIterable<any>} */
  async * stream(options) {
    const text = this.replies.shift() ?? 'ok'
    /** @type {any[]} */
    const chunks = [
      { type: 'block-start', index: 0, blockType: 'text' },
      { type: 'text-delta', index: 0, text: text.slice(0, 3) },
      { type: 'text-delta', index: 0, text: text.slice(3) },
      { type: 'block-end', index: 0, block: { type: 'text', text } },
      { type: 'usage', usage: { inputTokens: 10, outputTokens: text.length } },
      { type: 'finish', reason: { kind: 'stop' } },
    ]
    for (const chunk of chunks) {
      if (options.signal?.aborted) throw new Error('aborted')
      yield chunk
    }
  }
}

function createDeferred() {
  /** @type {(value?: unknown) => void} */
  let resolve = () => {}
  const promise = new Promise((res) => { resolve = res })
  return { promise, resolve }
}

/** @param {any} ctx @param {any} agent */
function waitForIdle(ctx, agent) {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', (/** @type {any} */ ev) => {
      if (ev.agent === agent && ev.status === 'idle') {
        dispose()
        resolve(undefined)
      }
    })
  })
}

/** 轮询等待一个由 `hang.readyFile` 写入的同步标记文件（最多 2s，每 5ms 检查）。
 * @param {string} filePath
 */
async function waitForFile(filePath) {
  const deadline = Date.now() + 2000
  while (!existsSync(filePath)) {
    if (Date.now() >= deadline) throw new Error(`timed out waiting for readyFile: ${filePath}`)
    await new Promise((r) => setTimeout(r, 5))
  }
}

test('① JsonlSessionPersistence 崩溃种盘：中断的 tool/call 经真实 agentLoop.resume 自动合成崩溃结果并可继续回合', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-crash-seed-'))
  const workDir = join(root, 'workspace')
  const sessionsRoot = join(root, 'sessions')
  const sessionId = SessionId('crash-interrupted-tool-call')

  // 1. 用真实 JsonlSessionPersistence 在盘上种下一份崩溃于 tool/call（缺 tool/result 与 turn/end）的 V4 日志
  const seedCtx = new Context()
  try {
    /** @type {any} */
    const rawSeed = seedCtx
    await rawSeed.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'none' }).await()
    const handle = await rawSeed.sessionPersistence.create({
      version: SESSION_FORMAT_VERSION,
      id: sessionId,
      createdAt: 1000,
      isSeeded: false,
      cwd: workDir,
      delegationDepth: 0,
      agentPreset: 'lead',
    })
    try {
      await handle.append([
        { type: 'turn/start', seq: SessionSeq(0), time: 1010, data: { turn: 1 } },
        { type: 'step/start', seq: SessionSeq(1), time: 1011, data: { turn: 1, step: 1 } },
        {
          type: 'system/message',
          seq: SessionSeq(2),
          time: 1012,
          data: {
            turn: 1,
            step: 1,
            message: createMessage({ role: 'system', content: [], source: { kind: 'system-prompt' } }),
          },
          surfaceOp: 'append',
        },
        {
          type: 'user/message',
          seq: SessionSeq(3),
          time: 1013,
          data: createUserMessage({
            content: [{ type: 'text', text: 'Run an operation that crashes mid-tool.' }],
            source: { kind: 'user' },
          }),
          surfaceOp: 'append',
        },
        {
          type: 'assistant/message',
          seq: SessionSeq(4),
          time: 1014,
          data: {
            turn: 1,
            step: 1,
            stream: [],
            message: createMessage({
              role: 'assistant',
              content: [{
                type: 'tool-call',
                id: ToolCallId('crash-call-1'),
                name: 'write',
                arguments: '{"file_path":"drt_demo/notes.md"}',
              }],
              source: { kind: 'model', provider: 'mock', model: 'mock' },
            }),
          },
          surfaceOp: 'append',
        },
        {
          type: 'tool/call',
          seq: SessionSeq(5),
          time: 1015,
          data: {
            turn: 1,
            step: 1,
            callId: ToolCallId('crash-call-1'),
            name: 'write',
            arguments: '{"file_path":"drt_demo/notes.md"}',
          },
        },
      ])
    } finally {
      await handle.close()
    }
  } finally {
    await seedCtx.fiber.dispose()
  }

  // 2. 全新运行时挂载 JsonlSessionPersistence + AgentLoop 恢复该会话
  const resumeCtx = new Context()
  try {
    /** @type {any} */
    const rawResume = resumeCtx
    await rawResume.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'none' }).await()
    await mountAgentLoopTestDependencies(rawResume)
    await mountAgentLoopTestHarness(rawResume)
    rawResume.llm.registerAdapter(['mock'], new StaticTextAdapter(['Recovered cleanly after crash.']))

    const resumed = await rawResume.agentLoop.resume(resumeCtx, {
      resumeSessionId: sessionId,
      agentOptions: { provider: 'mock', model: 'mock' },
    })
    const eventsAfterResume = resumed.agent.session.snapshotEvents()
    const repairedResult = eventsAfterResume.find(
      (/** @type {any} */ e) => e.type === 'tool/result' && e.data?.message?.toolCallId === 'crash-call-1',
    )
    assert.ok(repairedResult !== undefined, 'resume 必须为中断的 tool/call 合成 V4 tool/result')
    assert.equal(/** @type {any} */ (repairedResult.data)?.message?.role, 'tool')
    assert.equal(/** @type {any} */ (repairedResult.data)?.message?.isError, true)

    const turnEndsAfterResume = eventsAfterResume.filter((/** @type {any} */ e) => e.type === 'turn/end')
    assert.equal(turnEndsAfterResume.length, 1, '崩溃悬空的 turn 1 必须已被收口')

    // 3. 恢复后的会话可以正常承接 turn 2
    resumed.agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'Continue safely.' }],
      source: { kind: 'user' },
    }))
    await waitForIdle(resumeCtx, resumed.agent)
    const finalEvents = resumed.agent.session.snapshotEvents()
    assert.equal(finalEvents.filter((/** @type {any} */ e) => e.type === 'turn/end').length, 2)

    // 4. 直连 pack 研究投影状态机 + checks run-state / silent-zone-core 校验恢复后日志与盘状态一致
    let foldState = initialResearchRunState()
    for (const ev of finalEvents) {
      foldState = applyResearchRunEvent(foldState, /** @type {any} */ (ev))
    }
    const steppedView = projectResearchRunView(foldState)
    assert.deepEqual(steppedView, foldResearchRunEvents(/** @type {any} */ (finalEvents)))
    assert.equal(steppedView.phase, 'running')
    assert.equal(steppedView.slug, 'demo')

    const findJsonl = (/** @type {string} */ dir) => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, ent.name)
        if (ent.isDirectory()) {
          const hit = findJsonl(full)
          if (hit !== null) return hit
        } else if (ent.name.endsWith('.jsonl')) {
          return full
        }
      }
      return null
    }
    const logPath = findJsonl(sessionsRoot)
    assert.ok(logPath !== null, '持久化目录必须落出真实 .jsonl 会话日志')
    const rs = runStateOf({ logPath, wsRoot: root, includeSessionIdentity: true })
    assert.equal(rs.readable, true)
    assert.equal(rs.turnOpen, false)
    assert.ok(rs.events > 0, '磁盘日志事件数必须 > 0')
    assert.equal(rs.activeBundle, 'drt_demo', 'runStateOf 必须识别已落盘 write 绑定的 drt_demo bundle')
    assert.equal(rs.title, sessionTitleOf(finalEvents))
  } finally {
    await resumeCtx.fiber.dispose()
    rmSync(root, { recursive: true, force: true })
  }
})

test('② JsonlSessionPersistence 父子冷盘：V4 subagent/catalog(v3) 关联冷子会话可零激活只读发现', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-cold-subagent-'))
  const workDir = join(root, 'workspace')
  const sessionsRoot = join(root, 'sessions')
  const parentId = SessionId('parent-lead-session')
  const childId = SessionId('child-scout-session')

  const writerCtx = new Context()
  try {
    /** @type {any} */
    const rawWriter = writerCtx
    await rawWriter.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'none' }).await()

    const parentHandle = await rawWriter.sessionPersistence.create({
      version: SESSION_FORMAT_VERSION,
      id: parentId,
      createdAt: 2000,
      isSeeded: false,
      cwd: workDir,
      delegationDepth: 0,
      agentPreset: 'lead',
    })
    try {
      await parentHandle.append([
        {
          type: 'subagent/catalog',
          seq: SessionSeq(0),
          time: 2010,
          data: {
            version: 3,
            childId,
            mode: 'continuable',
            name: 'scout-1',
            label: 'Scout evidence collector',
            childCreatedAt: 2005,
          },
        },
      ])
    } finally {
      await parentHandle.close()
    }

    const childHandle = await rawWriter.sessionPersistence.create({
      version: SESSION_FORMAT_VERSION,
      id: childId,
      createdAt: 2005,
      isSeeded: false,
      cwd: workDir,
      parentSession: parentId,
      origin: 'subagent',
      delegationDepth: 1,
      agentPreset: 'scout',
    })
    try {
      await childHandle.append([
        { type: 'turn/start', seq: SessionSeq(0), time: 2015, data: { turn: 1 } },
        { type: 'turn/end', seq: SessionSeq(1), time: 2020, data: { turn: 1, reason: { kind: 'completed' } } },
      ])
    } finally {
      await childHandle.close()
    }
  } finally {
    await writerCtx.fiber.dispose()
  }

  // 全新只读 Context：不挂载 AgentLoop，直接发现并读取冷子会话
  const readerCtx = new Context()
  try {
    /** @type {any} */
    const rawReader = readerCtx
    await rawReader.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'none' }).await()
    const listed = await rawReader.sessionPersistence.list()
    const ids = listed.map((/** @type {any} */ s) => s.header?.id ?? s.id)
    assert.ok(ids.includes(parentId) && ids.includes(childId), '父子会话均须被冷盘 list 发现')

    const parentRead = await rawReader.sessionPersistence.open(parentId, { access: 'read' })
    const parentEvents = (await parentRead.read()).events
    await parentRead.close()
    const catalog = parentEvents.find((/** @type {any} */ e) => e.type === 'subagent/catalog')
    assert.equal(/** @type {any} */ (catalog?.data)?.childId, childId)

    const childRead = await rawReader.sessionPersistence.open(childId, { access: 'read' })
    const childSnap = await childRead.read()
    await childRead.close()
    const childMeta = childRead.meta ?? childRead.header
    assert.equal(childMeta.parentSession, parentId)
    assert.equal(childMeta.origin, 'subagent')
    assert.equal(childMeta.agentPreset, 'scout')
    assert.equal(childSnap.events.length, 2)
  } finally {
    await readerCtx.fiber.dispose()
    rmSync(root, { recursive: true, force: true })
  }
})

test('③ dsh-llm-replay 外科 override + {{fromRequest}} + hang/readyFile + childFiles + assertConsumed 负控', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-llm-replay-'))
  const primaryPath = join(dir, 'primary.jsonl')
  const childPath = join(dir, 'child.jsonl')
  const overridePath = join(dir, 'replay.override.json')
  const readyFile = join(dir, 'hang-ready.flag')

  writeFileSync(primaryPath, buildV4ReplayJsonl({
    id: 'recorded-parent',
    createdAt: 1000,
    replies: ['base-0', 'base-1', 'base-2'],
  }), 'utf8')
  writeFileSync(childPath, buildV4ReplayJsonl({
    id: 'recorded-child',
    createdAt: 2000,
    parentSession: 'recorded-parent',
    origin: 'subagent',
    delegationDepth: 1,
    replies: ['child-scout-reply'],
  }), 'utf8')
  writeFileSync(overridePath, JSON.stringify({
    patches: [
      {
        at: 0,
        entry: {
          kind: 'throw',
          chunks: [
            { type: 'block-start', index: 0, blockType: 'text' },
            { type: 'text-delta', index: 0, text: 'half-' },
          ],
          message: 'mid-stream dropped',
          code: 'STREAM_CLOSED',
          accepted: true,
        },
      },
      {
        at: 1,
        entry: {
          kind: 'chunks',
          chunks: makeTextChunks('echo:{{fromRequest:ticket=([a-z0-9-]+)}}'),
        },
      },
      {
        at: 2,
        entry: {
          kind: 'hang',
          readyFile,
        },
      },
    ],
  }, null, 2), 'utf8')

  const ctx = new Context()
  try {
    /** @type {any} */
    const rawCtx = ctx
    await mountAgentLoopTestDependencies(rawCtx)
    const handle = installLlmReplay(rawCtx, {
      file: primaryPath,
      overrideFile: overridePath,
      childFiles: [childPath],
    })

    // Primary Call 0：throw-after-chunk（含 partial chunk + STREAM_CLOSED）
    /** @type {string[]} */
    const partial0 = []
    await assert.rejects(async () => {
      for await (const chunk of rawCtx.llm.stream({
        provider: 'mock',
        model: 'mock',
        sessionId: 'live-parent',
        messages: [createUserMessage({ content: [{ type: 'text', text: 'call 0' }], source: { kind: 'user' } })],
      })) {
        if (chunk.type === 'text-delta') partial0.push(chunk.text)
      }
    }, /mid-stream dropped/)
    assert.deepEqual(partial0, ['half-'], 'throw 覆写必须先吐出前缀 chunk 再抛错')

    // Primary Call 1：{{fromRequest:<regex>}} 动态替换
    let echoed = ''
    for await (const chunk of rawCtx.llm.stream({
      provider: 'mock',
      model: 'mock',
      sessionId: 'live-parent',
      messages: [createUserMessage({ content: [{ type: 'text', text: 'dispatch ticket=dr-9876 now' }], source: { kind: 'user' } })],
    })) {
      if (chunk.type === 'text-delta') echoed += chunk.text
    }
    assert.equal(echoed, 'echo:dr-9876', '{{fromRequest}} 必须捕获运行时请求中的动态 token')

    // Primary Call 2：hang + readyFile 零 sleep 取消屏障
    const abortCtrl = new AbortController()
    const hangPromise = (async () => {
      /** @type {string[]} */
      const got = []
      for await (const chunk of rawCtx.llm.stream({
        provider: 'mock',
        model: 'mock',
        sessionId: 'live-parent',
        signal: abortCtrl.signal,
        messages: [createUserMessage({ content: [{ type: 'text', text: 'call 2 hang' }], source: { kind: 'user' } })],
      })) {
        if (chunk.type === 'text-delta') got.push(chunk.text)
      }
      return got
    })()
    await waitForFile(readyFile)
    abortCtrl.abort()
    await assert.rejects(hangPromise, /aborted/)

    // Child Call 0：不同 live sessionId 按首次调用顺序绑定 childFiles[0]
    let childText = ''
    for await (const chunk of rawCtx.llm.stream({
      provider: 'mock',
      model: 'mock',
      sessionId: 'live-child',
      messages: [createUserMessage({ content: [{ type: 'text', text: 'child call' }], source: { kind: 'user' } })],
    })) {
      if (chunk.type === 'text-delta') childText += chunk.text
    }
    assert.equal(childText, 'child-scout-reply')

    // 全消费通过
    handle.assertConsumed()
    handle.dispose()

    // 负控：未消费完脚本调用 assertConsumed() 必须 fail-loud 抛错
    const unconsumed = installLlmReplay(rawCtx, { file: primaryPath, childFiles: [childPath] })
    assert.throws(() => unconsumed.assertConsumed(), /unconsumed|unbound|recorded/i)
    unconsumed.dispose()
  } finally {
    await ctx.fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('④ Cordis llm/stream prepend 流中冻结屏障：首个 text-delta 后零 sleep 确定性观测 running 态并洁净收口', async () => {
  const ctx = new Context()
  try {
    /** @type {any} */
    const rawCtx = ctx
    await mountAgentLoopTestDependencies(rawCtx)
    const harness = await mountAgentLoopTestHarness(rawCtx)
    rawCtx.llm.registerAdapter(['mock'], new StaticTextAdapter(['hello world']))

    const midStream = createDeferred()
    const release = createDeferred()
    let barrierArmed = true

    const disposeBarrier = rawCtx.on('llm/stream', async function* (/** @type {any} */ options, /** @type {any} */ next) {
      for await (const chunk of next(options)) {
        yield chunk
        if (barrierArmed && chunk.type === 'text-delta') {
          barrierArmed = false
          midStream.resolve(undefined)
          await release.promise
        }
      }
    }, { prepend: true })

    const agent = await harness.create(SessionId('prepend-barrier-session'), { provider: 'mock', model: 'mock' })
    const idlePromise = waitForIdle(ctx, agent)
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: 'stream with barrier' }],
      source: { kind: 'user' },
    }))

    // 确定性停在首个 text-delta 之后，零 sleep 观测活跃运行态
    await midStream.promise
    assert.equal(agent.status, 'running', '冻结在首个 text-delta 后 agent 必须处于 running 态')

    release.resolve(undefined)
    await idlePromise
    disposeBarrier()

    const events = agent.session.snapshotEvents()
    const msg = events.find((/** @type {any} */ e) => e.type === 'assistant/message')
    assert.equal(/** @type {any} */ (msg?.data)?.message?.content?.[0]?.text, 'hello world')
    assert.equal(events.filter((/** @type {any} */ e) => e.type === 'turn/start').length, 1)
    assert.equal(events.filter((/** @type {any} */ e) => e.type === 'turn/end').length, 1)
  } finally {
    await ctx.fiber.dispose()
  }
})
