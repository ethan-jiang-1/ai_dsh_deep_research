// replay-scene 回归 — 场景声明消费判据（roster / 来源形状 / 路径越界 fail-loud）+
// 场景集发现（discoverReplayFaces：硬编码 research-face 的参数化替代）。
// 发现反证（红先行实录，2026-10-21 卫生轮 维度6 件⑦）：discoverReplayFaces 未实现时
// 本节 import 即红；还原后绿。背景：snapshot-replay.entry 硬钉 research-face——往
// snapshots/replay/ 放新场景全仓不可见（snapshots/README 已登记的已知限制，本函数 = 修复）。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, researchRoles } from '../../../checks/lib/shared/roles.ts'
import { loadReplayScene, discoverReplayFaces } from '../../../checks/lib/harness/replay-scene.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ROLES = presetRoles(ROOT)
const JUDGES = ['persona', 'headers', 'agent-instructions', 'skill-catalog', 'runtime-context']
const SOURCE = { codeAnchor: 'unknown-historical', vendor: 'unknown-historical', recordedAt: 'unknown-historical', recording: 'live' }

interface ReplayManifestCase {
  id: string
  preset?: string
  fixture?: string
  renderExpected?: string
  source?: Record<string, string>
  judges?: string[]
  pins?: Record<string, unknown> | unknown[]
  workspaceFinal?: boolean
}

interface ReplayManifest {
  version: number
  scenario?: string
  profile?: string
  workspace?: string
  sessionFormat: number | string
  mcp?: unknown
  roleFace?: unknown
  cases: ReplayManifestCase[]
}

interface LoadedReplayCase {
  id: string
  preset: string
  fixture: string
  renderExpected: string | null
  pins: { system: string[] | null; tools: Record<string, Array<Record<string, unknown>>> } | null
  judges: string[]
  source: Record<string, string>
  workspaceFinal: { expectedDir: string; seedDir: string | null } | null
}

interface LoadedReplayScene {
  scenario: string
  profile: string
  workspace: string
  sessionFormat: number
  mcp: boolean
  roles: string[]
  cases: LoadedReplayCase[]
}

const loadScene = (sceneDir: string, roles: unknown, opts?: { only?: string }): LoadedReplayScene =>
  loadReplayScene(sceneDir, roles, opts)

function scene() {
  const tempRoot = realpathSync(tmpdir())
  const dir = realpathSync(mkdtempSync(join(tempRoot, 'replay-scene-test-')))
  onTestFinished(() => {
    const target = resolve(dir)
    assert.ok(isAbsolute(target) && dirname(target) === tempRoot && target.startsWith(join(tempRoot, 'replay-scene-test-')))
    assert.equal(realpathSync(target), target)
    rmSync(target, { recursive: true, force: true })
  })
  const manifest: ReplayManifest = {
    version: 1, scenario: 'research-face', profile: 'research', workspace: 'research-workspace', sessionFormat: 4,
    cases: ROLES.map(id => ({
      id, preset: id, fixture: id === 'lead' ? 'session.v4.jsonl' : `${id}/session.v4.jsonl`,
      ...(id === 'lead' ? { renderExpected: 'ui.expected.md' } : {}), source: { ...SOURCE },
    })),
  }
  for (const item of manifest.cases) {
    assert.ok(item.fixture !== undefined)
    mkdirSync(dirname(join(dir, item.fixture)), { recursive: true })
    writeFileSync(join(dir, item.fixture), '{}\n')
  }
  writeFileSync(join(dir, 'ui.expected.md'), 'expected render\n')
  const save = () =>{  writeFileSync(join(dir, 'snapshot.json'), JSON.stringify(manifest)) }
  save()
  return { dir, manifest, save }
}

