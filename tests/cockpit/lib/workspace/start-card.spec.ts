// start-card — 意图优先首屏起步卡纯判据（D38 演进）：有用户消息即收起，空白新会话（含已有 drt_* 工作区）展示。
// 反证：删掉 userMessage 短路 / 破坏 countWorkspaceRuns 前缀判定 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countWorkspaceRuns, shouldShowStartCard } from '../../../../packages/deep-research-pack/src/lib/workspace/start-card.ts'
test('StartCard 列工作区根用 "."（空路径会被 workspaceFiles 拒）', () => {
  const source = readFileSync(join(fileURLToPath(new URL('../../../..', import.meta.url)),
    'packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx'), 'utf8')
  assert.doesNotMatch(source, /listDir\(sessionId, ''/, 'StartCard 又用空路径列根目录——首启会打 console.error 并让 console-clean 红')
  assert.match(source, /listDir\(sessionId, '\.'/, 'StartCard 没有用 "." 列工作区根')
})
test('blank 新会话（无用户消息）→ 显示（空工作区与已有 drt_* 回访工作区均显示意图卡）', () => {
  assert.equal(shouldShowStartCard({ hasUserMessage: false, entries: [] }), true)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, entries: [{ name: 'AGENTS.md' }, { name: 'templates' }] }), true)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, entries: [{ name: 'drt_probe' }] }), true)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, entries: [{ name: 'AGENTS.md' }, { name: 'drt_x' }] }), true)
})
test('有用户消息 → 收起（无论工作区是否已有 run）', () => {
  assert.equal(shouldShowStartCard({ hasUserMessage: true, entries: [] }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: true, entries: [{ name: 'drt_x' }] }), false)
})
test('DSH 原生会话态：同一会话首条发送/运行中/已有活跃目标/非空白/子会话/研究进行中均立刻收起', () => {
  const blankSession = {
    blank: true,
    promptAttempted: false,
    running: false,
    openState: 'open' as const,
    pendingSubmissionCount: 0,
    hasActiveConversationTarget: false,
    isSubagent: false,
  }
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: blankSession }), true)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, promptAttempted: true } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, pendingSubmissionCount: 1 } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, running: true } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, blank: false } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, hasActiveConversationTarget: true } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, summaryBlank: false } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, hasResearchRunActivity: true } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, isSubagent: true } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, openState: 'loading' } }), false)
  assert.equal(shouldShowStartCard({ hasUserMessage: false, session: { ...blankSession, openState: 'loading', summaryBlank: true } }), true)
})
test('countWorkspaceRuns 只计 drt_ 前缀（不误伤 drafts / drtish.md）', () => {
  assert.equal(countWorkspaceRuns([{ name: 'drafts', type: 'directory' }, { name: 'drtish.md', type: 'file' }]), 0)
  assert.equal(countWorkspaceRuns([
    { name: 'drt_a', type: 'directory' },
    { name: 'AGENTS.md', type: 'file' },
    { name: 'drt_b', type: 'directory' },
  ]), 2)
})
// 负例留证 2026-12-21：BUG-939——countWorkspaceRuns 只做 name.startsWith('drt_')，普通文件、
test('BUG-939 countWorkspaceRuns：只计目录且 DRT_DIR_RE 合法 slug（普通文件/空/非法名不计）', () => {
  assert.equal(countWorkspaceRuns([
    { name: 'drt_notes.md', type: 'file' },
    { name: 'drt_', type: 'directory' },
    { name: 'drt_bad name', type: 'directory' },
    { name: 'drtish.md', type: 'file' },
    { name: 'drt_ok', type: 'directory' },
    { name: 'drt_file_named', type: 'file' },
  ]), 1, '只有 drt_ok 是合法 run bundle（目录 + 合法 slug）')
  assert.equal(countWorkspaceRuns([
    { name: 'drt_a', type: 'directory' },
    { name: 'drt_b.v2', type: 'directory' },
  ]), 2, '合法多 run 计数保持')
})
