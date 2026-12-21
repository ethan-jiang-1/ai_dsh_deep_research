// strategy-core.spec.ts — Strategy 投影（K/O/G/B）的纯派生回归。
// 反证：把通道/角色/重写判据放宽或删掉任一断言 → 本例红；不依赖真 run / 模型 / 浏览器。

import { test } from 'vitest'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strategyOf } from '../../../checks/lib/gates/strategy-core.ts'
import { researchRoles } from '../../../checks/lib/shared/roles.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ROLES = researchRoles(ROOT)
const firstRole = ROLES[0]
assert.ok(firstRole !== undefined)
const ROLE_0: string = firstRole
const LEAD = ROLES.find(role => role === 'lead')
assert.ok(LEAD !== undefined)
const NON_LEAD = ROLES.filter(role => role !== LEAD)
const [NL0, NL1, NL2] = NON_LEAD
assert.ok(NL0 !== undefined && NL1 !== undefined && NL2 !== undefined)

interface ProtocolFixture {
  schema: number
  version: number
  status: string
  method: {
    id: string
    kind: string
    fields: Record<string, string>
    adjustments: unknown[]
  }
  source_scope: { families: string[]; recency: string; language: string[]; authority: string }
  effort: { band: string; nodes_max: number; cells_max: number; waves_max: number; allowed_depths: string[] }
  output: { shape: string; sections: string[]; format: string; audience: string }
  gates: { hitl1: string; hitl2: string; evidence_threshold: string; critic: string; claim_verification: string }
  deviations: unknown[]
}

interface PlanOptions {
  count?: number
  version?: number
  team?: boolean
  wave?: boolean
  roles?: readonly string[]
}

interface StrategyView {
  schema: number
  knowledge: {
    method: string | null
    methodKind: string | null
    source: unknown
    output: string | null
    lenses: string[]
  }
  orchestration: {
    channel: 'team' | 'spawn' | 'workflow'
    workers: { oneShot: string; wave: string | null }
    roles: string[]
    topology: { nodes: number; cells: number; waves: number; depths: string[] }
    replan: 'back-edge' | 'fixed'
  }
  gates: Record<string, unknown>
  budget: {
    nodesMax: number | null
    cellsMax: number | null
    wavesMax: number | null
    allowedDepths: string[]
  }
}

function assertStrategy(value: object | null): asserts value is StrategyView {
  assert.ok(value !== null && 'orchestration' in value && 'knowledge' in value && 'budget' in value && 'gates' in value)
}

function protocolOf(overrides: Partial<ProtocolFixture> = {}): ProtocolFixture {
  return {
    schema: 1,
    version: 1,
    status: 'approved',
    method: {
      id: '事实核查',
      kind: 'preset',
      fields: { source: '官方优先', verify: '逐字', report: '快答', limit: '不覆盖' },
      adjustments: [],
    },
    source_scope: { families: ['official', 'web'], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'quick', nodes_max: 3, cells_max: 2, waves_max: 5, allowed_depths: ['L1', 'L2'] },
    output: { shape: 'quick_answer', sections: ['answer', 'basis', 'limits'], format: 'md', audience: '采购' },
    gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic: 'light', claim_verification: 'off' },
    deviations: [],
    ...overrides,
  }
}

function planOf({ count = 3, version = 1, team = false, wave = false, roles = [ROLE_0] }: PlanOptions = {}): string {
  const rows: string[] = []
  for (let i = 1; i <= count; i += 1) {
    const role = roles[(i - 1) % roles.length] ?? ROLE_0
    rows.push(`| W${i}.1 | — | active | deep-dive | q${i} | ${role} | — | evidence/t${i}.md | ok | 2 轮 | L2 | |`)
  }
  return [
    '# Plan — fixture',
    '',
    '> protocol: v1',
    ...(version > 1 ? [`> 图版本：v${version}`] : []),
    ...(team ? ['> Team task 是当前会话的执行镜像。'] : ['- 通道: **不组队**']),
    '',
    '## 节点表',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
    ...(wave ? ['', '## Wave 执行', '', 'W2：lens-fanout ×2；executor = research-wave。'] : []),
  ].join('\n')
}

function topicsOf(lenses: readonly string[]): string {
  return ['# Topics — fixture', '', '- lenses: [' + lenses.join(', ') + ']'].join('\n')
}

test('strategyOf：protocol 缺席 → null', () => {
  assert.equal(Reflect.apply(strategyOf, undefined, [null]), null)
  assert.equal(strategyOf({}), null)
})

test('strategyOf：quick 不组队 → spawn；K/O/G/B 从协议与 plan 派生', () => {
  const protocol = protocolOf()
  const strategy = strategyOf({ protocol, planText: planOf({ count: 3 }), topicsText: topicsOf(['official']) })
  assertStrategy(strategy)
  assert.equal(strategy.orchestration.channel, 'spawn')
  assert.equal(strategy.orchestration.workers.oneShot, 'research-worker')
  assert.equal(strategy.orchestration.workers.wave, null)
  assert.equal(strategy.orchestration.topology.nodes, 3)
  assert.equal(strategy.orchestration.topology.cells, 1)
  assert.deepEqual(strategy.orchestration.roles, [ROLE_0])
  assert.equal(strategy.orchestration.replan, 'fixed')
  assert.equal(strategy.knowledge.method, '事实核查')
  assert.equal(strategy.knowledge.output, 'quick_answer')
  assert.deepEqual(strategy.knowledge.lenses, ['official'])
  assert.equal(strategy.budget.nodesMax, 3)
  assert.deepEqual(strategy.gates, protocol.gates)
})