test('loads the complete role scene as absolute files with all required judges', () => {
  const { dir, manifest } = scene()
  const loaded = loadScene(dir, ROLES)
  assert.equal(loaded.scenario, 'research-face')
  assert.equal(loaded.profile, 'research')
  assert.equal(loaded.workspace, 'research-workspace')
  assert.equal(loaded.sessionFormat, 4)
  assert.deepEqual(loaded.cases.map(c => c.id), ROLES)
  for (const c of loaded.cases) {
    const original = manifest.cases.find(item => item.id === c.id)
    assert.ok(original !== undefined && original.fixture !== undefined)
    assert.equal(c.preset, c.id)
    assert.equal(c.fixture, join(dir, original.fixture))
    assert.ok(isAbsolute(c.fixture))
    assert.equal(c.renderExpected, c.id === 'lead' ? join(dir, 'ui.expected.md') : null)
    assert.deepEqual(c.judges, JUDGES)
    assert.deepEqual(c.source, SOURCE)
  }
})

test('mcp 声明：false 透传；非 bool fail（MCP_PLAYWRIGHT=0 形态的场景自描述）', () => {
  const { dir, manifest, save } = scene()
  manifest.mcp = false
  save()
  assert.equal(loadScene(dir, ROLES).mcp, false)
  manifest.mcp = 'false'
  save()
  assert.throws(() => loadScene(dir, ROLES), /mcp/i)
})

test('research-face 显式 roleFace 覆盖研究四角色 + 方法编辑', () => {
  const all = presetRoles(ROOT)
  const research = researchRoles(ROOT)
  assert.ok(all.includes('method-editor'))
  assert.ok(research.length > 0 && !research.includes('method-editor'))
  const loaded = loadScene(join(ROOT, 'snapshots', 'replay', 'research-face'), all)
  assert.deepEqual(loaded.roles.slice().sort(), all.slice().sort())
  assert.deepEqual(loaded.cases.map(c => c.id).sort(), all.slice().sort())
  assert.ok(loaded.roles.includes('method-editor'), '方法编辑必须进显式 roleFace')
})

test('roleFace：显式子集合法；空/重复/非子集 fail', () => {
  const { dir, manifest, save } = scene()
  manifest.roleFace = ['lead', 'method-editor']
  manifest.cases = manifest.cases.filter(c => ['lead', 'method-editor'].includes(c.id))
  save()
  const loaded = loadScene(dir, ROLES)
  assert.deepEqual(loaded.roles, ['lead', 'method-editor'])
  for (const bad of [[], ['lead', 'lead'], ['foreign']]) {
    manifest.roleFace = bad
    save()
    assert.throws(() => loadScene(dir, ROLES), /roleFace|roles|roster/i)
  }
})

test('validates the whole role roster before ONLY selects one case', () => {
  const { dir, manifest, save } = scene()
  assert.deepEqual(loadScene(dir, ROLES, { only: 'lead' }).cases.map(c => c.id), ['lead'])
  for (const only of ['typo', '']) assert.throws(() => loadScene(dir, ROLES, { only }), /only/i)
  for (const roles of [[], [ROLES[0], ROLES[0]], ['foreign'], null]) {
    assert.throws(() => loadScene(dir, roles), /roles|roster|roleFace/i)
  }
  const original = structuredClone(manifest.cases)
  const firstOriginal = original[0]
  assert.ok(firstOriginal !== undefined)
  for (const cases of [[], original.slice(1), [...original, firstOriginal], [...original, { ...firstOriginal, id: 'extra' }]]) {
    manifest.cases = cases
    save()
    assert.throws(() => loadScene(dir, ROLES, { only: 'lead' }), /cases|role|duplicate/i)
  }
  manifest.cases = original
  const firstCase = manifest.cases[0]
  assert.ok(firstCase !== undefined)
  const otherRole = ROLES.find(r => r !== firstCase.id)
  assert.ok(otherRole !== undefined)
  firstCase.preset = otherRole
  save()
  assert.throws(() => loadScene(dir, ROLES), /preset/i)
})

