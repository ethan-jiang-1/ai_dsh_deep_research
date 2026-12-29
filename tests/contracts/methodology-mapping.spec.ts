// L3 领域面判据 1 / 判据 4 的机械面（2026-10-28 评分轮 Phase A）。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PRESETS = join(ROOT, 'packages', 'deep-research-pack', 'presets')
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')
function skillsOnDisk() {
  const out: Array<{ name: string; role: string; dir: string }> = []
  for (const role of readdirSync(PRESETS)) {
    const dir = join(PRESETS, role, 'skills')
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir)) {
      if (existsSync(join(dir, name, 'SKILL.md'))) out.push({ name, role, dir: join(dir, name) })
    }
  }
  return out
}
test('L3-1：六个生命周期环节在映射表里各有落点行', () => {
  const text = read('docs/contracts/methodology-mapping.md')
  const stages = ['立项对齐', '广度侦察', '深度挖掘', '综合写作', '质量把关', '审阅交付']
  const rows = text.split('\n').filter(l => l.startsWith('|'))
  assert.ok(rows.length >= 10, `映射表行数异常少（${rows.length}）——防空语料`)
  const missing = stages.filter(stage => !rows.some(row => row.includes(stage)))
  assert.deepEqual(missing, [], `映射表缺生命周期环节的落点行：${missing.join('、')}`)
})
test('L3-1：盘上每个角色 skill 都在映射表登记了落点（新 skill 不登记 = 红）', () => {
  const text = read('docs/contracts/methodology-mapping.md')
  const skills = skillsOnDisk()
  assert.ok(skills.length >= 8, `防空语料：盘上 skill 过少（${skills.length}）`)
  const missing = skills.filter(s => !text.includes(`\`${s.name}\``) && !text.includes(s.name))
    .map(s => `${s.role}/${s.name}`)
  assert.deepEqual(missing, [],
    `以下 skill 在 L3 映射表里没有落点（判据 1 要求每个环节的载体可追溯）：${missing.join('、')}`
    + '——若它是新机制，补一行"codex 环节 / 本插件载体 / 状态"；若它属既有环节，把名字写进该行的载体列')
})
test('L3-4：信噪比三机制写在角色 skill 里（不是只写在设计文档里）', () => {
  const scout = read('packages/deep-research-pack/presets/scout/skills/lead-mapping/SKILL.md')
  const analyst = read('packages/deep-research-pack/presets/analyst/skills/evidence-extraction/SKILL.md')
  assert.ok(/A[–-]D/.test(scout) && scout.includes('分级'), 'scout 的 lead-mapping 缺来源质量分级（A–D）')
  assert.ok(analyst.includes('交叉验证'), 'analyst 的 evidence-extraction 缺多源交叉验证')
  assert.ok(analyst.includes('反例'), 'analyst 的 evidence-extraction 缺反例纪律')
  const map = read('docs/contracts/methodology-mapping.md')
  assert.ok(map.includes('信噪比'), 'contracts/methodology-mapping.md 未承载判据 4 的信噪比策略说明')
})
