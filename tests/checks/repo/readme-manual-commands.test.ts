#!/usr/bin/env node
// readme-manual-commands — README 的最短路径命令必须与用户实际拿到的安装手册同源。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')
const dshCommands = (text: string): string[] => text.split('\n')
  .map(line => line.trim())
  .filter(line => /^dsh\s/.test(line))
  .map(line => line.replace(/\s+#.*$/, ''))
test('README 的最短路径命令与 _dist/安装手册.md 同源', () => {
  const readmeText = read('README.md')
  const manualText = read('_dist/安装手册.md')
  const readme = dshCommands(readmeText)
  const manual = new Set(dshCommands(manualText))
  assert.ok(readme.length >= 3, `README 只有 ${readme.length} 条 dsh 命令——最短路径应含建 profile / 装包 / 启动（防空）`)
  assert.ok(manual.size >= 3, '安装手册缺 dsh 命令——生成物与源模板对不上，先跑 node tools/release/export-dist.ts')
  for (const command of readme) {
    assert.ok(manual.has(command), `README 的命令不在 _dist/安装手册.md：${command}\n—— 两处必须逐字一致；改一条就同 diff 改另一条（源 = tools/release/product-manual.md，记得重导出）`)
  }
  if (readme.some(command => command.includes('$DSH_VER'))) {
    assert.ok(readmeText.includes('DSH_VER="$(dsh --version)"'), 'README 的团队能力版本赋值行缺席——`@$DSH_VER` 会装成空版本')
    assert.ok(manualText.includes('DSH_VER="$(dsh --version)"'), '安装手册的团队能力版本赋值行缺席——同一空版本陷阱')
  }
})
