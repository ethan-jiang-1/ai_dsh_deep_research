// 场景声明消费者：roster / 版本 / 来源形状 / 路径校验（缺件、串角色、垃圾锚点 fail-loud）
// + 请求面 pin 侧车加载（case.pins，形态 = shared/replay-pins）
// + 场景集发现（snapshots/replay/*/snapshot.json 全集）。消费 = snapshot-replay.entry；
// 场景声明 = 各场景集目录的 snapshot.json（字段表 = snapshots/README）。
// Replay manifest consumer: A replay is mandatory; the five declared judges plus time-context
// (merged by replay-request) cannot be reduced.
import { existsSync, readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, join, dirname, isAbsolute, relative, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSystemPin, parseToolsPin } from '../shared/replay-pins.mjs';
import { WORKSPACE_EXPECTED_DIR, WORKSPACE_SEED_DIR } from './replay-workspace.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const JUDGES = ['persona', 'headers', 'agent-instructions', 'skill-catalog', 'runtime-context'];
// case.pins 的两个合法键（形态 = shared/replay-pins；声明是"有这个面"的唯一入口，不按文件名猜）。
// 日志里带令牌却没声明 → 还原侧 fail-loud；声明了却没人用 → 同样红——两侧都不许"少比一块还能绿"。
const PIN_KEYS = ['system', 'tools'];

/**
 * 场景集发现：replay 根下含 snapshot.json 的直接子目录（场景集边界 =
 * snapshots/replay/<face>/snapshot.json）。替代此前硬钉的 research-face——往 replay/
 * 放新场景集即被发现，全仓可见。
 * fail-loud 三态：根不可读 / 零场景集（空语料 = 没有回放面，不静默绿）/ only 无命中
 * （列在场集；定向是全名不是子串——子串静默缩场景是反向失败模式）。symlink 目录项
 * 不是目录（Dirent 不跟随），与 loadReplayScene 的场景防 symlink 判据同向。
 * @param {string} replayRoot snapshots/replay 绝对路径。
 * @param {{only?: string}} [opts] only = 定向单集全名（--face）。
 * @returns {string[]} 场景集目录名（字典序——跑序确定）。
 */
export function discoverReplayFaces(replayRoot, { only } = {}) {
  let entries;
  try {
    entries = readdirSync(replayRoot, { withFileTypes: true });
  } catch (error) {
    throw new Error(`Replay root ${replayRoot}: cannot read (${error.code}); fix snapshots/replay`);
  }
  const faces = entries
    .filter((ent) => ent.isDirectory() && existsSync(join(replayRoot, ent.name, 'snapshot.json')))
    .map((ent) => ent.name)
    .sort();
  if (faces.length === 0) {
    throw new Error(`Replay root ${replayRoot}: zero scene sets with snapshot.json (empty corpus = no replay surface); fix snapshots/replay`);
  }
  if (only !== undefined) {
    if (!faces.includes(only)) {
      throw new Error(`Replay face ${String(only)} not found; available: ${faces.join(', ')}`);
    }
    return [only];
  }
  return faces;
}

// Check each component with lstat: realpath alone would accept in-scene symlinks.
function scenePath(base, path, field, directory = false) {
  /** @type {(rule: string) => never} */
  const fail = (rule) => { throw new Error(`Replay ${field} ${String(path)}: ${rule}; fix snapshot.json`); };
  if (typeof path !== 'string' || path.trim() === '' || isAbsolute(path) || win32.isAbsolute(path) || path.includes('\\') || path.includes('\0')) fail('path must be relative');
  const parts = path.split('/');
  if (parts.some((part) => part === '..' || part === '.' || part === '')) fail('path must stay within its root without traversal');
  const target = resolve(base, path);
  const rel = relative(base, target);
  if (rel.startsWith(`..${win32.sep}`) || rel.startsWith('../') || isAbsolute(rel) || rel === '') fail('path must stay within its root');
  let cursor = base;
  for (let i = 0; i < parts.length; i += 1) {
    cursor = join(cursor, parts[i]);
    let stat;
    try { stat = lstatSync(cursor); } catch (error) { fail(`path must exist (${error.code})`); }
    if (stat.isSymbolicLink()) fail('symlink paths are forbidden');
    if (i < parts.length - 1 || directory) {
      if (!stat.isDirectory()) fail('path must be a directory');
    } else if (!stat.isFile()) fail('path must be a regular file');
  }
  return target;
}

