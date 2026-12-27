// prefill.spec.ts — 「填入草稿」非破坏性决策（BUG-640）与 research-final 面板阅读态（BUG-656）。
//
// 负例留证 2026-12-05：BUG-640——把 `prefillActionOf` 的手改分支改回「`prefilledCopy !== null → setDraft`」
// （旧实现）→ 本例「用户草稿被整框清空」断言如实红；BUG-656——让 BriefView 重新自持 slideMode/slideIndex
// → 全屏切换后模式与页码归零，本例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const CLIENT = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')

function readClient(name: string): string {
  return readFileSync(join(CLIENT, name), 'utf8')
}

test('BUG-640 填入草稿：只在「空框或整框恰等于上次预填」时整框替换，否则只追加，绝不静默清空', async () => {
  const { prefillActionOf } = await import('../../../../packages/deep-research-pack/src/client/contract/prefill.ts')
  const COPY_A = '请围绕以下下一版优先项补充研究：A'
  const COPY_B = '请围绕以下下一版优先项补充研究：B'

  // 空框 → 替换（安全）
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: null, copyText: COPY_A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '   ', prefilledCopy: null, copyText: COPY_A }), 'replace')
  // 首次点击：框里是用户草稿 → 只能追加
  assert.equal(prefillActionOf({ currentDraft: 'USER_DRAFT ', prefilledCopy: null, copyText: COPY_A }), 'append')
  // 框里恰好就是上次预填 → 换另一条可以整框替换（无缝切换）
  assert.equal(prefillActionOf({ currentDraft: COPY_A, prefilledCopy: COPY_A, copyText: COPY_B }), 'replace')
  // 用户在同一条之后又手写 → 不得替换
  assert.equal(prefillActionOf({ currentDraft: `${COPY_A} 再补一句`, prefilledCopy: COPY_A, copyText: COPY_B }), 'append')
  // 同一条再次点击 → 跳过（不重复叠加）
  assert.equal(prefillActionOf({ currentDraft: COPY_A, prefilledCopy: COPY_A, copyText: COPY_A }), 'skip')
  // 读不到草稿 → 永不整框替换
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: null, copyText: COPY_A }), 'append')
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: COPY_A, copyText: COPY_A }), 'skip')

  const source = readClient('research-final/ResearchFinalTab.tsx')
  assert.match(source, /useDraftPrefill\(/, '终稿页签必须走共享的预填执行器')
  assert.doesNotMatch(source, /if \(!inputActions\.insertText\(copyText, span\)\) inputActions\.setDraft\(copyText\)/, '插入失败不得回退成整框 setDraft')
  assert.match(readClient('contract/prefill.ts'), /prefillActionOf\(/, '执行器必须消费决策函数')
})

