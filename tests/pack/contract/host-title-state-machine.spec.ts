// host-title-state-machine.spec.ts — M3 ④ Host 活/冷会话标题与恢复交错状态机属性测试。
//
// 直挂真实 `vendor/dsh` `SessionStore` + `SessionProjectionRegistry` + `SessionTitleService`（dsh-host-bench-helpers.ts），
// 用 fast-check 交错执行：多种活会话形态（主研究/方法编辑/子代理）、用户消息（文本/图片）、
// 切 lead+goal、触发 LLM 标题生成、turn/start+turn/end、LLM 标题返回、显式用户重命名，
// 以及冷日志 buildProjectionSafeEvents 损坏/缺 source 恢复。
//
// 验证不变量：
//   1. 零 `live session title fallback failed` 重入崩溃警告（BUG-631）；
//   2. 未显式用户重命名前，turn/end 兜底绝不 supersede/abort 在途 LLM 命名请求（BUG-631）；
//   3. subagent 会话绝不被 Host fallback 篡改标题；纯 method-editor 会话保留「方法编辑」；
//   4. 冷日志 buildProjectionSafeEvents 对任意缺 source 旧 user/message 必补 `{ kind: 'user' }` 且永不丢弃关键投影事件（BUG-589 / BUG-633）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { constants as zlibConstants, zstdCompressSync } from 'node:zlib'
import fc from 'fast-check'
import { AttachmentId } from '../../../vendor/dsh/packages/attachment/attachment/src/index.ts'
import { KNOWN_SESSION_EVENT_TYPES, Session, SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { SessionFormatArtifact } from '@deepseek-ai/dsh-session-format'
import { restoreReleasedV4Artifact } from '../../../vendor/dsh/packages/session/session-format-v3-to-v4/src/index.ts'
import { turnOutlineProjectionDefinition } from '../../../vendor/dsh/packages/session/session-turn-outline/src/projection.ts'
import { createDshHostBench, createUserMessage } from '../dsh-host-bench-helpers.ts'
import { appendFallbackSessionTitle } from '../../../packages/deep-research-pack/src/host/dsh-seam.ts'
import { createDetachedSession } from '../detached-session-helpers.ts'
import { buildProjectionSafeEvents, decodeMultiFrameZstd, readRawSessionFallback } from '../../../packages/deep-research-pack/src/session-log-fallback.ts'
import { applyMethodLibraryOperationEvent, initialMethodLibraryOperationState } from '../../../packages/deep-research-pack/src/lib/method-library/method-library-commands.ts'

test('M3 ④ Host 标题状态机：真实 SessionStore + SessionTitleService 下交错事件零重入崩溃、不中止在途 LLM、不越权改 subagent', async () => {
  /** @typedef {'leadText' | 'leadImage' | 'methodPure' | 'methodUpgraded' | 'subagent'} SessionKind */
  /** @typedef {'turn' | 'startLlm' | 'resolveLlm' | 'userRename'} LiveOp */

  const sessionKindArb = fc.constantFrom(
    /** @type {SessionKind} */ ('leadText'),
    'leadImage',
    'methodPure',
    'methodUpgraded',
    'subagent',
  )
  const opArb = fc.constantFrom(
    /** @type {LiveOp} */ ('turn'),
    'startLlm',
    'resolveLlm',
    'userRename',
  )

  let runCounter = 0
  await fc.assert(
    fc.asyncProperty(
      sessionKindArb,
      fc.array(opArb, { minLength: 3, maxLength: 10 }),
      async (kind, ops) => {
        runCounter += 1
        const bench = await createDshHostBench()
        try {
          const llm = bench.registerControlledLlmTitleProvider(`llm-${runCounter}`)
          await bench.flush(5)

          const sid = SessionId(`s-prop-${runCounter}`)
          const meta = kind === 'subagent'
            ? { cwd: '/tmp/ws', agentPreset: 'analyst', parentSession: SessionId('s-parent') }
            : kind === 'methodPure' || kind === 'methodUpgraded'
              ? { cwd: '/tmp/ws', agentPreset: 'method-editor' }
              : { cwd: '/tmp/ws', agentPreset: 'lead' }
          const session = await bench.createSession(sid, { meta })

          if (kind === 'methodPure' || kind === 'methodUpgraded') {
            bench.renameTitle(session, '方法编辑')
          }
          if (kind === 'methodUpgraded') {
            bench.appendCustomEvent(session, 'agent-preset/selected', { agentPreset: 'lead' })
            bench.appendCustomEvent(session, 'goal/change', { goal: { objective: '完成「机器人减速器」调研' } })
          }
          if (kind === 'leadImage' || kind === 'subagent') {
            session.append('user/message', createUserMessage({
              content: [{
                type: 'image',
                attachment: {
                  attachmentId: AttachmentId('sha256:a1000000'),
                  mediaType: 'image/png',
                  bytes: 10,
                  width: 100,
                  height: 100,
                  name: 'a1.png',
                },
              }],
              source: { kind: 'user' },
            }), { surfaceOp: 'append' })
          } else {
            session.append('user/message', createUserMessage({
              content: [{ type: 'text', text: '分析行业格局' }],
              source: { kind: 'user' },
            }), { surfaceOp: 'append' })
          }

          let turnNo = 0
          let explicitUserRenamed = false
          let lastUserTitle: string | null = null

          for (const op of ops) {
            const abortedBefore = llm.abortedCount()
            if (op === 'turn') {
              turnNo += 1
              session.append('turn/start', { turn: turnNo })
              session.append('turn/end', { turn: turnNo, reason: { kind: 'completed' } })
              await bench.flush(8)
              // 不变量 2：turn/end 兜底绝不得 supersede 中止在途 LLM 请求（仅显式 refresh/rename 允许中止）
              assert.equal(llm.abortedCount(), abortedBefore, `kind=${kind} op=turn turn/end 兜底绝不得中止在途 LLM 请求`)
            } else if (op === 'startLlm') {
              void bench.refreshTitle(session).catch(() => {})
              await Promise.resolve()
            } else if (op === 'resolveLlm') {
              llm.resolveNext(`LLM 标题 ${runCounter}`)
              await bench.flush(8)
            } else if (op === 'userRename') {
              explicitUserRenamed = true
              lastUserTitle = `用户指定标题-${turnNo}`
              bench.renameTitle(session, lastUserTitle)
              await bench.flush(5)
            }

            // 不变量 1：任何交错序列下绝无重入崩溃警告
            const reentrancyWarns = bench.warns.filter(w => w.includes('live session title fallback failed'))
            assert.deepEqual(reentrancyWarns, [], `kind=${kind} op=${op} 不得触发 session append 重入异常`)

            // 不变量 3：subagent 绝不被 fallback 命名
            if (kind === 'subagent' && !explicitUserRenamed && llm.pendingCount() === 0) {
              const title = bench.getTitle(session)?.title
              assert.ok(title === undefined || title.startsWith('LLM 标题'), `subagent 不得被 fallback 覆写: ${title}`)
            }

            // 不变量 4：纯 method-editor 在未显式改名或 LLM 覆写时保持「方法编辑」
            if (kind === 'methodPure' && !explicitUserRenamed) {
              const title = bench.getTitle(session)?.title
              assert.ok(title === '方法编辑' || title?.startsWith('LLM 标题'), `纯 method-editor 不得被误改为研究名: ${title}`)
            }

            // 不变量 5：显式用户重命名后，后续 turn/end 不得覆盖用户标题；未显式改名时自动兜底绝不得把 source 锁死成 user
            if (explicitUserRenamed && op === 'turn' && lastUserTitle !== null) {
              assert.equal(bench.getTitle(session)?.title, lastUserTitle, '显式用户标题在后续 turn/end 后必须保持不变')
            } else if (!explicitUserRenamed && kind !== 'methodPure' && (kind !== 'methodUpgraded' || turnNo > 0)) {
              assert.notEqual(bench.getTitle(session)?.source?.kind, 'user', '未显式用户改名时，自动兜底绝不得写入 source.kind="user" 锁死后续 LLM 命名')
            }
          }
        } finally {
          await bench.dispose()
        }
      },
    ),
    { numRuns: 24, seed: 20261212 },
  )
})

test('M3 ④ 冷日志恢复属性：buildProjectionSafeEvents 必补缺失 source 且保留全部研究投影事件', () => {
  const header = { id: 's-cold-prop', formatVersion: 4, createdAt: 1000, cwd: '/tmp/ws', agentPreset: 'lead' }
  const eventArb = fc.oneof(
    fc.record({
      type: fc.constant('user/message'),
      hasSource: fc.boolean(),
      text: fc.string({ minLength: 1, maxLength: 20 }),
    }),
    fc.constant({ type: 'turn/start' }),
    fc.constant({ type: 'turn/end' }),
    fc.constant({ type: 'tool/call' }),
    fc.constant({ type: 'tool/result' }),
    fc.constant({ type: 'deliverables/presented' }),
    fc.constant({ type: 'agent-preset/selected' }),
    fc.constant({ type: 'goal/change' }),
  )

  fc.assert(
    fc.property(fc.array(eventArb, { minLength: 1, maxLength: 16 }), (rawSpecs) => {
      const events = rawSpecs.map((spec, idx) => {
        if (spec.type === 'user/message') {
          return {
            type: 'user/message',
            seq: idx,
            time: 1000 + idx,
            data: spec.hasSource
              ? { content: [{ type: 'text', text: spec.text }], source: { kind: 'user' } }
              : { content: [{ type: 'text', text: spec.text }] },
          }
        }
        if (spec.type === 'deliverables/presented') {
          return { type: spec.type, seq: idx, time: 1000 + idx, data: { files: [{ path: 'drt_x/final/v1.md' }] } }
        }
        if (spec.type === 'agent-preset/selected') {
          return { type: spec.type, seq: idx, time: 1000 + idx, data: { agentPreset: 'lead' } }
        }
        if (spec.type === 'goal/change') {
          return { type: spec.type, seq: idx, time: 1000 + idx, data: { goal: { objective: '目标' } } }
        }
        return { type: spec.type, seq: idx, time: 1000 + idx, data: {} }
      })

      const safe = buildProjectionSafeEvents(
        header,
        events,
        true,
      )
      for (const ev of safe) {
        if (ev.type === 'user/message') {
          const data: unknown = ev.data
          const source: unknown = typeof data === 'object' && data !== null ? Reflect.get(data, 'source') : undefined
          assert.ok(typeof source === 'object' && source !== null && typeof Reflect.get(source, 'kind') === 'string', '恢复后的 user/message 绝不得缺少 source.kind（BUG-633）')
        }
      }
      for (const criticalType of ['deliverables/presented', 'tool/call', 'tool/result', 'agent-preset/selected', 'goal/change']) {
        if (events.some(e => e.type === criticalType)) {
          assert.ok(safe.some(e => e.type === criticalType), `冷恢复绝不得丢弃关键投影事件 ${criticalType}（BUG-589）`)
        }
      }
    }),
    { numRuns: 80, seed: 20261213 },
  )
})

const v4ArtifactOf = (session: Session): SessionFormatArtifact => {
  const raw: unknown = JSON.parse(JSON.stringify({
    header: session.header,
    inheritedEventCount: 0,
    events: session.snapshotEvents(),
  }))
  return raw as SessionFormatArtifact
}

// 负例留证 2026-12-13：BUG-790——appendFallbackSessionTitle 写 `messageSeqs: []` + `source.kind='fallback'`，
// 内存 append 放行、落盘后 restoreReleasedV4Artifact 抛 SessionFormatError；BUG-800——buildProjectionSafeEvents
// 合成无 data 的 turn/start 与空 messageSeqs 标题，methodLibrary/turnOutline 投影直接 TypeError。
// 红配方：把 messageSeqs 退回 [] 或去掉 turn data → 下方 restore/投影断言转红。
test('BUG-790 BUG-800：fallback title 与合成 turn 事件满足 V4 合同且投影不崩', () => {
  const header = {
    version: 4 as const,
    id: 's-v4-fallback',
    createdAt: 1000,
    cwd: '/tmp/ws',
    isSeeded: false,
    delegationDepth: 0,
    agentPreset: 'lead',
  }
  const userMessage = createUserMessage({
    content: [{ type: 'text', text: 'AI Compute Supply Chain' }],
    source: { kind: 'user' },
  })

  // BUG-790：活会话 fallback title 必须引用真实 earlier human user/message。
  const live = createDetachedSession('s-v4-live', [], { ...header, id: SessionId('s-v4-live') })
  live.append('user/message', userMessage, { surfaceOp: 'append' })
  const appended = appendFallbackSessionTitle(live, 'AI Compute Supply Chain')
  assert.equal(appended, true, '有 user/message 时 fallback 标题应写入合法事件')
  const userSeq = live.snapshotEvents().find(e => e.type === 'user/message')?.seq
  assert.equal(typeof userSeq, 'number')
  const liveTitleData: unknown = live.snapshotEvents().find(e => e.type === 'session/title')?.data
  const liveTitleSeqs: unknown = typeof liveTitleData === 'object' && liveTitleData !== null ? Reflect.get(liveTitleData, 'messageSeqs') : undefined
  const liveTitleSource: unknown = typeof liveTitleData === 'object' && liveTitleData !== null ? Reflect.get(liveTitleData, 'source') : undefined
  assert.deepEqual(liveTitleSeqs, [userSeq], '非 user 标题必须引用真实 user/message seq')
  assert.equal(typeof liveTitleSource === 'object' && liveTitleSource !== null ? Reflect.get(liveTitleSource, 'kind') : undefined, 'fallback')
  assert.doesNotThrow(() => restoreReleasedV4Artifact(v4ArtifactOf(live), KNOWN_SESSION_EVENT_TYPES),
    'fallback 标题落盘后必须能按 V4 全量关系恢复')

  // BUG-800：冷日志合成 turn/start|end 必须带 canonical data，标题引用同一 user seq。
  const safe = buildProjectionSafeEvents(header, [
    { type: 'user/message', seq: 0, time: 1000, data: userMessage },
  ], true)
  const turnStart = safe.find(e => e.type === 'turn/start')
  const turnEnd = safe.find(e => e.type === 'turn/end')
  const safeTitle = safe.find(e => e.type === 'session/title')
  assert.ok(turnStart !== undefined && turnEnd !== undefined && safeTitle !== undefined)
  assert.deepEqual(turnStart?.data, { turn: 1 })
  assert.deepEqual(turnEnd?.data, { turn: 1, reason: { kind: 'completed' } })
  const safeTitleDataVal: unknown = safeTitle?.data
  assert.deepEqual(typeof safeTitleDataVal === 'object' && safeTitleDataVal !== null ? Reflect.get(safeTitleDataVal, 'messageSeqs') : undefined, [0])
  assert.doesNotThrow(() => {
    const cloned = JSON.parse(JSON.stringify(turnStart)) as Parameters<typeof applyMethodLibraryOperationEvent>[1]
    applyMethodLibraryOperationEvent(initialMethodLibraryOperationState, cloned)
  })
  assert.doesNotThrow(() => {
    const state = turnOutlineProjectionDefinition.init()
    const cloned = JSON.parse(JSON.stringify(turnStart)) as Parameters<typeof turnOutlineProjectionDefinition.apply>[1]
    turnOutlineProjectionDefinition.apply(state, cloned)
  })

  // 合成事件逐条 append 到真实 Session → V4 全量关系恢复（标题的 messageSeqs 仍指向 seq 0）。
  const restored = createDetachedSession('s-v4-cold', [], { ...header, id: SessionId('s-v4-cold') })
  restored.append('user/message', userMessage, { surfaceOp: 'append' })
  restored.append('turn/start', { turn: 1 })
  restored.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  const restoredUserSeq = restored.snapshotEvents().find(e => e.type === 'user/message')?.seq
  assert.ok(typeof restoredUserSeq === 'number')
  const safeTitleData = safeTitle.data as { title: string }
  restored.append('session/title', { title: safeTitleData.title, messageSeqs: [restoredUserSeq], source: { kind: 'fallback' } })
  assert.doesNotThrow(() => restoreReleasedV4Artifact(v4ArtifactOf(restored), KNOWN_SESSION_EVENT_TYPES),
    '合成 turn/title 事件必须通过 V4 恢复')

  // 邻接变体：原始日志含破损 turn/start（缺 data.turn）与 turn/end（缺 reason）时被修补为合法编号。
  const repaired = buildProjectionSafeEvents(header, [
    { type: 'user/message', seq: 0, time: 1000, data: userMessage },
    { type: 'turn/start', seq: 1, time: 1001, data: {} },
    { type: 'turn/end', seq: 2, time: 1002, data: {} },
  ], false)
  assert.deepEqual(repaired.find(e => e.type === 'turn/start')?.data, { turn: 1 })
  assert.deepEqual(repaired.find(e => e.type === 'turn/end')?.data, { turn: 1, reason: { kind: 'unknown' } })

  // 直接 oracle：safe 前缀本身必须能过 V4 restore（旧测试只恢复重建后的 Session，未喂 safe 列表）。
  const directSafe = buildProjectionSafeEvents(header, [
    { type: 'user/message', seq: 0, time: 1000, data: userMessage },
    { type: 'turn/start', seq: 1, time: 1001, data: { turn: 1 } },
    { type: 'turn/end', seq: 2, time: 1002, data: { turn: 1, reason: { kind: 'completed' } } },
  ], true)
  assert.doesNotThrow(() => {
    restoreReleasedV4Artifact({ header, inheritedEventCount: 0, events: directSafe } as never, KNOWN_SESSION_EVENT_TYPES)
  }, 'safe 前缀必须能直接通过 V4 restore（surfaceOp/关系）')

  // 邻接变体：损坏消息体不得透传；中断 reason 的 type/string 拼写不得被改写成 completed。
  const broken = buildProjectionSafeEvents(header, [
    { type: 'user/message', seq: 0, time: 1000, data: userMessage },
    { type: 'assistant/message', seq: 1, time: 1001, data: {} },
    { type: 'user/message', seq: 2, time: 1002, data: { content: [null], source: { kind: 'user' } } },
    { type: 'tool/result', seq: 3, time: 1003, data: { toolName: 'write', isError: false } },
    { type: 'step/start', seq: 4, time: 1004, data: { turn: 1, step: 1 } },
    { type: 'turn/end', seq: 5, time: 1005, data: { turn: 1, reason: { type: 'interrupted' } } },
  ], false)
  assert.equal(broken.some(e => e.type === 'assistant/message'), false, '缺 message 的 assistant 事件不得透传')
  const brokenTool = broken.find(e => e.type === 'tool/result')
  assert.ok(brokenTool !== undefined, '关键投影事件 tool/result 必须保留（BUG-589）')
  assert.equal(typeof (brokenTool.data as { message?: { source?: unknown } }).message?.source, 'object', '缺 message 的 tool/result 必须补最小可投影 message')
  const brokenUser = broken.filter(e => e.type === 'user/message')
  const lastBrokenUserData: unknown = brokenUser.at(-1)?.data
  const lastBrokenContent: unknown = typeof lastBrokenUserData === 'object' && lastBrokenUserData !== null ? Reflect.get(lastBrokenUserData, 'content') : undefined
  assert.equal(Array.isArray(lastBrokenContent) ? lastBrokenContent.length : undefined, 0, 'null content block 必须过滤')
  assert.equal(broken.some(e => e.type === 'step/start'), true, 'step 边界必须保留')
  const lastBrokenEndData: unknown = broken.at(-1)?.data
  const lastBrokenReason: unknown = typeof lastBrokenEndData === 'object' && lastBrokenEndData !== null ? Reflect.get(lastBrokenEndData, 'reason') : undefined
  assert.deepEqual(lastBrokenReason, { type: 'interrupted', kind: 'interrupted' }, '中断 reason 保义')

  // 负控：无 user/message 时不应写非法 fallback 标题（调用方回退 sessionTitle.rename）。
  const empty = createDetachedSession('s-v4-empty', [], { ...header, id: SessionId('s-v4-empty') })
  assert.equal(appendFallbackSessionTitle(empty, 'No User Message'), false)
})

// 负例留证 2026-12-20：BUG-883——buildProjectionSafeEvents 在「title 有效但非 user 无可引用 human seq」
// 的非法标题 continue 之前就 hasTitle=true → 后续不会补 fallback 标题（兜底被吞）。
test('BUG-883 buildProjectionSafeEvents：非法前置 session/title 不得置 hasTitle 吞掉兜底标题', () => {
  const header = { id: 's-883-title', version: 4, createdAt: 1000, cwd: '/tmp/ws', agentPreset: 'lead' }
  const safe = buildProjectionSafeEvents(header, [
    { type: 'session/title', seq: 0, time: 1001, data: { title: '尚未合法的标题', messageSeqs: [], source: { kind: 'fallback' } } },
    { type: 'user/message', seq: 1, time: 1002, data: { content: [{ type: 'text', text: '人类问题' }], source: { kind: 'user' } } },
  ], true)
  const titles = safe.filter(e => e.type === 'session/title')
  assert.ok(titles.some(e => (e.data as { source?: { kind?: string } }).source?.kind === 'fallback'), '被吞的 fallback 标题必须补回')
  assert.ok(titles.some(e => String((e.data as { title?: string }).title).includes('人类问题')))
})

// 负例留证 2026-12-20：BUG-883——decodeMultiFrameZstd 的 zstdDecompressSync 遇到坏尾帧直接抛，
// 前面解码成功的完整帧全丢。修复后逐帧 try/catch，保留有效前缀。
test('BUG-883 decodeMultiFrameZstd：坏尾帧只丢该帧，前面有效帧仍返回', () => {
  const goodText = '{"type":"turn/start","seq":1}\n'
  const good = zstdCompressSync(Buffer.from(goodText))
  const tail = zstdCompressSync(Buffer.from('{"type":"turn/end","seq":2}\n'), { params: { [zlibConstants.ZSTD_c_checksumFlag]: 1 } })
  const corrupt = Buffer.from(tail)
  corrupt[corrupt.length - 1] = (corrupt[corrupt.length - 1] ?? 0) ^ 0xff
  assert.equal(decodeMultiFrameZstd(Buffer.concat([good, corrupt])), goodText, '坏尾帧不得丢掉前面有效的整帧')
  assert.equal(decodeMultiFrameZstd(good), goodText, '正常单帧负控')
})

// 负例留证 2026-12-20：BUG-883——findSessionLogFile 直接 join(sessionsRoot, dirName, sessionId)，
// 没走 vendor `encodeSegment`：特殊 id 找不到，`../sneaky` 还会越出该组目录读外部日志。
test('BUG-883 findSessionLogFile：按 encodeSegment 查特殊 sessionId；../ 不得越组读日志', () => {
  const root = mkdtempSync(join(tmpdir(), 'bug883-session-path-'))
  try {
    const sessionsRoot = join(root, 'sessions')
    const group = join(sessionsRoot, 'group')
    const special = 'weird/id~0'
    const dir = join(group, 'weird~002Fid~007E0')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'session.v4.jsonl'), [
      JSON.stringify({ type: 'session', version: 4, id: special }),
      JSON.stringify({ type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } }),
    ].join('\n') + '\n')
    const got = readRawSessionFallback(special, { sessionsRoot })
    assert.ok(got !== undefined, 'encodeSegment 对应的目录必须能被找到')
    assert.equal(got.events.length, 1)

    const outside = join(sessionsRoot, 'sneaky')
    mkdirSync(outside, { recursive: true })
    writeFileSync(join(outside, 'session.v4.jsonl'), '{"type":"turn/start","seq":0,"time":1,"data":{"turn":1}}\n')
    assert.equal(readRawSessionFallback('../sneaky', { sessionsRoot }), undefined, '../ 不得越出组目录读日志')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
