// bundle-bind 回归 — 会话 → run bundle 绑定折算（keyless；RFC right-pane-ux-debt：
// 状态页签只跟本会话自己的 run）。信号 = tool/call 参数里的 drt_<slug>/ 路径形态。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { sessionBindingOf, sessionBundleOf } from '../../../packages/deep-research-pack/src/lib/run/client-run.ts'
import { toolCall } from '../../fixtures/events.ts'

// wire 正本 = tests/fixtures/events.ts；字符串 arguments 原样传（坏 JSON 负例形态）。
const call = (name: string, args?: unknown) => toolCall({ name, arguments: args })
const ev = (type: string, data: Record<string, unknown> = {}) => ({ type, data })

test('write/edit 调用携带 bundle 内路径 → 绑定该 slug', () => {
  const events = [
    ev('session'), ev('turn/start'),
    call('write', { path: 'drt_dsh-release-watch/question.md', content: '# q' }),
    call('edit', { path: 'drt_dsh-release-watch/journal.md', old: 'a', new: 'b' }),
  ]
  assert.equal(sessionBundleOf(events), 'dsh-release-watch')
})

test('read/glob/grep 调用同样可绑（恢复会话场景）', () => {
  const events = [
    call('read', { path: 'drt_cn-llm-infra/final.md' }),
    call('glob', { pattern: 'drt_cn-llm-infra/evidence/*.md' }),
  ]
  assert.equal(sessionBundleOf(events), 'cn-llm-infra')
})

test('无 bundle 动作（纯检索/抓取会话）→ undefined（不显示别家数据）', () => {
  const events = [
    call('web_search', { queries: ['DSH harness'] }),
    call('web_fetch', { url: 'https://api-docs.deepseek.com/' }),
    ev('assistant/message', { message: { content: [{ type: 'text', text: '探针完成' }] } }),
  ]
  assert.equal(sessionBundleOf(events), undefined)
})

test('写强读弱：先写 A 后读 B（立项预检读旧 bundle 的实测形态）→ 仍绑 A（G4）', () => {
  const events = [
    call('write', { path: 'drt_first-run/question.md' }),
    call('read', { path: 'drt_second-run/final.md' }),
  ]
  assert.equal(sessionBundleOf(events), 'first-run')
})

test('多个写命中 → 最新写为准（另起/转续场景）', () => {
  const events = [
    call('write', { path: 'drt_first-run/question.md' }),
    call('edit', { path: 'drt_second-run/journal.md' }),
  ]
  assert.equal(sessionBundleOf(events), 'second-run')
})

test('sessionBindingOf 暴露绑定强度：仅读命中 → boundBy read（挂起期消费方据此抑制渐进面）', () => {
  const events = [call('read', { path: 'drt_cn-us-open-source/question.md' })]
  assert.deepEqual(sessionBindingOf(events), { slug: 'cn-us-open-source', boundBy: 'read', kickoffSeen: false })
})

test('sessionBindingOf：写命中 → boundBy write；无命中 → 全 undefined', () => {
  assert.deepEqual(sessionBindingOf([call('write', { path: 'drt_a/x.md' })]), { slug: 'a', boundBy: 'write', kickoffSeen: false })
  assert.deepEqual(sessionBindingOf([]), { slug: undefined, boundBy: undefined, kickoffSeen: false })
})

// ── kickoffSeen（BUG-001：立项轨道信号——ask_user_question 调用或 research-brief skill 加载）──
// 负例留证 2026-10-03：BUG-001——旧实现立项窗口仅靠 read 命中旧 bundle 即展示旧研究进度，
// 无 kickoffSeen 信号抑制。红配方：删掉 kickoffSeen 置位分支 → 下方两例变 false。

test('kickoff：research-brief skill 加载（开工第一步）→ kickoffSeen true（BUG-001）', () => {
  const events = [call('skill', { name: 'research-brief' })]
  assert.equal(sessionBindingOf(events).kickoffSeen, true)
})

test('kickoff：ask_user_question 调用（HITL1 三问）→ kickoffSeen true（含仅读绑定的立项窗口）', () => {
  const events = [
    call('read', { path: 'drt_old-run/final.md' }), // 预检读取旧 bundle（错绑源）
    call('ask_user_question', { questions: [{ id: 'q1', header: '研究类型' }] }),
  ]
  const b = sessionBindingOf(events)
  assert.equal(b.slug, 'old-run')
  assert.equal(b.boundBy, 'read')
  assert.equal(b.kickoffSeen, true) // 消费方据此抑制："这场还没开始"
})