// 负例留证 2026-12-07：BUG-699——useDraftPrefill 向已有草稿追加时无换行直接粘连正文，且在 insertText 返回 false 时仍提前退出全屏；
// 红配方：删掉 appendPayloadOf 换行或把 toggleFullscreen 放回 insertText 之前 → BUG-699 用例红。
test('BUG-699 useDraftPrefill：向非空非换行结尾草稿追加时前置换行，且仅在写入成功后才退出全屏', async () => {
  const prefillMod = await import('../../../../packages/deep-research-pack/src/client/contract/prefill.ts')
  assert.equal(typeof prefillMod.appendPayloadOf, 'function', 'BUG-699：必须导出 appendPayloadOf 纯函数处理换行分隔')
  assert.equal(prefillMod.appendPayloadOf('我先问一个问题：', '补查主张 A'), '\n补查主张 A', 'BUG-699：已有草稿末尾无换行时必须前置 \\n')
  assert.equal(prefillMod.appendPayloadOf('我先问一个问题：\n', '补查主张 A'), '补查主张 A', '已有草稿以换行结尾时不重复加 \\n')
  assert.equal(prefillMod.appendPayloadOf('', '补查主张 A'), '补查主张 A', '空草稿不前置 \\n')
  assert.equal(prefillMod.appendPayloadOf(null, '补查主张 A'), '补查主张 A', '未知草稿不前置 \\n')

  const { createElement } = await import('react')
  const { loadRtl } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const inserted: string[] = []
  let fsToggles = 0
  let allowInsert = false
  const prefillHolder: { fn: ((copyText: string) => void) | null } = { fn: null }
  function Harness({ draft }: { readonly draft: string }) {
    const { prefillDraft } = prefillMod.useDraftPrefill({
      inputActions: {
        captureInsertion: () => ({ start: draft.length, end: draft.length, revision: 1 }),
        insertText: (text) => {
          if (!allowInsert) return false
          inserted.push(text)
          return true
        },
        setDraft: () => {},
      },
      useInput: sel => sel({ draft }),
      isFullscreen: true,
      toggleFullscreen: () => { fsToggles += 1 },
    })
    prefillHolder.fn = prefillDraft
    return createElement('div')
  }
  try {
    rtl.render(createElement(Harness, { draft: '已有问题' }))
    // 1. insertText 失败时绝不得退出全屏
    assert.ok(prefillHolder.fn !== null)
    const callPrefill = prefillHolder.fn
    rtl.act(() => { callPrefill('追问内容') })
    assert.equal(fsToggles, 0, 'BUG-699：insertText 失败时不得提前退出全屏')
    assert.deepEqual(inserted, [])

    // 2. insertText 成功时前置 \n 并退出全屏
    allowInsert = true
    rtl.act(() => { callPrefill('追问内容') })
    assert.deepEqual(inserted, ['\n追问内容'], 'BUG-699：向已有非空草稿追加时必须前置 \\n 分隔')
    assert.equal(fsToggles, 1, 'BUG-699：写入成功后才退出全屏')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-07：BUG-712——状态自救、推理图与证据卡向非空草稿插入文本时无前导分隔符直接粘连正文；红配方：删掉 inlineMentionPayloadOf 或在三处组件回退裸 insertText → BUG-712 用例红。
test('BUG-712 prefill / ResearchStatusTab / ResearchGraphTab / ResearchEvidenceTab：非空草稿插入 @ 引用与自救询问必须加前导分隔符', async () => {
  const prefillMod = await import('../../../../packages/deep-research-pack/src/client/contract/prefill.ts')
  assert.equal(typeof prefillMod.inlineMentionPayloadOf, 'function', 'BUG-712：prefill 必须导出 inlineMentionPayloadOf 处理行内 @ 引用边界')
  assert.equal(prefillMod.inlineMentionPayloadOf('', '@drt_demo/W1'), '@drt_demo/W1 ', '空草稿直接插入带尾空格引用')
  assert.equal(prefillMod.inlineMentionPayloadOf(null, '@drt_demo/W1'), '@drt_demo/W1 ', '未知草稿直接插入带尾空格引用')
  assert.equal(prefillMod.inlineMentionPayloadOf('请复核', '@drt_demo/W1'), ' @drt_demo/W1 ', 'BUG-712：非空非空白结尾草稿必须前置空格防止粘连破坏 @ 边界')
  assert.equal(prefillMod.inlineMentionPayloadOf('请复核 ', '@drt_demo/W1'), '@drt_demo/W1 ', '已有尾空格时不重复前置空格')
  assert.equal(prefillMod.inlineMentionPayloadOf('请复核\n', '@drt_demo/W1'), '@drt_demo/W1 ', '已有换行结尾时不重复前置空格')

  // 源码级契约：三处组件均必须接入共享分隔符纯函数，不得裸传未分隔文本
  const statusSrc = readClient('research-status/ResearchStatusTab.tsx')
  const graphSrc = readClient('research-graph/ResearchGraphTab.tsx')
  const evidenceSrc = readClient('research-evidence/ResearchEvidenceTab.tsx')
  assert.match(statusSrc, /appendPayloadOf\(/, 'BUG-712：ResearchStatusTab.askLeadForStatus 必须走 appendPayloadOf 防粘连')
  assert.match(graphSrc, /inlineMentionPayloadOf\(/, 'BUG-712：ResearchGraphTab.insertReference 必须走 inlineMentionPayloadOf 防粘连')
  assert.match(evidenceSrc, /inlineMentionPayloadOf\(/, 'BUG-712：ResearchEvidenceTab.insertRef 必须走 inlineMentionPayloadOf 防粘连')
})

// 负例留证 2026-12-06：BUG-669 — 空框忽略陈旧 prefilledCopy 重新 replace、skip 不退全屏、无 useInput 走 append。
test('BUG-669 填入草稿：空框时忽略陈旧 prefilledCopy 重新 replace，skip 时不退全屏，无 useInput 返回 null 走 append', async () => {
  const { createElement } = await import('react')
  const { prefillActionOf, useDraftPrefill } = await import('../../../../packages/deep-research-pack/src/client/contract/prefill.ts')
  const { FinalFollowupFooter } = await import('../../../../packages/deep-research-pack/src/client/research-final/FinalFollowupFooter.tsx')
  const { zh } = await import('../../../../packages/deep-research-pack/src/client/locales.ts')
  const { loadRtl, makeTranslator } = await import('../../client-dom-helpers.ts')
  const rtl = await loadRtl()
  const tZh = makeTranslator(zh)
  const COPY_A = '请围绕以下下一版优先项补充研究：A'
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: COPY_A, copyText: COPY_A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '   \n', prefilledCopy: COPY_A, copyText: COPY_A }), 'replace')

  const inserted: string[] = []; const replaced: string[] = []
  function NoHookHarness() {
    const { prefillDraft } = useDraftPrefill({
      inputActions: {
        captureInsertion: () => ({}),
        insertText: (text) => { inserted.push(text); return true },
        setDraft: (text) => { replaced.push(text) },
      },
      useInput: undefined, isFullscreen: false, toggleFullscreen: undefined,
    })
    return createElement('button', { type: 'button', 'data-testid': 'no-hook-btn', onClick: () => { prefillDraft(COPY_A) } }, 'go')
  }
  let draftState = ''; let toggles = 0; let setDrafts = 0
  function StatefulHarness({ isFullscreen = false }: { readonly isFullscreen?: boolean }) {
    const { prefilledCopy, prefillDraft } = useDraftPrefill({
      inputActions: { captureInsertion: () => ({}), insertText: () => false, setDraft: (text) => { setDrafts += 1; draftState = text } },
      useInput: sel => sel({ draft: draftState }), isFullscreen, toggleFullscreen: () => { toggles += 1 },
    })
    return createElement(FinalFollowupFooter, { priorities: ['A'], triageRows: [], canPrefill: true, prefilledCopy, onPrefill: prefillDraft, t: tZh as never })
  }
  try {
    const h1 = rtl.render(createElement(NoHookHarness))
    rtl.fireEvent.click(h1.container.querySelector('[data-testid="no-hook-btn"]')!)
    assert.deepEqual(inserted, [COPY_A])
    assert.deepEqual(replaced, [])
    rtl.cleanup()

    const h2 = rtl.render(createElement(StatefulHarness, { isFullscreen: true }))
    const btn = () => h2.container.querySelector('[data-testid="final-next-priorities"] button') as HTMLButtonElement
    assert.equal(btn().textContent, zh.finalTriagePrefill)
    rtl.fireEvent.click(btn())
    assert.equal(setDrafts, 1); assert.equal(toggles, 1)
    h2.rerender(createElement(StatefulHarness, { isFullscreen: true }))
    assert.equal(btn().textContent, zh.finalTriagePrefilled)
    rtl.fireEvent.click(btn())
    assert.equal(setDrafts, 1); assert.equal(toggles, 1)
    draftState = ''
    h2.rerender(createElement(StatefulHarness, { isFullscreen: false }))
    assert.equal(btn().textContent, zh.finalTriagePrefill)
    rtl.fireEvent.click(btn())
    assert.equal(setDrafts, 2)
  } finally { rtl.cleanup() }
})
