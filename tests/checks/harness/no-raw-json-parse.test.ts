// no-raw-json-parse.test.ts — 严格 JSON 棘轮及扫描范围的独立快速回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSON_RATCHET_ROOTS, jsonRatchetViolations, scanJsonParseRatchet } from '../../../checks/lib/harness/json-parse-ratchet.ts'

const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))

test('JSON 棘轮以提供的索引内容判定，覆盖基线、排除、合法与邻近输入', () => {
  const path = 'checks/lib/gates/a \n中.ts'
  assert.deepEqual(jsonRatchetViolations([]), [])
  assert.deepEqual(jsonRatchetViolations([{ path, text: 'JSON.parse(text)' }]), [`${path}: 1 > baseline 0`])
  assert.deepEqual(jsonRatchetViolations([{ path, text: 'JSON.parse(text)' }], { [path]: 1 }), [])
  assert.deepEqual(jsonRatchetViolations([{ path, text: 'parseStrictJson(text)' }]), [])
  assert.deepEqual(jsonRatchetViolations([{ path: 'checks/lib/shared/a.ts', text: 'JSON.parse(text)' }]), [])
  assert.deepEqual(jsonRatchetViolations([{ path: 'packages/deep-research-pack/src/lib/shared/json-strict.ts', text: 'JSON.parse(text)' }]), [])
  assert.deepEqual(jsonRatchetViolations([{ path: 'checks/lib/gates/json-strict.ts', text: 'JSON.parse(text)' }]), ['checks/lib/gates/json-strict.ts: 1 > baseline 0'])
})

test('no-raw-json-parse ratchet: 现有扫描范围不新增裸 JSON.parse', () => {
  assert.deepEqual(scanJsonParseRatchet(ROOT), [])
})

test.each(JSON_RATCHET_ROOTS)('no-raw-json-parse ratchet: %s 必须有非豁免源码', (emptyRoot) => {
  const root = mkdtempSync(join(tmpdir(), 'json-ratchet-empty-'))
  try {
    for (const dir of JSON_RATCHET_ROOTS) {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'README.md'), 'JSON.parse(text)')
      if (dir !== emptyRoot) writeFileSync(join(root, dir, 'sample.tsx'), 'parseStrictJson(text)')
    }
    if (emptyRoot === JSON_RATCHET_ROOTS[0]) {
      const ownerDir = join(root, emptyRoot, 'lib/shared')
      mkdirSync(ownerDir, { recursive: true })
      writeFileSync(join(ownerDir, 'json-strict.ts'), 'JSON.parse(text)')
    }
    assert.throws(() => scanJsonParseRatchet(root), error =>
      error instanceof Error && error.message.includes(emptyRoot) && error.message.includes('源码'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('no-raw-json-parse ratchet: 新增裸解析报红，基线和域外文件不误报', () => {
  const root = mkdtempSync(join(tmpdir(), 'json-ratchet-'))
  try {
    for (const dir of JSON_RATCHET_ROOTS) {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'safe.tsx'), 'parseStrictJson(text)')
      writeFileSync(join(root, dir, 'README.md'), 'JSON.parse(text)')
    }
    const target = join(root, JSON_RATCHET_ROOTS[2], 'sample.ts')
    writeFileSync(target, 'const x = parseStrictJson(text)')
    mkdirSync(join(root, 'checks/lib/shared'), { recursive: true })
    writeFileSync(join(root, 'checks/lib/shared/outside.ts'), 'JSON.parse(text)')
    assert.deepEqual(scanJsonParseRatchet(root), [])
    writeFileSync(target, 'JSON.parse(text)')
    assert.deepEqual(scanJsonParseRatchet(root), ['checks/lib/gates/sample.ts: 1 > baseline 0'])
    writeFileSync(target, 'JSON.parse(text); JSON.parse(text)')
    assert.deepEqual(scanJsonParseRatchet(root, { 'checks/lib/gates/sample.ts': 1 }), ['checks/lib/gates/sample.ts: 2 > baseline 1'])
    writeFileSync(target, 'parseStrictJson(text)')
    writeFileSync(join(root, 'checks/lib/gates/json-strict.ts'), 'JSON.parse(text)')
    assert.deepEqual(scanJsonParseRatchet(root), ['checks/lib/gates/json-strict.ts: 1 > baseline 0'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-25：BUG-1218 — JSON.parse 棘轮识别空白/注释/可选链/下标/Unicode 转义写法。
test('BUG-1218: JSON.parse ratchet counts whitespace/comment/optional-chain/bracket/unicode-escape spellings', () => {
  const variants = ['JSON .parse(s)', 'JSON.\nparse(s)', 'JSON?.parse(s)', 'JSON.parse?.(s)', "JSON['parse'](s)", 'JSON./*x*/parse(s)', 'JSON.p\\u0061rse(s)']
  for (const text of variants) {
    assert.deepEqual(jsonRatchetViolations([{ path: 'checks/lib/gates/example.ts', text }]), [
      'checks/lib/gates/example.ts: 1 > baseline 0',
    ], JSON.stringify(text))
  }
  assert.deepEqual(jsonRatchetViolations([{ path: 'checks/lib/gates/example.ts', text: 'parseStrictJson(s)' }]), [])
})
