// client-vocab.test.ts — V7 客户端中文词典禁止词门禁的判据矩阵与真仓不变量（keyless）。
// 判据本体住在 `checks/lib/repo/client-vocab.ts`；门禁主体 = `checks/verify/gates/b-pack-vocab.ts`
// 的 `runClientVocab`（注入反证 = gates.e2e 的 `client-vocab-banned-zh` 案例）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BANNED_CLIENT_EN_VOCAB, BANNED_CLIENT_ZH_VOCAB, findBannedClientVocab } from '../../../checks/lib/repo/client-vocab.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

test('client-vocab：真仓 src/client/locales/zh*.ts 全量清扫，零退役禁用词', () => {
  const localesDir = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client', 'locales')
  const zhFiles = readdirSync(localesDir).filter(name => /^zh.*\.ts$/.test(name)).sort()
  assert.ok(zhFiles.length >= 4, `防空语料：应至少包含 4 份中文词典，实际 ${zhFiles.join(', ')}`)

  for (const name of zhFiles) {
    const abs = join(localesDir, name)
    const hits = findBannedClientVocab(readFileSync(abs, 'utf8'), name)
    assert.deepEqual(hits, [], `${name} 不得包含已退役禁用词：${JSON.stringify(hits)}`)
  }
})

test('client-vocab：真仓 en*.ts 与 src/client/**/*.tsx 全量清扫，零英文废弃词与 UI 模板回潮', () => {
  const clientDir = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) return walk(abs)
    if (/^en.*\.ts$/.test(entry.name) || entry.name.endsWith('.tsx')) return [abs]
    return []
  })
  const files = walk(clientDir)
  assert.ok(files.length >= 10, `防空语料：应至少扫描 10 份 en*.ts / tsx，实际 ${files.length}`)
  for (const abs of files) {
    const rel = abs.slice(ROOT.length + 1)
    const hits = findBannedClientVocab(readFileSync(abs, 'utf8'), abs)
    assert.deepEqual(hits, [], `${rel} 不得包含 V7 废弃词：${JSON.stringify(hits)}`)
  }
  const enSample = findBannedClientVocab("export const x = 'Methods & Preferences'\n", 'en-cockpit.ts')
  assert.equal(enSample.length, 1)
  assert.equal(enSample[0]?.term, BANNED_CLIENT_EN_VOCAB.find(term => term === 'methods & preferences'))
  assert.ok(BANNED_CLIENT_EN_VOCAB.length >= 4)
})

test('client-vocab：11 类禁用词在单引号、双引号与模板字符串中全部命中，注释与合规新词保持静默', () => {
  for (const term of BANNED_CLIENT_ZH_VOCAB) {
    const single = findBannedClientVocab(`export const x = { label: '入口：${term}' }\n`)
    assert.equal(single.length, 1, `单引号应命中 ${term}`)
    assert.equal(single[0]?.term, term)
    assert.equal(single[0]?.line, 1)

    const templ = findBannedClientVocab(`export const y = \`前缀 \${name} ${term} 后缀\`\n`)
    assert.equal(templ.length, 1, `模板字符串应命中 ${term}`)
    assert.equal(templ[0]?.term, term)
  }

  const clean = [
    '// 说明注释：历史词汇如研究工作台/打法/透镜/智库/自动托管在 V7 已全部退役',
    '/* 块注释：不再使用研究偏好、研究资料、研究库、方法与归档、项目默认、研究默认 */',
    'export const ok = {',
    "  hub: '方法与档案',",
    "  defaults: '开题默认',",
    "  sameTopic: '同题默认偏好（同题优先）',",
    "  method: '研究方法与内置方法',",
    "  lens: '8 种内置分析视角参考',",
    "  archives: '全部档案 ›',",
    '}',
  ].join('\n')
  assert.deepEqual(findBannedClientVocab(clean), [])
})