test('rejects unsupported schema, missing identity and incomplete judge coverage', () => {
  const { dir, manifest, save } = scene()
  const original = structuredClone(manifest)
  const mutations: Array<(m: ReplayManifest) => void> = [
    (m) => { m.version = 2 },
    (m) => { m.sessionFormat = 3 },
    (m) => { m.sessionFormat = '4' },
    (m) => { delete m.scenario },
    (m) => { m.profile = '' },
    (m) => { delete m.workspace },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); delete c0.fixture },
    (m) => { const lead = m.cases.find(item => item.id === 'lead'); assert.ok(lead !== undefined); delete lead.renderExpected },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); delete c0.source },
    (m) => { const c0 = m.cases[0]; assert.ok(c0?.source !== undefined); delete c0.source.recordedAt },
    (m) => { const c0 = m.cases[0]; assert.ok(c0?.source !== undefined); c0.source.vendor = '' },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.judges = JUDGES.slice(0, -1) },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.judges = [...JUDGES, 'persona'] },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.judges = [...JUDGES.slice(0, -1), 'unregistered'] },
  ]
  for (const mutate of mutations) {
    Object.assign(manifest, structuredClone(original))
    mutate(manifest)
    save()
    assert.throws(() => loadScene(dir, ROLES), /version|sessionFormat|scenario|profile|workspace|fixture|renderExpected|source|judges/i)
  }
  Object.assign(manifest, structuredClone(original))
  const mCase0 = manifest.cases[0]
  assert.ok(mCase0 !== undefined)
  mCase0.judges = [...JUDGES].reverse()
  mCase0.source = { codeAnchor: 'a'.repeat(40), vendor: 'b'.repeat(40), recordedAt: '2026-10-05T01:02:03Z', recording: 'live' }
  save()
  const c = loadScene(dir, ROLES).cases[0]
  assert.ok(c !== undefined)
  assert.deepEqual(c.judges, JUDGES)
  assert.deepEqual(c.source, mCase0.source)
})

test('rejects absolute, escaping, missing and non-file fixture or render paths even with ONLY', () => {
  const { dir, manifest, save } = scene()
  const original = structuredClone(manifest.cases)
  mkdirSync(join(dir, 'directory'))
  for (const field of ['fixture', 'renderExpected'] as const) {
    for (const path of [join(dir, 'ui.expected.md'), '../ui.expected.md', 'nested/../../ui.expected.md', 'missing', 'directory', 'C:\\outside\\fixture', '..\\outside']) {
      manifest.cases = structuredClone(original)
      const nonLead = manifest.cases.find(item => item.id !== 'lead')
      assert.ok(nonLead !== undefined)
      nonLead[field] = path
      save()
      assert.throws(() => loadScene(dir, ROLES, { only: 'lead' }), /fixture|renderExpected|path|file/i)
    }
  }
})

test('rejects symlink files, symlink parent directories and a symlink manifest', () => {
  const { dir, manifest, save } = scene()
  const original = structuredClone(manifest.cases)
  symlinkSync(join(dir, 'ui.expected.md'), join(dir, 'linked-file'))
  symlinkSync(join(dir, 'scout'), join(dir, 'linked-dir'))
  for (const field of ['fixture', 'renderExpected'] as const) {
    for (const path of ['linked-file', 'linked-dir/session.v4.jsonl']) {
      manifest.cases = structuredClone(original)
      const case0 = manifest.cases[0]
      assert.ok(case0 !== undefined)
      case0[field] = path
      save()
      assert.throws(() => loadScene(dir, ROLES), /symlink/i)
    }
  }
  manifest.cases = original
  save()
  writeFileSync(join(dir, 'manifest-copy.json'), JSON.stringify(manifest))
  const target = resolve(dir, 'snapshot.json')
  assert.equal(dirname(target), dir)
  rmSync(target)
  symlinkSync(join(dir, 'manifest-copy.json'), target)
  assert.throws(() => loadScene(dir, ROLES), /symlink/i)
})

