// client-domain-graph.test.mjs — src/client/ 三层单向域拓扑结构守卫（对齐 vendor/dsh verify-client-domain-graph.ts）。
//
// 替代原 500L 行数悬崖（client-file-size.test.mjs）：由本守卫 + oxlint max-len:140 + jscpd 0 克隆共同防膨胀与耦合。
// 负例留证 2026-12-07：在临时虚构 client 目录注入 4 类越层引用（兄弟域直调 / Layer 0 倒灌业务域 /
// 顶层非装配导入业务域 / 底层动态 import 装配入口）必红；Layer 2（apply.ts/index.ts）跨城装配与同域互调必绿。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectClientDomainGraphViolations } from '../../../checks/lib/repo/client-domain-graph.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const CLIENT_DIR = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client');

test('src/client/ 满足三层单向域拓扑：0 兄弟域直调、0 倒灌、0 非装配越界', () => {
  const violations = collectClientDomainGraphViolations(CLIENT_DIR);
  assert.deepEqual(
    violations,
    [],
    `src/client/ 发现域拓扑违例：\n${violations.map((v) => `  ${v.file}:${v.line} -> ${v.imported} (${v.reason})`).join('\n')}`,
  );
});

test('client-domain-graph 负控与正控自证：四类违例必红，装配/契约/同域合法引用必绿', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'client-domain-graph-'));
  try {
    const write = (rel, text) => {
      const abs = join(scratch, rel);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text, 'utf8');
    };
    // 合法骨架（应放行）
    write('locales/zh.ts', 'export const zh = { ok: "ok" };\n');
    write('locales.ts', 'export { zh } from "./locales/zh.ts";\n');
    write('contract/slots.ts', 'import { zh } from "../locales.ts";\nexport const label = zh.ok;\n');
    write('alpha/helper.ts', 'export const A = 1;\n');
    write('alpha/AlphaView.tsx', 'import { A } from "./helper.ts";\nimport { label } from "../contract/slots.ts";\nexport const v = `${A}:${label}`;\n');
    write('beta/BetaView.tsx', 'import { label } from "../contract/slots.ts";\nexport const b = label;\n');
    write('apply.ts', 'import { v } from "./alpha/AlphaView.tsx";\nimport { b } from "./beta/BetaView.tsx";\nexport const wired = `${v}:${b}`;\n');
    write('index.ts', 'export { wired as apply } from "./apply.ts";\n');

    assert.deepEqual(collectClientDomainGraphViolations(scratch), [], '合法三层树必须零违例');

    // 负控 1：兄弟域直接互调
    write('alpha/AlphaBadSibling.ts', 'import { b } from "../beta/BetaView.tsx";\nexport const x = b;\n');
    // 负控 2：contract/ 或 locales/ 倒灌业务域
    write('contract/BadLeak.ts', 'import { A } from "../alpha/helper.ts";\nexport const leak = A;\n');
    write('locales/BadLocaleLeak.ts', 'export { b } from "../beta/BetaView.tsx";\n');
    // 负控 3：顶层非装配文件导入业务域
    write('TopBadHelper.ts', 'import { A } from "./alpha/helper.ts";\nexport const top = A;\n');
    // 负控 4：业务域或契约动态 import 装配入口（含 .js 扩展名）
    write('beta/BetaBadDynamic.ts', 'export const loadApply = () => import("../apply.ts");\n');
    write('beta/BetaBadJsApply.ts', 'export * from "../apply.js";\n');
    // 负控 5：借 ../<parent>/ 跳出后回指兄弟域 & 引用顶层非契约文件
    write('alpha/AlphaBadRoundTrip.ts', 'import { b } from "../../client-domain-graph-roundtrip/beta/BetaView.tsx";\nexport const rt = b;\n');
    write('TopHelper.ts', 'export const topVal = 42;\n');
    write('alpha/AlphaBadTop.ts', 'import { topVal } from "../TopHelper.ts";\nexport const t = topVal;\n');

    const bad = collectClientDomainGraphViolations(scratch);
    assert.equal(bad.length, 7, `应精确捕获 7 条注入违例，实得：\n${JSON.stringify(bad, null, 2)}`);
    assert.ok(bad.some((v) => v.file === 'alpha/AlphaBadSibling.ts' && /sibling domain/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'contract/BadLeak.ts' && /Layer 0 "contract\/"/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'locales/BadLocaleLeak.ts' && /Layer 0 "locales\/"/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'TopBadHelper.ts' && /top-level non-assembly/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'beta/BetaBadDynamic.ts' && /imports assembly entry/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'beta/BetaBadJsApply.ts' && /imports assembly entry/.test(v.reason)));
    assert.ok(bad.some((v) => v.file === 'alpha/AlphaBadTop.ts' && /top-level non-contract target/.test(v.reason)));

    const roundTripRoot = mkdtempSync(join(tmpdir(), 'client-graph-rt-'));
    try {
      const clientSub = join(roundTripRoot, 'client');
      const writeRt = (rel, text) => {
        const abs = join(clientSub, rel);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, text, 'utf8');
      };
      writeRt('alpha/A.ts', 'export { b } from "../../client/beta/B.ts";\n');
      writeRt('beta/B.ts', 'export const b = 1;\n');
      const rtBad = collectClientDomainGraphViolations(clientSub);
      assert.ok(rtBad.some((v) => v.file === 'alpha/A.ts' && /sibling domain "beta"/.test(v.reason)), '经 ../client/ 绕回兄弟域必须红');
    } finally {
      rmSync(roundTripRoot, { recursive: true, force: true });
    }

    const emptyRoot = mkdtempSync(join(tmpdir(), 'client-graph-empty-'));
    try {
      assert.throws(() => collectClientDomainGraphViolations(emptyRoot), /防空语料假绿/, '空目录必须抛出报错');
      writeFileSync(join(emptyRoot, 'real.ts'), 'export const x = 1;\n');
      symlinkSync(join(emptyRoot, 'real.ts'), join(emptyRoot, 'link.ts'));
      assert.throws(() => collectClientDomainGraphViolations(emptyRoot), /符号链接/, '符号链接必须抛出报错');
    } finally {
      rmSync(emptyRoot, { recursive: true, force: true });
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
