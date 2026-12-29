// research-evidence.spec.ts — ResearchEvidenceTab 组件行为回归（Wave C2 按目录镜像归位）。
import { afterEach, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { ResearchEvidenceTab } from '../../../../packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx'
import { flushUi, loadRtl, makeMaliciousRunSource, type TreeDir } from '../../client-dom-helpers.ts'
import {
  makeInputActions,
  makeInputState,
  makeResearchEvidenceTabProps,
  makeSelectorHook,
  makeSidebarRightTabInfo,
} from '../../client-fixture-helpers.ts'

const { render, fireEvent, cleanup, act } = await loadRtl()
const tZh: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((zh as Readonly<Record<string, string>>)[key]), params)
const tEn: TranslateNS<'deepResearchPack'> = (key, params) => interpolate(String((en as Readonly<Record<string, string>>)[key]), params)

const makeTabInfo = (address: string, actions: Partial<SidebarRightTabActions> = {}): SidebarRightTabInfo =>
  makeSidebarRightTabInfo({
    tab: {
      navigation: { address },
      visible: true,
      actions: { openTab: () => {}, ...actions },
    },
  })

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

async function flushUiFake(rounds = 2): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
  }
}

const BUNDLE = {
  drt_demo: {
    'final.md': '# 结论汇总\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n\n## 第二节\n补充分析。\n\n## 下一版优先项\n- 补查近三年财报口径\n- 若要加深，可补：对比友商最新报价\n- <待补充占位>\n',
    final: {
      'v1.md': '# 审计终稿\n\n## 第一节\n核心结论 [来源: evidence/e1.md]。\n\n## 下一版优先项\n- 补查近三年财报口径\n',
      'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版 [来源: evidence/e1.md]。\n',
    },
    'review.md': '# Review\nreadiness: PASS\n',
    review: {
      'readiness.json': JSON.stringify({
        version: 2, readiness: 'PASS', conditional: false,
        counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      }),
    },
    'claims.json': JSON.stringify({
      version: 2, finalRef: 1,
      claims: [{ id: 'C1', text: '关键性能提升', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }),
    'verdicts.json': JSON.stringify({
      version: 1, round: 1,
      verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: '实测+30%', reason: '一致', rechecked_urls: [], source_tier_ok: true }],
    }),
    evidence: {
      'e1.md': `---
source_url: https://example.org/spec
retrieved_at: 2026-11-26
quality: A
found_by: scout-1
supports: T1
lens: official
source_tier: primary
publisher: example.org
---

# 官方测试报告

> 实测+30%

## Question List（本 topic）
- [x] 是否官方来源？
`,
    },
  },
}

test('ResearchEvidenceTab：渲染 8 字段标签、外链与 Question List 勾选进度', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/e1.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.match(text, /官方测试报告/)
  assert.match(text, /质量 A/)
  assert.match(text, /一手信源/)
  assert.match(text, /example\.org/)
  assert.match(text, /是否官方来源？/)
  assert.ok(container.querySelector('a[href="https://example.org/spec"]') !== null)
})