test('kickoff：恢复会话形态（只读目标 bundle、无立项动作）→ kickoffSeen false（渐进面不受影响）', () => {
  const events = [
    call('read', { path: 'drt_cn-llm-infra/question.md' }),
    call('read', { path: 'drt_cn-llm-infra/topics.md' }),
  ]
  assert.equal(sessionBindingOf(events).kickoffSeen, false)
})

test('kickoff 边界：别的 skill 不算；畸形 skill 参数 fail-soft', () => {
  assert.equal(sessionBindingOf([call('skill', { name: 'synthesis' })]).kickoffSeen, false)
  assert.equal(sessionBindingOf([call('skill', '{"name":"research')]).kickoffSeen, false)
  assert.equal(sessionBindingOf([call('skill', 'not-json')]).kickoffSeen, false)
})

test('用户消息文本提到 drt_ 不构成绑定（只认工具调用——问句顺带提及 ≠ 真的在动手）', () => {
  const events = [
    ev('user/message', { content: [{ type: 'text', text: '继续 drt_some-run 这个 run' }] }),
    call('web_search', { queries: ['x'] }),
  ]
  assert.equal(sessionBundleOf(events), undefined)
})

test('截断 JSON 参数 → 跳过不崩（流式前缀形态）', () => {
  const events = [call('write', '{"path":"drt_probe/que')]
  assert.equal(sessionBundleOf(events), undefined)
})

test('畸形输入 fail-soft 不崩', () => {
  assert.equal(sessionBundleOf([]), undefined)
  assert.equal(sessionBundleOf([null, undefined, 'x', 42, {}, ev('tool/call')]), undefined)
})

test('slug 形态边界：连字符合法、数字合法、斜杠后必须真有路径段', () => {
  assert.equal(sessionBundleOf([call('write', { path: 'drt_a-1-b/v2/x.md' })]), 'a-1-b')
  assert.equal(sessionBundleOf([call('write', { file_path: 'notes.md', content: 'mention drt_foo/ in prose only' })]), undefined) // 正文提及不算绑定（BUG-090）
})

test('深研窄写工具单独建立 write 强绑定；失败的窄写调用被忽略', () => {
  const narrowOnly = [call('protocol_commit', { bundle: 'drt_narrow-only' })]
  assert.deepEqual(sessionBindingOf(narrowOnly), { slug: 'narrow-only', boundBy: 'write', kickoffSeen: false })

  const failedNarrow = [
    { type: 'tool/call', data: { callId: 'c-fail', name: 'claims_submit', arguments: { bundle: 'drt_failed-run' } } },
    { type: 'tool/result', data: { message: { toolCallId: 'c-fail', isError: true, content: [{ type: 'text', text: 'err' }] } } },
  ]
  assert.deepEqual(sessionBindingOf(failedNarrow), { slug: undefined, boundBy: undefined, kickoffSeen: false })
})


// 负例留证 2026-11-12：BUG-096——修复前任何 ask_user_question 都置 kickoff；HITL2 交付审阅
// 被误当新 run 开工。还原法 = isKickoffCall 对 ask 直接 true。
test('BUG-096 kickoff：HITL1 三问才算；HITL2 交付审阅/未知 ask 不算', () => {
  const hitl1 = call('ask_user_question', { questions: [{ id: 'q1', header: '研究类型' }] })
  const hitl2 = call('ask_user_question', { questions: [{ id: 'q1', header: '审阅与拍板', options: ['定稿（按现稿交付）'] }] })
  const unknown = call('ask_user_question', { questions: [{ id: 'q1', header: '中途确认' }] })
  assert.equal(sessionBindingOf([hitl1]).kickoffSeen, true)
  assert.equal(sessionBindingOf([hitl2]).kickoffSeen, false)
  assert.equal(sessionBindingOf([unknown]).kickoffSeen, false)
  assert.equal(sessionBindingOf([call('skill', { name: 'research-brief' })]).kickoffSeen, true)
})


