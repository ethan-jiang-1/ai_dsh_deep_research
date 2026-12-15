// 场景声明消费者：roster / 版本 / 来源形状 / 路径校验（缺件、串角色、垃圾锚点 fail-loud）
// + 请求面 pin 侧车加载（case.pins，形态 = shared/replay-pins）
// + 场景集发现（snapshots/replay/*/snapshot.json 全集）。消费 = snapshot-replay.entry；
// 场景声明 = 各场景集目录的 snapshot.json（字段表 = snapshots/README）。
// Replay manifest consumer: A replay is mandatory; the five declared judges plus time-context
// (merged by replay-request) cannot be reduced.
import { existsSync, readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { resolve, join, dirname, isAbsolute, relative, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSystemPin, parseToolsPin } from '../shared/replay-pins.ts'
import { WORKSPACE_EXPECTED_DIR, WORKSPACE_SEED_DIR } from './replay-workspace.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const JUDGES = ['persona', 'headers', 'agent-instructions', 'skill-catalog', 'runtime-context']

/** 非对象值 → false（manifest/case/source/pins 的 JSON 槽统一按此收窄）。 */
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** 错误码面（catch 变量是 unknown；Node 系统错误带 `code`）。 */
const errorCodeOf = (error: unknown): string =>
  error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : String(error)

/** 错误消息面（catch 变量是 unknown）。 */
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** 录制来源锚（codeAnchor/vendor = commit 或 unknown-historical；recordedAt = 时间戳）。
 *  索引签名 = 锚点表的字符串槽（额外键原样透传；四个标准键可选）。 */
export type ReplaySceneSource = Record<string, string> & {
  codeAnchor?: string
  vendor?: string
  recordedAt?: string
  recording?: string
}

/** 加载后的 pins（system = 系统提示各 text 块正文，按块序；tools = 按 reason 分键的工具 schema 表）。 */
export interface LoadedReplayPins {
  system: string[] | null
  tools: Record<string, Array<Record<string, unknown>>>
}

/** 加载后的 case 声明（manifest 原字段 + 解析后的绝对路径 / pins / 来源锚 / 终态树）。 */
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

/** 加载后的场景集声明。 */
export interface LoadedReplayScene {
  scenario: string
  profile: string
  workspace: string
  sessionFormat: number
  mcp: boolean
  roles: string[]
  cases: LoadedReplayCase[]
}
// case.pins 的两个合法键（形态 = shared/replay-pins；声明是"有这个面"的唯一入口，不按文件名猜）。
// 日志里带令牌却没声明 → 还原侧 fail-loud；声明了却没人用 → 同样红——两侧都不许"少比一块还能绿"。
const PIN_KEYS = ['system', 'tools']

/**
 * 场景集发现：replay 根下含 snapshot.json 的直接子目录（场景集边界 =
 * snapshots/replay/<face>/snapshot.json）。替代此前硬钉的 research-face——往 replay/
 * 放新场景集即被发现，全仓可见。
 * fail-loud 三态：根不可读 / 零场景集（空语料 = 没有回放面，不静默绿）/ only 无命中
 * （列在场集；定向是全名不是子串——子串静默缩场景是反向失败模式）。symlink 目录项
 * 不是目录（Dirent 不跟随），与 loadReplayScene 的场景防 symlink 判据同向。
 * @param replayRoot snapshots/replay 绝对路径。
 * @param opts.only only = 定向单集全名（--face）。
 * @returns 场景集目录名（字典序——跑序确定）。
 */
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

// Check each component with lstat: realpath alone would accept in-scene symlinks.
function scenePath(base: string, path: unknown, field: string, directory = false): string {
  // 函数声明 + `never` 返回：守卫后的收窄在 TS 里成立（调用点行为 = 抛错，未变）。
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

/**
 * Load a snapshot.json scene. roles = allowed preset roster; scene roleFace (or roles) selects cases; only filters after validation.
 * @param sceneDir - 场景集目录（绝对路径）。
 * @param roles - 允许的 preset 名单。
 * @param opts.only - 定向单 case 名（缺省 = 全集）。
 */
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
  // JSON.parse 的返回是 any：先收口到 unknown，再按 manifest 的对象契约收窄（形状错误 fail-loud）。
  if (!isPlainRecord(parsed)) fail('manifest must be an object')
  const manifest = parsed
  // 校验后的同值返回：`text` 是「非空字符串」守卫，调用点用返回值收窄（不改判据）。
  const text = (value: unknown, field: string): string => {
    if (typeof value !== 'string' || value.trim() === '') fail(`${field} must be a nonempty string`)
    return value
  };
  // Provenance must be checkable, not merely present: a garbage anchor makes the recording
  // identity useless. `unknown-historical` stays legal — it is the honest marker for recordings
  // whose origin was not captured, and is never a substitute for a real anchor.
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
  // W1-3：场景显式声明角色面（roleFace）；缺省 = 调用方给的 roles（legacy 单场景语义）。
  // roleFace 必须是非空唯一数组且是调用方 roster 的子集——防止场景声明一个盘上不存在的角色。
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
  // 请求面 pin（`{{tools}}`/`{{system}}` + 可读 sidecar，形态 = shared/replay-pins）：声明是唯一入口。
  // 缺声明却在日志里带令牌 → 还原侧 fail-loud；声明了却没人用 → 同样 fail-loud（"少比一块还能绿"
  // 是假绿的来源）。这里只校验声明的形状与落点（越界/ symlink / 缺件在加载期就红）。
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
        // parseToolsPin 已逐条校验「工具是带 name 的对象」；这里只把校验后的形状落成强类型。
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
    // 来源锚原样透传（只留 string 值——形状契约就是字符串锚点表）。
    const sourceOut: Record<string, string> = {}
    for (const [key, value] of Object.entries(source)) if (typeof value === 'string') sourceOut[key] = value
    const judges = item.judges
    if (judges !== undefined && (!Array.isArray(judges) || judges.length !== JUDGES.length || new Set(judges).size !== JUDGES.length || judges.some(judge => !(typeof judge === 'string' && JUDGES.includes(judge))))) {
      fail(`case ${String(item.id)} judges must include exactly ${JUDGES.join(', ')}`)
    }
    // workspaceFinal（vendor `workspace.final`）：声明即声称"本 case 的验收含工作区终态"。这里只校形状；
    // 期望树 <caseDir>/workspace.expected 的在场与合法性由 replay-workspace.readExpectedTree 在比对期 fail-loud
    // （首份 oracle 由显式 --update-workspace-expected 生成，不在加载期卡死生成路径）。种子 <caseDir>/workspace/ 可选。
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
