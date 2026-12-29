// client-locale.spec.ts — 驾驶舱 chrome 文案走 locale，不写死中文（2026-11-03 审计 D7-4）。
//
// 背景：页签标题/guide 描述/活标题曾硬编码中文，英文界面仍是中文。现在 chrome 文案统一走
// `locales.ts` 的 zh/en 字典（`ctx.locale.register` + `t()`）；本测试钉两件事：
//   ① zh/en 键集完全一致（新增文案漏翻 = 红）；
//   ② index.ts 不再出现 `title: () => '…'` / `description: () => '…'` 字面量（回退即红）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { zhCockpit } from '../../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts'
import { enCockpit } from '../../../../packages/deep-research-pack/src/client/locales/en-cockpit.ts'
import { zhV55 } from '../../../../packages/deep-research-pack/src/client/locales/zh-v55.ts'
import { enV55 } from '../../../../packages/deep-research-pack/src/client/locales/en-v55.ts'
import {
  AGENT_PRESET_LOCALE_NS,
  agentPresetFallbackEn,
  agentPresetFallbackZh,
} from '../../../../packages/deep-research-pack/src/client/locales/preset-fallback.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const INDEX = readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'src', 'client', 'apply.ts'), 'utf8')

test('locale 字典：zh 与 en 键集一致，无空值', () => {
  assert.equal(AGENT_PRESET_LOCALE_NS, 'settings.agentPreset')
  assert.deepEqual(Object.keys(agentPresetFallbackEn).sort(), Object.keys(agentPresetFallbackZh).sort(), 'preset-fallback 键集必须一致')
  for (const [k, v] of Object.entries(agentPresetFallbackEn)) {
    assert.doesNotMatch(v, /[\u4e00-\u9fff]/, `agentPresetFallbackEn.${k} 不得含中文`)
  }
  assert.deepEqual(Object.keys(enCockpit).sort(), Object.keys(zhCockpit).sort(), 'zhCockpit/enCockpit 键集必须一致')
  assert.deepEqual(Object.keys(enV55).sort(), Object.keys(zhV55).sort(), 'zhV55/enV55 键集必须一致')
  for (const [k, v] of Object.entries(enV55)) {
    assert.doesNotMatch(v, /[\u4e00-\u9fff]/, `enV55.${k} 不得含中文`)
  }
  const zhKeys = Object.keys(zh).sort()
  const enKeys = Object.keys(en).sort()
  assert.ok(zhKeys.length >= 50, `防空语料：字典只有 ${zhKeys.length} 个键`)
  assert.deepEqual(enKeys, zhKeys, 'zh/en 键集不一致——新增文案漏翻')
  for (const [key, value] of Object.entries(zh)) {
    assert.equal(typeof value, 'string')
    assert.ok(value.trim() !== '', `zh.${key} 为空`)
  }
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, 'string')
    assert.ok(value.trim() !== '', `en.${key} 为空`)
  }
})

test('驾驶舱 chrome：页签标题/guide 描述不再写死字面量（走 t()）', () => {
  assert.ok(INDEX.includes('locale.register(\'deepResearchPack\''), 'index.ts 未注册 deepResearchPack 字典')
  const offenders: string[] = []
  for (const m of INDEX.matchAll(/^\s*(title|description): \(\) => '([^']*)'/gm)) offenders.push(`${m[1]}: '${m[2]}'`)
  assert.deepEqual(offenders, [], `发现写死的 chrome 文案（改用 t('key')）：${offenders.join('、')}`)
  for (const key of ['tabStatus', 'tabFinal', 'tabEvidence']) {
    assert.ok(INDEX.includes(`t('${key}')`), `index.ts 未使用 locale 键 ${key}`)
  }
  const STATUS_TAB = readFileSync(new URL('../../../../packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx', import.meta.url), 'utf8')
  assert.ok(STATUS_TAB.includes("t('tabStatusPending')"), 'ResearchStatusTitle 未使用响应式 locale 键 tabStatusPending（BUG-475）')
})

// 负例留证 2026-11-27：BUG-455——纯文本 UI 字典项混入原始 **...** Markdown 语法，页面直接渲染星号。
// 红配方：在 zh/en 任意纯文本词条写入 **加粗** 或把 configMethodHint 改回仅提会话顶部 tab → 本例红。
test('BUG-455 locale 字典：UI 文案不含原始 Markdown 加粗星号，configMethodHint 同步指引方法与档案入口', () => {
  for (const [lang, dict] of [['zh', zh], ['en', en]] as const) {
    for (const [key, value] of Object.entries(dict)) {
      assert.doesNotMatch(value, /\*\*[^*]+\*\*/, `${lang}.${key} 不得包含原始 Markdown **...** 语法：${value}`)
    }
  }
  assert.match(zh.configMethodHint, /方法与档案/, 'zh.configMethodHint 应提示方法与档案方法库入口')
  assert.match(en.configMethodHint, /Methods & Archive/, 'en.configMethodHint 应提示 Methods & Archive 方法库入口')
})

// 负例留证 2026-12-09：BUG-753 / BUG-758 / BUG-759 / BUG-767 — 交付胶囊文案、窄栏短标签与短页签标题。
test('BUG-753 / BUG-758 / BUG-759 / BUG-767 locale 短标签与交付胶囊文案一致性', () => {
  assert.match(zh.pillHoverDelivered, /终稿/)
  assert.doesNotMatch(zh.pillHoverDelivered, /简报/)
  assert.match(en.pillHoverDelivered, /final report/)
  assert.equal(en.finalTabReaderShort, 'Read')
  assert.equal(en.finalTabAuditShort, 'Audit')
  assert.equal(en.statusViewOverview, 'Progress')
  assert.equal(en.statusViewGraph, 'Graph')
  assert.equal(en.tabStatusShort, 'Info')
  assert.match(INDEX, /tabStatusShort/)
  assert.match(INDEX, /innerWidth < 480/)
})
