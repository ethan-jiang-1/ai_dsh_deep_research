// language-discipline.ts — 全仓语言宪法与「零新增 .mjs/.js/.cjs/.sh ∪ 无后缀 shebang」停血守卫核。
//
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
export const PERMANENT_EXCEPTIONS = new Set([
  'packages/deep-research-pack/scripts/doctor.mjs',
  'packages/deep-research-pack/content/waves/lens-fanout.js',
  'tools/channel/dev-tab-diag/client.js',
  'checks/lib/harness/replay-network-offline-policy.cjs',
  'checks/lib/harness/replay-network-offline.cjs',
  'probes/stream/llm-stream-tee.cjs',
  'tools/channel/llm-socket-isolation.cjs',
  'tools/build/bootstrap.sh',
  'tools/build/vendor-build.sh',
  'tools/channel/boot-run-body.sh',
  'tools/channel/boot-run.sh',
  'tools/env.sh',
  'tools/hooks/pre-commit',
  'tools/hooks/pre-push',
]);
export const RETIRED_LEGACY_TESTS_PATH = 'checks/language-legacy-tests.json';
export const RETIRED_LEGACY_SCRIPTS_PATH = 'checks/language-legacy-scripts.json';
export const DOCTOR_FORWARDER_PATH = 'packages/deep-research-pack/scripts/doctor.mjs';
export const DOCTOR_FORWARDER_MAX_LINES = 10;
const SCRIPT_EXT_RE = /\.(?:[cm]?js|sh)$/i;
function hasShebang(abs: string): boolean {
  let fd: number | undefined;
  try {
    fd = openSync(abs, 'r');
    const head = Buffer.alloc(2);
    const n = readSync(fd, head, 0, 2, 0);
    return n === 2 && head.toString('utf8') === '#!';
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
const SKIP_DIR_NAMES = new Set(['.git', 'node_modules', '.pnpm-store', '.pi']);
const SKIP_REL_PREFIXES = [
  'vendor/',
  'runtime/',
  'packages/deep-research-pack/lib/',
  'mcp/lib/',
  'tests/fixtures/vendor-artifacts/',
  '_backlog/_archived/',
];
function isSkippedRel(rel: string): boolean {
  return SKIP_REL_PREFIXES.some((prefix) => rel === prefix.slice(0, -1) || rel.startsWith(prefix));
}
function collectScriptFiles(scanRoot: string): { files: string[]; symlinks: string[] } {
  const files: string[] = [];
  const symlinks: string[] = [];
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIR_NAMES.has(ent.name)) continue;
      const abs = join(dir, ent.name);
      const rel = relative(scanRoot, abs).split(sep).join('/');
      if (isSkippedRel(rel)) continue;
      if (ent.isSymbolicLink()) {
        if (SCRIPT_EXT_RE.test(ent.name)) symlinks.push(rel);
        continue;
      }
      if (ent.isDirectory()) {
        walk(abs);
      } else if (ent.isFile()) {
        const extensionless = !ent.name.includes('.');
        if (SCRIPT_EXT_RE.test(ent.name) || (extensionless && hasShebang(abs))) files.push(rel);
      }
    }
  };
  walk(scanRoot);
  return { files: files.sort(), symlinks: symlinks.sort() };
}
export function collectLanguageDisciplineViolations(scanRoot: string): string[] {
  const violations: string[] = [];
  for (const retired of [RETIRED_LEGACY_TESTS_PATH, RETIRED_LEGACY_SCRIPTS_PATH]) {
    if (existsSync(resolve(scanRoot, retired))) {
      violations.push(`${retired} 已随 ts-02/ts-03 核销退役（全仓已零存量非 TS 脚本），禁止复活`);
    }
  }
  const { files, symlinks } = collectScriptFiles(scanRoot);
  for (const link of symlinks) {
    violations.push(`禁止脚本扩展名使用符号链接：${link}`);
  }
  const foundSet = new Set(files);
  for (const rel of files) {
    if (PERMANENT_EXCEPTIONS.has(rel)) continue;
    violations.push(
      `发现未登记的非 TS 脚本：${rel}——仓内禁止 .mjs/.js/.cjs/.sh，请用 TypeScript 实现（例外政策见 docs/contracts/code-discipline.md）`,
    );
  }
  for (const rel of PERMANENT_EXCEPTIONS) {
    if (!foundSet.has(rel)) {
      violations.push(`永久闭集例外条目在盘上缺失（若已退役须显式更新合同与守卫）：${rel}`);
    }
  }
  const doctorAbs = resolve(scanRoot, DOCTOR_FORWARDER_PATH);
  if (existsSync(doctorAbs)) {
    const raw = readFileSync(doctorAbs, 'utf8');
    const trimmed = raw.replace(/\r?\n$/, '');
    const lines = trimmed === '' ? 0 : trimmed.split('\n').length;
    if (lines > DOCTOR_FORWARDER_MAX_LINES) {
      violations.push(`${DOCTOR_FORWARDER_PATH} 转发壳达 ${lines} 行（上限 ${DOCTOR_FORWARDER_MAX_LINES} 行）——业务逻辑必须留在 src/doctor/`);
    }
    if (!raw.includes('../lib/doctor.js')) {
      violations.push(`${DOCTOR_FORWARDER_PATH} 转发壳必须指向 ../lib/doctor.js`);
    }
  }
  return violations;
}
