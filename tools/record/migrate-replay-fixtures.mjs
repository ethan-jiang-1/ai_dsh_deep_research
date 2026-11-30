#!/usr/bin/env node
// migrate-replay-fixtures.mjs — 把已入库的 replay fixture **原地**投影成归一化不动点（keyless，不重录）。
// 规则正本 = checks/lib/shared/replay-project.mjs（vendor dsh-session-snapshot「normalization fixed point」）。
// 为什么能 keyless：fixture 既是回放输入也是比对基线，投影只改**存储形状**——vendor 回放器
// parseSessionLog 接受投影态（剥 seq/time）并自补稠密 seq/零时间；`{{cwd}}`/`{{session:1}}` 由
// normalizeProjectedHeader 还原校验。迁移后跑 `snapshot-replay.entry --layers a,b` 全绿即是证明。
//
// 根表（录制时的位置身份）显式传入，不猜：--repo-root 缺省 = 本仓根；--dsh-home 缺省 = $DSH_HOME
// （source tools/env.sh 后 = runtime/harness-home）；--cwd 缺省 = <repo-root>/research-workspace；
// **GUI 端口没有全局缺省**——逐 fixture 从它自己的「Web GUI URL」句读（`recordedGuiPort`；实录：method-editor
// 录于 3106、其余 3105，一个全局假设会让那份留下字面端口）。本件不 boot 任何 dsh 实例，故不认领端口
// （checks/AGENTS「端口独占」；`--port` 只在显式传入时作为「日志里读不到端口」的回落）。
// 任一 fixture 投影后仍有残留 → **整批拒绝写盘**并点名（fixedPointViolations），避免半迁移。
// 侧车（system / tools pin）与 fixture 同一投影，否则 replay-pins.spec 的「fixture ↔ 侧车互为规范派生」必红。
// 用法：source tools/env.sh && node tools/record/migrate-replay-fixtures.mjs [--scene research-face] [--dry-run]
// 重跑条件：replay-project.mjs 新增一条投影规则时（新规则 → 守卫红 → 跑本件 → 绿）；无新规则时本件是空操作。
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { positionRoots, projectLog, projectText, fixedPointViolations, recordedGuiPort } from '../../checks/lib/shared/replay-project.mjs';
import { PIN_FILES, parseEvents, parseSystemPin, parseToolsPin, pinLog, restoreEvents, serializeEvents, serializeSystemPin, serializeToolsPin } from '../../checks/lib/shared/replay-pins.mjs';
import { loadReplayScene, discoverReplayFaces } from '../../checks/lib/harness/replay-scene.mjs';
import { presetRoles } from '../../checks/lib/shared/roles.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const argOf = (name, fallback = null) => { const i = argv.indexOf(`--${name}`); return i === -1 ? fallback : argv[i + 1]; };
const DRY = argv.includes('--dry-run');
const SCENE_ONLY = argOf('scene');
const repoRoot = resolve(argOf('repo-root', ROOT));
const dshHome = resolve(argOf('dsh-home', process.env.DSH_HOME ?? join(repoRoot, 'runtime', 'harness-home')));
const cwd = resolve(argOf('cwd', join(repoRoot, 'research-workspace')));
const portArg = argOf('port');
const port = portArg === null ? null : Number(portArg);

const fail = (msg) => { console.error(`migrate-replay-fixtures: ${msg}`); process.exit(2); };
// null = 未声明：逐 fixture 从录制事实读端口（见上）；只有显式传入时才校验。
if (port !== null && (!Number.isInteger(port) || port <= 0)) fail(`--port 非法（${argv.join(' ')}）`);
const REPLAY_ROOT = join(ROOT, 'snapshots', 'replay');
let faces;
try { faces = discoverReplayFaces(REPLAY_ROOT, { only: SCENE_ONLY ?? undefined }); }
catch (error) { fail(error.message); }

const mapStrings = (value, fn) => {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, fn));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  return value;
};

let written = 0;
const planned = [];
for (const face of faces) {
  const scene = loadReplayScene(join(REPLAY_ROOT, face), presetRoles(ROOT));
  for (const item of scene.cases) {
    const before = readFileSync(item.fixture, 'utf8');
    // 每份 fixture 按**自己的**录制事实建根表：GUI 端口从 runtime-context「Web GUI URL」句读出（实录：
    // method-editor 录于 3106 而其余录于 3105——一个全局端口假设会让该 fixture 留下字面端口，回放 B·runtime-context 必红）。
    // 录制端口优先取自 fixture 自己；读不到时不建端口根（显式 --port 才回落）。
    const recordedPort = recordedGuiPort(before) ?? port;
    const roots = positionRoots({ cwd, dshHome, repoRoot, guiPort: recordedPort });
    const alreadyProjectedExceptions = fixedPointViolations(before, roots);
    const projected = projectLog(before, roots).log;
    const residual = fixedPointViolations(projected, roots);
    if (residual.length > 0) fail(`[${face}/${item.id}] 投影后仍有残留——根表与录制身份不符，拒绝写盘：\n  ${residual.join('\n  ')}`);
    if (projectLog(projected, roots).log !== projected) fail(`[${face}/${item.id}] 投影不幂等`);
    // 侧车同投影：system 正文 + tools 深层字符串。侧车按仓规固定文件名与 fixture 同目录（replay-pins.PIN_FILES）。
    const systemPath = join(dirname(item.fixture), PIN_FILES.system);
    const toolsPath = join(dirname(item.fixture), PIN_FILES.tools);
    const systemBefore = readFileSync(systemPath, 'utf8');
    const toolsBefore = readFileSync(toolsPath, 'utf8');
    const systemText = projectText(parseSystemPin(systemBefore, 'system pin'), roots);
    const toolsObj = mapStrings(parseToolsPin(toolsBefore, 'tools pin'), (t) => projectText(t, roots));
    const systemAfter = serializeSystemPin(systemText);
    const toolsAfter = serializeToolsPin(toolsObj);
    // 同代校验：还原 → 再 pin 必须逐字节等于投影后 fixture。
    const pins = { system: systemText, tools: toolsObj };
    const rePinned = pinLog(serializeEvents(restoreEvents(parseEvents(projected), pins))).log;
    if (rePinned !== projected) fail(`[${face}/${item.id}] 侧车与投影后 fixture 不同代（restore→pin ≠ fixture）`);
    planned.push({ face, id: item.id, fixture: item.fixture, before, after: projected, system: [systemPath, systemBefore, systemAfter], tools: [toolsPath, toolsBefore, toolsAfter], wasFixed: alreadyProjectedExceptions.length === 0 });
  }
}

for (const p of planned) {
  const tag = p.wasFixed ? '已是不动点' : (DRY ? '将投影（dry-run）' : '已投影');
  console.log(`  ${tag}  ${p.face}/${p.id}  ${p.before.length} → ${p.after.length} B`);
  if (DRY || p.wasFixed) continue;
  writeFileSync(p.fixture, p.after);
  writeFileSync(p.system[0], p.system[2]);
  writeFileSync(p.tools[0], p.tools[2]);
  written += 1;
}
console.log(`migrate-replay-fixtures: ${DRY ? 'dry-run' : 'done'}——${planned.length} fixture，${written} 写入；验证 = node checks/smoke/snapshot-replay.entry.mjs --read-only --layers a,b`);
