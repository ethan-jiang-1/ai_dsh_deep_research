// method-presets-contract.spec.ts — 内置打法全链路机械对钉（keyless，单一真源 = research-brief skill）。
//
// 负例留证（先红后绿实测，2026-12-13）：
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { METHOD_PRESETS } from '../../../checks/lib/gates/protocol-core.ts'
import { METHOD_PRESETS_SKILL_PATH, methodPresetsFromSkillFile } from '../../../checks/lib/test-infra/method-presets.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const CANONICAL_NAMES = methodPresetsFromSkillFile(join(ROOT, METHOD_PRESETS_SKILL_PATH)).map(p => p.name)
test('内置打法 ①：run 门闭集 METHOD_PRESETS 与 research-brief 方法预设表逐名逐序一致', () => {
  assert.ok(CANONICAL_NAMES.length >= 5, `防空语料：解析到内置打法过少（${CANONICAL_NAMES.length}）`)
  assert.deepEqual(
    METHOD_PRESETS,
    CANONICAL_NAMES,
    'checks/lib/gates/protocol-core.ts METHOD_PRESETS 与 research-brief 方法预设表漂移',
  )
})
test('内置打法 ②：critic adversarial-review §4 逐条覆盖全部内置打法的「不兑现可观察形态」', () => {
  const criticSkill = readFileSync(join(PACK, 'presets', 'critic', 'skills', 'adversarial-review', 'SKILL.md'), 'utf8')
  const match = /### 4\. 方法承诺核查[\s\S]*?(?=\n### 4b\.)/.exec(criticSkill)
  assert.ok(match !== null, 'adversarial-review/SKILL.md 缺 ### 4. 方法承诺核查 节')
  const section4 = match[0]
  const bullets = [...section4.matchAll(/^\s*-\s+\*\*([^*]+)\*\*[：:]/gm)]
    .map(m => m[1]?.trim() ?? '')
    .filter(name => name !== '' && !name.includes('内置打法不兑现'))
  const missing = CANONICAL_NAMES.filter(name => !bullets.includes(name))
  const extra = bullets.filter(name => !CANONICAL_NAMES.includes(name))
  assert.deepEqual(missing, [], `critic §4 缺内置打法不兑现形态：${missing.join(', ')}`)
  assert.deepEqual(extra, [], `critic §4 存在未知内置打法条目：${extra.join(', ')}`)
})
test('内置打法 ③：run 模板 question.md 与 protocol.json 方法枚举与真源一致', () => {
  const question = readFileSync(join(PACK, 'content', 'templates', 'run', 'question.md'), 'utf8')
  const qAdoptLine = /^-\s*采用:\s*<([^>]+)>/m.exec(question)?.[1]
  assert.ok(qAdoptLine !== undefined, 'content/templates/run/question.md 缺 `- 采用: <…>` 枚举占位')
  const qOptions = qAdoptLine.split('|').map(s => s.trim()).filter(Boolean)
  const qPresetParts = qOptions.filter(opt => !opt.startsWith('自动采用') && !opt.startsWith('用户自定义'))
  assert.deepEqual(qPresetParts, CANONICAL_NAMES, 'question.md 模板 `- 采用:` 内置打法枚举与真源不一致')
  const protocolRaw = JSON.parse(readFileSync(join(PACK, 'content', 'templates', 'run', 'protocol.json'), 'utf8')) as {
    method?: { id?: unknown }
  }
  const protoId = typeof protocolRaw.method?.id === 'string' ? protocolRaw.method.id : ''
  const protoMatch = /^<([^>]+)>$/.exec(protoId)
  assert.ok(protoMatch !== null && protoMatch[1] !== undefined, 'content/templates/run/protocol.json method.id 须为 `<…>` 枚举占位')
  const protoParts = protoMatch[1].split('|').map(s => s.trim()).filter(s => s !== '' && !s.startsWith('用户自定义'))
  assert.deepEqual(protoParts, CANONICAL_NAMES, 'protocol.json 模板 method.id 内置打法枚举与真源不一致')
})