// case.pins（请求面 pin 侧车，形态 = shared/replay-pins）：声明是"有这个面"的唯一入口，故
// 声明本身的形状与落点必须先在加载期红——否则侧车缺失/越界会退化成回放期的比对异常，
// 或者更糟：声明在、文件在、内容却是上一代（由 replay-pins.spec 的同代用例接住）。
test('case.pins：声明的侧车必须是场景内普通文件；形状/键/越界/尾换行 fail-loud', () => {
  const { dir, manifest, save } = scene()
  const original = structuredClone(manifest.cases)
  writeFileSync(join(dir, 'tool-schemas.expected.json'), `${JSON.stringify({ initial: [{ name: 'read' }] }, null, 2)}\n`)
  writeFileSync(join(dir, 'system-prompt.expected.txt'), 'persona line\n')
  writeFileSync(join(dir, 'empty-tools.json'), '[]\n')
  writeFileSync(join(dir, 'empty-catalog.json'), '{"initial": []}\n')
  writeFileSync(join(dir, 'no-eol.md'), 'persona without newline')
  symlinkSync(join(dir, 'system-prompt.expected.txt'), join(dir, 'linked-pin.md'))

  manifest.cases = structuredClone(original)
  const firstCase = manifest.cases[0]
  assert.ok(firstCase !== undefined)
  firstCase.pins = { system: 'system-prompt.expected.txt', tools: 'tool-schemas.expected.json' }
  save()
  assert.deepEqual(loadScene(dir, ROLES).cases[0]?.pins, { system: ['persona line'], tools: { initial: [{ name: 'read' }] } })

  const mutations: Array<(m: ReplayManifest) => void> = [
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = [] },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = {} },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { persona: 'system-prompt.expected.txt' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: '' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: join(dir, 'system-prompt.expected.txt') } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: '../outside.md' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: 'missing.md' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { tools: 'empty-tools.json' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { tools: 'empty-catalog.json' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: 'no-eol.md' } },
    (m) => { const c0 = m.cases[0]; assert.ok(c0 !== undefined); c0.pins = { system: 'linked-pin.md' } },
  ]
  for (const mutate of mutations) {
    manifest.cases = structuredClone(original)
    mutate(manifest)
    save()
    assert.throws(() => loadScene(dir, ROLES), /pins|path|exist|symlink|newline|nonempty|name/i)
  }
})

test('limits workspace to a repository relative directory', () => {
  const { dir, manifest, save } = scene()
  for (const workspace of [ROOT, '../outside', 'nested/../../outside', '.', 'C:\\outside', '..\\outside', 'checks/lib/shared/roles.ts', 'missing-workspace']) {
    manifest.workspace = workspace
    save()
    assert.throws(() => loadScene(dir, ROLES), /workspace/i)
  }
})

test('rejects reusing another role fixture and reports unreadable manifests with scene identity', () => {
  const { dir, manifest, save } = scene()
  const c0 = manifest.cases[0]
  const c1 = manifest.cases[1]
  assert.ok(c0 !== undefined && c1 !== undefined && c0.fixture !== undefined)
  c1.fixture = c0.fixture
  save()
  assert.throws(() => loadScene(dir, ROLES), /duplicate.*fixture/i)
  for (const content of ['{', 'null', '[]']) {
    writeFileSync(join(dir, 'snapshot.json'), content)
    assert.throws(() => loadScene(dir, ROLES), (error) => {
      assert.ok(error instanceof Error)
      assert.ok(error.message.includes(dir))
      assert.match(error.message, /snapshot\.json|manifest/i)
      return true
    })
  }
})

