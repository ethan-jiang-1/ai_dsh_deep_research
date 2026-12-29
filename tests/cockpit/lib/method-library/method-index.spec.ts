// method-index.spec.ts — 统一 Tier 1 开题轻索引（内置 5 + 自建方法）与 canonical skill presets 对齐及 token 预算回归。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { METHOD_PRESETS_SKILL_PATH, methodPresetsFromSkillFile } from '../../../../checks/lib/test-infra/method-presets.ts'
import { buildUnifiedMethodIndex, formatUnifiedMethodIndex } from '../../../../packages/deep-research-pack/src/lib/method-library/method-index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

test('buildUnifiedMethodIndex：合并 canonical skill 内置 5 条 + 工作区自建方法与路由头', () => {
  const canonical = methodPresetsFromSkillFile(join(ROOT, METHOD_PRESETS_SKILL_PATH))
  const lib = [
    '## 云定价选型（2026-12-15，对话）〔默认偏好〕',
    '- 一句话: 比对公有云与第三方报价的隐藏费用',
    '- 何时用: 适用 2+ 供应商选型对比；不用于单一公司财报',
    '- 找来源: 官方价目表',
    '- 怎么核实: 同单位复算',
    '- 报告怎么写: 矩阵',
    '- 不承诺: 不预测涨价',
    '',
    '## 老四字段旧条目（2026-10-18，用户）',
    '- 找来源: 官网与财报优先核实核心数据指标',
    '- 怎么核实: 双源交叉',
    '- 报告怎么写: 简报',
    '- 不承诺: 不猜未披露',
  ].join('\n')

  const entries = buildUnifiedMethodIndex(lib)
  assert.equal(entries.length, canonical.length + 2)
  assert.deepEqual(
    entries.slice(0, canonical.length).map(e => e.name),
    canonical.map(c => c.name),
  )
  assert.equal(entries.slice(0, 5).every(e => e.kind === 'builtin'), true)
  assert.equal(entries[5]?.kind, 'custom')
  assert.equal(entries[5]?.isDefault, true)
  assert.equal(entries[5]?.summary, '比对公有云与第三方报价的隐藏费用')
  assert.equal(entries[5]?.whenToUse, '适用 2+ 供应商选型对比；不用于单一公司财报')
  assert.equal(entries[6]?.whenToUse, null)
  assert.equal(entries[6]?.summary, '官网与财报优先核实核心数据指标')

  const formatted = formatUnifiedMethodIndex(entries)
  assert.match(formatted, /共 7 条/)
  assert.match(formatted, /- 云定价选型\[工作区 · 同题默认偏好\]: 比对公有云与第三方报价的隐藏费用｜何时用: 适用 2\+ 供应商选型对比/)
  assert.match(formatted, /- 老四字段旧条目\[工作区\]: 官网与财报优先核实核心数据指标/)
})

test('30 条方法规模预算：formatUnifiedMethodIndex 固定字符预算 < 1,000 tokens 近似上限', () => {
  const customBlocks: string[] = []
  for (let i = 1; i <= 25; i += 1) {
    customBlocks.push([
      `## 自定义方法-${i}（2026-12-15，对话）${i === 1 ? '〔默认偏好〕' : ''}`,
      `- 一句话: 用统一口径核查第 ${i} 类研究问题并输出可溯源依据与风险边界说明`,
      `- 何时用: 适用第 ${i} 类多源对比或合规审计题型；不适用无公开数据猜测题`,
      '- 找来源: 官方一手文档优先',
      '- 怎么核实: 交叉复核',
      '- 报告怎么写: 结构化简报',
      '- 不承诺: 不超越公开边界',
    ].join('\n'))
  }
  const entries = buildUnifiedMethodIndex(customBlocks.join('\n\n'))
  assert.equal(entries.length, 30)
  const text = formatUnifiedMethodIndex(entries)
  // CJK + ASCII mixed heuristic: characters <= 1800 and conservative token estimate (CJK chars + whitespace/symbol groups) < 1000.
  const cjkChars = (text.match(/[\u4e00-\u9fff]/g) ?? []).length
  const nonCjkTokens = text.replace(/[\u4e00-\u9fff]/g, ' ').trim().split(/\s+/).filter(Boolean).length
  const conservativeTokens = Math.ceil(cjkChars * 0.65) + nonCjkTokens
  assert.ok(conservativeTokens < 1000, `30 条轻索引保守 token 估算=${conservativeTokens} 不得超过 1,000`)
})

test('V7 畸形或空 Tier 1 路由头不破坏 4 字段解析，buildUnifiedMethodIndex 与 formatUnifiedMethodIndex 安全降级', () => {
  const lib = [
    '## 空路由头条目（2026-12-15，用户）',
    '- 一句话:',
    '- 何时用:   ',
    '- 找来源: 官方一手文档优先',
    '- 怎么核实: 交叉核对',
    '- 报告怎么写: 简报',
    '- 不承诺: 不猜测',
    '',
    '## 非标准冒号变体（2026-12-15，用户）',
    '- 一句话：   用全角冒号写一句定位   ',
    '- 何时用：适用厂商比较  ',
    '- 找来源：官方公告',
    '- 怎么核实：双源互证',
    '- 报告怎么写：对比表',
    '- 不承诺：不做投资建议',
  ].join('\n')

  const entries = buildUnifiedMethodIndex(lib)
  const emptyEntry = entries.find(e => e.name === '空路由头条目')
  const fullwidthEntry = entries.find(e => e.name === '非标准冒号变体')
  assert.equal(emptyEntry?.summary, '官方一手文档优先')
  assert.equal(emptyEntry?.whenToUse, null)
  assert.equal(fullwidthEntry?.summary, '用全角冒号写一句定位')
  assert.equal(fullwidthEntry?.whenToUse, '适用厂商比较')
  assert.doesNotThrow(() => formatUnifiedMethodIndex(entries))
})
