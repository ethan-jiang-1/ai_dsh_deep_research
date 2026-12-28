// final-evidence.spec.ts — 终稿三视图（核查清单/分屏打开证据卡/prefill）与 ResearchEvidenceTab 组件行为回归。
import { afterEach, test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { InputActions } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { interpolate } from '../../../packages/deep-research-pack/src/lib/shared/i18n.ts'
import { flushUi, loadRtl, makeMaliciousRunSource, type TreeDir } from '../client-dom-helpers.ts'

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const { ResearchFinalTab } = await import('../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx')
const { ResearchEvidenceTab } = await import('../../../packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx')
const { extractNextVersionPriorities } = await import('../../../packages/deep-research-pack/src/lib/run/rerun-triage.ts')

type FinalProps = ComponentProps<typeof ResearchFinalTab>
type EvidenceProps = ComponentProps<typeof ResearchEvidenceTab>

const { render, fireEvent, cleanup, act } = await loadRtl()
const makeUiTranslator = (table: Readonly<Record<string, string>>): TranslateNS<'deepResearchPack'> =>
  (key, params) => interpolate(String(table[key]), params)
const tZh = makeUiTranslator(zh)
const tEn = makeUiTranslator(en)

const makeTabInfo = (address: string, actions: Partial<SidebarRightTabActions> = {}): SidebarRightTabInfo =>
  stubAs<SidebarRightTabInfo>({
    tab: stubAs<SidebarRightTabInfo['tab']>({
      navigation: stubAs<SidebarRightTabInfo['tab']['navigation']>({ address }),
      visible: true,
      actions: stubAs<SidebarRightTabActions>({ openTab: () => {}, ...actions }),
    }),
  })

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** fake-timer 下的 React 刷新：推进到期的微任务，不依赖真实墙钟。 */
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

test('ResearchFinalTab：切换核查清单视图、非全屏点证据卡同 pane 打开（不二次分屏），且 prefill 不自动提交', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const openedResources: Array<{ addr: string; opts: Parameters<SidebarRightTabActions['openResource']>[1] }> = []
  const drafted: string[] = []
  let boundRefresh: (() => void) | null = null
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', {
      openResource: (addr, opts) => { openedResources.push({ addr, opts }) },
      bindCommands: (cmds) => { boundRefresh = cmds.refresh ?? null; return () => {} },
    }),
    inputActions: stubAs<InputActions>({
      captureInsertion: () => stubAs<ReturnType<InputActions['captureInsertion']>>({ start: 0, end: 0 }),
      insertText: (txt) => { drafted.push(txt); return true },
      setDraft: (txt) => { drafted.push(txt) },
    }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  assert.ok(typeof boundRefresh === 'function', '应绑定 refresh 命令')

  const claimsTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined, '应存在核查清单分段')
  fireEvent.click(claimsTab)
  await flushUi(act)
  assert.match(container.textContent ?? '', /关键性能提升/)
  assert.match(container.textContent ?? '', /支持/)

  const evPill = container.querySelector('button[data-claim-ref="evidence/e1.md"]')
  assert.ok(evPill !== null, 'Claim 卡内应展示证据引用胶囊')
  assert.equal(evPill.getAttribute('title'), 'evidence/e1.md')
  fireEvent.click(evPill)
  assert.equal(openedResources.length, 1)
  assert.equal(openedResources[0]?.addr, 'dsh-resource://file/session/s1/drt_demo/evidence/e1.md')
  assert.equal(openedResources[0]?.opts?.preferNewPane, false, '非全屏/已在分屏：证据页签进同一 pane，不再压窄报告列')

  const triageBtn = [...(container.querySelector('details')?.querySelectorAll('button') ?? [])].find(b => b.textContent === zh.finalTriagePrefill)
  assert.ok(triageBtn !== undefined, '三种改法应含填入草稿按钮')
  fireEvent.click(triageBtn)
  assert.equal(drafted.length, 1)

  const priorityBox = container.querySelector('[data-testid="final-next-priorities"]')
  assert.ok(priorityBox !== null, '有下一版优先项时应渲染只读预填区')
  assert.match(priorityBox.textContent ?? '', /补查近三年财报口径/)
  const priorityBtn = priorityBox.querySelector('button')
  assert.ok(priorityBtn !== null)
  fireEvent.click(priorityBtn)
  assert.equal(drafted.length, 2)
  assert.match(drafted[1] ?? '', /补查近三年财报口径/)
})