/**
 * Load a snapshot.json scene. roles = allowed preset roster; scene roleFace (or roles) selects cases; only filters after validation.
 * @param {string} sceneDir
 * @param {any} roles
 * @param {{ only?: string }} [opts]
 */
export function loadReplayScene(sceneDir, roles, { only } = {}) {
  const requested = resolve(sceneDir);
  const dirStat = lstatSync(requested);
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) throw new Error(`Replay scene ${requested}: scene must be a directory without symlink`);
  const dir = realpathSync(requested);
  const fail = (message) => { throw new Error(`Replay scene ${dir}: ${message}; fix snapshot.json`); };
  const manifestPath = scenePath(dir, 'snapshot.json', 'manifest');
  let manifest;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
  catch (error) { fail(`cannot read snapshot.json: ${error.message}`); }
  const text = (value, field) => {
    if (typeof value !== 'string' || value.trim() === '') fail(`${field} must be a nonempty string`);
  };
  // Provenance must be checkable, not merely present: a garbage anchor makes the recording
  // identity useless. `unknown-historical` stays legal — it is the honest marker for recordings
  // whose origin was not captured, and is never a substitute for a real anchor.
  const provenance = (value, field, kind) => {
    text(value, field);
    if (value === 'unknown-historical') return;
    if (kind === 'hex' && !/^[0-9a-f]{40}$/.test(value)) fail(`${field} must be a 40-hex commit or 'unknown-historical'`);
    if (kind === 'date' && Number.isNaN(Date.parse(value))) fail(`${field} must be a parseable timestamp or 'unknown-historical'`);
  };
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('manifest must be an object');
  if (manifest.version !== 1) fail('version must be 1');
  if (manifest.sessionFormat !== 4) fail('sessionFormat must be 4 (the supported replay format)');
  if (manifest.mcp !== undefined && typeof manifest.mcp !== 'boolean') fail('mcp must be a boolean when present');
  for (const field of ['scenario', 'profile', 'workspace']) text(manifest[field], field);
  scenePath(ROOT, manifest.workspace, 'workspace', true);
  if (!Array.isArray(roles) || roles.length === 0 || roles.some((role) => typeof role !== 'string' || role.trim() === '') || new Set(roles).size !== roles.length) {
    fail('roles must be a nonempty unique preset roster');
  }
  // W1-3：场景显式声明角色面（roleFace）；缺省 = 调用方给的 roles（legacy 单场景语义）。
  // roleFace 必须是非空唯一数组且是调用方 roster 的子集——防止场景声明一个盘上不存在的角色。
  const roleFace = manifest.roleFace ?? roles;
  if (!Array.isArray(roleFace) || roleFace.length === 0 || roleFace.some((role) => typeof role !== 'string' || role.trim() === '') || new Set(roleFace).size !== roleFace.length) {
    fail('roleFace must be a nonempty unique preset roster when present');
  }
  if (roleFace.some((role) => !roles.includes(role))) fail('roleFace must be a subset of the provided preset roster');
  if (!Array.isArray(manifest.cases) || manifest.cases.length === 0) fail('cases must be nonempty');
  const ids = manifest.cases.map((item) => item?.id);
  if (new Set(ids).size !== ids.length) fail('duplicate case id');
  if (ids.length !== roleFace.length || ids.some((id) => !roleFace.includes(id))) fail('cases must match roleFace exactly');
  if (!manifest.cases.some((item) => item?.renderExpected !== undefined)) {
    fail('cases must include at least one renderExpected golden file')
  }
  // 请求面 pin（`{{tools}}`/`{{system}}` + 可读 sidecar，形态 = shared/replay-pins）：声明是唯一入口。
  // 缺声明却在日志里带令牌 → 还原侧 fail-loud；声明了却没人用 → 同样 fail-loud（"少比一块还能绿"
  // 是假绿的来源）。这里只校验声明的形状与落点（越界/ symlink / 缺件在加载期就红）。
  const pinsOf = (base, item) => {
    if (item.pins === undefined) return null;
    if (item.pins === null || typeof item.pins !== 'object' || Array.isArray(item.pins)) fail(`case ${item.id} pins must be an object naming ${PIN_KEYS.join(' and/or ')}`);
    const keys = Object.keys(item.pins);
    const unknown = keys.filter((key) => !PIN_KEYS.includes(key));
    if (unknown.length > 0) fail(`case ${item.id} pins has unknown key(s) ${unknown.join(', ')}; allowed: ${PIN_KEYS.join(', ')}`);
    if (keys.length === 0) fail(`case ${item.id} pins must name at least one of ${PIN_KEYS.join(', ')}`);
    /** @type {{system: string|null, tools: Record<string, Array<object>>}} */
    const pins = { system: null, tools: {} };
    for (const key of keys) {
      const declared = item.pins[key];
      if (typeof declared !== 'string' || declared.trim() === '') fail(`case ${item.id} pins.${key} must be a nonempty relative path`);
      const target = scenePath(base, declared, `case ${item.id} pins.${key}`);
      let body;
      try { body = readFileSync(target, 'utf8') } catch (error) { fail(`case ${item.id} pins.${key}: cannot read (${error.code})`); }
      if (key === 'system') pins.system = parseSystemPin(body, `case ${item.id} pins.system`);
      else pins.tools = parseToolsPin(body, `case ${item.id} pins.tools`);
    }
    return pins;
  };
  const cases = manifest.cases.map((item) => {
    if (item.preset !== item.id) fail(`case ${item.id} preset must match its role`);
    text(item.fixture, `case ${item.id} fixture`);
    if (item.renderExpected !== undefined) text(item.renderExpected, `case ${item.id} renderExpected`);
    if (!item.source || typeof item.source !== 'object' || Array.isArray(item.source)) fail(`case ${item.id} source must contain recording provenance`);
    for (const [field, kind] of [['codeAnchor', 'hex'], ['vendor', 'hex'], ['recordedAt', 'date'], ['recording', 'text']]) {
      if (kind === 'text') text(item.source[field], `case ${item.id} source.${field}`);
      else provenance(item.source[field], `case ${item.id} source.${field}`, kind);
    }
    if (item.judges !== undefined && (!Array.isArray(item.judges) || item.judges.length !== JUDGES.length || new Set(item.judges).size !== JUDGES.length || item.judges.some((judge) => !JUDGES.includes(judge)))) {
      fail(`case ${item.id} judges must include exactly ${JUDGES.join(', ')}`);
    }
    // workspaceFinal（vendor `workspace.final`）：声明即声称"本 case 的验收含工作区终态"。这里只校形状；
    // 期望树 <caseDir>/workspace.expected 的在场与合法性由 replay-workspace.readExpectedTree 在比对期 fail-loud
    // （首份 oracle 由显式 --update-workspace-expected 生成，不在加载期卡死生成路径）。种子 <caseDir>/workspace/ 可选。
    if (item.workspaceFinal !== undefined && item.workspaceFinal !== true) fail(`case ${item.id} workspaceFinal must be true when present`);
    const fixtureDir = dirname(scenePath(dir, item.fixture, `case ${item.id} fixture`));
    const fixtureRel = relative(dir, fixtureDir);
    const lstatExists = (target) => { try { lstatSync(target); return true; } catch { return false; } };
    const expectedDir = lstatExists(join(fixtureDir, WORKSPACE_EXPECTED_DIR))
      ? scenePath(dir, join(fixtureRel, WORKSPACE_EXPECTED_DIR), `case ${item.id} workspace expected`, true)
      : join(fixtureDir, WORKSPACE_EXPECTED_DIR);
    const workspaceFinal = item.workspaceFinal === true ? {
      expectedDir,
      seedDir: lstatExists(join(fixtureDir, WORKSPACE_SEED_DIR)) ? scenePath(dir, join(fixtureRel, WORKSPACE_SEED_DIR), `case ${item.id} workspace seed`, true) : null,
    } : null;
    return {
      ...item, fixture: scenePath(dir, item.fixture, `case ${item.id} fixture`),
      renderExpected: item.renderExpected === undefined ? null : scenePath(dir, item.renderExpected, `case ${item.id} renderExpected`),
      pins: pinsOf(dir, item),
      judges: [...JUDGES],
      workspaceFinal,
    };
  });
  if (new Set(cases.map((item) => item.fixture)).size !== cases.length) fail('duplicate fixture paths cannot stand in for distinct role recordings');
  if (only !== undefined && !ids.includes(only)) fail(`only ${String(only)} does not name a case`);
  return {
    scenario: manifest.scenario, profile: manifest.profile, workspace: manifest.workspace, sessionFormat: manifest.sessionFormat, mcp: manifest.mcp === true,
    roles: [...roleFace],
    cases: cases.filter((item) => only === undefined || item.id === only),
  };
}
