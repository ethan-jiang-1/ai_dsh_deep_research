// settings-leak.test.ts — cockpit-locale S30 的消费级设置泄漏判据（BUG-1237）：只认独立 Shortcuts 标签行，不误伤 Interaction and shortcuts 分组。
// 负例留证 2026-12-25：BUG-1237——cockpit-locale S30 的裸 /Shortcuts/i 误伤通用设置分组「Interaction and shortcuts」→ 恒假红。
// 红配方：把 settingsLeakHits 的 Shortcuts 正则改回 /Shortcuts/i → 本文件第一条断言红（返回 ['Shortcuts']）；修后只认独立标签行。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { settingsLeakHits } from '../../../checks/lib/harness/cockpit-smoke-predicates.ts'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const GENERAL_LOCALE = join(ROOT, 'vendor', 'dsh', 'packages', 'client', 'ui-settings-general', 'src', 'client', 'locales.ts')

test('BUG-1237：Interaction and shortcuts 不是泄漏；独立 Shortcuts 行才是', () => {
  const localeSource = readFileSync(GENERAL_LOCALE, 'utf8')
  const interaction = /'general\.group\.interaction':\s*'([^']+)'/.exec(localeSource.split('\n').find(line => line.includes('Interaction and shortcuts')) ?? '')
  assert.ok(interaction !== null, 'vendor en 词典应含 Interaction and shortcuts')
  const interactionLabel = interaction[1]
  assert.ok(interactionLabel !== undefined, 'vendor en 词典 Interaction and shortcuts 值必须可读')
  assert.deepEqual(settingsLeakHits(interactionLabel), [], 'vendor 真实 en 分组标题不得被当成泄漏')
  assert.deepEqual(settingsLeakHits('General\nModels\nInteraction and shortcuts'), [])
  assert.deepEqual(settingsLeakHits('Settings\nShortcuts\nClose'), ['Shortcuts'])
  assert.deepEqual(settingsLeakHits('General\nModels'), [])
})

test('BUG-1237：其余旧设置页 / 开发者条目仍会被点名', () => {
  for (const [text, name] of [
    ['Agent presets', 'Agent presets'],
    ['Built-in plugins', 'Built-in plugins'],
    ['Session Log', 'Session Log'],
    ['Open configuration', 'Open configuration'],
    ['Show coding view', 'Show coding view'],
    ['Developer tools', 'Show coding view'],
  ] as const) assert.ok(settingsLeakHits(text).includes(name), `${text} 应命中 ${name}`)
})