// 负例留证 2026-11-12：BUG-090——修复前全量 stringify 参数，正文里的 drt_ 也强绑定。
// 还原法 = slugInArgs 回到 JSON.stringify(obj) 子串匹配。
test('BUG-090 绑定只看真实路径字段：正文/grep pattern 不绑，路径段边界要成立', () => {
  assert.equal(sessionBundleOf([call('write', { file_path: 'notes.md', content: 'see drt_other/run.md' })]), undefined)
  assert.equal(sessionBundleOf([call('grep', { pattern: 'drt_other/run.md' })]), undefined)
  assert.equal(sessionBundleOf([call('write', { file_path: 'drt_real/run.md' })]), 'real')
  assert.equal(sessionBundleOf([call('glob', { pattern: 'drt_globbed/evidence/*.md' })]), 'globbed')
  assert.equal(sessionBundleOf([call('write', { file_path: 'not_drt_fake/x.md' })]), undefined)
  assert.equal(sessionBundleOf([call('read', { paths: ['a.md', 'drt_multi/final.md'] })]), 'multi')
})

// 负例留证 2026-11-13：BUG-135——slug 字符集未成文，下划线/点号目录静默不绑定。
// 还原法 = bind 正则退回 [a-z0-9][a-z0-9-]*。
test('BUG-135 slug 字符集：下划线/点号/大写目录也绑定', () => {
  assert.equal(sessionBundleOf([call('write', { file_path: 'drt_llm_inference_cost/final.md' })]), 'llm_inference_cost')
  assert.equal(sessionBundleOf([call('write', { file_path: 'drt_v1.2/final.md' })]), 'v1.2')
  assert.equal(sessionBundleOf([call('write', { file_path: 'drt_Mixed_Case/final.md' })]), 'Mixed_Case')
  assert.equal(sessionBundleOf([call('write', { file_path: 'drt_bad slug/final.md' })]), undefined)
})

// 负例留证 2026-11-24：BUG-427——kickoffSeen 只认中文字面「研究类型」；结构化 id
// `research_type` 或英文题面（文档推荐形态）判 false，立项窗口把上一场 run 当本场。
// 红配方：把 isKickoffCall 的判型改回 `JSON.stringify(obj).includes('研究类型')`。
test('BUG-427：结构化 id / 英文 HITL1 同样触发 kickoffSeen（与 askKindOf 同源）', () => {
  const withRead = (askArgs: Record<string, unknown>) => [call('read', { path: 'drt_old-run/final.md' }), call('ask_user_question', askArgs)]
  const cases: ReadonlyArray<readonly [string, Record<string, unknown>]> = [
    ['结构化 id', { questions: [{ id: 'research_type', header: 'Research type' }] }],
    ['英文题面', { questions: [{ header: 'Research type' }] }],
    ['中文题面（回归）', { questions: [{ header: '研究类型' }] }],
  ]
  for (const [label, askArgs] of cases) {
    const b = sessionBindingOf(withRead(askArgs))
    assert.equal(b.kickoffSeen, true, `${label} 必须触发 kickoffSeen`)
    assert.equal(b.slug, 'old-run')
    assert.equal(b.boundBy, 'read')
  }
  // 负控：HITL2 交付审阅卡不是立项（BUG-096），不得触发 kickoffSeen。
  assert.equal(sessionBindingOf([call('ask_user_question', { questions: [{ id: 'hitl2_delivery', header: 'Delivery review' }] })]).kickoffSeen, false)
})

// 负例留证 2026-12-13：BUG-774——WRITE_TOOLS 与 extractSlugFromToolArgs 未纳入 apply_patch，
// 导致仅用 apply_patch 写入 drt_<slug>/ 时 boundBy 退化成 read 甚至完全未绑定。
// 红配方：journal-wire 移除 apply_patch 解析 → sessionBindingOf 返回 slug=undefined 变红。
test('BUG-774 bundle-bind：apply_patch 写 drt_<slug>/ 强绑定 writeSlug 与 boundBy="write"', () => {
  const b = sessionBindingOf([
    call('read', { path: 'drt_old/question.md' }),
    call('apply_patch', {
      input: '*** Begin Patch\n *** Add File: drt_patched_run/question.md\n+# q\n*** End Patch',
    }),
  ])
  assert.deepEqual(b, { slug: 'patched_run', boundBy: 'write', kickoffSeen: false })
})