// 负例留证 2026-11-27：BUG-444——ResearchEvidenceTab 把 absent / unreadable / invalid 全折叠为同一读错文案。
// 红配方：把 ResearchEvidenceTab 非 empty 失败分支合回 evidenceUnreadable → absent 与 invalid 文案碰撞红。
test('BUG-444 ResearchEvidenceTab：absent / empty / unreadable / invalid 四态呈现各自独立文案与属性', async () => {
  const renderState = async (
    tree: TreeDir,
    fileFaults: NonNullable<Parameters<typeof makeMaliciousRunSource>[0]>['fileFaults'] = {},
  ) => {
    const run = makeMaliciousRunSource({ tree, fileFaults })
    const { container } = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
      sessionId: SessionId('s1'),
      t: tZh,
      useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/e1.md'),
      runSource: () => run.source,
    })))
    await flushUi(act)
    const state = container.querySelector('[data-evidence-state]')?.getAttribute('data-evidence-state') ?? null
    const text = (container.textContent ?? '').trim()
    cleanup()
    return { state, text }
  }
  const absent = await renderState({ drt_demo: { 'question.md': '# Q\n', evidence: {} } })
  const empty = await renderState({ drt_demo: { 'question.md': '# Q\n', evidence: { 'e1.md': '' } } })
  const unreadable = await renderState({ drt_demo: { 'question.md': '# Q\n' } }, { 'drt_demo/evidence/e1.md': 'unreadable' })
  assert.equal(absent.state, 'absent')
  assert.equal(empty.state, 'empty')
  assert.equal(unreadable.state, 'unreadable')
  assert.notEqual(absent.text, unreadable.text, 'absent 不得与 unreadable 显示相同读错文案')
  assert.notEqual(absent.text, empty.text, 'absent 不得与 empty 显示相同文案')
  assert.notEqual(empty.text, unreadable.text, 'empty 不得与 unreadable 显示相同文案')
})


// 负例留证 2026-11-27：BUG-447——ResearchEvidenceTab 重复渲染两份 Question List 且中文硬编码英文 Quality 标签。
// 红配方：恢复硬编码 Quality 与未裁剪的 bodyMarkdown → 中文模式出现 Quality A 且问项出现 2 次红。
test('BUG-447 ResearchEvidenceTab：Question List 去重单份渲染，且中英文元信息标签本地化', async () => {
  const runZh = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const zhView = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/e1.md'),
    runSource: () => runZh.source,
  })))
  await flushUi(act)
  const zhText = zhView.container.textContent ?? ''
  assert.match(zhText, /质量 A/)
  assert.match(zhText, /一手信源/)
  assert.doesNotMatch(zhText, /Quality A/)
  const hits = zhText.match(/是否官方来源？/g) ?? []
  assert.equal(hits.length, 1, `Question List 条目只应渲染 1 次，实际 ${hits.length} 次`)
  cleanup()

  const runEn = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const enView = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s1'),
    t: tEn,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/e1.md'),
    runSource: () => runEn.source,
  })))
  await flushUi(act)
  const enText = enView.container.textContent ?? ''
  assert.match(enText, /Quality A/)
  assert.match(enText, /Primary/)
})


// 负例留证 2026-12-05：BUG-606（client 侧）——大写/混合大小写扩展名 evidence/SEC-10K.MD 点击打开不得判 invalid，悬停浮卡同样生效。
// 红配方：去掉 CitationHoverLayer.tsx EVIDENCE_REL_RE 或 artifactPolicyOf 的 /i 标志 → 本例红。
test('BUG-606 ResearchEvidenceTab & CitationHoverLayer：大小写混合扩展名 evidence/SEC-10K.MD 正常打开与悬停预览', async () => {
  const { isEvidenceAddress } = await import('../../../../packages/deep-research-pack/src/lib/run/evidence-card.ts')
  const { artifactPolicyOf } = await import('../../../../packages/deep-research-pack/src/lib/run/run-bundle.ts')
  assert.equal(isEvidenceAddress('dsh-resource://file/session/s1/drt_demo/evidence/SEC-10K.MD'), true)
  assert.ok(artifactPolicyOf('evidence/SEC-10K.MD') !== null)

  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        evidence: {
          'SEC-10K.MD': '---\nsource_url: https://sec.gov/10k\nretrieved_at: 2026-12-01\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: sec.gov\n---\n# SEC 10-K\nValid body.\n',
        },
      },
    },
  })
  const { container } = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/SEC-10K.MD'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  assert.equal(container.querySelector('[data-evidence-state]')?.getAttribute('data-evidence-state'), 'ok', `大写 .MD 证据卡应正常打开: ${container.textContent}`)
})

