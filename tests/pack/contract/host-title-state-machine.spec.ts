// host-title-state-machine.spec.mjs — M3 ④ Host 活/冷会话标题与恢复交错状态机属性测试。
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
import fc from 'fast-check'
import { AttachmentId } from '../../../vendor/dsh/packages/attachment/attachment/src/index.ts'
import { createDshHostBench, createUserMessage, SessionId } from '../dsh-host-bench-helpers.ts'
import { buildProjectionSafeEvents } from '../../../packages/deep-research-pack/src/session-log-fallback.ts'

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
          const session = bench.sessions.create(sid, { meta })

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
            const reentrancyWarns = bench.warns.filter((w) => w.includes('live session title fallback failed'))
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
        header as Parameters<typeof buildProjectionSafeEvents>[0],
        events as Parameters<typeof buildProjectionSafeEvents>[1],
        true,
      )
      for (const ev of safe) {
        if (ev.type === 'user/message') {
          const data = ev.data as { source?: { kind?: unknown } } | undefined
          assert.ok(data?.source !== undefined && typeof data.source.kind === 'string', '恢复后的 user/message 绝不得缺少 source.kind（BUG-633）')
        }
      }
      for (const criticalType of ['deliverables/presented', 'tool/call', 'tool/result', 'agent-preset/selected', 'goal/change']) {
        if (events.some((e) => e.type === criticalType)) {
          assert.ok(safe.some((e) => e.type === criticalType), `冷恢复绝不得丢弃关键投影事件 ${criticalType}（BUG-589）`)
        }
      }
    }),
    { numRuns: 80, seed: 20261213 },
  )
})
