// no-unknown-casts.test.mjs — tests/**/*.ts{,x} 中 `as unknown` / `<unknown>` 词法指纹棘轮。
//
// 负例留证 2026-12-07：在临时测试树中注入 4 类 `unknown` 强转（`as unknown` / `as (unknown)` /
// `as string | unknown` / `<unknown>x`）及「代码已删除但基线未清理」的过期条目均必红；精确匹配基线且不含
// 字符串/泛型误伤时必绿。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countUnknownCasts,
  findUnknownCasts,
  UNKNOWN_CASTS_BASELINE_PATH,
  verifyNoUnknownCasts,
} from '../../../checks/lib/repo/no-unknown-casts.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('no-unknown-casts：tests/**/*.ts{,x} 严格维持 13 处冻结基线，零新增且无过期条目', () => {
  const count = verifyNoUnknownCasts(ROOT);
  assert.equal(count, 13, `tests/**/*.ts 冻结 ` + '`as unknown`' + ` 计数应为 13，实得 ${count}`);
});

test('no-unknown-casts 负控与正控自证：四类强转与过期基线必红，字符/容器泛型不误报', () => {
  const benign = findUnknownCasts(
    'tests/demo/benign.ts',
    [
      'export type Box = Promise<unknown>;',
      'export const hint = "x as unknown as string";',
      '// comment: x as unknown',
      'export const rec: Record<string, unknown> = {};',
    ].join('\n'),
  );
  assert.deepEqual(benign, [], '注释、字符串与容器泛型 Promise<unknown> 不得误判');

  const scratch = mkdtempSync(join(tmpdir(), 'no-unknown-casts-'));
  try {
    const write = (rel, text) => {
      const abs = join(scratch, rel);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text, 'utf8');
    };
    const recordedCode = 'export const frozen = (x: object) => (x as unknown as { ok: boolean }).ok;\n';
    write('tests/demo/frozen.ts', recordedCode);
    const initialBaseline = countUnknownCasts(findUnknownCasts('tests/demo/frozen.ts', recordedCode));
    write(UNKNOWN_CASTS_BASELINE_PATH, `${JSON.stringify(initialBaseline, null, 2)}\n`);
    assert.equal(verifyNoUnknownCasts(scratch), 1, '匹配冻结基线应通过');

    // 负控 1：新增五类 unknown 强转（as unknown / 括号 / 联合 / 交叉 / 尖括号）均逐一被检出并阻断
    const badText = [
      'export const a = (v: number) => v as unknown as string;',
      'export const b = (v: number) => v as (unknown);',
      'export const c = (v: number) => v as string | unknown;',
      'export const d = (v: number) => v as string & unknown;',
      'export const e = (v: number) => (<unknown>v) as string;',
    ].join('\n');
    assert.equal(findUnknownCasts('tests/demo/bad.ts', badText).length, 5, '五类 unknown 断言形态必须逐一精确命中');
    write('tests/demo/bad.ts', badText);
    assert.throws(() => verifyNoUnknownCasts(scratch), /禁止在 tests\/\*\*\/\*\.ts 新增/, '新增 4 类 unknown 强转必须红');

    // 清理坏文件，验证负控 2：源码已删强转但基线未 --prune 清理 → 必红；--prune 后 → 绿
    write('tests/demo/bad.ts', 'export const ok = 1;\n');
    write('tests/demo/frozen.ts', 'export const frozen = (x: { ok: boolean }) => x.ok;\n');
    assert.throws(() => verifyNoUnknownCasts(scratch), /已消减的强转须从/, '过期基线未清理必须红');

    assert.equal(verifyNoUnknownCasts(scratch, true), 0, '--prune 后应自动修剪并通过');
    const prunedJson = JSON.parse(readFileSync(join(scratch, UNKNOWN_CASTS_BASELINE_PATH), 'utf8'));
    assert.deepEqual(prunedJson, {}, '--prune 后基线应清空');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
