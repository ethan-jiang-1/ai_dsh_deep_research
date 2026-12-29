// 场景声明消费者：roster / 版本 / 来源形状 / 路径校验（缺件、串角色、垃圾锚点 fail-loud）
// + 请求面 pin 侧车加载（case.pins，形态 = shared/replay-pins）
import { existsSync, readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { resolve, join, dirname, isAbsolute, relative, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSystemPin, parseToolsPin } from '../shared/replay-pins.ts'
import { WORKSPACE_EXPECTED_DIR, WORKSPACE_SEED_DIR } from './replay-workspace.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const JUDGES = ['persona', 'headers', 'agent-instructions', 'skill-catalog', 'runtime-context']
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const errorCodeOf = (error: unknown): string =>
  error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : String(error)
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
export type ReplaySceneSource = Record<string, string> & {
  codeAnchor?: string
  vendor?: string
  recordedAt?: string
  recording?: string
}
export interface LoadedReplayPins {
  system: string[] | null
  tools: Record<string, Array<Record<string, unknown>>>
}
export interface LoadedReplayCase {
  id: string
  preset: string
  fixture: string
  renderExpected: string | null
  pins: LoadedReplayPins | null
  judges: string[]
  workspaceFinal: { expectedDir: string, seedDir: string | null } | null
  source: ReplaySceneSource
}
export interface LoadedReplayScene {
  scenario: string
  profile: string
  workspace: string
  sessionFormat: number
  mcp: boolean
  roles: string[]
  cases: LoadedReplayCase[]
}
const PIN_KEYS = ['system', 'tools']
export function discoverReplayFaces(replayRoot: string, { only }: { only?: string } = {}): string[] {
  let entries
  try {
    entries = readdirSync(replayRoot, { withFileTypes: true })
  } catch (error) {
    throw new Error(`Replay root ${replayRoot}: cannot read (${errorCodeOf(error)}); fix snapshots/replay`)
  }
  const faces = entries
    .filter(ent => ent.isDirectory() && existsSync(join(replayRoot, ent.name, 'snapshot.json')))
    .map(ent => ent.name)
    .sort()
  if (faces.length === 0) {
    throw new Error(`Replay root ${replayRoot}: zero scene sets with snapshot.json (empty corpus = no replay surface); fix snapshots/replay`)
  }
  if (only !== undefined) {
    if (!faces.includes(only)) {
      throw new Error(`Replay face ${only} not found; available: ${faces.join(', ')}`)
    }
    return [only]
  }
  return faces
}
function scenePath(base: string, path: unknown, field: string, directory = false): string {
  function fail(rule: string): never { throw new Error(`Replay ${field} ${String(path)}: ${rule}; fix snapshot.json`) }
  if (typeof path !== 'string' || path.trim() === '' || isAbsolute(path) || win32.isAbsolute(path) || path.includes('\\') || path.includes('\0')) fail('path must be relative')
  const parts = path.split('/')
  if (parts.some(part => part === '..' || part === '.' || part === '')) fail('path must stay within its root without traversal')
  const target = resolve(base, path)
  const rel = relative(base, target)
  if (rel.startsWith(`..${win32.sep}`) || rel.startsWith('../') || isAbsolute(rel) || rel === '') fail('path must stay within its root')
  let cursor = base
  for (let i = 0; i < parts.length; i += 1) {
    cursor = join(cursor, parts[i] ?? '')
    let stat: Stats
    try { stat = lstatSync(cursor) } catch (error) { fail(`path must exist (${errorCodeOf(error)})`) }
    if (stat.isSymbolicLink()) fail('symlink paths are forbidden')
    if (i < parts.length - 1 || directory) {
      if (!stat.isDirectory()) fail('path must be a directory')
    } else if (!stat.isFile()) fail('path must be a regular file')
  }
  return target
}
export function loadReplayScene(sceneDir: string, rolesInput: unknown, { only }: { only?: string } = {}): LoadedReplayScene {
  const requested = resolve(sceneDir)
  const dirStat = lstatSync(requested)
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) throw new Error(`Replay scene ${requested}: scene must be a directory without symlink`)
  const dir = realpathSync(requested)
  function fail(message: string): never { throw new Error(`Replay scene ${dir}: ${message}; fix snapshot.json`) }
  const manifestPath = scenePath(dir, 'snapshot.json', 'manifest')
  let parsed: unknown
  try { parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) }
  catch (error) { fail(`cannot read snapshot.json: ${errorMessageOf(error)}`) }
  if (!isPlainRecord(parsed)) fail('manifest must be an object')
  const manifest = parsed
  const text = (value: unknown, field: string): string => {
    if (typeof value !== 'string' || value.trim() === '') fail(`${field} must be a nonempty string`)
    return value
  };
  const provenance = (value: unknown, field: string, kind: string): string => {
    const checked = text(value, field)
    if (checked === 'unknown-historical') return checked
    if (kind === 'hex' && !/^[0-9a-f]{40}$/.test(checked)) fail(`${field} must be a 40-hex commit or 'unknown-historical'`)
    if (kind === 'date' && Number.isNaN(Date.parse(checked))) fail(`${field} must be a parseable timestamp or 'unknown-historical'`)
    return checked
  };
  if (manifest.version !== 1) fail('version must be 1')
  if (manifest.sessionFormat !== 4) fail('sessionFormat must be 4 (the supported replay format)')
  if (manifest.mcp !== undefined && typeof manifest.mcp !== 'boolean') fail('mcp must be a boolean when present')
  const scenario = text(manifest.scenario, 'scenario')
  const profile = text(manifest.profile, 'profile')
  const workspace = text(manifest.workspace, 'workspace')
  scenePath(ROOT, manifest.workspace, 'workspace', true)
  if (!Array.isArray(rolesInput) || rolesInput.length === 0 || rolesInput.some(role => typeof role !== 'string' || role.trim() === '') || new Set(rolesInput).size !== rolesInput.length) {
    fail('roles must be a nonempty unique preset roster')
  }
  const roles: string[] = rolesInput.filter((role): role is string => typeof role === 'string')
  const rawRoleFace: readonly unknown[] = Array.isArray(manifest.roleFace) ? manifest.roleFace : roles
  if (rawRoleFace.length === 0 || rawRoleFace.some(role => typeof role !== 'string' || role.trim() === '') || new Set(rawRoleFace).size !== rawRoleFace.length) {
    fail('roleFace must be a nonempty unique preset roster when present')
  }
  const roleFace: string[] = rawRoleFace.filter((role): role is string => typeof role === 'string')
  if (roleFace.some(role => !roles.includes(role))) fail('roleFace must be a subset of the provided preset roster')
  const rawCases: unknown[] = Array.isArray(manifest.cases) ? manifest.cases : []
  if (rawCases.length === 0) fail('cases must be nonempty')
  const ids = rawCases.map(item => (isPlainRecord(item) ? item.id : undefined))
  if (new Set(ids).size !== ids.length) fail('duplicate case id')
  if (ids.length !== roleFace.length || ids.some(id => typeof id !== 'string' || !roleFace.includes(id))) fail('cases must match roleFace exactly')
  if (!rawCases.some(item => isPlainRecord(item) && item.renderExpected !== undefined)) {
    fail('cases must include at least one renderExpected golden file')
  }
  const pinsOf = (base: string, item: Record<string, unknown>): LoadedReplayPins | null => {
    const declaredPins = item.pins
    if (declaredPins === undefined) return null
    if (!isPlainRecord(declaredPins)) fail(`case ${String(item.id)} pins must be an object naming ${PIN_KEYS.join(' and/or ')}`)
    const keys = Object.keys(declaredPins)
    const unknown = keys.filter(key => !PIN_KEYS.includes(key))
    if (unknown.length > 0) fail(`case ${String(item.id)} pins has unknown key(s) ${unknown.join(', ')}; allowed: ${PIN_KEYS.join(', ')}`)
    if (keys.length === 0) fail(`case ${String(item.id)} pins must name at least one of ${PIN_KEYS.join(', ')}`)
    const pins: LoadedReplayPins = { system: null, tools: {} }
    for (const key of keys) {
      const declared = declaredPins[key]
      if (typeof declared !== 'string' || declared.trim() === '') fail(`case ${String(item.id)} pins.${key} must be a nonempty relative path`)
      const target = scenePath(base, declared, `case ${String(item.id)} pins.${key}`)
      let body: string
      try { body = readFileSync(target, 'utf8') } catch (error) { fail(`case ${String(item.id)} pins.${key}: cannot read (${errorCodeOf(error)})`) }
      if (key === 'system') pins.system = parseSystemPin(body, `case ${String(item.id)} pins.system`)
      else {
        const parsedTools = parseToolsPin(body, `case ${String(item.id)} pins.tools`)
        const tools: Record<string, Array<Record<string, unknown>>> = {}
        for (const [reason, catalog] of Object.entries(parsedTools)) tools[reason] = catalog.filter(isPlainRecord)
        pins.tools = tools
      }
    }
    return pins
  };
  const cases: LoadedReplayCase[] = rawCases.map((rawItem: unknown) => {
    const item: Record<string, unknown> = isPlainRecord(rawItem) ? rawItem : {}
    if (item.preset !== item.id) fail(`case ${String(item.id)} preset must match its role`)
    text(item.fixture, `case ${String(item.id)} fixture`)
    if (item.renderExpected !== undefined) text(item.renderExpected, `case ${String(item.id)} renderExpected`)
    const source = item.source
    if (!isPlainRecord(source)) fail(`case ${String(item.id)} source must contain recording provenance`)
    for (const [field, kind] of [['codeAnchor', 'hex'], ['vendor', 'hex'], ['recordedAt', 'date'], ['recording', 'text']] as const) {
      if (kind === 'text') text(source[field], `case ${String(item.id)} source.${field}`)
      else provenance(source[field], `case ${String(item.id)} source.${field}`, kind)
    }
    const sourceOut: Record<string, string> = {}
    for (const [key, value] of Object.entries(source)) if (typeof value === 'string') sourceOut[key] = value
    const judges = item.judges
    if (judges !== undefined && (!Array.isArray(judges) || judges.length !== JUDGES.length || new Set(judges).size !== JUDGES.length || judges.some(judge => !(typeof judge === 'string' && JUDGES.includes(judge))))) {
      fail(`case ${String(item.id)} judges must include exactly ${JUDGES.join(', ')}`)
    }
    if (item.workspaceFinal !== undefined && item.workspaceFinal !== true) fail(`case ${String(item.id)} workspaceFinal must be true when present`)
    const id = typeof item.id === 'string' ? item.id : String(item.id)
    const preset = typeof item.preset === 'string' ? item.preset : String(item.preset)
    const fixtureDir = dirname(scenePath(dir, item.fixture, `case ${id} fixture`))
    const fixtureRel = relative(dir, fixtureDir)
    const lstatExists = (target: string): boolean => { try { lstatSync(target); return true } catch { return false } }
    const expectedDir = lstatExists(join(fixtureDir, WORKSPACE_EXPECTED_DIR))
      ? scenePath(dir, join(fixtureRel, WORKSPACE_EXPECTED_DIR), `case ${id} workspace expected`, true)
      : join(fixtureDir, WORKSPACE_EXPECTED_DIR)
    const workspaceFinal = item.workspaceFinal ? {
      expectedDir,
      seedDir: lstatExists(join(fixtureDir, WORKSPACE_SEED_DIR)) ? scenePath(dir, join(fixtureRel, WORKSPACE_SEED_DIR), `case ${id} workspace seed`, true) : null,
    } : null
    return {
      ...item, id, preset, fixture: scenePath(dir, item.fixture, `case ${id} fixture`),
      renderExpected: item.renderExpected === undefined ? null : scenePath(dir, item.renderExpected, `case ${id} renderExpected`),
      pins: pinsOf(dir, item),
      judges: [...JUDGES],
      source: sourceOut,
      workspaceFinal,
    }
  });
  if (new Set(cases.map(item => item.fixture)).size !== cases.length) fail('duplicate fixture paths cannot stand in for distinct role recordings')
  if (only !== undefined && !ids.includes(only)) fail(`only ${only} does not name a case`)
  return {
    scenario, profile, workspace, sessionFormat: 4,
    mcp: typeof manifest.mcp === 'boolean' && manifest.mcp,
    roles: [...roleFace],
    cases: cases.filter(item => only === undefined || item.id === only),
  }
}
