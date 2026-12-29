// research-tool-card.spec.ts — ResearchToolCard 富语义工具卡与 external 子代理过滤回归（Wave C2 自 final-studio-r2 归位）。
import { afterEach, test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionListState, SessionProjectionSnapshot, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ToolResultNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { ResearchToolCard } from '../../../../packages/deep-research-pack/src/client/research-status/ResearchToolCard.tsx'
import { flushUi, loadRtl } from '../../client-dom-helpers.ts'
import {
  makeGlobalStandardProps,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeSessionStandardProps,
  makeSessionSummary,
} from '../../client-fixture-helpers.ts'

type ResearchToolCardProps = Parameters<typeof ResearchToolCard>[0]
type ToolUseSessions = NonNullable<ResearchToolCardProps['useSessions']>
type SubagentCatalogEntry = NonNullable<SessionProjectionSnapshot['values']['subagentCatalog']>[number]
const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((zh as Readonly<Record<string, string>>)[key]), params)

afterEach(() => {
  cleanup()
})

function makeToolSessions(
  byId: Record<string, SessionSummary>,
  projectionsBySession: Record<string, SessionProjectionSnapshot>,
): ToolUseSessions {
  const state: SessionListState = makeSessionListState({
    ids: [],
    byId,
    projectionsBySession,
  })
  return selector => selector(state)
}

function makeToolResultBlock(opts: {
  readonly callId?: string
  readonly call: { readonly name: string; readonly argsRaw: string }
  readonly isError?: boolean
  readonly content?: ToolResultNode['content']
  readonly meta?: unknown
}): ToolResultNode {
  return {
    kind: 'tool-result',
    seq: 1,
    time: 1_000,
    callId: opts.callId ?? 'tc-1',
    name: opts.call.name,
    args: PartialArguments.fromText(opts.call.argsRaw),
    call: { name: opts.call.name, argsRaw: opts.call.argsRaw },
    callTime: 900,
    content: opts.content ?? [],
    isError: opts.isError ?? false,
    ...(opts.meta !== undefined ? { meta: opts.meta } : {}),
    subCalls: [],
  }
}

function makeToolCardProps(overrides: {
  readonly sessionId: SessionId
  readonly toolName: string
  readonly block: ToolResultNode
  readonly useSessions?: ToolUseSessions
  readonly openMember?: ResearchToolCardProps['openMember']
}): ResearchToolCardProps {
  return {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(overrides.sessionId),
    useDisclosure: () => ({ expanded: false, setExpanded: () => {}, toggle: () => {} }),
    callId: overrides.block.callId,
    toolName: overrides.toolName,
    openFile: () => {},
    loadImage: async () => '',
    phase: 'result',
    block: overrides.block,
    t: tZh,
    ...(overrides.useSessions !== undefined ? { useSessions: overrides.useSessions } : {}),
    ...(overrides.openMember !== undefined ? { openMember: overrides.openMember } : {}),
  }
}

test('ResearchToolCard：web_search / spawn_teammate 渲染结构化富语义展开体并支持跳转队员会话', async () => {
  const { container } = render(createElement(ResearchToolCard, makeToolCardProps({
    toolName: 'web_search',
    sessionId: SessionId('s1'),
    block: makeToolResultBlock({
      isError: false,
      call: { name: 'web_search', argsRaw: JSON.stringify({ queries: ['DeepSeek Harness'] }) },
      meta: {
        answer: 'Plugin-first harness.',
        sources: [{ url: 'https://deepseek.com/docs', title: 'DeepSeek Docs', snippet: 'Architecture overview' }],
        truncated: false,
      },
    }),
  })))
  const rowBtn = container.querySelector('[role="button"], button')
  assert.ok(rowBtn !== null)
  fireEvent.click(rowBtn)
  await flushUi(act)
  assert.ok(container.querySelector('[data-testid="tool-card-web-search"]') !== null, 'web_search 应渲染原生 WebBlock')
  assert.match(container.textContent ?? '', /DeepSeek Docs/)
  assert.equal(container.querySelector('pre'), null, '富语义 web_search 不应退回裸 JSON <pre>')

  cleanup()

  const jumped: Array<readonly [SessionId, SessionId]> = []
  const leadId = SessionId('lead-1')
  const memberId = SessionId('member-scout-1')
  const { container: teamContainer } = render(createElement(ResearchToolCard, makeToolCardProps({
    toolName: 'subagent',
    sessionId: leadId,
    openMember: (lead, member) => { jumped.push([lead, member]) },
    useSessions: makeToolSessions(
      { [memberId]: makeSessionSummary({ id: memberId, running: true }) },
      {
        [leadId]: makeSessionProjectionSnapshot({
          values: {
            subagentCatalog: [
              { id: memberId, createdAt: 1000, mode: 'continuable', name: 'scout-1', label: '负责 W1.2 公开财报侦察' },
            ],
          },
        }),
      },
    ),
    block: makeToolResultBlock({
      isError: false,
      call: { name: 'subagent', argsRaw: JSON.stringify({ name: 'scout-1', agent_preset: 'scout', description: '负责 W1.2 公开财报侦察' }) },
    }),
  })))
  const teamBtn = teamContainer.querySelector('[role="button"], button')
  assert.ok(teamBtn !== null)
  fireEvent.click(teamBtn)
  await flushUi(act)
  assert.ok(teamContainer.querySelector('[data-testid="tool-card-delegation"]') !== null)
  assert.match(teamContainer.textContent ?? '', /W1\.2/)
  const jumpBtn = teamContainer.querySelector('[data-testid="tool-card-open-member"]')
  assert.ok(jumpBtn !== null, '队员存在时应显示跳转子会话按钮')
  fireEvent.click(jumpBtn)
  assert.deepEqual(jumped, [[leadId, memberId]])

  const { toolResultBodyOf } = await import('../../../../packages/deep-research-pack/src/lib/events/tool-card.ts')
  const noMetaFetch = toolResultBodyOf(
    'web_fetch',
    { kind: 'tool-result', isError: false, output: 'Fetched body' },
    { url: 'https://example.com/spec' },
    JSON.stringify({ url: 'https://example.com/spec' }),
  )
  assert.equal(noMetaFetch?.kind, 'fallback', '无 meta 的 web_fetch 不得伪造 HTTP 200')
})


