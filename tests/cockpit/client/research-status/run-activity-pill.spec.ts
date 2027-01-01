// run-activity-pill.spec.ts — Lead 回合已结束但原生 worker 仍活跃时，顶栏不得显示“已停”。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl } from '../../client-dom-helpers.ts'
import {
  makeResearchHeaderPillProps,
  makePackTranslator,
  makeSelectorHook,
  makeSessionListState,
  makeSessionProjectionSnapshot,
  makeSessionSnapshot,
  makeSessionSummary,
} from '../../client-fixture-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { ResearchHeaderPill } from '../../../../packages/deep-research-pack/src/client/research-status/index.ts'
import type { JournalFrame } from '../../../../packages/deep-research-pack/src/client/contract/status-types.ts'

test('ResearchHeaderPill：parent turn 已关、worker 仍 running → 继续显示研究推进中', async () => {
  const rtl = await loadRtl()
  const parent = SessionId('s-parent')
  const child = SessionId('s-child')
  const events = [
    { type: 'turn/start', seq: 1, time: 1, data: { turn: 1 } },
    { type: 'tool/call', seq: 2, time: 2, data: { turn: 1, callId: 'c1', name: 'write', arguments: { file_path: 'drt_demo/question.md' } } },
    { type: 'turn/end', seq: 3, time: 3, data: { turn: 1 } },
  ]
  const follow = async function* (): AsyncGenerator<JournalFrame> {
    yield { kind: 'history', events }
  }
  const sessions = makeSessionListState({
    ids: [parent, child],
    byId: {
      [parent]: makeSessionSummary({ id: parent, title: '等待队员', running: false }),
      [child]: makeSessionSummary({ id: child, title: 'worker', running: true }),
    },
    projectionsBySession: {
      [parent]: makeSessionProjectionSnapshot({
        values: {
          subagentCatalog: [{ id: child, name: 'worker', label: 'worker', mode: 'continuable', createdAt: 1 }],
        },
      }),
    },
  })
  try {
    const view = rtl.render(createElement(ResearchHeaderPill, makeResearchHeaderPillProps({
      sessionId: parent,
      t: makePackTranslator(zh),
      follow,
      useSessions: makeSelectorHook(sessions),
      useSession: makeSelectorHook(makeSessionSnapshot({ sessionId: parent, running: false })),
    })))
    const pill = await rtl.waitFor(() => {
      const el = view.container.querySelector('[data-testid="research-header-pill"]')
      if (el === null) throw new Error('wait pill')
      return el
    })
    assert.match(pill.textContent ?? '', new RegExp(zh.pillResearching), 'worker 活跃时不得显示已停/待继续')
    assert.doesNotMatch(pill.textContent ?? '', new RegExp(zh.pillSettled))
  } finally {
    rtl.cleanup()
  }
})
