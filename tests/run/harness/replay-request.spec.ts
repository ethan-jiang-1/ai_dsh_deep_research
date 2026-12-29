// replay-request 回归 — 组装请求面比较判据（注入种类 / 定向归一化边界）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { captureReadyOf, compareLoopSpine, compareReplayRequests, compareReplaySettlements, loopSpine, unjudgedInjectionKinds, unexpectedInjectionKinds, sentinelInAssistantText, turnCompleted } from '../../../checks/lib/shared/replay-request.ts'
import { restoreEvents } from '../../../checks/lib/shared/replay-pins.ts'
import { positionRoots, projectText } from '../../../checks/lib/shared/replay-project.ts'
import { loadReplayScene } from '../../../checks/lib/harness/replay-scene.ts'
interface SnapshotManifest {
  cases: Array<{ id: string; preset: string }>
}
interface ContentPart {
  type: string
  text?: string
  url?: string
}
interface MessageSource {
  kind?: string
  changes?: Array<{ digest: string }>
  sections?: Array<{ text: string }>
}
type MessagePayload = {
  id?: string
  source?: MessageSource
  content?: ContentPart[]
}
interface ToolSchemaItem {
  name?: string
  description?: string
  [key: string]: unknown
}
type RequestHeader = {
  config: {
    provider?: string
    model?: string
    maxTokens?: number
    reasoningEffort?: string
  }
  tools?: ToolSchemaItem[] | string
  adapterDefaults?: Record<string, unknown>
}
type ReplayEventData = MessagePayload & {
  message?: MessagePayload
  header?: RequestHeader
  name?: string
  callId?: string
  reason?: { kind?: string }
  text?: string
  turn?: number
  step?: number
  stream?: unknown[]
}
type ReplayEvent = {
  type: string
  time?: number
  id?: string
  cwd?: string
  data?: ReplayEventData
}
interface SceneCase {
  id: string
  preset: string
  fixture: string
  pins: Parameters<typeof restoreEvents>[1]
}
function parsePins(raw: unknown): Parameters<typeof restoreEvents>[1] {
  if (raw === null || raw === undefined) return null
  assert.ok(typeof raw === 'object' && !Array.isArray(raw))
  const rawSystem = 'system' in raw ? raw.system : null
  const system = Array.isArray(rawSystem) && rawSystem.every((block): block is string => typeof block === 'string')
    ? rawSystem
    : null
  const tools: Record<string, Array<object>> = {}
  if ('tools' in raw && raw.tools !== null && typeof raw.tools === 'object') {
    for (const [k, v] of Object.entries(raw.tools)) {
      if (Array.isArray(v)) {
        tools[k] = v.filter((t: unknown): t is object => t !== null && typeof t === 'object')
      }
    }
  }
  return { system, tools }
}
function toSceneCase(item: unknown): SceneCase {
  assert.ok(item !== null && typeof item === 'object')
  assert.ok('id' in item && typeof item.id === 'string')
  assert.ok('preset' in item && typeof item.preset === 'string')
  assert.ok('fixture' in item && typeof item.fixture === 'string')
  assert.ok('pins' in item)
  return {
    id: item.id,
    preset: item.preset,
    fixture: item.fixture,
    pins: parsePins(item.pins),
  }
}
const isUnknownArray = (value: unknown): value is readonly unknown[] => Array.isArray(value)
const readManifest = (): SnapshotManifest => {
  const raw: unknown = JSON.parse(
    readFileSync(new URL('../../../snapshots/replay/research-face/snapshot.json', import.meta.url), 'utf8'),
  )
  assert.ok(raw !== null && typeof raw === 'object' && 'cases' in raw && isUnknownArray(raw.cases))
  const cases = raw.cases.map((item) => {
    assert.ok(item !== null && typeof item === 'object')
    assert.ok('id' in item && typeof item.id === 'string')
    assert.ok('preset' in item && typeof item.preset === 'string')
    return { id: item.id, preset: item.preset }
  })
  return { cases }
}
const SCENE_DIR = fileURLToPath(new URL('../../../snapshots/replay/research-face/', import.meta.url))
const MANIFEST = readManifest()
const roles = MANIFEST.cases.map((item: { id: string; preset: string }) => item.preset)
const loadedScene = loadReplayScene(SCENE_DIR, roles)
const SCENE_CASES = new Map<string, SceneCase>()
if (Array.isArray(loadedScene.cases)) {
  for (const rawCase of loadedScene.cases) {
    const parsed = toSceneCase(rawCase)
    SCENE_CASES.set(parsed.id, parsed)
  }
}
const parseReplayEvent = (rawLine: string): ReplayEvent => JSON.parse(rawLine) as ReplayEvent
const fixture = (role = 'lead'): ReplayEvent[] => {
  const sceneCase = SCENE_CASES.get(role)
  assert.ok(sceneCase !== undefined, `${role}: 场景声明缺 case（loadReplayScene 已过，仍缺 = 声明与盘面打架）`)
  const events = readFileSync(sceneCase.fixture, 'utf8').split('\n').filter(Boolean).map(parseReplayEvent)
  return restoreEvents(events, sceneCase.pins)
}
const IDS = ['persona', 'headers', 'skill-catalog', 'runtime-context', 'time-context'] as const
const messageOf = (event: ReplayEvent): MessagePayload => {
  assert.ok(event.data !== undefined)
  if (event.type === 'system/message') {
    assert.ok(event.data.message !== undefined)
    return event.data.message
  }
  return event.data
}
const byKind = (events: ReplayEvent[], kind: string): ReplayEvent | undefined => events.find(event => (
  ['system/message', 'user/message'].includes(event.type) && messageOf(event).source?.kind === kind
))
const mustByKind = (events: ReplayEvent[], kind: string): ReplayEvent => {
  const found = byKind(events, kind)
  assert.ok(found !== undefined)
  return found
}
const verdict = (expected: ReplayEvent[], actual: ReplayEvent[], id: string) =>
  compareReplayRequests(expected, actual).find(item => item.id === id)
