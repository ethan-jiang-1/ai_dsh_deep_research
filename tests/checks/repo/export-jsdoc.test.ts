// export-jsdoc.test.mjs — package.json#exports 可达公开 API 的 JSDoc 完备性守卫（对齐 vendor/dsh verify-export-jsdoc.ts）。
//
// 负例留证 2026-12-07：在临时虚构 restrictedPackage 注入 4 类公开导出缺陷（缺 JSDoc 函数 / 缺 @param /
// 缺 @returns / 缺说明类型）必红；未从 exports 可达的内部导出与 Cordis 协议导出（name/inject/Config/apply）必绿。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectExportJsdocViolations } from '../../../checks/lib/repo/export-jsdoc.mjs';
import { parseJsDoc, parseTags } from '../../../checks/lib/repo/export-jsdoc-scan.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('packages/deep-research-pack：exports 可达的非协议公开导出均具备完整 JSDoc', () => {
  const violations = collectExportJsdocViolations(ROOT);
  assert.deepEqual(
    violations,
    [],
    `公开导出缺少完整 JSDoc（须含说明 prose、非豁免 @param、非 void @returns）：\n${violations.map((v) => `  ${v}`).join('\n')}`,
  );
});

test('export-jsdoc 负控与正控自证：可达缺文档必红，协议导出与未暴露内部导出不误报', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'export-jsdoc-'));
  try {
    const write = (rel, text) => {
      const abs = join(scratch, rel);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text, 'utf8');
    };

    write('packages/demo-pack/package.json', `${JSON.stringify({
      name: 'demo-pack',
      type: 'module',
      exports: {
        '.': {
          types: './lib/types/index.d.ts',
          default: './lib/index.js',
        },
      },
    }, null, 2)}\n`);

    // 1. 全绿正控（协议导出 + 完整文档的可达导出 + 未暴露的内部 helper）
    write('packages/demo-pack/src/internal.ts', [
      'export function internalUndocumented(x: number) { return x + 1 }',
    ].join('\n'));
    write('packages/demo-pack/src/public-api.ts', [
      '/** 公开状态类型。 */',
      'export type PublicState = "ok" | "fail"',
      '/**',
      ' * 公开计算函数。',
      ' * @param n - 输入计数。',
      ' * @returns 计算结果。',
      ' */',
      'export function publicHelper(n: number): number { return n * 2 }',
    ].join('\n'));
    write('packages/demo-pack/src/index.ts', [
      'export const name = "demo-pack"',
      'export const inject = [] as const',
      'export const Config = { debug: false }',
      'export function apply(): void {}',
      'export { publicHelper, type PublicState } from "./public-api.ts"',
    ].join('\n'));

    assert.deepEqual(collectExportJsdocViolations(scratch), [], '合规导出与未暴露内部导出应零违例');

    // 2. 负控：注入 4 类公开导出 JSDoc 缺陷（走 exports 重导出链路验证 reachability）
    write('packages/demo-pack/src/bad-api.ts', [
      'export type UndocumentedType = string',
      'export function noDoc(a: string): string { return a }',
      '/** 缺 param 说明。 */',
      'export function missingParam(x: string): void { void x }',
      '/**',
      ' * 缺 returns 说明。',
      ' * @param x - 输入。',
      ' */',
      'export function missingReturns(x: string): string { return x }',
    ].join('\n'));
    write('packages/demo-pack/src/index.ts', [
      'export const name = "demo-pack"',
      'export const inject = [] as const',
      'export function apply(): void {}',
      'export { noDoc, missingParam, missingReturns, type UndocumentedType } from "./bad-api.ts"',
    ].join('\n'));

    const bad = collectExportJsdocViolations(scratch);
    assert.equal(bad.length, 4, `应精确检出 4 条公开导出 JSDoc 缺陷，实得：\n${bad.join('\n')}`);
    assert.ok(bad.some((line) => line.includes("exported type 'UndocumentedType'") && line.includes('has no JSDoc')));
    assert.ok(bad.some((line) => line.includes("exported function 'noDoc'") && line.includes('has no JSDoc')));
    assert.ok(bad.some((line) => line.includes("exported function 'missingParam'") && line.includes('missing @param x')));
    assert.ok(bad.some((line) => line.includes("exported function 'missingReturns'") && line.includes('missing @returns')));

    // 3. 重导出可达性扩展负控（export * as Ns / export { default } / export { default as Alias } / 悬空 exports）
    write('packages/demo-pack/package.json', `${JSON.stringify({
      name: 'demo-pack',
      type: 'module',
      exports: {
        '.': { types: './lib/types/index.d.ts', default: './lib/index.js' },
        './missing': { default: './lib/missing.js' },
      },
    }, null, 2)}\n`);
    write('packages/demo-pack/src/ns.ts', 'export function nsUndoc(): number { return 1 }\n');
    write('packages/demo-pack/src/def-named.ts', 'const namedDef = (): number => 1\nexport default namedDef\n');
    write('packages/demo-pack/src/def-anon.ts', 'export default () => 1\n');
    write('packages/demo-pack/src/index.ts', [
      'export * as Ns from "./ns.ts"',
      'export { default } from "./def-named.ts"',
      'export { default as Alias } from "./def-anon.ts"',
    ].join('\n'));
    const reexportBad = collectExportJsdocViolations(scratch);
    assert.ok(reexportBad.some((line) => line.includes("exported function 'nsUndoc'") && line.includes('has no JSDoc')), 'export * as Ns 漏检');
    assert.ok(reexportBad.some((line) => line.includes("exported const 'namedDef'") && line.includes('has no JSDoc')), 'export { default } 转命名漏检');
    assert.ok(reexportBad.some((line) => line.includes('def-anon.ts') && line.includes('has no JSDoc')), 'export { default as Alias } 匿名 default 漏检');
    assert.ok(reexportBad.some((line) => line.includes('./lib/missing.js') && line.includes('无法映射到 src/')), '未解析 exports 目标必须红');

    const emptyDir = mkdtempSync(join(tmpdir(), 'export-jsdoc-empty-'));
    try {
      assert.throws(() => collectExportJsdocViolations(emptyDir), /防空语料假绿/, '空仓库根目录必须抛错');
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('export-jsdoc-scan：parseJsDoc 与 parseTags 正确解析描述、@mode、@param 与 @returns', () => {
  const raw = [
    '/**',
    ' * 汇总研究发现。',
    ' * @mode waterfall',
    ' * @param rows - 输入行。',
    ' * @param _unused - 内部参数。',
    ' * @returns 归并后的摘要。',
    ' */',
  ].join('\n');
  const parsed = parseJsDoc(raw);
  assert.equal(parsed.doc, '汇总研究发现。');
  assert.equal(parsed.mode, 'waterfall');
  const tags = parseTags(raw);
  assert.equal(tags.params.get('rows'), '输入行。');
  assert.equal(tags.params.get('_unused'), '内部参数。');
  assert.equal(tags.returns, '归并后的摘要。');
});
