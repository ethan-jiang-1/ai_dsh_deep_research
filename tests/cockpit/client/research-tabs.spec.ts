// research-tabs.spec.mjs — 状态/图谱页签的 keyless 静态渲染（react-dom/server）。
//
// 覆盖边界：两页签在没有数据时的空态壳与机器标记；配置/终稿页签依赖 primitives 的 CSS 模块
// （Modal / MarkdownText），tsx 测试加载器无法解析 .css，故其组件行为归 client-load 真机档。
// 反证：把 `data-research-face` 或空态文案删掉 → 本文件红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../css-module-helpers.mjs'
import { loadRtl } from '../client-dom-helpers.mjs'
import { ResearchStatusTab } from '../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx'
import { ResearchGraphTab } from '../../../packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx'
import { ResearchTabMenuItem } from '../../../packages/deep-research-pack/src/client/sidebar/ResearchTabMenuItem.tsx'
import { ResearchHeaderPill } from '../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx'
import { RESEARCH_STATUS_TAB_KIND } from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'

const tZh = (key, params = {}) => String(zh[key]).replace(/\{([A-Za-z0-9_]+)\}/g, (all, name) => (name in params ? String(params[name]) : all))

const baseProps = {
  sessionId: 'session-test',
  t: tZh,
  useSession: () => undefined,
  useSessions: () => undefined,
  useSessionStatus: () => undefined,
  openFinal: () => {},
  openOwner: () => {},
  follow: async function* () {},
  readFile: async () => null,
  listDir: async () => [],
  runSource: () => ({}),
  send: async () => {},
  visible: true,
}

test('研究状态：空态渲染 + data-research-face 机器标记', () => {
  const html = renderToStaticMarkup(createElement(ResearchStatusTab, baseProps))
  assert.match(html, /data-research-face="unbound"/, '状态页必须暴露机器可读数据面')
  assert.match(html, /本会话尚未绑定研究 run/, '未绑定空态如实说明')
  assert.match(html, /（研究中，暂无可见动作）/, '无活动流时的空态')
})

test('研究图谱：空态渲染 + 只读边界', () => {
  const html = renderToStaticMarkup(createElement(ResearchGraphTab, baseProps))
  assert.match(html, /研究图谱/)
  assert.match(html, /只读观察/)
  assert.match(html, /还没有团队投影/, '无 Team 投影时不画假图')
})

test('研究图谱：有依赖边时画 DAG 并折叠全量节点列表，仅点击选中后聚焦详情', () => {
  const edgeProps = {
    ...baseProps,
    useSessionStatus: () => new Map(),
    useSessions: (selector) => selector({
      projectionsBySession: {
        'session-test': {
          values: {
            agentTeam: {
              members: [{ id: 'm1', name: 'Scout-1', role: 'teammate', phase: 'active' }],
              tasks: [
                { id: 'W1', subject: 'W1 侦察', status: 'completed', ownerName: 'Scout-1', blockedBy: [] },
                { id: 'W2', subject: 'W2 综合', status: 'in_progress', ownerName: 'Scout-1', blockedBy: ['W1'] },
              ],
            },
          },
        },
      },
    }),
  }
  const html = renderToStaticMarkup(createElement(ResearchGraphTab, edgeProps))
  assert.match(html, /data-testid="graph-all-nodes"/, '有边时全量节点列表默认折叠进 details')
  assert.doesNotMatch(html, /data-testid="graph-selected-node"/, '未点击节点前不展开聚焦详情卡')
  assert.match(html, /第 1 波次/, '中文界面波次标题必须本地化')
  assert.doesNotMatch(html, /\bWAVE\s+1\b/, '中文界面不得残留硬编码 WAVE 英文标题')
  assert.doesNotMatch(html, /\btop-level\b/, '中文界面不得残留硬编码 top-level')
})