test('accepts paths containing spaces and optional non-lead render files', () => {
  const { dir, manifest, save } = scene()
  mkdirSync(join(dir, 'with spaces'))
  writeFileSync(join(dir, 'with spaces', 'record.jsonl'), '{}\n')
  const c = manifest.cases.find(item => item.id !== 'lead')
  assert.ok(c !== undefined)
  c.fixture = 'with spaces/record.jsonl'
  c.renderExpected = 'ui.expected.md'
  save()
  const loaded = loadScene(dir, ROLES, { only: c.id }).cases[0]
  assert.ok(loaded !== undefined)
  assert.equal(loaded.fixture, join(dir, 'with spaces', 'record.jsonl'))
  assert.equal(loaded.renderExpected, join(dir, 'ui.expected.md'))
})

test('provenance must be a checkable anchor or the honest unknown marker, never junk', () => {
  const { dir, manifest, save } = scene()
  const original = structuredClone(manifest)
  const junk: Array<[string, string]> = [
    ['codeAnchor', 'some-commit'], ['codeAnchor', 'A'.repeat(40)], ['codeAnchor', 'abc'],
    ['vendor', 'latest'], ['vendor', '639ed015'],
    ['recordedAt', 'yesterday'], ['recordedAt', '2026-13-45'],
    ['recording', ''],
  ]
  for (const [field, value] of junk) {
    Object.assign(manifest, structuredClone(original))
    const c0 = manifest.cases[0]
    assert.ok(c0?.source !== undefined)
    c0.source[field] = value
    save()
    assert.throws(() => loadScene(dir, ROLES), /source\.|hex|timestamp/i, `${field}=${value}`)
  }
  // 合法两形态：真实锚 + 如实标记的历史缺失。
  Object.assign(manifest, structuredClone(original))
  const c0 = manifest.cases[0]
  const c1 = manifest.cases[1]
  assert.ok(c0 !== undefined && c1 !== undefined)
  c0.source = { codeAnchor: 'a'.repeat(40), vendor: 'b'.repeat(40), recordedAt: '2026-10-09T10:22:29.125Z', recording: 'live' }
  c1.source = { ...SOURCE }
  save()
  assert.equal(loadScene(dir, ROLES).cases.length, ROLES.length)
})

// ── 场景集发现（discoverReplayFaces）——snapshots/replay/*/snapshot.json 全集发现 ──

test('discoverReplayFaces：含 snapshot.json 的直接子目录全集（字典序）；非场景目录/文件不收', () => {
  const root = realpathSync(mkdtempSync(join(realpathSync(tmpdir()), 'replay-faces-')))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  for (const face of ['zeta-face', 'alpha-face']) {
    mkdirSync(join(root, face))
    writeFileSync(join(root, face, 'snapshot.json'), '{}\n')
  }
  mkdirSync(join(root, 'not-a-face')) // 无 snapshot.json 的目录 = 非场景集
  writeFileSync(join(root, 'stray.md'), 'x') // 根下散文件不收
  assert.deepEqual(discoverReplayFaces(root), ['alpha-face', 'zeta-face'])
})

test('discoverReplayFaces：--face 定向单集；无命中 fail-loud 列在场集', () => {
  const root = realpathSync(mkdtempSync(join(realpathSync(tmpdir()), 'replay-faces-only-')))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  for (const face of ['alpha-face', 'zeta-face']) {
    mkdirSync(join(root, face))
    writeFileSync(join(root, face, 'snapshot.json'), '{}\n')
  }
  assert.deepEqual(discoverReplayFaces(root, { only: 'zeta-face' }), ['zeta-face'])
  assert.throws(() => discoverReplayFaces(root, { only: 'nope' }), /nope.*alpha-face.*zeta-face|not found/i)
  assert.throws(() => discoverReplayFaces(root, { only: 'alpha' }), /not found/i, '定向是全名不是子串——防静默缩场景')
})

