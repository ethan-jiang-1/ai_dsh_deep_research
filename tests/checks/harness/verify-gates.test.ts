// verify-gates.test.ts — 门禁自测面的静态契约
// 真执行体 = checks/smoke/gates.e2e.ts；案例表 = checks/lib/harness/gates-cases.ts。
// 负例留证 2026-11-14：BUG-016 / BUG-166——md-links-untracked 与 note-tree 隐藏目录/点文件配对须常驻在场。
// 负例留证 2026-11-16：BUG-197——repo-conventions-dev-hook-path 常驻在场。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CASES, CONTROLS, NO_CASE_GATES } from '../../../checks/lib/harness/gates-cases.ts'

const here = (p: string): URL => new URL(p, import.meta.url)
const verifySrc = readFileSync(here('../../../checks/verify/context.ts'), 'utf8')
const gatesMatch = verifySrc.match(/const gates = \[([^\]]+)\]/)
assert.ok(gatesMatch !== null && gatesMatch[1] !== undefined, 'context.ts 的 gates 数组不可解析')
const gatesArray = gatesMatch[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean)

test('gates.e2e 案例表非空且形状完整（id 唯一 + gate 字符串 + mutate 函数）', () => {
  assert.ok(CASES.length > 0, '案例表为空（防空语料）')
  for (const c of CASES) {
    assert.equal(typeof c.id, 'string', `案例缺 id：${JSON.stringify(c).slice(0, 80)}`)
    assert.ok(c.id.length > 0, '案例 id 为空串')
    assert.equal(typeof c.gate, 'string', `案例 ${c.id} 缺 gate 名`)
    assert.equal(typeof c.mutate, 'function', `案例 ${c.id} 缺 mutate 注入函数`)
  }
  assert.equal(new Set(CASES.map(c => c.id)).size, CASES.length, '案例 id 重复')
})

test('current backlog and merged gates are registered; retired gates stay gone', () => {
  assert.equal(gatesArray.length, 45, `L0 门禁数应为 45（Wave 1 减负 + content-integrity + module-entrypoint-graph），实得 ${gatesArray.length}`)
  assert.ok(gatesArray.includes('content-integrity'))
  assert.ok(gatesArray.includes('module-entrypoint-graph'))
  assert.ok(gatesArray.includes('no-wide-suppress'))
  assert.ok(gatesArray.includes('note-integrity'))
  assert.ok(gatesArray.includes('docs-reference-fresh'))
  for (const retired of [
    'plans-liveness', 'proposal-scheduled', 'queue-pointer-live',
    'archived-note-pointer', 'count-free', 'doc-now-only', 'surface-claims',
    'cockpit-doc-registry', 'lint-rule-fingerprint', 'readme-shape', 'release-vocab',
    'note-tree', 'note-format', 'note-status', 'note-seal', 'note-graduation-rewrite', 'note-owner', 'proposed-pointer-live',
    'pin-agreement', 'align-ledger', 'discipline-na-trigger', 'discipline-state-vocab',
    'probe-registry', 'guard-red-record', 'gate-ledger-sync', 'test-placement', 'entry-chain',
    'backlog-liveness', 'staged-change-pairing',
  ]) {
    assert.ok(!gatesArray.includes(retired), `已退役门禁 ${retired} 不得留在 context.ts gates`)
  }
  assert.ok(!verifySrc.includes('queueSection'), '入口链不得读取仓级 queue')
  assert.ok(CONTROLS.some(c => c.id === 'note-tree-dot-store'))
})

test('每个案例门禁都真实存在于 context.ts gates 数组（改名/退役未跟案例 = 红）', () => {
  for (const c of CASES) {
    assert.ok(gatesArray.includes(c.gate), `案例门禁 ${c.gate} 不在 context.ts gates 数组`)
  }
})

test('覆盖缺口恰为 NO_CASE_GATES 登记的结构性例外（新增门禁不带案例 = 红）', () => {
  const covered = new Set(CASES.map(c => c.gate))
  const uncovered = gatesArray.filter(g => !covered.has(g)).sort()
  const registered = NO_CASE_GATES.map(e => e.gate).sort()
  assert.deepEqual(uncovered, registered, `覆盖缺口与 NO_CASE_GATES 不一致——未覆盖：${uncovered.join(', ')}；登记：${registered.join(', ')}`)
  for (const entry of NO_CASE_GATES) {
    assert.ok(gatesArray.includes(entry.gate), `NO_CASE_GATES 里的 ${entry.gate} 已不在 gates 数组`)
    assert.ok(entry.reason.length >= 10, `${entry.gate} 缺结构性例外理由`)
  }
  assert.ok(gatesArray.length > 0 && CASES.length > 0, '防空语料：gates 数组或案例表为空')
})

test('事故回归注入与正向控制常驻在场：未跟踪链接 / 隐藏目录树深 / tools/hooks 扫描（BUG-016 / BUG-166 / BUG-197）', () => {
  const caseIds = new Set(CASES.map(c => c.id))
  const controlIds = new Set(CONTROLS.map(c => c.id))
  assert.ok(caseIds.has('md-links-untracked'), 'BUG-016：缺 md-links-untracked 注入案例')
  assert.ok(caseIds.has('note-tree-hidden-dir'), 'BUG-166：缺 note-tree-hidden-dir 隐藏目录注入案例')
  assert.ok(caseIds.has('note-tree-hidden-note-file'), 'BUG-166：缺 note-tree-hidden-note-file 隐藏文件注入案例')
  assert.ok(controlIds.has('note-tree-dot-store'), 'BUG-166：缺 note-tree-dot-store 点文件忽略控制')
  assert.ok(caseIds.has('repo-conventions-dev-hook-path'), 'BUG-197：缺 tools/hooks 注入案例')
})
