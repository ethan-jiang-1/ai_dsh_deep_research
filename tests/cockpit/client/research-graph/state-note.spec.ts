// 负例留证 2026-11-14：BUG-045——失败态与未绑定态曾合流；graphStateNote 把 followError 单独一条。
// 红配方：删掉 followError 分支 → 失败态落到「尚未绑定」→ 本例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { graphStateNote, snapshotDiffMessage, type GraphStateNoteInput } from '../../../../packages/deep-research-pack/src/client/research-graph/state-note.ts'
import { INITIAL_GRAPH_FEED_STATE, reduceGraphFeed } from '../../../../packages/deep-research-pack/src/client/research-graph/graph-state.ts'

const base: GraphStateNoteInput = { planState: 'unbound', boundSlug: null, followError: null, hasPlan: false, hasEdges: false, hasTopLevel: false }

test('读失败 ≠ 未绑定：followError 在场时给失败态（BUG-045）', () => {
  const failed = graphStateNote({ ...base, followError: 'Remote stream WebSocket closed' })
  assert.ok(failed !== null)
  assert.equal(failed.title, '绑定状态读取失败')
  assert.match(failed.body, /Remote stream WebSocket closed/)
  assert.match(failed.body, /读不到/)
  const unbound = graphStateNote({ ...base })
  assert.ok(unbound !== null)
  assert.equal(unbound.title, '本会话尚未绑定 run')
  assert.doesNotMatch(unbound.body, /流断开/)
})

// 负例留证 2026-11-22：BUG-355——plan.md 读失败曾被降级成 missing，图谱说「没有 plan.md」。
// 红配方：把 useGraphFeed/reduceGraphFeed 的失败分支改回 missing → 本例如期红。
test('BUG-355：plan.md 读失败 = 独立失败态，不冒充「没有 plan.md」', async () => {
  const errState = reduceGraphFeed(INITIAL_GRAPH_FEED_STATE, { kind: 'plan-error' })
  assert.equal(errState.planState, 'error')
  const failed = graphStateNote({ ...base, planState: 'error', boundSlug: 'drt_x' })
  assert.ok(failed !== null)
  assert.equal(failed.title, '计划读取失败')
  assert.match(failed.body, /这不是「没有 plan\.md」/)
  const missing = graphStateNote({ ...base, planState: 'missing', boundSlug: 'drt_x' })
  assert.ok(missing !== null)
  assert.equal(missing.title, '没有可画的 DAG')
  assert.match(missing.body, /没有 plan\.md/)
  // 源码守卫：读失败分支必须派发 plan-error，不得落 missing（防止只改文案、状态仍合流）。
  const { readFileSync } = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const source = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts'),
    'utf8',
  )
  assert.match(source, /dispatch\(\{ kind: 'plan-error' \}\)/)
})

// 负例留证 2026-11-28：BUG-478——plan.md 有节点但无依赖边时，旧文案错怪 Team 看板缺 blocked_by 并声称
// 「图谱按 plan deps 画」。红配方：改回旧文案或删去 hasPlan && !hasEdges 映射 → 本例红。
test('BUG-478：plan.md 有节点但无依赖边时中英文如实说明以节点清单展示、不画依赖图', async () => {
  const { en, zh } = await import('../../../../packages/deep-research-pack/src/client/locales.ts')
  const makeT = (table: Record<string, string>) =>
    (key: string, params: Record<string, unknown> = {}): string =>
      String(table[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all))
  const zhNote = graphStateNote({ ...base, planState: 'ready', boundSlug: 'x', hasPlan: true, hasEdges: false, hasTopLevel: true }, makeT(zh))
  assert.ok(zhNote !== null)
  assert.match(zhNote.title, /plan\.md/)
  assert.match(zhNote.title, /deps/)
  assert.match(zhNote.body, /节点清单/)
  assert.doesNotMatch(zhNote.title + zhNote.body, /blocked_by|Team/)

  const enNote = graphStateNote({ ...base, planState: 'ready', boundSlug: 'x', hasPlan: true, hasEdges: false, hasTopLevel: true }, makeT(en))
  assert.ok(enNote !== null)
  assert.match(enNote.title, /plan\.md/)
  assert.match(enNote.title, /deps/)
  assert.match(enNote.body, /node list/i)
  assert.doesNotMatch(enNote.title + enNote.body, /blocked_by|[\u4e00-\u9fa5]/)

  const diffMsg = snapshotDiffMessage('invalid', makeT(zh), 3)
  assert.match(diffMsg ?? '', /v3/, 'snapshotDiffMessage 应渲染真实版本号而非仅字面 v?')
})

// 负例留证 2026-12-21：BUG-936——已绑定 slug 后 followError 被 boundSlug 分支吞掉（有 plan 有边 → null），
// 图停在旧状态却无「流断了」横幅；且 bind-slug 成功从不重置 followAttempt，重试预算耗尽后不再重试。
test('BUG-936 graphStateNote：已绑定 slug 后 followError 仍出错误横幅（说明显示的是上次 plan）', () => {
  const bound = graphStateNote({
    planState: 'ready', boundSlug: 'demo', followError: 'Remote stream WebSocket closed',
    hasPlan: true, hasEdges: true, hasTopLevel: true,
  })
  assert.ok(bound !== null, 'boundSlug 非空 + followError 非空必须出错误横幅')
  assert.match(bound.title, /流已断开/)
  assert.match(bound.body, /Remote stream WebSocket closed/)
  assert.match(bound.body, /上次成功读取/, '已绑定时必须说明显示的是上次读到的 plan')

  // 负控：unbound + followError 的既有文案保持
  const unbound = graphStateNote({ ...base, followError: 'Remote stream WebSocket closed' })
  assert.equal(unbound?.title, '绑定状态读取失败')
  assert.match(unbound?.body ?? '', /读不到/)
})

test('BUG-936 reduceGraphFeed：bind-slug 成功重置 followAttempt（未绑定/null 不重置）', () => {
  let state = INITIAL_GRAPH_FEED_STATE
  state = reduceGraphFeed(state, { kind: 'follow-retry' })
  state = reduceGraphFeed(state, { kind: 'follow-retry' })
  state = reduceGraphFeed(state, { kind: 'follow-retry' })
  assert.equal(state.followAttempt, 3)

  state = reduceGraphFeed(state, { kind: 'bind-slug', slug: null })
  assert.equal(state.followAttempt, 3, 'slug=null 不是成功绑定，不得重置预算')

  state = reduceGraphFeed(state, { kind: 'bind-slug', slug: 'demo' })
  assert.equal(state.followAttempt, 0, '成功绑定必须重置 followAttempt（重试预算恢复）')
})