const mustVerdict = (expected: ReplayEvent[], actual: ReplayEvent[], id: string) => {
  const found = verdict(expected, actual, id)
  assert.ok(found !== undefined)
  return found
}
const matchesCriterion = (event: ReplayEvent, id: string): boolean => id === 'headers' ? event.type === 'request/header'
  : event.type === (id === 'persona' ? 'system/message' : 'user/message')
    && messageOf(event).source?.kind === (id === 'persona' ? 'system-prompt' : id)
test('a later request header model change fails even when the first header matches', () => {
  const expected = fixture()
  const firstHeader = expected.find(event => event.type === 'request/header')
  assert.ok(firstHeader !== undefined)
  expected.push(structuredClone(firstHeader))
  const actual = structuredClone(expected)
  const lastHeader = actual.at(-1)
  assert.ok(lastHeader?.data?.header !== undefined)
  lastHeader.data.header.config.model = 'changed-later-model'
  assert.equal(mustVerdict(expected, actual, 'headers').ok, false)
})
for (const id of IDS) {
  test(`${id} fails if its required kind is absent on either side or both`, () => {
    const complete = fixture()
    const missing = complete.filter(event => !matchesCriterion(event, id))
    for (const [expected, actual] of [[complete, missing], [missing, complete], [missing, missing]] as const) {
      const result = verdict(expected, actual, id)
      assert.ok(result !== undefined)
      assert.equal(result.ok, false)
      assert.match(result.detail, /absent/)
    }
  })
}
test('agent-instructions 两侧都缺席 = 跳过（无项目 AGENTS.md）；单侧缺席 = 红', () => {
  const injection: ReplayEvent = { type: 'user/message', time: 1, data: { source: { kind: 'agent-instructions' },
    content: [{ type: 'text', text: 'project AGENTS.md' }] } }
  const withProject = [...fixture(), injection]
  const without = fixture()
  assert.equal(verdict(without, without, 'agent-instructions'), undefined)
  assert.equal(mustVerdict(withProject, without, 'agent-instructions').ok, false)
  assert.equal(mustVerdict(without, withProject, 'agent-instructions').ok, false)
})
test('empty logs never pass a required criterion', () => {
  const verdicts = compareReplayRequests([], []).map(({ ok }) => ok)
  assert.equal(verdicts.length, 5, '判据数 = persona + headers + 三个必需注入面；agent-instructions 可缺席')
  assert.deepEqual(verdicts, [false, false, false, false, false])
})
for (const id of ['persona', 'skill-catalog', 'runtime-context'] as const) {
  test(`${id} compares every occurrence and preserves message boundaries`, () => {
    const expected = fixture()
    const later = expected.find(event => matchesCriterion(event, id))
    assert.ok(later !== undefined)
    expected.push(structuredClone(later))
    const actual = structuredClone(expected)
    const lastActual = actual.at(-1)
    assert.ok(lastActual !== undefined)
    const part = messageOf(lastActual).content?.[0]
    assert.ok(part !== undefined && typeof part.text === 'string')
    part.text += '\nLater change.'
    assert.equal(mustVerdict(expected, actual, id).ok, false)
    actual.pop()
    assert.equal(mustVerdict(expected, actual, id).ok, false)
  })
}
test('injection attribution uses source kind rather than a reminder-looking body', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  const sc = mustByKind(actual, 'skill-catalog')
  assert.ok(sc.data?.source !== undefined)
  sc.data.source.kind = 'user'
  assert.equal(mustVerdict(expected, actual, 'skill-catalog').ok, false)
})
const ROOTS_RECORD = positionRoots({ cwd: '/Users/alice/repo/research-workspace', dshHome: '/Users/alice/repo/runtime/harness-home', repoRoot: '/Users/alice/repo', guiPort: 3105 })
const ROOTS_CI = positionRoots({ cwd: '/home/runner/work/ai_dsh_deep_research/ai_dsh_deep_research/research-workspace', dshHome: '/tmp/snapshot-home-7f3a', repoRoot: '/home/runner/work/ai_dsh_deep_research/ai_dsh_deep_research', guiPort: 41234 })
const concretize = (text: string, roots: Array<[string, string]>): string => {
  const byToken = new Map(roots.map(([source, token]) => [token, source]))
  const tokenOf = (token: string): string => {
    const val = byToken.get(token)
    assert.ok(val !== undefined)
    return val
  }
  return text.split('{{dsh-home}}').join(tokenOf('{{dsh-home}}'))
    .split('{{repo-root}}').join(tokenOf('{{repo-root}}'))
    .split('{{cwd}}').join(tokenOf('{{cwd}}'))
    .split('{{gui-port}}').join(String(byToken.get('127.0.0.1:{{gui-port}}')).replace('127.0.0.1:', ''))
}
const runtimeText = (events: ReplayEvent[]): string => {
  const part = mustByKind(events, 'runtime-context').data?.content?.[0]
  assert.ok(part?.text !== undefined)
  return part.text
}
test('workspace identity（cwd / 策略句工作区根）随 clone 位置变：两侧各自投影后相等；改句式 / 改策略模式仍红', () => {
  const expected = fixture()
  const projected = runtimeText(expected)
  assert.match(projected, /^Current working directory: "\{\{cwd\}\}"\.$/m)
  assert.match(projected, /^Current DSH file policy: workspace-write\..*session workspace: "\{\{cwd\}\}"\./m)
  assert.equal(projectText(concretize(projected, ROOTS_RECORD), ROOTS_RECORD), projected)
  assert.equal(projectText(concretize(projected, ROOTS_CI), ROOTS_CI), projected)
  const actual = structuredClone(expected)
  const rtPart = mustByKind(actual, 'runtime-context').data?.content?.[0]
  assert.ok(rtPart !== undefined)
  rtPart.text = projectText(concretize(projected, ROOTS_CI), ROOTS_CI)
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, true)
  rtPart.text = projectText(concretize(projected, ROOTS_RECORD), ROOTS_CI)
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
  rtPart.text = projected.replace(/^Current working directory: /m, 'Current working dir: ')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
  rtPart.text = projected.replace('workspace-write', 'danger-full-access')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
})
test('persona carries no boot-generated identity and is compared verbatim', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  const persona = messageOf(mustByKind(actual, 'system-prompt'))
  const personaParts = persona.content
  assert.ok(Array.isArray(personaParts) && personaParts.length >= 2, '0.3.0 system prompt 是多 section 文本块（identity 0 + persona 1 + 工具说明…）')
  const allText = personaParts.flatMap(part => part.text ?? []).join('\n')
  const personaPart = personaParts[1]
  assert.ok(personaPart?.text !== undefined)
  const original = personaPart.text
  assert.doesNotMatch(allText, /127\.0\.0\.1/, 'boot identity values moved out of persona at 0.2.1')
  assert.doesNotMatch(allText, /implementation checkout: "/, 'boot identity values moved out of persona at 0.2.1')
  personaPart.text = original.replace(/Deep Research/, 'Deep ResearcH')
  assert.equal(mustVerdict(expected, actual, 'persona').ok, false)
  personaPart.text = original + '\nhttp://127.0.0.1:3999 /tmp/dsh.checkout'
  assert.equal(mustVerdict(expected, actual, 'persona').ok, false)
})
test('boot 身份（GUI 端口 / harness checkout / profile 安装根）异机异端口：各自投影后相等；改前缀 / 删行仍红', () => {
  const expected = fixture()
  const projected = runtimeText(expected)
  assert.match(projected, /^Current DeepSeek Harness Web GUI URL: "http:\/\/127\.0\.0\.1:\{\{gui-port\}\}"\.$/m)
  assert.match(projected, /^Current DeepSeek Harness implementation checkout: "\{\{repo-root\}\}\/vendor\/dsh\/"\.$/m)
  const ciText = concretize(projected, ROOTS_CI)
  assert.ok(ciText.includes('/tmp/snapshot-home-7f3a/profiles/deep-research/node_modules/dsh-deep-research-pack/'))
  assert.ok(ciText.includes('127.0.0.1:41234'))
  const actual = structuredClone(expected)
  const rtPart = mustByKind(actual, 'runtime-context').data?.content?.[0]
  assert.ok(rtPart !== undefined)
  rtPart.text = projectText(ciText, ROOTS_CI)
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, true)
  rtPart.text = projected.replace(/^Current working directory: /m, 'Current working dir: ')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
  rtPart.text = projected.replace(/^Current working directory: ".+"\.\n/m, '')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
})
for (const id of IDS) {
  test(`${id} refuses identical malformed required payloads`, () => {
    const events = fixture()
    const event = events.find(item => matchesCriterion(item, id))
    assert.ok(event !== undefined)
    if (id === 'headers') {
      assert.ok(event.data?.header !== undefined)
      delete event.data.header.tools
    } else messageOf(event).content = []
    assert.equal(mustVerdict(events, structuredClone(events), id).ok, false)
  })
}
for (const field of ['provider', 'tools', 'tool-order', 'schema', 'header-count'] as const) {
  test(`headers retain ${field} changes in later entries`, () => {
    const expected = fixture()
    const firstHeader = expected.find(event => event.type === 'request/header')
    assert.ok(firstHeader !== undefined)
    expected.push(structuredClone(firstHeader))
    const actual = structuredClone(expected)
    const lastActual = actual.at(-1)
    assert.ok(lastActual?.data?.header !== undefined)
    const header = lastActual.data.header
    if (field === 'provider') header.config.provider = 'other-provider'
    if (field === 'tools') {
      assert.ok(Array.isArray(header.tools))
      header.tools.pop()
    }
    if (field === 'tool-order') {
      assert.ok(Array.isArray(header.tools))
      header.tools.reverse()
    }
    if (field === 'schema') {
      assert.ok(Array.isArray(header.tools) && header.tools[0] !== undefined && typeof header.tools[0].description === 'string')
      header.tools[0].description += ' Changed schema guidance.'
    }
    if (field === 'header-count') actual.pop()
    assert.equal(mustVerdict(expected, actual, 'headers').ok, false)
  })
}
test('header schema keeps arbitrary SHA and loopback URL text unchanged', () => {
  const expected = fixture()
  const expHeader = expected.find(event => event.type === 'request/header')
  assert.ok(
    expHeader?.data?.header !== undefined
    && Array.isArray(expHeader.data.header.tools)
    && expHeader.data.header.tools[0] !== undefined,
  )
  const schema = expHeader.data.header.tools[0]
  assert.ok(typeof schema.description === 'string')
  schema.description += `\nManual revision ${'a'.repeat(40)} at http://127.0.0.1:8000/manual`
  const actual = structuredClone(expected)
  const actHeader = actual.find(event => event.type === 'request/header')
  assert.ok(
    actHeader?.data?.header !== undefined
    && Array.isArray(actHeader.data.header.tools)
    && actHeader.data.header.tools[0] !== undefined,
  )
  const changedSchema = actHeader.data.header.tools[0]
  assert.ok(typeof changedSchema.description === 'string')
  changedSchema.description = changedSchema.description.replace('a'.repeat(40), 'b'.repeat(40))
  assert.equal(mustVerdict(expected, actual, 'headers').ok, false)
  changedSchema.description = schema.description.replace(':8000/manual', ':8001/manual')
  assert.equal(mustVerdict(expected, actual, 'headers').ok, false)
})
test('object key order and session tuning do not change header assembly', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  const actHeader = actual.find(event => event.type === 'request/header')
  assert.ok(actHeader?.data?.header !== undefined)
  const header = actHeader.data.header
  assert.ok(Array.isArray(header.tools))
  header.config.maxTokens = 100
  header.config.reasoningEffort = 'off'
  header.adapterDefaults = { ignoredSessionSetting: true }
  header.tools = header.tools.map((tool: ToolSchemaItem) => Object.fromEntries(Object.entries(tool).reverse()))
  assert.equal(mustVerdict(expected, actual, 'headers').ok, true)
})
test('source identities, digests, event times and session cwd do not replace model-visible bodies', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  for (const event of actual) {
    event.time = 999999999
    event.id = 'new-event-id'
    if (event.type === 'session') event.cwd = '/tmp/new-cwd'
    if (['system/message', 'user/message'].includes(event.type)) messageOf(event).id = 'new-message-id'
  }
  const agent = byKind(actual, 'agent-instructions')
  if (agent !== undefined) {
    assert.ok(agent.data?.source?.changes?.[0] !== undefined)
    agent.data.source.changes[0].digest = 'f'.repeat(40)
  }
  const rtActual = mustByKind(actual, 'runtime-context')
  assert.ok(rtActual.data?.source?.sections?.[0] !== undefined)
  rtActual.data.source.sections[0].text = 'source bookkeeping changed'
  const timeContext = (step: number, stamp: string): ReplayEvent => ({ type: 'user/message', time: 1, data: { source: { kind: 'time-context' },
    content: [{ type: 'text', text: `<system-reminder>\nTime sampled while preparing turn 1, step ${step}: ${stamp}\nBrowser time zone for this request: unavailable. Ask the user to clarify otherwise-unqualified dates and times.\nElapsed since the preceding model-visible message: 1s.\n</system-reminder>` }] } })
  expected.push(timeContext(1, '2026-10-28T00:00:00+08:00'))
  actual.push(timeContext(1, '2030-01-01T00:00:00+08:00'))
  assert.ok(compareReplayRequests(expected, actual).every(({ ok }) => ok))
})
for (const id of ['persona', 'skill-catalog', 'runtime-context'] as const) {
  test(`${id} retains arbitrary SHA, URL, path and date differences in real text`, () => {
    const expected = fixture()
    const event = expected.find(item => matchesCriterion(item, id))
    assert.ok(event !== undefined)
    const expPart = messageOf(event).content?.[0]
    assert.ok(expPart?.text !== undefined)
    const original = expPart.text
    for (const [want, got] of [
      ['a'.repeat(40), 'b'.repeat(40)],
      ['http://127.0.0.1:8000/manual', 'http://127.0.0.1:8001/manual'],
      ['/tmp/evidence/source.md', '/tmp/evidence/other.md'],
      ['2026-10-01', '2026-10-02'],
    ] as const) {
      expPart.text = `${original}\nReference: ${want}`
      const actual = structuredClone(expected)
      const actEvent = actual.find(item => matchesCriterion(item, id))
      assert.ok(actEvent !== undefined)
      const actPart = messageOf(actEvent).content?.[0]
      assert.ok(actPart !== undefined)
      actPart.text = `${original}\nReference: ${got}`
      assert.equal(mustVerdict(expected, actual, id).ok, false, want)
    }
  })
}
test('runtime tool inventory and approval truth are compared even when workspace identity varies', () => {
  const expected = fixture()
  const context = mustByKind(expected, 'runtime-context').data
  assert.ok(context?.content?.[0]?.text !== undefined)
  context.content[0].text += '\n\nAvailable tools: read, write, edit.'
  const actual = structuredClone(expected)
  const content = mustByKind(actual, 'runtime-context').data?.content?.[0]
  assert.ok(content?.text !== undefined)
  content.text = content.text.replace('read, write, edit', 'read')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
  content.text = context.content[0].text.replace(
    'Approval prompts are enabled in this session',
    'Approval prompts are disabled in this session',
  )
  assert.notEqual(content.text, context.content[0].text, 'fixture runtime-context must contain approval prompt line')
  assert.equal(mustVerdict(expected, actual, 'runtime-context').ok, false)
})
test('non-text content blocks are compared rather than discarded', () => {
  const expected = fixture()
  const scExp = mustByKind(expected, 'skill-catalog')
  assert.ok(scExp.data?.content !== undefined)
  scExp.data.content.push({ type: 'image', url: 'image-a' })
  const actual = structuredClone(expected)
  const lastContent = mustByKind(actual, 'skill-catalog').data?.content?.at(-1)
  assert.ok(lastContent !== undefined)
  lastContent.url = 'image-b'
  assert.equal(mustVerdict(expected, actual, 'skill-catalog').ok, false)
})
test('an injection kind absent from the reviewed baseline is surfaced rather than silently ignored', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  actual.push({ type: 'user/message', time: 1,
    data: { source: { kind: 'project-context' }, content: [{ type: 'text', text: 'new model-visible injection' }] } })
  assert.deepEqual(unexpectedInjectionKinds(expected, actual), ['project-context'])
  assert.deepEqual(unexpectedInjectionKinds(expected, structuredClone(expected)), [])
  const promptOnly = actual.filter(event => !['system/message', 'user/message'].includes(event.type)
    || messageOf(event).source?.kind !== 'project-context')
  assert.deepEqual(unexpectedInjectionKinds(expected, promptOnly), [])
})
test('a new system/message injection kind is surfaced too, not only user/message', () => {
  const expected = fixture()
  const actual = structuredClone(expected)
  actual.push({ type: 'system/message', time: 1,
    data: { message: { source: { kind: 'tool-policy' }, content: [{ type: 'text', text: 'new system injection' }] } } })
  assert.deepEqual(unexpectedInjectionKinds(expected, actual), ['tool-policy'])
  assert.deepEqual(unjudgedInjectionKinds(actual), ['tool-policy'])
})
test('every recorded role injects only kinds the compared judges cover（BUG-018）', () => {
  for (const role of roles) {
    const expected = fixture(role)
    assert.deepEqual(unjudgedInjectionKinds(expected), [], role)
    const smuggled = structuredClone(expected)
    smuggled.push({ type: 'system/message', time: 1,
      data: { message: { source: { kind: 'unregistered-kind' }, content: [{ type: 'text', text: 'x' }] } } })
    assert.deepEqual(unjudgedInjectionKinds(smuggled), ['unregistered-kind'], role)
  }
})
test('recorded roles each expose the required passing criteria', () => {
  for (const role of roles) {
    const events = fixture(role)
    const before = JSON.stringify(events)
    const results = compareReplayRequests(events, structuredClone(events))
    const expectedIds = (['persona', 'headers', 'agent-instructions', 'skill-catalog', 'runtime-context', 'time-context'] as const)
      .filter(id => id !== 'agent-instructions' || byKind(events, 'agent-instructions') !== undefined)
    assert.deepEqual(results.map(({ id }) => id), expectedIds, role)
    assert.ok(results.every(({ ok, detail }) => ok && typeof detail === 'string'), role)
    assert.equal(JSON.stringify(events), before, 'comparison must not mutate input')
  }
})
for (const [id, kind] of [['persona', 'system-prompt'], ['skill-catalog', 'skill-catalog'], ['runtime-context', 'runtime-context']] as const) {
  test(`${id} catches a changed injected body without consulting unchanged source metadata`, () => {
    const expected = fixture()
    const actual = structuredClone(expected)
    const actKind = mustByKind(actual, kind)
    const actPart = messageOf(actKind).content?.[0]
    assert.ok(actPart?.text !== undefined)
    actPart.text += '\nChanged model-visible text.'
    const results = compareReplayRequests(expected, actual)
    assert.equal(results.find(item => item.id === id)?.ok, false)
    assert.ok(results.filter(item => item.id !== id).every(item => item.ok))
  })
}
// ── BUG-030 正修：回合落定判据只认 assistant 文本 + turn/end 显式态 ──────────────────────
// 负例留证 2026-10-13：BUG-018——删除一个 JUDGED_KINDS 或注入未声明种类 → unjudgedInjectionKinds 红。
// 负例留证 2026-10-18：BUG-030——把 sentinelInAssistantText 退回全文 includes → prompt 回显例红。
const line = (event: Record<string, unknown>) => JSON.stringify(event)
test('回合落定：哨兵只出现在 prompt 回显（user/message、agent/inbox/spliced）→ 不算落定（BUG-030）', () => {
  const log = [
    line({ type: 'agent/inbox/spliced', data: { text: '…以「探针完成」收尾。' } }),
    line({ type: 'user/message', data: { message: { content: [{ type: 'text', text: '…以「探针完成」收尾。' }] } } }),
    line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '我在查资料。' }] } } }),
    line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }),
  ].join('\n')
  assert.equal(sentinelInAssistantText(log, '探针完成'), false, 'prompt 回显不得当收尾')
})
test('回合落定：哨兵出现在 assistant 文本里 → 落定', () => {
  const log = [
    line({ type: 'user/message', data: { message: { content: [{ type: 'text', text: '以「探针完成」收尾' }] } } }),
    line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成，搜了 X、抓了 Y' }] } } }),
  ].join('\n')
  assert.equal(sentinelInAssistantText(log, '探针完成'), true)
})
test('回合结束显式态：turn/end 缺席或非 completed → 未结束（fail-loud 不静默放行）', () => {
  const assistant = line({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成' }] } } })
  assert.equal(turnCompleted([assistant].join('\n')), false, '缺 turn/end 即未结束')
  assert.equal(turnCompleted([assistant, line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'error' } } })].join('\n')), false, '非 completed 不算结束')
  assert.equal(turnCompleted([assistant, line({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })].join('\n')), true)
})
test('time-context 只比结构：墙钟/时长不同不红，步序不同红', () => {
  const mk = (step: number, stamp: string): ReplayEvent => ({ type: 'user/message', time: 1, data: { source: { kind: 'time-context' },
    content: [{ type: 'text', text: `<system-reminder>\nTime sampled while preparing turn 2, step ${step}: ${stamp}\nBrowser time zone for this request: unavailable. Ask the user to clarify otherwise-unqualified dates and times.\nElapsed since the preceding step context: 2m 1s.\n</system-reminder>` }] } })
  const base = fixture()
  const expected = [...base, mk(1, '2026-10-28T00:00:00+08:00')]
  const sameClockDiff = [...base, mk(1, '2031-05-05T11:11:11+08:00')]
  const sameStructure = [...base, mk(1, '2031-05-05T11:11:11+08:00')]
  assert.ok(compareReplayRequests(expected, sameStructure).every(({ ok }) => ok))
  const diffStep = [...base, mk(2, '2026-10-28T00:00:00+08:00')]
  assert.ok(compareReplayRequests(expected, sameClockDiff).every(({ ok }) => ok), '墙钟差异不参与比较')
  const found = compareReplayRequests(expected, diffStep).find(({ id }) => id === 'time-context')
  assert.ok(found !== undefined)
  assert.equal(found.ok, false, '注入步序变化必须红')
})
// 负例留证 2026-11-12：BUG-091 / BUG-106——历史 completed + 哨兵不得为后续 open/failed 回合作证。
test('BUG-091 / BUG-106 当前回合：历史 completed/哨兵不夺权，末回合 completed 才放行', () => {
  const ln = (obj: Record<string, unknown>) => JSON.stringify(obj)
  const done = [
    ln({ type: 'turn/start', data: { turn: 1 } }),
    ln({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探针完成' }] } } }),
    ln({ type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }),
  ]
  const open = [...done, ln({ type: 'turn/start', data: { turn: 2 } }), ln({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '仍在工作' }] } } })]
  const failed = [...open, ln({ type: 'turn/end', data: { turn: 2, reason: { kind: 'failed' } } })]
  assert.equal(turnCompleted(done.join('\n')), true)
  assert.equal(turnCompleted(open.join('\n')), false)
  assert.equal(turnCompleted(failed.join('\n')), false)
  assert.equal(sentinelInAssistantText(done.join('\n'), '探针完成'), true)
  assert.equal(sentinelInAssistantText(open.join('\n'), '探针完成'), false)
  assert.equal(sentinelInAssistantText(failed.join('\n'), '探针完成'), false)
})
test('runtime-context：profile 安装根随 DSH_HOME 归一；包内路径后缀仍逐字比较', () => {
  const msg = (text: string): ReplayEvent => ({
    type: 'user/message',
    data: {
      source: { kind: 'runtime-context' },
      content: [{ type: 'text', text }],
    },
  })
  const devHome = positionRoots({ dshHome: '/Users/me/runtime/harness-home' })
  const ciHome = positionRoots({ dshHome: '/home/ci/ci-home' })
  const a = msg(projectText('... /Users/me/runtime/harness-home/profiles/deep-research/node_modules/dsh-deep-research-pack/content/manual.md ...', devHome))
  const b = msg(projectText('... /home/ci/ci-home/profiles/deep-research/node_modules/dsh-deep-research-pack/content/manual.md ...', ciHome))
  const c = msg(projectText('... /home/ci/ci-home/profiles/deep-research/node_modules/dsh-deep-research-pack/content/other.md ...', ciHome))
  const a0 = a.data?.content?.[0]
  assert.ok(a0?.text !== undefined && a0.text.includes('{{dsh-home}}/profiles/deep-research/node_modules/dsh-deep-research-pack/content/manual.md'))
  assert.equal(mustVerdict([a], [b], 'runtime-context').ok, true)
  assert.equal(mustVerdict([a], [c], 'runtime-context').ok, false)
})
// 负例留证 2026-11-14：BUG-027——C0b 就绪谓词曾内联在慢壳；抽纯函数后 0/部分/全挂三态可直测。
test('捕获就绪：0 期望 / 部分 / 全挂 三态（BUG-027）', () => {
  assert.equal(captureReadyOf([], []), true)
  assert.equal(captureReadyOf(['a', 'b'], []), false)
  assert.equal(captureReadyOf(['a', 'b'], ['a']), false)
  assert.equal(captureReadyOf(['a', 'b'], ['b', 'a', 'c']), true)
  assert.equal(captureReadyOf(['a'], ['a']), true)
})
// 负例留证 2026-11-30：回放「脚本位全消费」判据（DSH `assertConsumed` 的本仓等价物）。
test('回放结算计数：录制多少次模型结算，回放就必须消费多少次（assertConsumed 等价物）', () => {
  const settle = (text: string) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const attempt = { type: 'assistant/attempt', data: { turn: 1, step: 1, stream: [] } }
  const three = [settle('a'), attempt, settle('b'), settle('c')]
  assert.equal(compareReplaySettlements(three, [...three]).ok, true)
  const dropped = compareReplaySettlements(three, [settle('a'), settle('b'), settle('c')])
  assert.equal(dropped.ok, false, 'live 少一次结算必须红')
  assert.equal(dropped.expected, 4)
  assert.equal(dropped.actual, 3)
  assert.match(dropped.detail, /4/, '红详情必须点名期望数')
  assert.match(dropped.detail, /3/, '红详情必须点名实际数')
  assert.equal(compareReplaySettlements([settle('a')], [settle('a'), settle('b')]).ok, false, 'live 多一次结算必须红')
  assert.equal(compareReplaySettlements([], []).ok, true)
})
// 反证留证 2026-11-30（首次落地实跑）：对 scout 真实 fixture 剔掉一个 tool/call → 红并点名「期望 tool/call web_fetch …」；
const spineList = (events: ReplayEvent[]): string[] => {
  const raw: ReadonlyArray<unknown> = loopSpine(events)
  return raw.map((item) => {
    if (typeof item !== 'string') assert.fail(`expected string spine entry, got ${typeof item}`)
    return item
  })
}
test('loopSpine：类型序 + tool/call name+callId + turn/end reason；掉事件 / 换 reason / 换 callId 红；patch 静音类不咬', () => {
  const expected = fixture('scout')
  const spineOf = spineList(expected)
  assert.ok(spineOf.some(s => s.startsWith('tool/call web_fetch ')), 'scout 录制含 web_fetch 调用')
  assert.ok(!spineOf.some(s => s.startsWith('session/title') || s.startsWith('session-log-deepseek')), '静音类不在脊柱里')
  assert.equal(compareLoopSpine(expected, structuredClone(expected)).ok, true)
  const live = structuredClone(expected).filter((e: ReplayEvent, i: number) => !(e.type === 'session/title' && i > 10) && e.type !== 'session/title-llm-request')
  assert.equal(compareLoopSpine(expected, live).ok, true)
  const dropped = structuredClone(expected).filter((e: ReplayEvent) => !(e.type === 'tool/call' && e.data?.name === 'web_fetch'))
  const v = compareLoopSpine(expected, dropped)
  assert.equal(v.ok, false)
  assert.match(v.detail, /期望 "tool\/call web_fetch /)
  const reId = structuredClone(expected)
  const firstToolCall = reId.find((e: ReplayEvent) => e.type === 'tool/call')
  assert.ok(firstToolCall?.data !== undefined)
  firstToolCall.data.callId = 'call_XX_other'
  assert.equal(compareLoopSpine(expected, reId).ok, false)
  const aborted = structuredClone(expected)
  const firstTurnEnd = aborted.find((e: ReplayEvent) => e.type === 'turn/end')
  assert.ok(firstTurnEnd?.data?.reason !== undefined)
  firstTurnEnd.data.reason.kind = 'aborted'
  assert.equal(compareLoopSpine(expected, aborted).ok, false)
  const injected = [...structuredClone(expected), { type: 'user/message', data: { source: { kind: 'runtime-context' }, content: [] } }]
  assert.equal(compareLoopSpine(expected, injected).ok, false)
  for (const role of roles) {
    const spine = spineList(fixture(role))
    assert.ok(spine.length > 0 && spine.at(-1) === 'turn/end completed', `${role}: 脊柱以 turn/end completed 收尾`)
  }
})