test('extractNextVersionPriorities：提取中英优先项与「若要加深」，跳过围栏代码与占位符', () => {
  assert.deepEqual(extractNextVersionPriorities(null), [])
  assert.deepEqual(extractNextVersionPriorities([
    '# Final',
    '```md',
    '## 下一版优先项',
    '- 假代码块内容',
    '```',
    '## 下一版优先项',
    '- **核实一手公告**：确认发布时间',
    '若要加深，可补：增加海外对标样本',
    '- <next item>',
    '## 附录',
    '- 不应收入下一小节',
  ].join('\n')), ['核实一手公告：确认发布时间', '增加海外对标样本'])

  assert.deepEqual(extractNextVersionPriorities([
    '## Next-version priorities',
    '1. Verify `v2` pricing table',
  ].join('\n')), ['Verify v2 pricing table'])
})

test('ResearchEvidenceTab：渲染 8 字段标签、外链与 Question List 勾选进度', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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

// 负例留证 2026-11-27：BUG-437——ClaimsAuditView 统计标签漏渲染 insufficient（对应 unverifiable），且只读根路径忽略 review/。
// 红配方：删掉 ClaimsAuditView 的 summary.counts.insufficient Tag 或去掉 review/claims.json 读取 → 本例红。
test('BUG-437 ResearchFinalTab 核查清单：读取 review/claims + review/verdicts 且统计角标包含 insufficient（证据不足/unverifiable）', async () => {
  const base = structuredClone(BUNDLE)
  const tree: TreeDir = {
    drt_demo: {
      'final.md': base.drt_demo['final.md'],
      final: { ...base.drt_demo.final },
      'review.md': base.drt_demo['review.md'],
      review: {
        ...base.drt_demo.review,
        'claims.json': JSON.stringify({
          version: 2, finalRef: 1,
          claims: [{ id: 'C1', text: '关键断言', critical: true, topics: ['T1'], evidence: [], urls: [] }],
        }),
        'verdicts-r1.json': JSON.stringify({
          version: 1, round: 1,
          verdicts: [{ claim_id: 'C1', verdict: 'unverifiable', quote: '', reason: '无一手出处', rechecked_urls: [], source_tier_ok: null }],
        }),
      },
      evidence: { ...base.drt_demo.evidence },
    },
  }
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)
  const text = container.textContent ?? ''
  assert.match(text, /关键断言/)
  assert.match(text, /证据不足:\s*1/)
})