test('ResearchTabMenuItem：仅研究类页签渲染「打开研究工作台」，点击调用 openHub 与 dismiss', async () => {
  const nonResearch = renderToStaticMarkup(createElement(ResearchTabMenuItem, {
    tab: { id: 't1', kind: 'file-preview', label: 'README.md' },
    dismiss: () => {},
    openHub: () => {},
    t: tZh,
  }))
  assert.equal(nonResearch, '', '非研究类页签不应挂载工作台菜单项')

  const rtl = await loadRtl()
  let hubOpened = 0
  let dismissed = 0
  try {
    const { container } = rtl.render(createElement(ResearchTabMenuItem, {
      tab: { id: 't2', kind: RESEARCH_STATUS_TAB_KIND, label: '研究状态' },
      dismiss: () => { dismissed += 1 },
      openHub: () => { hubOpened += 1 },
      t: tZh,
    }))
    const item = container.querySelector('[role="menuitem"]')
    assert.ok(item !== null, '研究类页签应渲染 menuitem')
    assert.match(item.textContent ?? '', new RegExp(zh.tabMenuOpenHub))
    rtl.fireEvent.click(item)
    assert.equal(hubOpened, 1, '点击后应调用 openHub')
    assert.equal(dismissed, 1, '点击后应调用 dismiss')
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-27：BUG-439——ResearchHeaderPill 使用默认 HoverCard（#2C2C2E 硬深色底）搭配
// 浅色主题文字 --dsw-alias-label-primary，导致浅色下黑底暗字不可辨；改用 inline 走主题随动底色。
// 红配方：去掉 ResearchHeaderPill 的 HoverCard inline 属性 → inline 类名缺失即红。
test('BUG-439 ResearchHeaderPill：HoverCard 使用 inline 主题随动表面（避免浅色模式黑底暗字）', async () => {
  const rtl = await loadRtl()
  try {
    const follow = async function* () {
      yield {
        kind: 'history',
        events: [{ type: 'tool/call', data: { name: 'write_file', arguments: JSON.stringify({ path: 'drt_demo/question.md' }) } }],
      }
    }
    const { container } = rtl.render(createElement(ResearchHeaderPill, {
      sessionId: 's-pill',
      t: tZh,
      follow,
      openStatus: () => {},
      openFinal: () => {},
    }))
    const btn = await rtl.waitFor(() => {
      const el = container.querySelector('[data-testid="research-header-pill"]')
      if (el === null) throw new Error('wait pill')
      return el
    })
    const wrapper = btn.parentElement
    assert.ok(wrapper !== null && /\binline\b/.test(wrapper.className), `HoverCard 包装元素须含 inline 表面类，实际 className=${wrapper?.className}`)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-12-05：BUG-600——ResearchHeaderPill 对 suppressed 启动态透传 slug 读取旧 delivered.json，
// 且消费 delivered.json 时未核验 final/vN.md 在盘存在，导致两种未交付场景均亮假绿「报告已就绪」。
// 红配方：slug 对 suppressed 放行或去掉 final/vN.md 在场核验 → 本例亮「报告已就绪」且误开旧/缺失终稿红。
test('BUG-600 ResearchHeaderPill：suppressed 立项预读与悬空 delivered.json 均不得亮「已就绪」或跳旧终稿', async () => {
  const rtl = await loadRtl()
  const { makeMaliciousRunSource } = await import('../client-dom-helpers.mjs')
  const run = makeMaliciousRunSource({
    tree: {
      drt_old: {
        final: { 'v1.md': '# Old\n\nDone\n' },
        'delivered.json': JSON.stringify({ version: 1, slug: 'drt_old', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 1 }, present: { path: 'drt_old/final/v1.md', version: 1, callId: 'c-old' } }),
      },
      drt_dangling: {
        'question.md': '# Q\n\nBody\n',
        final: {},
        'delivered.json': JSON.stringify({ version: 1, slug: 'drt_dangling', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 9 }, present: { path: 'drt_dangling/final/v9.md', version: 9, callId: 'c-9' } }),
      },
    },
  })
  try {
    const openedA = []
    const followA = async function* (_sid, signal) {
      yield {
        kind: 'history',
        events: [
          { type: 'tool/call', seq: 1, time: 1, data: { name: 'skill', callId: 's1', arguments: { name: 'research-brief' } } },
          { type: 'tool/call', seq: 2, time: 2, data: { name: 'read', callId: 'r1', arguments: { file_path: 'drt_old/final.md' } } },
        ],
      }
      await new Promise((r) => signal.addEventListener('abort', r, { once: true }))
    }
    const { flushUi } = await import('../client-dom-helpers.mjs')
    const viewA = rtl.render(createElement(ResearchHeaderPill, {
      sessionId: 's-600-kickoff',
      t: tZh,
      follow: followA,
      openStatus: () => {},
      openFinal: (sid, p) => openedA.push([sid, p]),
      runSource: () => run.source,
    }))
    await flushUi(rtl.act)
    const pillA = viewA.container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillA !== null)
    rtl.fireEvent.click(pillA)
    assert.notEqual(pillA.textContent, zh.pillDelivered, 'suppressed 启动态不得亮绿色报告已就绪')
    assert.deepEqual(openedA, [], 'suppressed 点击不得打开 drt_old 终稿')
    viewA.unmount()

    const openedB = []
    const followB = async function* (_sid, signal) {
      yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_dangling/question.md' } } }] }
      await new Promise((r) => signal.addEventListener('abort', r, { once: true }))
    }
    const viewB = rtl.render(createElement(ResearchHeaderPill, {
      sessionId: 's-600-dangling',
      t: tZh,
      follow: followB,
      openStatus: () => {},
      openFinal: (sid, p) => openedB.push([sid, p]),
      runSource: () => run.source,
    }))
    await flushUi(rtl.act)
    const pillB = viewB.container.querySelector('[data-testid="research-header-pill"]')
    assert.ok(pillB !== null)
    rtl.fireEvent.click(pillB)
    assert.notEqual(pillB.textContent, zh.pillDelivered, '悬空 delivered.json（缺 final/v9.md）不得亮报告已就绪')
    assert.deepEqual(openedB, [], '悬空回执点击不得跳转到不存在的 final/v9.md')
    viewB.unmount()
  } finally {
    rtl.cleanup()
  }
})
