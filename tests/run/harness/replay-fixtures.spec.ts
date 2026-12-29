// tests/run/harness/replay-fixtures.spec.ts — 入库 fixture 的 MCP 组契约（BUG-019 回归守卫）
//   + 渲染金标准 ↔ fixture 的 web_search 面静态对账（重写链机审，卫生轮 B5）
//   + 5 角色 B 层组装面（persona / skill-catalog / runtime-context manual.md / vendor pin）对齐（BUG-013 / BUG-080）。
// 登记于 BUG-019 卡）；fixture 缺 MCP 组 = 录制竞态输家入库，回放 B·headers/B·persona 必假红。
// 反证记录 = BUG-019 fixed_bugs 卡（注入回归：剥 marker → 红 → 还原 → 绿）。
// 负例留证 2026-10-10：BUG-019 竞态输家 fixture（工具表缺 list_mcp_resources）入库后本测试
// 负例留证 2026-10-21（web_search 对账）：向 ui.expected.md 卡片节临时加一行伪「检索：」
// 负例留证 2026-11-14：BUG-013 / BUG-080——旧版只查 source 哈希格式（40-hex），不验 fixture 内
// 负例留证 2026-11-30（BUG-490）：手册面改成消费产品判据 `shouldInjectManual` 后双向钉。实跑三例：
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cardTitleOf, parseArgsObject } from '../../../packages/deep-research-pack/src/lib/events/tool-card.ts'
import { foldActivityRows } from '../../../packages/deep-research-pack/src/lib/events/activity-fold.ts'
import { shouldInjectManual } from '../../../packages/deep-research-pack/src/content/manual-filter.ts'
import { loadReplayScene } from '../../../checks/lib/harness/replay-scene.ts'
import { restoreEvents } from '../../../checks/lib/shared/replay-pins.ts'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'
import { yaml } from '../../../checks/lib/test-infra/workspace-parsers.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
const SCENARIO = join(ROOT, 'snapshots', 'replay', 'research-face')
const xmlEscape = (text: string) => text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isUnknownArray = (v: unknown): v is readonly unknown[] => Array.isArray(v)
interface YamlParser {
  parseDocument: (src: string) => { toJS: () => unknown }
}
const yamlParser = yaml as YamlParser
interface PatchPluginRow {
  name?: string
  config?: {
    prefix?: unknown
    customSkillDirs?: unknown[]
  }
}
interface ExpectedAssembly {
  personaPrefix: string
  skillCatalogBlock: string
  manualExpected: string
}
interface FixtureMessagePart {
  text?: string
}
interface FixtureEvent {
  type?: string
  data?: {
    message?: {
      source?: { kind?: string }
      content?: FixtureMessagePart[]
    }
    source?: { kind?: string }
    content?: FixtureMessagePart[]
    name?: string
    arguments?: unknown
  }
}
interface RoleFixtureAlignmentInput {
  role: string
  events: readonly FixtureEvent[]
  sourceVendor: string
  expectedVendorPin: string
  expectedAssembly: ExpectedAssembly
}
interface SnapshotManifestCase {
  id: string
  preset?: string
  fixture: string
  renderExpected?: string
}
interface LoadedSceneCase {
  id: string
  preset: string
  fixture: string
  pins: Parameters<typeof restoreEvents>[1]
  source: {
    codeAnchor?: string
    recordedAt?: string
    vendor: string
  }
}
function parseJsonlEvents(filePath: string): FixtureEvent[] {
  return readFileSync(filePath, 'utf8')
    .split('\n')
    .filter(l => l.trim() !== '')
    .map(l => JSON.parse(l) as FixtureEvent)
}
function readExpectedRoleAssembly(role: string, packDir = PACK_DIR): ExpectedAssembly {
  const patchText = readFileSync(join(packDir, 'presets', `${role}.patch.yml`), 'utf8')
  const rawRows: unknown = yamlParser.parseDocument(patchText).toJS()
  const row0 = isUnknownArray(rawRows) ? rawRows[0] : undefined
  const insert0 = isRecord(row0) && isUnknownArray(row0['insert']) ? row0['insert'][0] : undefined
  const cfg = isRecord(insert0) && isRecord(insert0['config']) ? insert0['config'] : undefined
  const rawPlugins = cfg !== undefined && isUnknownArray(cfg['plugins']) ? cfg['plugins'] : []
  const plugins: PatchPluginRow[] = []
  for (const item of rawPlugins) {
    if (!isRecord(item)) continue
    const name = typeof item['name'] === 'string' ? item['name'] : undefined
    const pluginCfg = isRecord(item['config']) ? item['config'] : undefined
    const config = pluginCfg === undefined ? undefined : {
      ...(pluginCfg['prefix'] !== undefined ? { prefix: pluginCfg['prefix'] } : {}),
      ...(isUnknownArray(pluginCfg['customSkillDirs']) ? { customSkillDirs: [...pluginCfg['customSkillDirs']] } : {}),
    }
    plugins.push({
      ...(name !== undefined ? { name } : {}),
      ...(config !== undefined ? { config } : {}),
    })
  }
  const personaRow = plugins.find(p => p?.name === '@deepseek-ai/dsh-persona')
  const skillRow = plugins.find(p => p?.name === '@deepseek-ai/dsh-skill-filesystem')
  const rawPrefix = personaRow?.config?.prefix
  const personaPrefix = (typeof rawPrefix === 'string' ? rawPrefix : '').trim()
  const skillEntries = []
  for (const rawDir of skillRow?.config?.customSkillDirs ?? []) {
    const dirStr = typeof rawDir === 'string' ? rawDir : ''
    const relMatch = /['"](presets\/[^'"]+)['"]/.exec(dirStr)
    const absDir = relMatch?.[1] !== undefined ? join(packDir, relMatch[1]) : join(packDir, 'presets', dirStr)
    for (const ent of readdirSync(absDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue
      const skillMd = readFileSync(join(absDir, ent.name, 'SKILL.md'), 'utf8')
      const fmMatch = /^---\n([\s\S]*?)\n---/.exec(skillMd)
      assert.ok(fmMatch !== null && fmMatch[1] !== undefined, `${role}/${ent.name}: SKILL.md 缺 frontmatter`)
      const fm: unknown = yamlParser.parseDocument(fmMatch[1]).toJS()
      assert.ok(isRecord(fm) && typeof fm['name'] === 'string' && typeof fm['description'] === 'string',
        `${role}/${ent.name}: SKILL.md frontmatter 必须含字符串 name 与 description`)
      skillEntries.push({
        name: fm['name'],
        line: `- \`${fm['name']}\`: ${xmlEscape(fm['description'].trim())}`,
      })
    }
  }
  skillEntries.sort((a, b) => a.name.localeCompare(b.name))
  const manualExpected = readFileSync(join(packDir, 'content', 'manual.md'), 'utf8')
    .replaceAll('{{research_pack_root}}', '<replay:pack-root>')
    .trim()
  return {
    personaPrefix,
    skillCatalogBlock: ['<available_skills>', ...skillEntries.map(item => item.line), '</available_skills>'].join('\n'),
    manualExpected,
  }
}
function checkRoleFixtureAlignment({ role, events, sourceVendor, expectedVendorPin, expectedAssembly }: RoleFixtureAlignmentInput) {
  const problems = []
  if (sourceVendor !== expectedVendorPin) {
    problems.push(`${role}: source.vendor ${sourceVendor} ≠ 当前 vendor pin ${expectedVendorPin}`)
  }
  const sysText = events
    .filter(e => e?.type === 'system/message' && e?.data?.message?.source?.kind === 'system-prompt')
    .flatMap(e => e.data?.message?.content ?? [])
    .map(part => part?.text ?? '')
    .join('\n')
  if (!sysText.includes(expectedAssembly.personaPrefix)) {
    problems.push(`${role}: system-prompt 与当前 presets/${role}.patch.yml persona 漂移`)
  }
  const skillText = events
    .filter(e => e?.type === 'user/message' && e?.data?.source?.kind === 'skill-catalog')
    .flatMap(e => e.data?.content ?? [])
    .map(part => part?.text ?? '')
    .join('\n')
  if (!skillText.includes(expectedAssembly.skillCatalogBlock)) {
    problems.push(`${role}: skill-catalog 与当前 presets/${role}/skills/*/SKILL.md 漂移`)
  }
  const runtimeText = events
    .filter(e => e?.type === 'user/message' && e?.data?.source?.kind === 'runtime-context')
    .flatMap(e => e.data?.content ?? [])
    .map(part => (part?.text ?? '').replace(/[^\s"'`]*\/profiles\/[^/\s"'`]+\/node_modules\/dsh-deep-research-pack/g, '<replay:pack-root>'))
    .join('\n')
  // ——否则产品改了排除集，守卫会拿旧期望判红（BUG-490 就是这样红的），或反过来漏判。
  if (shouldInjectManual(role)) {
    if (!runtimeText.includes(expectedAssembly.manualExpected)) {
      problems.push(`${role}: runtime-context 与当前 content/manual.md 漂移（疑似陈旧 profile 录制）`)
    }
  } else if (runtimeText !== '' && runtimeText.includes(expectedAssembly.manualExpected)) {
    problems.push(`${role}: shouldInjectManual 判为「不注入」，但 runtime-context 里出现了完整手册——产品排除集与录制不一致`)
  }
  return problems
}
test('入库 fixture 工具表含 MCP 组（BUG-019 竞态守卫）', () => {
  const manifest: unknown = JSON.parse(readFileSync(join(SCENARIO, 'snapshot.json'), 'utf8'))
  assert.ok(isRecord(manifest) && Array.isArray(manifest['cases']) && manifest['cases'].length > 0, '场景声明 cases 非空')
  const scene = loadReplayScene(SCENARIO, presetRoles(ROOT)) as { roles: string[]; cases: LoadedSceneCase[] }
  // 必须无 MCP 组。未声明（legacy）或 true = 仍按 BUG-019 要求 MCP 组在场。
  const expectMcp = manifest['mcp'] !== false
  for (const c of scene.cases) {
    const text = readFileSync(c.fixture, 'utf8')
    assert.ok(text.includes('"type":"session"'), `${c.preset}: 会话头事件在场`)
    assert.ok(Object.keys(c.pins?.tools ?? {}).length > 0, `${c.preset}: 缺 tools pin——工具表未令牌化入库（snapshots/README §请求面 pin）`)
    const catalog = JSON.stringify(c.pins?.tools ?? {})
    if (expectMcp) {
      assert.ok(catalog.includes('list_mcp_resources'), `${c.preset}: 工具表缺 MCP 组——BUG-019 竞态输家入库（回放 B·headers/B·persona 必假红）`)
    } else {
      assert.equal(catalog.includes('list_mcp_resources'), false, `${c.preset}: 场景声明 mcp:false，但工具表含 MCP 组——录制组合与声明不符`)
    }
  }
})
test('渲染金标准 ↔ fixture 的 web_search 面静态对账（--update-expected 重写链的机审半边）', () => {
  const manifest = JSON.parse(readFileSync(join(SCENARIO, 'snapshot.json'), 'utf8')) as { cases: SnapshotManifestCase[] }
  const goldCases = manifest.cases.filter((c): c is SnapshotManifestCase & { renderExpected: string } => typeof c.renderExpected === 'string')
  assert.ok(goldCases.length > 0, '场景声明里零个 renderExpected——对账面为空（防空语料）')
  for (const c of goldCases) {
    const events = parseJsonlEvents(join(SCENARIO, c.fixture))
    const calls = events.filter(e => e?.type === 'tool/call' && e?.data?.name === 'web_search')
    assert.ok(calls.length > 0, `${c.fixture}: 零 web_search 调用——金标准 C1 防空语料要求至少一张卡，对账无对象`)
    const goldLines = readFileSync(join(SCENARIO, c.renderExpected), 'utf8').split('\n')
    const sectionOf = (headerPrefix: string) => {
      const i = goldLines.findIndex(l => l.startsWith(headerPrefix))
      assert.ok(i !== -1, `${c.renderExpected}: 找不到「${headerPrefix}」节——金标准结构漂移（生成器 = snapshot-replay.entry --update-expected）`)
      const rest = goldLines.slice(i + 1)
      const end = rest.findIndex(l => l.startsWith('#'))
      return (end === -1 ? rest : rest.slice(0, end)).filter(l => l.trim() !== '')
    }
    const argsOf = (call: FixtureEvent): string => {
      const raw = call?.data?.arguments
      if (typeof raw === 'string') return raw
      if (raw === undefined || raw === null) return ''
      return JSON.stringify(raw)
    }
    const expectedCards = calls.map(e => cardTitleOf('web_search', parseArgsObject(argsOf(e)), argsOf(e)))
    assert.deepEqual(sectionOf('## 对话流 · 研究语义卡'), expectedCards,
      `${c.fixture} → ${c.renderExpected}：卡片节 ≠ fixture web_search 调用经 cardTitleOf 的折算结果`)
    const expectedSearchRows = foldActivityRows(events).filter(r => r.icon === '🔍').map(r => `🔍 ${r.text}`)
    assert.deepEqual(sectionOf('## 研究状态页签 · 人性化活动行').filter(l => l.startsWith('🔍')), expectedSearchRows,
      `${c.fixture} → ${c.renderExpected}：🔍 检索活动行 ≠ fixture 事件经 foldActivityRows 的折算结果`)
  }
})
test('5 角色入库录制流与当前 pack 源 persona / skill-catalog / manual.md / vendor pin 逐字同代（BUG-013 / BUG-080）', () => {
  const vendorGateSrc = readFileSync(join(ROOT, 'checks/verify/gates/d-vendor.ts'), 'utf8')
  const pinMatch = /const PIN = '([0-9a-f]{40})'/.exec(vendorGateSrc)
  assert.ok(pinMatch !== null, '无法从 d-vendor.mjs 读取当前 vendor PIN')
  const expectedVendorPin = pinMatch[1]
  assert.ok(expectedVendorPin !== undefined)
  const roles = presetRoles(ROOT)
  const scene = loadReplayScene(SCENARIO, roles) as { roles: string[]; cases: LoadedSceneCase[] }
  assert.deepEqual([...scene.roles].sort(), roles, 'research-face 必须覆盖盘上全部 5 个角色 preset')
  const problems = []
  for (const c of scene.cases) {
    assert.match(c.source?.codeAnchor ?? '', /^[0-9a-f]{40}$/, `${c.id}: codeAnchor 必须 40-hex`)
    assert.match(c.source?.recordedAt ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, `${c.id}: recordedAt 必须 RFC3339`)
    const events: FixtureEvent[] = restoreEvents(parseJsonlEvents(c.fixture), c.pins)
    const expectedAssembly = readExpectedRoleAssembly(c.preset)
    problems.push(...checkRoleFixtureAlignment({
      role: c.preset,
      events,
      sourceVendor: c.source.vendor,
      expectedVendorPin,
      expectedAssembly,
    }))
  }
  assert.deepEqual(problems, [])
  const leadCase = scene.cases.find(c => c.id === 'lead')
  assert.ok(leadCase !== undefined)
  const leadEvents: FixtureEvent[] = restoreEvents(parseJsonlEvents(leadCase.fixture), leadCase.pins)
  const baseExpected = readExpectedRoleAssembly('lead')
  assert.equal(checkRoleFixtureAlignment({
    role: 'lead',
    events: leadEvents,
    sourceVendor: '0'.repeat(40),
    expectedVendorPin,
    expectedAssembly: baseExpected,
  }).length, 1)
  assert.equal(checkRoleFixtureAlignment({
    role: 'lead',
    events: leadEvents,
    sourceVendor: expectedVendorPin,
    expectedVendorPin,
    expectedAssembly: { ...baseExpected, manualExpected: `${baseExpected.manualExpected}\n__DRIFT__` },
  }).length, 1)
})