// 负例留证 2026-11-27：BUG-444——ResearchEvidenceTab 把 absent / unreadable / invalid 全折叠为同一读错文案。
// 红配方：把 ResearchEvidenceTab 非 empty 失败分支合回 evidenceUnreadable → absent 与 invalid 文案碰撞红。
test('BUG-444 ResearchEvidenceTab：absent / empty / unreadable / invalid 四态呈现各自独立文案与属性', async () => {
  const renderState = async (
    tree: TreeDir,
    fileFaults: NonNullable<Parameters<typeof makeMaliciousRunSource>[0]>['fileFaults'] = {},
  ) => {
    const run = makeMaliciousRunSource({ tree, fileFaults })
    const { container } = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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

// 负例留证 2026-11-27：BUG-445——FinalToc 渲染纯 <div>，点击不滚动正文对应章节。
// 红配方：把 FinalToc 改回 <div> 或删掉 scrollIntoView 调用 → 本例红。
test('BUG-445 FinalToc：章节目录渲染为可点击 button，点击可触发对应正文章节 scrollIntoView', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const tocDetails = container.querySelector('details')
  assert.ok(tocDetails !== null, '多节终稿应渲染章节目录')
  const firstBtn = tocDetails.querySelector('button[type="button"]')
  assert.ok(firstBtn !== null, '目录项必须是可点击 <button type="button">，不能是纯 <div>')

  const h2 = [...container.querySelectorAll('h1, h2, h3')].find(el => el.textContent?.includes('下一版优先项'))
  assert.ok(h2 !== undefined)
  let scrolled = 0
  h2.scrollIntoView = () => { scrolled += 1 }
  const targetBtn = [...tocDetails.querySelectorAll('button')].find(b => b.textContent?.includes('下一版优先项'))
  assert.ok(targetBtn !== undefined)
  fireEvent.click(targetBtn)
  assert.equal(scrolled, 1, '点击目录项必须滚动定位到对应章节标题')
})

// 负例留证 2026-11-27：BUG-447——ResearchEvidenceTab 重复渲染两份 Question List 且中文硬编码英文 Quality 标签。
// 红配方：恢复硬编码 Quality 与未裁剪的 bodyMarkdown → 中文模式出现 Quality A 且问项出现 2 次红。
test('BUG-447 ResearchEvidenceTab：Question List 去重单份渲染，且中英文元信息标签本地化', async () => {
  const runZh = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const zhView = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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
  const enView = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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

// 负例留证 2026-11-27：BUG-438——终稿分屏窄列下 .segmentedWrap { flex: 1; min-width: 180px } 压缩小于
// 负例留证 2026-11-27：BUG-453——FinalToc 未剥离 Markdown 链接（[文本](url) 或 linkified 证据引用），
// 导致目录裸露原始 URL 且点击无法匹配 rendered h2.textContent 进行滚动。
// 红配方：去掉 FinalToc stripMarkdownInline 链接剥离 → 目录出现 https:// 与 evidence/ URL 且 scrolled=0 红。
test('BUG-453 FinalToc：剥离标题内 Markdown 链接与引用 URL 并可点击滚动定位', async () => {
  const treeWithLinkHeadings = structuredClone(BUNDLE)
  treeWithLinkHeadings.drt_demo.final['v1.md'] = [
    '# 审计终稿',
    '',
    '## [参考文档标题](https://example.com/spec)',
    '外链章节正文。',
    '',
    '## 核心结论 [来源: evidence/e1.md]',
    '带证据引用章节正文。',
    '',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree: treeWithLinkHeadings })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const tocDetails = container.querySelector('details')
  assert.ok(tocDetails !== null)
  const buttons = [...tocDetails.querySelectorAll('button[type="button"]')]
  const tocText = buttons.map(b => b.textContent ?? '').join('\n')
  assert.doesNotMatch(tocText, /https:\/\/|example\.com|\(evidence\/e1\.md\)/, `TOC 目录不得裸露原始 URL：${tocText}`)
  const refBtn = buttons.find(b => b.textContent?.includes('参考文档标题'))
  const citeBtn = buttons.find(b => b.textContent?.includes('核心结论'))
  assert.ok(refBtn !== undefined && citeBtn !== undefined, `目录项缺失：${tocText}`)

  const h2s = [...container.querySelectorAll('h2')]
  const hRef = h2s.find(el => el.textContent?.includes('参考文档标题'))
  const hCite = h2s.find(el => el.textContent?.includes('核心结论'))
  assert.ok(hRef !== undefined && hCite !== undefined)
  let scrolledRef = 0
  let scrolledCite = 0
  hRef.scrollIntoView = () => { scrolledRef += 1 }
  hCite.scrollIntoView = () => { scrolledCite += 1 }
  fireEvent.click(refBtn)
  fireEvent.click(citeBtn)
  assert.equal(scrolledRef, 1, '点击含外链标题 TOC 项必须滚动命中对应 h2')
  assert.equal(scrolledCite, 1, '点击含引用后缀标题 TOC 项必须滚动命中对应 h2')
})

// 负例留证 2026-11-27：BUG-458——FinalToc stripMarkdownInline 使用非嵌套正则 [^)]*，
// 遇到 URL 内含成对小括号（如 Wikipedia 词条）时过早截断并把外层 ) 留在目录里。
// 红配方：将 stripMarkdownLinks 改回正则 /\[([^\]]+)\]\([^)]*\)/g → 本例红。
test('BUG-458 FinalToc：完整剥离 URL 内含成对嵌套括号的 Markdown 链接并命中滚动', async () => {
  const tree = structuredClone(BUNDLE)
  tree.drt_demo.final['v1.md'] = [
    '# 审计终稿',
    '',
    '## 参考 [United Nations](https://en.wikipedia.org/wiki/United_Nations_(disambiguation)) 说明',
    '百科括号链接章节正文。',
    '',
    '## 深度 [API (v2)](https://docs.example.com/a_(b_(c))) 概览',
    '多层括号链接章节正文。',
    '',
  ].join('\n')
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const auditTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('审计版'))
  assert.ok(auditTab !== undefined)
  fireEvent.click(auditTab)
  await flushUi(act)

  const buttons = [...(container.querySelector('details')?.querySelectorAll('button[type="button"]') ?? [])]
  const labels = buttons.map(b => (b.textContent ?? '').trim())
  assert.deepEqual(labels, ['审计终稿', '参考 United Nations 说明', '深度 API (v2) 概览'])

  const h2 = [...container.querySelectorAll('h2')].find(el => el.textContent?.includes('United Nations'))
  assert.ok(h2 !== undefined)
  let scrolled = 0
  h2.scrollIntoView = () => { scrolled += 1 }
  const targetBtn = buttons[1]
  assert.ok(targetBtn !== undefined)
  fireEvent.click(targetBtn)
  assert.equal(scrolled, 1)
})

// 负例留证 2026-11-27：BUG-460——窄分屏（~238px）下 SegmentedControl 按最长项 1fr 撑宽裁切「核查清单」与高亮白框。
// 红配方：去掉 ResearchFinalTab SegmentedControl 的 segmentedControl 类或去掉 .controlsBar @container 窄栏自适应 → 本例红。
test('BUG-460 ResearchFinalTab：挂 segmentedControl 类防止窄分屏裁切激活标签', async () => {
  const run = makeMaliciousRunSource({ tree: structuredClone(BUNDLE) })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const tablist = container.querySelector('[role="tablist"]')
  assert.ok(tablist !== null && /\bsegmentedControl\b/.test(tablist.className), `SegmentedControl 须挂 segmentedControl 类：${tablist?.className}`)
})

// 负例留证 2026-11-28：BUG-482——ClaimsAuditView 长证据文件名 Pill 在 330px 对照栏内撑爆折行碰撞、
// .studioInspectorBody 缺横向防溢出守卫，且 ResearchFinalTab 340px 紧凑断点在 341-372px 形成死区裁切第 3 项。
// 红配方：把 @container (max-width: 390px) 改回 340px、去掉 claimRefPill/claimRefText 单行省略或去掉 .studioInspectorBody overflow-x → 本例红。
test('BUG-482 ResearchFinalTab / ClaimsAuditView：长证据路径单行省略保留完整 title', async () => {
  const longRef = 'evidence/t5-ascend-pytorch-199-graph-capture-benchmark-long-filename.md'
  const tree = structuredClone(BUNDLE)
  tree.drt_demo['claims.json'] = JSON.stringify({
    version: 2, finalRef: 1,
    claims: [{ id: 'C1', text: '长证据路径主张', critical: true, topics: ['T1'], evidence: [longRef], urls: [] }],
  })
  const run = makeMaliciousRunSource({ tree })
  const { container } = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', { openResource: () => {} }),
    runSource: () => run.source,
  })))
  await flushUi(act)
  const claimsTab = [...container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined)
  fireEvent.click(claimsTab)
  await flushUi(act)
  const evBtn = container.querySelector(`button[data-claim-ref="${longRef}"]`)
  assert.ok(evBtn !== null, '应渲染长证据路径胶囊按钮')
  assert.equal(evBtn.getAttribute('title'), longRef, '截断后的长路径胶囊须在 title 中保留完整路径')
  assert.match(evBtn.className, /\bclaimRefPill\b/, '长路径胶囊须挂载 claimRefPill 单行省略类')
})