// 负例留证 2026-12-07：BUG-711——外部子代理（mode: 'external'）在 ResearchToolCard / StatusActivitySection / ResearchGraphTab 仍渲染失效的本地子会话跳转按钮；
// 红配方：去掉 canOpenMemberSession 过滤 → BUG-711 用例红。
test('BUG-711 ResearchToolCard / team-members：外部子代理（mode="external"）不得渲染本地子会话跳转按钮', async () => {
  const teamMod = await import('../../../../packages/deep-research-pack/src/lib/events/team-members.ts')

  assert.equal(typeof teamMod.canOpenMemberSession, 'function', 'BUG-711：team-members 必须导出共享谓词 canOpenMemberSession')
  assert.equal(teamMod.canOpenMemberSession({ mode: 'external' }), false, 'external 子代理不可作为本地子会话打开')
  assert.equal(teamMod.canOpenMemberSession({ mode: 'continuable' }), true, 'continuable 子代理可打开')
  assert.equal(teamMod.canOpenMemberSession({}), true, '未声明 mode 的传统本地队员保持可打开')

  try {
    const leadId = SessionId('lead-1')
    const makeToolProps = (name: string, mode: 'external' | 'continuable', id: string): ResearchToolCardProps => {
      const entry: SubagentCatalogEntry = mode === 'external'
        ? { id: SessionId(id), name, mode, createdAt: 1000 }
        : { id: SessionId(id), name, mode, createdAt: 1000, label: name }
      return makeToolCardProps({
        sessionId: leadId,
        toolName: 'spawn_teammate',
        block: makeToolResultBlock({
          callId: `tc-${id}`,
          call: { name: 'spawn_teammate', argsRaw: JSON.stringify({ name, prompt: 'check' }) },
          isError: false,
          content: [{ type: 'text', text: 'spawned' }],
        }),
        useSessions: makeToolSessions(
          {},
          {
            [leadId]: makeSessionProjectionSnapshot({
              values: { subagentCatalog: [entry] },
            }),
          },
        ),
        openMember: () => {},
      })
    }
    const extToolView = render(createElement(ResearchToolCard, makeToolProps('external-scout', 'external', 'ext-1')))
    const extToggle = extToolView.container.querySelector('[role="button"], button')
    if (extToggle) fireEvent.click(extToggle)
    assert.ok(extToolView.container.querySelector('[data-testid="tool-card-delegation"]'), 'delegation 卡片应展开')
    assert.equal(
      extToolView.container.querySelector('[data-testid="tool-card-open-member"]') === null,
      true,
      'BUG-711：external 子代理的派发工具卡不得渲染 tool-card-open-member 按钮',
    )
    cleanup()

    const locToolView = render(createElement(ResearchToolCard, makeToolProps('local-scout', 'continuable', 'loc-1')))
    const locToggle = locToolView.container.querySelector('[role="button"], button')
    if (locToggle) fireEvent.click(locToggle)
    assert.ok(locToolView.container.querySelector('[data-testid="tool-card-delegation"]'), 'delegation 卡片应展开')
    assert.ok(
      locToolView.container.querySelector('[data-testid="tool-card-open-member"]'),
      'BUG-711：continuable 本地队员的派发工具卡必须正常渲染 tool-card-open-member 按钮',
    )
  } finally {
    cleanup()
  }
})
