// checks/lib/test-infra/checkjs-ratchet.mjs — 测试代码 checkJs 棘轮（纯判据）。
//
// 为什么是棘轮而不是零诊断门：`pnpm test` 的 307 个 .mjs 测试件此前不在任何类型面里（DSH「测试代码
// 自身也过静态门」的缺口，2026-11-30）；一次纳入会带出数百条历史诊断（主要是 DOM 查询的空值收窄与
// 夹具对象的宽类型），逐条改要么冒险弱化断言、要么拖一整轮。棘轮让现状**可见且只降不升**：
//  - 已登记文件的诊断数不得增加；
//  - 新文件必须零诊断（不在基线里 = 不许带病入库）；
//  - `--lower` 只在总量下降时重写基线，拒绝上调。
// 基线归零 → 删本件、把 tsconfig.tests.json 并进 tsconfig.scripts.json 的零诊断门（tests/checks/repo/scripts-typecheck）。
//
// 只计 include 根下的文件：经 import 闭包拉进来的 vendor / pack src 在这个 Node 面上本来就有平面错配噪声
// （.tsx / CSS 模块 / 双 Context 增强），不是测试代码的缺陷。
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** 基线文件（数据件；生成器 = tools/test/checkjs-baseline.mjs --lower）。 */
export const BASELINE_PATH = resolve(ROOT, 'checks', 'checkjs-baseline.json');

/** 客户端测试面基线文件（生成器 = tools/test/checkjs-baseline.mjs --client --lower）。 */
export const CLIENT_BASELINE_PATH = resolve(ROOT, 'checks', 'checkjs-client-baseline.json');

/** 客户端测试面诊断根（与 tsconfig.tests-client.json 的 include 根一致）。 */
export const CLIENT_INCLUDE_ROOTS = ['tests/cockpit'];

/** 诊断只在这些根下计数（与 tsconfig.tests.json 的 include 根一致；改一处须同改另一处，由 tests-typecheck 对账）。 */
export const INCLUDE_ROOTS = ['tests/run', 'tests/pack', 'tests/checks', 'tests/contracts', 'tests/vendor', 'tests/fixtures', 'checks/smoke', 'probes'];

/**
 * 结构性平面豁免：这些件在**本面**（scripts 面 = Node 纯 .mjs）上必然带诊断，但不是作者欠的债。
 *
 * 判据（两类，都必须在写理由时对准）：
 *   - `tests/vendor/**`：跑在**根 tsconfig**（vendor 源面）而不是本面；本面对它没有正确的 paths 解析。
 *   - 用 Cordis 服务增强（`ctx.tools` / `ctx.web` / `ctx.sessionProjections` / `ctx.loader`）的 `.mjs`：
 *     增强来自 `import type {} from '@deepseek-ai/dsh-*'`，而 **`.mjs` 不接受 TS-only 的 `import type`**
 *     （实测 TS8006）——所以这类文件在本面永远缺 augmentation，不是能修掉的诊断。
 * 允许豁免 ≠ 免检：登记件必须真实存在且**确实仍有诊断**（清偿后必须从本表删除），防空转由 tests-typecheck 断言。
 */
export const PLANE_EXEMPT = new Map([
  ['tests/vendor/export-shape.vendor.spec.mjs', 'vendor 源面：跑根 tsconfig，不是本面'],
  ['tests/vendor/loader-composition.vendor.spec.mjs', 'vendor 源面：跑根 tsconfig，不是本面'],
  ['tests/pack/contract/method-library-tool-hmr.spec.mjs', 'Cordis 服务增强（ctx.tools / ctx.sessionProjections）：.mjs 不能 import type'],
  ['checks/smoke/fetch-fallback.e2e.mjs', 'Cordis 服务增强（ctx.web）：.mjs 不能 import type'],
]);

export function inScope(rel) {
  if (PLANE_EXEMPT.has(rel)) return false;
  return INCLUDE_ROOTS.some((root) => rel === root || rel.startsWith(`${root}/`));
}

