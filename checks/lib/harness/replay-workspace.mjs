// checks/lib/harness/replay-workspace.mjs — 场景终态世界树（vendor `workspace.final` 语义的本仓落地）。
//
// 规则正本 = vendor/dsh/snapshots/AGENTS.md：
//   "Workspace seeds stay scenario-local. A scenario that mutates the workspace sets `workspace.final: true` and
//    commits the complete result under `workspace.expected/`; use only the ignored `.empty` marker for an empty
//    result. Record and refresh do not rewrite this independent oracle. Model prose and tool-result text do not
//    prove the external effect."
//
// 本仓形态：`snapshot.json` 的 case 声明 `workspaceFinal: true` ⟹
//   · 回放 cwd = 隔离目录 runtime/smoke-workspace/snapshot-replay/<face>/<case>/workspace（运行锁内确定性路径，
//     每次开跑前清空；<caseDir>/workspace/ 在场则先复制为种子——vendor「scenario-local seed」）；
//   · 回合落定后对 cwd 做**完整**树快照（文件集 + 相对路径 + 字节数；symlink 一律拒绝不跟随），
//     与 <caseDir>/workspace.expected/ 逐项比：缺 / 多 / 内容漂移都红；
//   · 期望树是独立 oracle：`--update-expected`（ui 金标准刷新）**不**碰它；只有显式
//     `--update-workspace-expected --why <载体>` 才从本次回放终态重写，且与 ui.expected 同一条人审纪律。
// 为什么必须隔离 cwd：回放此前跑在活的 research-workspace（数十个真实 run bundle），"世界没变"在那里
// 既无法绝对比对、也无法入库；隔离后 `.empty` 才是一个可审计的负断言（例：scout 探针明令"不要写任何文件"）。
import { readdirSync, lstatSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';


export const WORKSPACE_EXPECTED_DIR = 'workspace.expected';
export const WORKSPACE_SEED_DIR = 'workspace';
/** 空终态的唯一合法表示（目录本身不能为空——git 不跟踪空目录）。 */
export const EMPTY_MARKER = '.empty';

/** @type {(rule: string) => never} */
const fail = (rule) => { throw new Error(`replay-workspace: ${rule}`); };

/**
 * 隔离回放 cwd（确定性：同 face/case 复用一路径；调用方持运行锁并在开跑前清空）。
 * @param {{repoRoot: string, face: string, caseId: string}} opts
 * @returns {string}
 */
export function isolatedCwd({ repoRoot, face, caseId }) {
  if (typeof repoRoot !== 'string' || typeof face !== 'string' || typeof caseId !== 'string' || /[/\\]/.test(face) || /[/\\]/.test(caseId)) fail('isolatedCwd 需要干净的 face/caseId');
  return join(repoRoot, 'runtime', 'smoke-workspace', 'snapshot-replay', face, caseId, 'workspace');
}

/**
 * 准备隔离 cwd：清空 → 在场则复制 <caseDir>/workspace/ 种子（vendor：scenario-local seed）。
 * @param {string} cwd
 * @param {string|null} seedDir
 * @returns {string} cwd
 */
export function prepareIsolatedCwd(cwd, seedDir) {
  rmSync(cwd, { recursive: true, force: true });
  mkdirSync(cwd, { recursive: true });
  if (seedDir !== null && existsSync(seedDir)) cpSync(seedDir, cwd, { recursive: true, dereference: false });
  return cwd;
}

/**
 * 目录树快照：`[{path, bytes}]`，相对路径（posix 分隔），字典序。symlink（文件或目录）一律拒绝。
 * @param {string} dir
 * @returns {Array<{path: string, bytes: number}>}
 */
export function snapshotTree(dir) {
  const root = resolve(dir);
  let rootStat;
  try { rootStat = lstatSync(root); } catch { fail(`目录不存在：${root}`); }
  if (rootStat.isSymbolicLink()) fail(`symlink 不跟随：${root}`);
  const out = [];
  const walk = (abs) => {
    for (const ent of readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(abs, ent.name);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) fail(`symlink 不跟随：${relative(root, full)}`);
      if (stat.isDirectory()) { walk(full); continue; }
      if (!stat.isFile()) fail(`非常规文件：${relative(root, full)}`);
      out.push({ path: relative(root, full).split(sep).join('/'), bytes: stat.size });
    }
  };
  walk(root);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * 读期望树：`.empty` 标记 ⟹ []；否则 snapshotTree。既无标记又为空 ⟹ 红（空终态必须显式声明）。
 * @param {string} dir <caseDir>/workspace.expected
 * @returns {Array<{path: string, bytes: number}>}
 */
export function readExpectedTree(dir) {
  const root = resolve(dir);
  let rootStat;
  try { rootStat = lstatSync(root); } catch { fail(`期望树缺席：${root}（先 --update-workspace-expected --why <载体> 生成并人审）`); }
  if (rootStat.isSymbolicLink()) fail(`期望树不得为 symlink：${root}`);
  if (existsSync(join(root, EMPTY_MARKER))) {
    const others = snapshotTree(root).filter((item) => item.path !== EMPTY_MARKER);
    if (others.length > 0) fail(`期望树同时含 ${EMPTY_MARKER} 与其他文件——空终态与非空终态互斥`);
    return [];
  }
  const tree = snapshotTree(root);
  if (tree.length === 0) fail(`期望树为空目录——空终态必须用 ${EMPTY_MARKER} 标记（git 不跟踪空目录）`);
  return tree;
}

/**
 * 比对终态：缺 / 多 / 漂移三类分列，全部空才算绿。
 * @param {Array<{path: string, bytes: number}>} expected
 * @param {Array<{path: string, bytes: number}>} actual
 * @returns {{ok: boolean, missing: string[], extra: string[], drifted: string[], detail: string}}
 */
export function compareWorkspaceTrees(expected, actual) {
  const want = new Map(expected.map((item) => [item.path, item.bytes]));
  const got = new Map(actual.map((item) => [item.path, item.bytes]));
  const missing = [...want.keys()].filter((p) => !got.has(p)).sort();
  const extra = [...got.keys()].filter((p) => !want.has(p)).sort();
  const drifted = [...want.keys()].filter((p) => got.has(p) && got.get(p) !== want.get(p)).sort();
  const ok = missing.length === 0 && extra.length === 0 && drifted.length === 0;
  const detail = ok
    ? `workspace.expected：${expected.length} 文件逐项一致`
    : [
      missing.length > 0 ? `缺 ${missing.join(', ')}` : '',
      extra.length > 0 ? `多 ${extra.join(', ')}` : '',
      drifted.length > 0 ? `内容漂移 ${drifted.join(', ')}` : '',
    ].filter(Boolean).join('；') + '——世界已变：工具/插件写了未声明的东西，或终态不再产生；修法 = 修代码，或显式 --update-workspace-expected --why 后人审';
  return { ok, missing, extra, drifted, detail };
}

/**
 * 从本次回放终态重写期望树（独立 oracle 的唯一写入口；调用方须持 --why 并落 lastRewrite）。
 * 空终态写 `.empty`；非空逐字节复制（不复制 mtime）。
 * @param {string} cwd
 * @param {string} expectedDir
 * @returns {{files: number, empty: boolean}}
 */
export function writeExpectedTree(cwd, expectedDir) {
  const tree = snapshotTree(cwd);
  rmSync(expectedDir, { recursive: true, force: true });
  mkdirSync(expectedDir, { recursive: true });
  if (tree.length === 0) {
    writeFileSync(join(expectedDir, EMPTY_MARKER), '');
    return { files: 0, empty: true };
  }
  cpSync(cwd, expectedDir, { recursive: true, dereference: false });
  return { files: tree.length, empty: false };
}

/** 期望树里某文件的字节（给断言/人审用；缺席 = null）。 */
export function expectedFileBytes(expectedDir, relPath) {
  const full = join(expectedDir, relPath);
  return existsSync(full) ? readFileSync(full).length : null;
}