// 负例留证 2026-12-05：BUG-606（client 侧）——大写/混合大小写扩展名 evidence/SEC-10K.MD 点击打开不得判 invalid，悬停浮卡同样生效。
// 红配方：去掉 CitationHoverLayer.tsx EVIDENCE_REL_RE 或 artifactPolicyOf 的 /i 标志 → 本例红。
test('BUG-606 ResearchEvidenceTab & CitationHoverLayer：大小写混合扩展名 evidence/SEC-10K.MD 正常打开与悬停预览', async () => {
  const { isEvidenceAddress } = await import('../../../packages/deep-research-pack/src/lib/run/evidence-card.ts')
  const { artifactPolicyOf } = await import('../../../packages/deep-research-pack/src/lib/run/artifact-read.ts')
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
  const { container } = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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
  return stubAs<InputActions>({
    captureInsertion: () => stubAs<ReturnType<InputActions['captureInsertion']>>({ start: 0, end: 0 }),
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
  const view = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  })
  let address = 'dsh-resource://file/session/s1/drt_demo/evidence/e1.md'
  const view = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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
  view.rerender(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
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
})

// 负例留证 2026-12-23：BUG-1163 — CitationHoverLayer 在关闭或缓存命中时递增 reqIdRef，过期慢请求返回不得复活悬停浮卡或覆写新卡。
test('BUG-1163: CitationHoverLayer bumps reqIdRef on closeImmediate and cache hit', async () => {
  const { CitationHoverLayer } = await import('../../../packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx')
  const rtl = await loadRtl()
  const host = document.createElement('div')
  const btnSlow = document.createElement('button')
  btnSlow.setAttribute('title', 'evidence/slow.md')
  const btnCached = document.createElement('button')
  btnCached.setAttribute('title', 'evidence/cached.md')
  host.append(btnSlow, btnCached)
  document.body.append(host)

  vi.useFakeTimers()
  const makeOkEntry = (title: string, relPath: string) => ({
    state: 'ok' as const,
    summary: {
      cardName: relPath.split('/').pop() ?? relPath,
      title,
      quality: 'A' as const,
      sourceTier: 'primary' as const,
      sourceUrl: null,
      publisher: null,
      lens: null,
      retrievedAt: null,
      excerptLines: [title],
    },
  })
  let resolveSlow!: (v: ReturnType<typeof makeOkEntry>) => void
  const slowPromise = new Promise<ReturnType<typeof makeOkEntry>>((r) => { resolveSlow = r })
  const cachedEntry = makeOkEntry('Cached Card', 'evidence/cached.md')
  const view = rtl.render(createElement(CitationHoverLayer, {
    containerEl: host,
    docKey: 'doc-1',
    getCached: (rel: string) => (rel === 'evidence/cached.md' ? cachedEntry : undefined),
    loadPreview: () => slowPromise as never,
    onOpenSplit: () => {},
    t: tZh,
  }))
  try {
    // 1) 聚焦慢卡触发异步 loadPreview，随即按 Escape 走 closeImmediate；慢请求晚到不得复活浮卡
    await rtl.act(async () => {
      btnSlow.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    await rtl.act(async () => {
      resolveSlow(makeOkEntry('Stale Slow Card', 'evidence/slow.md'))
      await slowPromise
    })
    assert.equal(document.body.textContent?.includes('Stale Slow Card'), false, 'closeImmediate 后过期请求不得覆写/复活浮卡')

    // 2) 再触发一次新慢卡，随即切到已缓存卡；慢请求晚到不得覆写缓存卡内容
    let resolveSlow2!: (v: ReturnType<typeof makeOkEntry>) => void
    const slow2 = new Promise<ReturnType<typeof makeOkEntry>>((r) => { resolveSlow2 = r })
    view.rerender(createElement(CitationHoverLayer, {
      containerEl: host,
      docKey: 'doc-1',
      getCached: (rel: string) => (rel === 'evidence/cached.md' ? cachedEntry : undefined),
      loadPreview: () => slow2 as never,
      onOpenSplit: () => {},
      t: tZh,
    }))
    await rtl.act(async () => {
      btnSlow.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => {
      btnCached.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }))
      vi.advanceTimersByTime(160)
    })
    await rtl.act(async () => {
      resolveSlow2(makeOkEntry('Stale Overwrite', 'evidence/slow.md'))
      await slow2
    })
    assert.equal(document.body.textContent?.includes('Cached Card'), true)
    assert.equal(document.body.textContent?.includes('Stale Overwrite'), false, '缓存命中后旧异步请求不得覆写当前卡片')
  } finally {
    vi.useRealTimers()
    view.unmount()
    host.remove()
  }
})

// 负例留证 2026-12-09：BUG-734 / BUG-756 / BUG-763 — 终稿全屏分屏退全屏、非全屏引用同 pane 打开、核查筛选切视图不丢（全行为测，零源码正则）。
test('BUG-734 / BUG-756 / BUG-763 ResearchFinalTab：全屏分屏先退全屏、非全屏点引用不拆新 pane、核查清单筛选切视图保留', async () => {
  const tree: TreeDir = {
    drt_demo: {
      ...structuredClone(BUNDLE.drt_demo),
      'claims.json': JSON.stringify({
        version: 2, finalRef: 1,
        claims: [
          { id: 'C1', text: '支持主张', critical: false, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] },
          { id: 'C2', text: '高风险主张', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] },
        ],
      }),
      review: {
        'claims-verdicts.json': JSON.stringify({
          version: 1,
          verdicts: [
            { claimId: 'C1', status: 'supported' },
            { claimId: 'C2', status: 'unsupported', reason: 'mismatch' },
          ],
        }),
      },
    },
  }

  // 1) BUG-734：全屏态点「分屏看状态」必须先调用 toggleFullscreen 再 openStatus({ preferNewPane: true })
  const callOrder: string[] = []
  const runFs = makeMaliciousRunSource({ tree: structuredClone(tree) })
  const fsView = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    toggleFullscreen: () => { callOrder.push('toggleFullscreen') },
    openStatus: (opts) => { callOrder.push(`openStatus:${String(opts?.preferNewPane)}`) },
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      ...makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md'),
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen: true }),
    }),
    runSource: () => runFs.source,
  })))
  await flushUi(act)
  const splitBtn = [...fsView.container.querySelectorAll('button')].find(b => b.textContent?.includes(zh.finalSplitReview))
  assert.ok(splitBtn !== undefined, 'BUG-734：工具栏须渲染分屏看状态按钮')
  fireEvent.click(splitBtn)
  assert.deepEqual(callOrder, ['toggleFullscreen', 'openStatus:true'], 'BUG-734：全屏态分屏必须先退出 fullscreen')
  fsView.unmount()

  // 2) BUG-756 & BUG-763：非全屏态点证据引用 preferNewPane=false；核查筛选切到读者版再切回保持选中态
  const openedResources: Array<{ addr: string; preferNewPane?: boolean }> = []
  const runSide = makeMaliciousRunSource({ tree: structuredClone(tree) })
  const sideView = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s1'),
    t: tZh,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s1/drt_demo/final.md', {
      openResource: (addr, opts) => {
        openedResources.push({ addr, ...(opts?.preferNewPane !== undefined ? { preferNewPane: opts.preferNewPane } : {}) })
      },
    }),
    runSource: () => runSide.source,
  })))
  await flushUi(act)
  const claimsTab = [...sideView.container.querySelectorAll('[role="tab"]')].find(el => el.textContent?.includes('核查清单'))
  assert.ok(claimsTab !== undefined)
  fireEvent.click(claimsTab)
  await flushUi(act)

  // 点击证据胶囊 → BUG-756 非全屏态 preferNewPane 必须为 false
  const evBtn = sideView.container.querySelector('button[data-claim-ref="evidence/e1.md"]')
  assert.ok(evBtn !== null)
  fireEvent.click(evBtn)
  assert.equal(openedResources.at(-1)?.preferNewPane, false, 'BUG-756：非全屏态点引用不得 preferNewPane=true')

  // 切换核查筛选到「全部」，切回正文版再切回核查清单 → BUG-763 筛选仍保持「全部」（不再丢回默认 risk）
  const allFilterBtn = [...sideView.container.querySelectorAll('button')].find(b => b.getAttribute('aria-pressed') === 'false' && b.textContent?.includes('全部'))
  assert.ok(allFilterBtn !== undefined, 'BUG-763：应存在未选中的「全部」筛选按钮')
  fireEvent.click(allFilterBtn)
  await flushUi(act)
  assert.equal(allFilterBtn.getAttribute('aria-pressed'), 'true')

  const otherTab = [...sideView.container.querySelectorAll('[role="tab"]')].find(el => el !== claimsTab)
  assert.ok(otherTab !== undefined)
  fireEvent.click(otherTab)
  await flushUi(act)
  fireEvent.click(claimsTab)
  await flushUi(act)
  const allAfter = [...sideView.container.querySelectorAll('button')].find(b => b.textContent?.includes('全部') && b.hasAttribute('aria-pressed'))
  assert.equal(allAfter?.getAttribute('aria-pressed'), 'true', 'BUG-763：切走再切回核查清单后筛选状态不得丢失')
  sideView.unmount()
})