test('strategyOf：Team plan → team；角色去重且排除 lead', () => {
  const protocol = protocolOf({ effort: { band: 'deep', nodes_max: 12, cells_max: 12, waves_max: 8, allowed_depths: ['L1', 'L2', 'L3'] } })
  const plan = planOf({ count: 6, team: true, roles: [NL0, NL1, NL2, LEAD, NL1] })
  const strategy = strategyOf({ protocol, planText: plan, topicsText: topicsOf(['academic', 'adversarial']) })
  assertStrategy(strategy)
  assert.equal(strategy.orchestration.channel, 'team')
  assert.deepEqual(strategy.orchestration.roles.sort(), [NL0, NL1, NL2].sort())
  assert.deepEqual(strategy.knowledge.lenses, ['academic', 'adversarial'])
})

test('strategyOf：显式策略行的 spawn 覆盖 Team 样板句（真实 pilot 回归）', () => {
  const protocol = protocolOf()
  const plan = planOf({ count: 3, team: true }).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=spawn')
  const strategy = strategyOf({ protocol, planText: plan, topicsText: topicsOf(['official']) })
  assertStrategy(strategy)
  assert.equal(strategy.orchestration.channel, 'spawn', 'Team task 样板句不能把显式 spawn 判成 team')
})

test('strategyOf：图版本 v2 → back-edge；Wave 执行 → workflow / research-wave', () => {
  const protocol = protocolOf()
  const back = strategyOf({ protocol, planText: planOf({ count: 3, version: 2 }), topicsText: topicsOf(['official']) })
  assertStrategy(back)
  assert.equal(back.orchestration.replan, 'back-edge')
  const wave = strategyOf({ protocol, planText: planOf({ count: 3, wave: true }), topicsText: topicsOf(['official']) })
  assertStrategy(wave)
  assert.equal(wave.orchestration.channel, 'workflow')
  assert.equal(wave.orchestration.workers.wave, 'research-wave')
})

// 负例留证 2026-11-11：BUG-054——修复前 lensIdsOf 只认 `- lenses:`，星号/缩进/大写变体
// 会让 knowledge.lenses 为空、cells 计 0。还原法 = 恢复本地单正则实现。
test('BUG-054 变体 lens 行：knowledge.lenses 与 cells 用同一解析助手', () => {
  const strategy = strategyOf({
    protocol: protocolOf(),
    planText: planOf({ count: 3 }),
    topicsText: ['# Topics — fixture', '', '* lenses: [official, web]'].join('\n'),
  })
  assertStrategy(strategy)
  assert.deepEqual(strategy.knowledge.lenses, ['official', 'web'])
  assert.equal(strategy.orchestration.topology.cells, 2)
})

test('EXP-053 strategyOf：大小写混合策略声明（通道=Team）正确归为 team', () => {
  const strategy = strategyOf({
    protocol: protocolOf(),
    planText: planOf({ count: 3 }).replace('> protocol: v1', '> protocol: v1\n> - 策略: 通道=Team'),
    topicsText: topicsOf(['official']),
  })
  assertStrategy(strategy)
  assert.equal(strategy.orchestration.channel, 'team')
})

// 负例留证 2026-12-21：BUG-911——hasWave 正则与 headerBlockOf 裸扫 planText；plan 里围栏示例的
// `## Wave 执行` + `research-wave` 把 spawn 派生为 workflow / research-wave worker。
// 红配方：hasWave 改回 `/^##\s*Wave 执行/m.test(planText)` → 围栏支 channel 变 workflow。
test('BUG-911：围栏内的 ## Wave 执行 + research-wave 不派生 workflow / wave worker', () => {
  const protocol = protocolOf()
  const fencedWave = [
    '# Plan — fixture',
    '',
    '> protocol: v1',
    '> - 策略: 通道=spawn；worker=research-worker；预算=3/2/L1',
    '',
    '```md',
    '## Wave 执行',
    '示例：research-wave 的写法',
    '```',
    '',
    '## 节点表',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    `| W1.1 | — | active | deep-dive | q1 | ${ROLE_0} | — | evidence/t1.md | ok | 2 轮 | L2 | |`,
  ].join('\n')
  const fenced = strategyOf({ protocol, planText: fencedWave, topicsText: topicsOf(['official']) })
  assertStrategy(fenced)
  assert.equal(fenced.orchestration.channel, 'spawn', '围栏示例不得把通道变成 workflow')
  assert.equal(fenced.orchestration.workers.wave, null, '围栏示例不得声明 research-wave worker')

  const real = strategyOf({ protocol, planText: planOf({ count: 3, wave: true }), topicsText: topicsOf(['official']) })
  assertStrategy(real)
  assert.equal(real.orchestration.channel, 'workflow', '负控：真实 ## Wave 执行 → workflow')
  assert.equal(real.orchestration.workers.wave, 'research-wave')
})

// 负例留证 2026-12-21：BUG-911——headerBlockOf 用未掩码的行找首个 `##`，围栏里的 `## 示例`
// 会提前截断 plan 头，令其后的策略行读不到。红配方：headerBlockOf 改回 split(/\r?\n/) 直扫。
test('BUG-911 headerBlockOf：围栏里的 ## 示例 不截断 plan 头（策略行仍可读）', () => {
  const protocol = protocolOf()
  const plan = [
    '# Plan — fixture',
    '',
    '```md',
    '## 示例',
    '这是文档示例。',
    '```',
    '',
    '> protocol: v1',
    '> - 策略: 通道=team',
    '',
    '## 节点表',
  ].join('\n')
  const strategy = strategyOf({ protocol, planText: plan, topicsText: topicsOf(['official']) })
  assertStrategy(strategy)
  assert.equal(strategy.orchestration.channel, 'team', '围栏里的 ## 示例 不得截断 plan 头')
})