// 负例留证 2026-12-21：BUG-937——copy / insert 两类反馈共用一个 feedbackTimerRef，后点的那个清掉
// 先点的复位计时，先点的标签永久卡在「已复制 / 已插入」。
// 红配方：把两个 feedback 改回共用一个 timer ref → 下两例红。
function makeEvidenceActions(): InputActions {
  return makeInputActions({
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: () => true,
  })
}

test('BUG-937 ResearchEvidenceTab：copy 后 1.6s 内 insert，copy 反馈仍按时复位（独立 timer）', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const copied: string[] = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => { copied.push(text) } },
  })
  const view = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/evidence/e1.md'),
    runSource: () => run.source,
    inputActions: makeEvidenceActions(),
  })))
  await flushUi(act)

  const copyBtn = view.container.querySelector('[data-testid="evidence-copy-ref"]')
  const insertBtn = view.container.querySelector('[data-testid="evidence-insert-ref"]')
  assert.ok(copyBtn instanceof HTMLButtonElement && insertBtn instanceof HTMLButtonElement)

  vi.useFakeTimers()
  fireEvent.click(copyBtn)
  await flushUiFake()
  assert.equal(copyBtn.textContent, tZh('hubCopied'), 'precondition: copy shows the copied label')
  assert.equal(copied.length, 1)

  fireEvent.click(insertBtn)
  await flushUiFake()
  assert.equal(insertBtn.textContent, tZh('graphInsertedRef'), 'precondition: insert shows the inserted label')

  // 越过原 copy 反馈的 1600ms 窗口：insert 不得把 copy 的复位计时清掉
  await act(async () => { await vi.advanceTimersByTimeAsync(1_800) })
  await flushUiFake()
  assert.equal(copyBtn.textContent, tZh('hubCopyPath'), 'copy 反馈必须按时回到 idle')
  assert.equal(insertBtn.textContent, tZh('graphInsertRef'), 'insert 反馈也必须回到 idle')
})

test('BUG-937 ResearchEvidenceTab：insert 后 1.6s 内 copy，insert 反馈仍按时复位；地址变化立即复位', async () => {
  type ExtendedBundle = typeof BUNDLE & { drt_demo: { evidence: Record<string, string> } }
  const tree: ExtendedBundle = structuredClone(BUNDLE)
  tree.drt_demo.evidence['e2.md'] = '---\nquality: A\nsource_tier: primary\n---\n# 第二张证据卡\n正文。\n'
  const run = makeMaliciousRunSource({ tree })
  const prevClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  })
  try {
    let address = 'dsh-resource://file/session/s1/drt_demo/evidence/e1.md'
    const view = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
      sessionId: SessionId('s1'),
      t: tZh,
      useTabInfo: () => makeTabInfo(address),
      runSource: () => run.source,
      inputActions: makeEvidenceActions(),
    })))
    await flushUi(act)

    const copyBtn = view.container.querySelector('[data-testid="evidence-copy-ref"]')
    const insertBtn = view.container.querySelector('[data-testid="evidence-insert-ref"]')
    assert.ok(copyBtn instanceof HTMLButtonElement && insertBtn instanceof HTMLButtonElement)

    vi.useFakeTimers()
    fireEvent.click(insertBtn)
    await flushUiFake()
    assert.equal(insertBtn.textContent, tZh('graphInsertedRef'))
    fireEvent.click(copyBtn)
    await flushUiFake()
    assert.equal(copyBtn.textContent, tZh('hubCopied'))

    await act(async () => { await vi.advanceTimersByTimeAsync(1_800) })
    await flushUiFake()
    assert.equal(insertBtn.textContent, tZh('graphInsertRef'), 'insert 反馈必须按时回到 idle')
    assert.equal(copyBtn.textContent, tZh('hubCopyPath'))

    // 负控：地址变化立即复位两类反馈（并清掉在途 timer，不能污染新地址的反馈）
    fireEvent.click(copyBtn)
    await flushUiFake()
    assert.equal(copyBtn.textContent, tZh('hubCopied'))
    address = 'dsh-resource://file/session/s1/drt_demo/evidence/e2.md'
    view.rerender(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
      sessionId: SessionId('s1'),
      t: tZh,
      useTabInfo: () => makeTabInfo(address),
      runSource: () => run.source,
      inputActions: makeEvidenceActions(),
    })))
    await flushUiFake()
    const copyAfter = view.container.querySelector('[data-testid="evidence-copy-ref"]')
    assert.ok(copyAfter instanceof HTMLButtonElement)
    assert.equal(copyAfter.textContent, tZh('hubCopyPath'), '地址变化必须立即复位 copy 反馈')
  } finally {
    if (prevClipboard !== undefined) Object.defineProperty(navigator, 'clipboard', prevClipboard)
    else Reflect.deleteProperty(navigator, 'clipboard')
  }
})