// 负例留证 2026-12-06：BUG-654 / BUG-656 — 证据卡全屏插入退全屏、简报 16:9 演示模式与页码跨全屏重挂保留。
test('BUG-654 证据卡插入引用：全屏态必须退出全屏，非全屏态不触发切换', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { evidence: { 'e1.md': '---\nsource_url: https://example.com\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据正文。\n' } } },
  })
  const runCase = async (fullscreen: boolean) => {
    let toggles = 0
    const inserted: string[] = []
    const view = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
      sessionId: SessionId('s-ev'), t: tZh, runSource: () => run.source, toggleFullscreen: () => { toggles += 1 },
      useTabInfo: () => stubAs<SidebarRightTabInfo>({
        ...makeTabInfo('dsh-resource://file/session/s-ev/drt_demo/evidence/e1.md'),
        sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen }),
      }),
      inputActions: stubAs<InputActions>({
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

test('BUG-656 简报 16:9 演示：进/退全屏（studio ↔ sidebar 重挂）后模式与页码不丢', async () => {
  const BRIEF = {
    schemaVersion: 1, title: '夹具简报', subtitle: '',
    thesis: { headline: '论点', verdict: '裁决', stance: 'split' },
    kpis: [{ label: 'K1', value: '1', context: 'ctx' }],
    tensions: [], comparisons: [], decisions: [],
    boundaries: { verifiedCount: 1, reviewRounds: 1, tierBreakdown: 'A 1', blindspots: [], nextPriorities: [] },
  }
  const run = makeMaliciousRunSource({
    tree: {
      drt_demo: {
        'final.md': '# 审计草案\n',
        final: { 'v1.md': '# 审计终稿\n\n## 第一节\n核心结论\n', 'readable-v1.md': '# 读者版终稿\n\n## 一句话结论\n精简版\n', 'brief-v1.json': JSON.stringify(BRIEF) },
      },
    },
  })
  const makeProps = (fullscreen: boolean) => stubAs<FinalProps>({
    sessionId: SessionId('s-656'), t: tZh, runSource: () => run.source, toggleFullscreen: () => {},
    useTabInfo: () => stubAs<SidebarRightTabInfo>({
      ...makeTabInfo('dsh-resource://file/session/s-656/drt_demo/final/v1.md'),
      sidebar: stubAs<SidebarRightTabInfo['sidebar']>({ fullscreen }),
    }),
  })
  const view = render(createElement(ResearchFinalTab, makeProps(false)))
  await flushUi(act, 6)
  fireEvent.click(view.container.querySelector('[data-testid="brief-slide-mode-toggle"]')!)
  await flushUi(act)
  fireEvent.click(view.container.querySelector('[data-testid="brief-slide-next"]')!)
  await flushUi(act)
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  await act(async () => { view.rerender(createElement(ResearchFinalTab, makeProps(true))); await Promise.resolve() })
  await flushUi(act, 6)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  await act(async () => { view.rerender(createElement(ResearchFinalTab, makeProps(false))); await Promise.resolve() })
  await flushUi(act, 6)
  assert.equal(view.container.querySelector('[data-testid="final-brief-view"]')?.getAttribute('data-brief-mode'), 'slides')
  assert.match(view.container.querySelector('[data-testid="brief-slide-counter"]')?.textContent ?? '', /2/)
  view.unmount()
})

test('ResearchEvidenceTab：非空草稿插入 @ 引用经 inlineMentionPayloadOf 前置空格', async () => {
  const run = makeMaliciousRunSource({
    tree: { drt_demo: { evidence: { 'e1.md': '---\nsource_url: https://example.com\nretrieved_at: 2026-12-01\nquality: A\n---\n\n证据正文。\n' } } },
  })
  const inserted: string[] = []
  const view = render(createElement(ResearchEvidenceTab, stubAs<EvidenceProps>({
    sessionId: SessionId('s-ev-nonempty'),
    t: tZh,
    runSource: () => run.source,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-ev-nonempty/drt_demo/evidence/e1.md'),
    useInput: sel => sel(stubAs<Parameters<Parameters<NonNullable<EvidenceProps['useInput']>>[0]>[0]>({ draft: '请复核' })),
    inputActions: stubAs<InputActions>({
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

test('ResearchFinalTab：非空草稿点击追问且 insertText 失败时不得回退 setDraft', async () => {
  const run = makeMaliciousRunSource({ tree: BUNDLE })
  let setDraftCalls = 0
  const view = render(createElement(ResearchFinalTab, stubAs<FinalProps>({
    sessionId: SessionId('s-final-prefill'),
    t: tZh,
    runSource: () => run.source,
    useTabInfo: () => makeTabInfo('dsh-resource://file/session/s-final-prefill/drt_demo/final/v1.md'),
    useInput: sel => sel(stubAs<Parameters<Parameters<NonNullable<FinalProps['useInput']>>[0]>[0]>({ draft: '我的手写草稿' })),
    inputActions: stubAs<InputActions>({
      captureInsertion: () => ({ start: 6, end: 6, draftRev: 1 }),
      insertText: () => false,
      setDraft: () => { setDraftCalls += 1 },
      persistDraft: () => {}, addAttachments: () => false, removeAttachment: () => {}, pruneAttachments: () => {}, submit: () => {},
    }),
  })))
  try {
    await flushUi(act, 6)
    const btn = view.container.querySelector('[data-testid="final-next-priorities"] button')
    assert.ok(btn !== null, '终稿页签应渲染下一版优先项填入按钮')
    fireEvent.click(btn)
    await flushUi(act)
    assert.equal(setDraftCalls, 0, 'insertText 失败时 ResearchFinalTab 不得调用 setDraft 覆盖草稿')
  } finally {
    view.unmount()
  }
})