test('discoverReplayFaces：空根 / 根缺席 / symlink 场景集 → fail-loud（防空语料 + 不绕过场景防symlink判据）', () => {
  const root = realpathSync(mkdtempSync(join(realpathSync(tmpdir()), 'replay-faces-empty-')))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  mkdirSync(join(root, 'real-face'))
  writeFileSync(join(root, 'real-face', 'snapshot.json'), '{}\n')
  // 混合根：真场景集 + symlink 场景集 → 只发现真的（symlink 目录项不是目录，Dirent 不跟随）
  const linkRoot = join(root, 'link-root')
  mkdirSync(linkRoot)
  mkdirSync(join(linkRoot, 'real-in-link'))
  writeFileSync(join(linkRoot, 'real-in-link', 'snapshot.json'), '{}\n')
  symlinkSync(join(root, 'real-face'), join(linkRoot, 'linked-face'))
  assert.deepEqual(discoverReplayFaces(linkRoot), ['real-in-link'], 'symlink 场景集不发现（loadReplayScene 同判据拒收）')
  // 全 symlink 根 = 零可用场景集 → 空语料 fail-loud（静默 [] = 回放面静默消失）
  const allLink = join(root, 'all-link-root')
  mkdirSync(allLink)
  symlinkSync(join(root, 'real-face'), join(allLink, 'linked-face'))
  assert.throws(() => discoverReplayFaces(allLink), /zero scene sets/i)
  mkdirSync(join(root, 'empty-root'))
  assert.throws(() => discoverReplayFaces(join(root, 'empty-root')), /zero scene sets/i, '零场景集 = 空语料，不静默绿')
  assert.throws(() => discoverReplayFaces(join(root, 'absent-root')), /cannot read/i)
})

// 负例留证 2026-11-18：BUG-291 / BUG-294——C 渲染是场景级（至少 1 个角色承载 renderExpected，
// R1 起 Lead 卸除 tool-web 后由 scout 承担 web_search 渲染金标准，其余角色不强制）。删全部 renderExpected → loadReplayScene 红。
test('research-face：C 渲染金标准是场景级（至少一个角色承载 renderExpected，当前为 scout）', () => {
  const loaded = loadScene(join(ROOT, 'snapshots', 'replay', 'research-face'), presetRoles(ROOT))
  const rendered = loaded.cases.filter(item => item.renderExpected !== null)
  assert.ok(rendered.length >= 1, 'research-face 必须至少有一个 renderExpected（场景级 C 的载体）')
  const scout = loaded.cases.find(item => item.id === 'scout')
  assert.ok(scout !== undefined && scout.renderExpected !== null, 'scout 须持有 renderExpected（Lead 在 R1 已卸除 tool-web）')
  for (const item of rendered) {
    assert.ok(item.renderExpected !== null && item.renderExpected.endsWith('.md'), `${item.id} 若声明 C 必须是 md`)
  }
})

test('EXP-008 loadReplayScene：悬空 workspace 符号链接与 workspace.expected 符号链接必须报错', () => {
  const { dir, manifest, save } = scene()
  const scoutCase = manifest.cases.find(item => item.id === 'scout')
  assert.ok(scoutCase !== undefined)
  scoutCase.workspaceFinal = true
  save()
  symlinkSync('/tmp/nonexistent-replay-seed', join(dir, 'scout', 'workspace'))
  assert.throws(
    () => loadReplayScene(dir, ROLES),
    /symlink/i,
    '悬空 workspace 符号链接不得被 existsSync 静默当作 null 放过',
  )
  rmSync(join(dir, 'scout', 'workspace'))
  const extExpected = mkdtempSync(join(realpathSync(tmpdir()), 'ext-expected-'))
  onTestFinished(() =>{  rmSync(extExpected, { recursive: true, force: true }) })
  writeFileSync(join(extExpected, '.empty'), '')
  symlinkSync(extExpected, join(dir, 'scout', 'workspace.expected'))
  assert.throws(
    () => loadReplayScene(dir, ROLES),
    /symlink/i,
    'workspace.expected 符号链接不得绕过 scenePath 检查',
  )
})
