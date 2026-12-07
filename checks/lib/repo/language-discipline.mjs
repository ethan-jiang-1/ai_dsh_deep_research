// language-discipline.mjs — 全仓语言宪法与「零新增 .mjs/.js/.cjs/.sh」停血守卫核。
//
// 契约正本 = docs/contracts/code-discipline.md：
// - 永久闭集例外（Class A/B）必须逐个登记在 PERMANENT_EXCEPTIONS 且真实在位（scripts/doctor.mjs ≤ 10 行）；
// - 存量 .mjs（tests/ 与 checks/tools/probes/）分别冻结在只减不增清单 checks/language-legacy-{tests,scripts}.json；
// - 任何未登记的 .mjs/.js/.cjs/.sh 立即判红；已迁出为 .ts 或删除却仍滞留清单的过期条目同样判红。
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/** 永久闭集例外（Class A 运行时宿主壳 + Class B POSIX Shell / CJS 预载脚本）。 */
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
]);

export const LEGACY_TESTS_PATH = 'checks/language-legacy-tests.json';
export const LEGACY_SCRIPTS_PATH = 'checks/language-legacy-scripts.json';
export const DOCTOR_FORWARDER_PATH = 'packages/deep-research-pack/scripts/doctor.mjs';
export const DOCTOR_FORWARDER_MAX_LINES = 10;

const SCRIPT_EXT_RE = /\.(?:[cm]?js|sh)$/i;
const SKIP_DIR_NAMES = new Set(['.git', 'node_modules']);
const SKIP_REL_PREFIXES = [
  'vendor/',
  'runtime/',
  'packages/deep-research-pack/lib/',
  'tests/fixtures/vendor-artifacts/',
  '_backlog/_archived/',
];

function isSkippedRel(rel) {
  return SKIP_REL_PREFIXES.some((prefix) => rel === prefix.slice(0, -1) || rel.startsWith(prefix));
}

function collectScriptFiles(scanRoot) {
  /** @type {string[]} */
  const files = [];
  /** @type {string[]} */
  const symlinks = [];

  const walk = (dir) => {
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
      } else if (ent.isFile() && SCRIPT_EXT_RE.test(ent.name)) {
        files.push(rel);
      }
    }
  };

  walk(scanRoot);
  return { files: files.sort(), symlinks: symlinks.sort() };
}

function readLegacyManifest(scanRoot, relPath, domainRe, label, violations) {
  const abs = resolve(scanRoot, relPath);
  if (!existsSync(abs)) {
    violations.push(`缺少停血清单文件 ${relPath}`);
    return new Set();
  }
  /** @type {{ files?: unknown }} */
  let parsed;
  try {
    parsed = /** @type {{ files?: unknown }} */ (JSON.parse(readFileSync(abs, 'utf8')));
  } catch (error) {
    violations.push(`${relPath} JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
    return new Set();
  }
  const files = parsed?.files;
  if (!Array.isArray(files) || files.length === 0) {
    violations.push(`${relPath}: files 必须为非空字符串数组（防止清单被清空制造假绿）`);
    return new Set();
  }
  /** @type {Set<string>} */
  const set = new Set();
  let prev = '';
  for (const item of files) {
    if (typeof item !== 'string' || item.length === 0) {
      violations.push(`${relPath}: 存在非字符串或空条目`);
      continue;
    }
    if (item.includes('\\') || item.startsWith('/') || item.split('/').includes('..')) {
      violations.push(`${relPath}: 非法相对路径 ${item}`);
      continue;
    }
    if (!domainRe.test(item)) {
      violations.push(`${relPath}: 条目越出 ${label} 域边界：${item}`);
    }
    if (PERMANENT_EXCEPTIONS.has(item)) {
      violations.push(`${relPath}: ${item} 已属永久闭集例外，不应重复登记在过渡清单`);
    }
    if (set.has(item)) {
      violations.push(`${relPath}: 重复条目 ${item}`);
    }
    if (prev && prev.localeCompare(item) > 0) {
      violations.push(`${relPath}: 未按字典序排列（${prev} > ${item}）`);
    }
    set.add(item);
    prev = item;
  }
  return set;
}

/**
 * 校验仓库内全部 `.mjs`/`.js`/`.cjs`/`.sh` 文件是否严格收口在永久闭集例外或两份过渡只减不增清单内。
 * @param {string} scanRoot - 仓库根目录或临时测试根目录。
 * @returns {string[]} 违例描述数组（空数组表示通过）。
 */
export function collectLanguageDisciplineViolations(scanRoot) {
  /** @type {string[]} */
  const violations = [];
  const legacyTests = readLegacyManifest(scanRoot, LEGACY_TESTS_PATH, /^tests\/.+\.mjs$/, 'tests/**/*.mjs', violations);
  const legacyScripts = readLegacyManifest(
    scanRoot,
    LEGACY_SCRIPTS_PATH,
    /^(?:checks|tools|probes)\/.+\.mjs$/,
    '{checks,tools,probes}/**/*.mjs',
    violations,
  );

  const { files, symlinks } = collectScriptFiles(scanRoot);
  for (const link of symlinks) {
    violations.push(`禁止脚本扩展名使用符号链接：${link}`);
  }

  const foundSet = new Set(files);
  for (const rel of files) {
    if (PERMANENT_EXCEPTIONS.has(rel)) continue;
    if (legacyTests.has(rel) || legacyScripts.has(rel)) continue;
    violations.push(
      `发现未登记的新增非 TS 脚本：${rel}——仓内禁止新增 .mjs/.js/.cjs/.sh，请用 TypeScript 实现（例外政策见 docs/contracts/code-discipline.md）`,
    );
  }

  for (const rel of PERMANENT_EXCEPTIONS) {
    if (!foundSet.has(rel)) {
      violations.push(`永久闭集例外条目在盘上缺失（若已退役须显式更新合同与守卫）：${rel}`);
    }
  }
  for (const rel of legacyTests) {
    const abs = resolve(scanRoot, rel);
    const stat = lstatSync(abs, { throwIfNoEntry: false });
    if (!foundSet.has(rel) || !stat?.isFile()) {
      violations.push(`过渡清单 ${LEGACY_TESTS_PATH} 包含已迁移或不存在的条目（只减不增，须同变更清理）：${rel}`);
    }
  }
  for (const rel of legacyScripts) {
    const abs = resolve(scanRoot, rel);
    const stat = lstatSync(abs, { throwIfNoEntry: false });
    if (!foundSet.has(rel) || !stat?.isFile()) {
      violations.push(`过渡清单 ${LEGACY_SCRIPTS_PATH} 包含已迁移或不存在的条目（只减不增，须同变更清理）：${rel}`);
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