// 负例留证 2026-12-27：BUG-1242 —— 同一 extractSlugFromToolArgs 的 bundle-bind 消费方
// 也必须给 workspaceRoot，否则绝对路径会绑定到祖先 drt_projects。
test('BUG-1242 bundle-bind：workspaceRoot 锚定后祖先 drt_* 不抢 slug', () => {
  const events = [call('write', { file_path: '/Users/alice/drt_projects/drt_demo/topics.md' })]
  assert.equal(sessionBundleOf(events, '/Users/alice/drt_projects'), 'demo')
  assert.equal(sessionBundleOf(events), 'projects', '无 workspaceRoot 的旧调用保持原样')
})

test('BUG-1242 bundle-bind：workspaceRoot 自身是 bundle 时根内路径仍绑定自身', () => {
  assert.equal(sessionBundleOf([call('write', { file_path: '/ws/drt_demo/topics.md' })], '/ws/drt_demo'), 'demo')
  assert.equal(sessionBundleOf([call('write', { file_path: 'topics.md' })], '/ws/drt_demo'), 'demo')
})

// 负例留证 2026-12-27：BUG-1243 —— 同一 sessionBindingOf 消费方也要裁掉 seeded/fork 继承前缀。
test('BUG-1243 bundle-bind：seeded 继承前缀的写不建立本会话绑定', () => {
  const inherited = [
    { type: 'session', isSeeded: true },
    call('write', { file_path: 'drt_a/topics.md' }),
    { type: 'session/end-seed', data: { inherited: true } },
  ]
  assert.equal(sessionBundleOf(inherited, '/ws'), undefined)
  assert.equal(sessionBundleOf([...inherited, call('write', { file_path: 'drt_b/topics.md' })], '/ws'), 'b')
})

test('sessionBindingOf：支持显式传入 sessionHeader 裁除 seeded 继承前缀', () => {
  const inheritedWithoutHeaderEvent = [
    call('write', { file_path: 'drt_parent/topics.md' }),
    { type: 'session/end-seed', data: { inherited: true } },
    call('write', { file_path: 'drt_child/topics.md' }),
  ]
  assert.equal(sessionBindingOf(inheritedWithoutHeaderEvent, '/ws', { isSeeded: true }).slug, 'child')
  const inheritedOnly = [
    call('write', { file_path: 'drt_parent/topics.md' }),
    { type: 'session/end-seed', data: { inherited: true } },
  ]
  assert.equal(sessionBindingOf(inheritedOnly, '/ws', { isSeeded: true }).slug, undefined)
})

test('失败写入不建立强写绑定：tool/result isError 或 error 回退到此前成功绑定', () => {
  const failedWriteOnly = [
    { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_a/topics.md' }) } },
    { type: 'tool/result', data: { message: { toolCallId: 'w1', isError: true, content: [{ type: 'text', text: 'guard denied' }] } } },
  ]
  assert.deepEqual(sessionBindingOf(failedWriteOnly, '/ws'), { slug: undefined, boundBy: undefined, kickoffSeen: false })

  const readThenFailedWrite = [
    { type: 'tool/call', data: { callId: 'r1', name: 'read', arguments: JSON.stringify({ path: 'drt_ok/question.md' }) } },
    { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ file_path: 'drt_bad/topics.md' }) } },
    { type: 'tool/result', data: { callId: 'w2', error: { message: 'denied' } } },
  ]
  assert.deepEqual(sessionBindingOf(readThenFailedWrite, '/ws'), { slug: 'ok', boundBy: 'read', kickoffSeen: false })

  const goodWriteThenFailedWrite = [
    { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_good/question.md' }) } },
    { type: 'tool/result', data: { message: { toolCallId: 'w1', isError: false, content: [{ type: 'text', text: 'ok' }] } } },
    { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ file_path: 'drt_bad/question.md' }) } },
    { type: 'tool/result', data: { message: { toolCallId: 'w2', isError: true, content: [{ type: 'text', text: 'denied' }] } } },
  ]
  assert.deepEqual(sessionBindingOf(goodWriteThenFailedWrite, '/ws'), { slug: 'good', boundBy: 'write', kickoffSeen: false })

  const crashUnknownWrite = [
    { type: 'tool/call', data: { callId: 'w3', name: 'write', arguments: JSON.stringify({ file_path: 'drt_demo/notes.md' }) } },
    {
      type: 'tool/result',
      data: {
        message: { toolCallId: 'w3', isError: true, content: [{ type: 'text', text: 'interrupted' }] },
        error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
      },
    },
  ]
  assert.deepEqual(sessionBindingOf(crashUnknownWrite, '/ws'), { slug: 'demo', boundBy: 'write', kickoffSeen: false })
})
