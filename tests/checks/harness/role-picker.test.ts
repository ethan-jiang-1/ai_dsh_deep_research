// role-picker.test.ts — 角色选择器判据对照真实 presets/ 清单（BUG-292 / 295，R4 升级为 canonical）。
//
// 负例留证 2026-11-18：BUG-292 / BUG-295——缺 Method Editor / 四角色不连续 / 少于四个 → 红；真实 presets/ 序列 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolePickerIssues } from '../../../checks/lib/harness/cockpit-smoke-predicates.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PRESETS_DIR = join(ROOT, 'packages', 'deep-research-pack', 'presets')

function parsePresetOrderAndName(text: string): { id: string; name: string; order: number } {
  const idMatch = /^\s*id:\s*([a-z-]+)\s*$/m.exec(text)
  const nameMatch = /^\s*name:\s*([^'\n]+)\s*$/m.exec(text.replace(/name:\s*'@deepseek-ai\/[^']+'/g, ''))
  const orderMatch = /^\s*order:\s*(\d+)\s*$/m.exec(text)
  return {
    id: idMatch?.[1] ?? '',
    name: nameMatch?.[1]?.trim() ?? '',
    order: Number(orderMatch?.[1] ?? 999),
  }
}

test('角色选择器：与盘上 presets/ 解析出的真实标题序列对齐 + BUG-292/295 退化拦截', () => {
  const presets = readdirSync(PRESETS_DIR)
    .filter(f => f.endsWith('.patch.yml'))
    .map(f => parsePresetOrderAndName(readFileSync(join(PRESETS_DIR, f), 'utf8')))
    .sort((a, b) => a.order - b.order)
  const titles = presets.map(p => p.name)
  assert.equal(titles.length, 5)
  assert.deepEqual(rolePickerIssues(titles), [])
  assert.ok(rolePickerIssues(titles.filter(t => t !== 'Method Editor')).some(i => i.includes('Method Editor')))
  assert.ok(rolePickerIssues([titles[0], 'Other', ...titles.slice(1)]).some(i => i.includes('不连续')))
  assert.deepEqual(rolePickerIssues([]), ['角色选择器点开后零 preset'])
})