/** 解析 `tsc --pretty false` 文本输出 → Map<相对路径, 诊断数>（只留 include 根下的）。 */
export function parseTsDiagnostics(text, roots = INCLUDE_ROOTS) {
  const counts = new Map();
  for (const line of String(text).split('\n')) {
    const m = /^([^(]+)\(\d+,\d+\): error TS\d+/.exec(line);
    if (m === null) continue;
    const rel = m[1].replace(/\\/g, '/');
    if (!roots.some((root) => rel === root || rel.startsWith(`${root}/`))) continue;
    counts.set(rel, (counts.get(rel) ?? 0) + 1);
  }
  return counts;
}

/** 用 TS 编译器 API 直接收集（不起子进程；与 scripts-typecheck.test 同一形态）。 */
export function collectCheckJsDiagnostics(configPath = resolve(ROOT, 'tsconfig.tests.json'), options = {}) {
  const applyScope = options.applyScope !== false;
  const roots = options.roots ?? INCLUDE_ROOTS;
  const exempt = options.exempt ?? PLANE_EXEMPT;
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error !== undefined) {
    throw new Error(`读取 ${relative(ROOT, configPath)} 失败: ${ts.flattenDiagnosticMessageText(configFile.error.messageText, ' ')}`);
  }
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, ROOT);
  if (parsed.errors.length > 0) {
    throw new Error(`解析 ${relative(ROOT, configPath)} 失败: ${parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`);
  }
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const counts = new Map();
  const rawCounts = new Map();
  const samples = [];
  for (const d of ts.getPreEmitDiagnostics(program)) {
    if (d.file === undefined || d.start === undefined) continue;
    const rel = relative(ROOT, d.file.fileName).replace(/\\/g, '/');
    if (!roots.some((root) => rel === root || rel.startsWith(`${root}/`))) continue;
    rawCounts.set(rel, (rawCounts.get(rel) ?? 0) + 1);
    if (applyScope && exempt.has(rel)) continue;
    counts.set(rel, (counts.get(rel) ?? 0) + 1);
    if (samples.length < 12) {
      const lc = d.file.getLineAndCharacterOfPosition(d.start);
      samples.push(`${rel}:${lc.line + 1}:${lc.character + 1} TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 120)}`);
    }
  }
  return { counts, rawCounts, samples, fileCount: parsed.fileNames.length };
}

/** 收集客户端测试面（tsconfig.tests-client.json / tests/cockpit/**）的类型诊断。 */
export function collectClientCheckJsDiagnostics(configPath = resolve(ROOT, 'tsconfig.tests-client.json')) {
  return collectCheckJsDiagnostics(configPath, { roots: CLIENT_INCLUDE_ROOTS, exempt: new Map() });
}

export function loadBaseline(path = BASELINE_PATH) {
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  if (doc === null || typeof doc !== 'object' || typeof doc.files !== 'object' || doc.files === null) {
    throw new Error(`${relative(ROOT, path)} 形状坏：缺 files 对象`);
  }
  return doc;
}

/** 判定：返回 ok 与逐项违规；不抛。 */
export function judgeRatchet(current, baseline) {
  const baseFiles = baseline.files ?? {};
  const regressions = [];
  const newFiles = [];
  let total = 0;
  for (const [file, count] of [...current.entries()].sort()) {
    total += count;
    if (!(file in baseFiles)) {
      if (count > 0) newFiles.push({ file, count });
      continue;
    }
    if (count > baseFiles[file]) regressions.push({ file, baseline: baseFiles[file], current: count });
  }
  const baselineTotal = typeof baseline.total === 'number' ? baseline.total : Object.values(baseFiles).reduce((a, b) => a + b, 0);
  const ok = regressions.length === 0 && newFiles.length === 0 && total <= baselineTotal;
  return { ok, regressions, newFiles, total, baselineTotal };
}

/** 基线重写只许下降；返回 {accepted, next, reason}。 */
export function nextBaseline(current, baseline) {
  const verdict = judgeRatchet(current, baseline);
  if (!verdict.ok) return { accepted: false, next: null, reason: '当前诊断含回归或新文件，先修再降基线' };
  if (verdict.total >= verdict.baselineTotal) return { accepted: false, next: null, reason: `总量未下降（${verdict.total} vs ${verdict.baselineTotal}），基线不动` };
  const files = Object.fromEntries([...current.entries()].filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)));
  return { accepted: true, next: { ...baseline, total: verdict.total, files }, reason: null };
}