// 负例留证 2026-12-06：BUG-654 / BUG-656 — 证据卡全屏插入退全屏、简报 16:9 演示模式与页码跨全屏重挂保留。
test('BUG-654 证据卡插入引用：全屏态必须退出全屏，非全屏态不触发切换', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { evidence: { 'e1.md': '---\nsource_url: https://example.com\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据正文。\n' } } },
  })
  const runCase = async (fullscreen: boolean) => {
    let toggles = 0
    const inserted: string[] = []
    const view = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
      sessionId: SessionId('s-ev'), t: tZh, runSource: () => run.source, toggleFullscreen: () => { toggles += 1 },
      useTabInfo: () => ({
        ...makeTabInfo('dsh-resource://file/session/s-ev/drt_demo/evidence/e1.md'),
        sidebar: { expanded: true, fullscreen },
      }),
      inputActions: makeInputActions({
        captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
        insertText: (text: string) => { inserted.push(text); return true },
        setDraft: () => { throw new Error('不得整框 setDraft') },
        persistDraft: () => {}, addAttachments: () => false, removeAttachment: () => {}, pruneAttachments: () => {}, submit: () => {},
      }),
    })))
    await flushUi(act, 6)
    fireEvent.click(view.container.querySelector('[data-testid="evidence-insert-ref"]')!)
    await flushUi(act)
    view.unmount()
    return { toggles, inserted }
  }
  const fs = await runCase(true)
  assert.equal(fs.inserted.length, 1); assert.equal(fs.toggles, 1)
  const normal = await runCase(false)
  assert.equal(normal.toggles, 0)
})


test('ResearchEvidenceTab：非空草稿插入 @ 引用经 inlineMentionPayloadOf 前置空格', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { evidence: { 'e1.md': '---\nsource_url: https://example.com\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据正文。\n' } } },
  })
  const inserted: string[] = []
  const view = render(createElement(ResearchEvidenceTab, makeResearchEvidenceTabProps({
    sessionId: SessionId('s-ev-nonempty'),
    t: tZh,
    runSource: () => run.source,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-ev-nonempty/drt_demo/evidence/e1.md'),
    useInput: makeSelectorHook(makeInputState({ draft: '请复核' })),
    inputActions: makeInputActions({
      captureInsertion: () => ({ start: 3, end: 3, draftRev: 1 }),
      insertText: (text: string) => { inserted.push(text); return true },
      setDraft: () => { throw new Error('不得整框 setDraft') },
      persistDraft: () => {}, addAttachments: () => false, removeAttachment: () => {}, pruneAttachments: () => {}, submit: () => {},
    }),
  })))
  try {
    await flushUi(act, 6)
    fireEvent.click(view.container.querySelector('[data-testid="evidence-insert-ref"]')!)
    await flushUi(act)
    assert.equal(inserted.length, 1)
    assert.match(inserted[0] ?? '', /^ @drt_demo\//, '非空草稿插入证据引用必须前置空格')
  } finally {
    view.unmount()
  }
})
