// prevention-seam-parity.vendor.spec.ts — 2026-12-20 classics 复盘 C5：vendor 接缝双向差分。
//
// 真源 = vendor 的 parser / projection; pack 不再靠记忆复写。负控：合法样本两边同判。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SessionSeq, TOOL_OUTCOME_UNKNOWN, type SessionEvent } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createToolResultMessage, type ToolCallId, type ToolSchema } from '@deepseek-ai/dsh-llm'
import { parseCredentialsDocument } from '../../vendor/dsh/packages/credentials/credentials-local/src/index.ts'
import {
  ASK_USER_QUESTION_TOOL, TIMED_WAIT_PARAMETER, foldUserQuestions,
} from '../../vendor/dsh/packages/interaction/user-questions/src/projection.ts'
import { credentialStatus } from '../../packages/deep-research-pack/src/doctor/credentials-status.ts'
import { foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'

test('prevention seam parity：doctor 的凭据可行性与 vendor parseCredentialsDocument 同判', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-prevention-credentials-'))
  const path = join(root, '.credentials.yaml')
  try {
    // 预发布 flat layout 由 vendor loadInitial 先 renderFlatLayoutMigration 再 parse；本表只比
    // post-migration 的 parse 语义（doctor 的扁平兼容见其自己的分支），故意不含 flat 行。
    const cases = [
      { label: 'version:1 refs 非空', text: 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-file\n', expectedPresent: true },
      { label: 'version:1 顶层键是 ignoredKeys', text: 'version: 1\nDEEPSEEK_API_KEY: sk-top\n', expectedPresent: false },
      { label: 'version:2 会让 boot 抛', text: 'version: 2\nrefs:\n  DEEPSEEK_API_KEY: sk-v2\n', expectedPresent: false },
      { label: '空文档是合法空存储', text: '', expectedPresent: false },
    ] as const
    for (const item of cases) {
      writeFileSync(path, item.text)
      chmodSync(path, 0o600)
      let vendorGreen = false
      try {
        vendorGreen = (parseCredentialsDocument(item.text, path).refs.get('DEEPSEEK_API_KEY') ?? '') !== ''
      } catch {
        vendorGreen = false
      }
      const doctorGreen = credentialStatus({ env: {}, dshHome: root, cwd: root }).ok
      assert.equal(vendorGreen, item.expectedPresent, `vendor 判据前提漂移：${item.label}`)
      assert.equal(doctorGreen, vendorGreen, `doctor 与 vendor 分裂：${item.label}`)
    }
  } finally {
    try { chmodSync(path, 0o600) } catch {}
    rmSync(root, { recursive: true, force: true })
  }
})

test('prevention seam parity：TOOL_OUTCOME_UNKNOWN 在 vendor userQuestions 与 pack HITL fold 都保持活跃', () => {
  const callId = brandString<ToolCallId>('call_prevention_ask')
  const schema: ToolSchema = {
    name: ASK_USER_QUESTION_TOOL,
    description: 'Ask brief questions.',
    parameters: { type: 'object', properties: { questions: { type: 'array' }, [TIMED_WAIT_PARAMETER]: { type: 'integer' } } },
  }
  const event = <K extends SessionEvent['type']>(seq: number, type: K, data: SessionEvent<K>['data']): SessionEvent =>
    ({ type, seq: SessionSeq(seq), time: seq, data }) as SessionEvent
  const header = event(0, 'request/header', {
    header: { config: { provider: 'deepseek-official', model: 'deepseek-v4-flash' }, tools: [schema] },
    reason: 'initial',
  })
  const asked = event(1, 'tool/call', {
    turn: 1, step: 1, callId, name: ASK_USER_QUESTION_TOOL,
    arguments: JSON.stringify({ questions: [{ id: 'scope', question: 'Which scope?', header: 'Scope', options: [{ label: 'All' }] }] }),
  })
  const crashed = event(2, 'tool/result', {
    turn: 1, step: 1,
    message: createToolResultMessage({ callId, content: [{ type: 'text', text: 'interrupted after recorded' }], isError: true }),
    error: { name: 'SessionFormatError', code: TOOL_OUTCOME_UNKNOWN },
  })
  const events = [header, asked, crashed]
  const vendor = foldUserQuestions(events)
  assert.equal(vendor.active.length, 1)
  assert.equal(vendor.active[0]?.state, 'continued', 'vendor 的崩溃恢复结果必须仍可答')
  assert.equal(foldHitlPending(events).pending, true, 'pack 必须对齐 vendor：TOOL_OUTCOME_UNKNOWN 不清 pending')

  const answered = event(2, 'tool/result', {
    turn: 1, step: 1,
    message: createToolResultMessage({
      callId,
      content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'scope', selected: ['All'] }] }) }],
      isError: false,
    }),
  })
  const settled = [header, asked, answered]
  assert.equal(foldUserQuestions(settled).active.length, 0, '负控：正常 answers result 必须关闭 vendor 提问')
  assert.equal(foldHitlPending(settled).pending, false, '负控：正常 answers result 关闭 pack pending')
})
