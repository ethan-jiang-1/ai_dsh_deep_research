// method-library-selection.spec.ts — 方法库选区样式不得静默失效（BUG-047 的机械守卫）。
//
// 负例留证 2026-11-11：BUG-047——修复前同一条扫描命中 9 处（MethodLibraryView.tsx:408/426 各 2 个
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { LibraryRow } from '../../../../packages/deep-research-pack/src/client/method-library/views.tsx'
import { libraryRowStyle } from '../../../../packages/deep-research-pack/src/client/method-library/styles.ts'
const CLIENT_ROOT = fileURLToPath(new URL('../../../../packages/deep-research-pack/src/client/', import.meta.url))
const VAR_ALPHA = /var\(--[A-Za-z0-9-]+\)[0-9a-fA-F]{2}(?![0-9A-Za-z%-])/g
test('pack client 源码里不得出现 var(--…) 后拼十六进制 alpha（BUG-047）', () => {
  const hits: string[] = []
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) { walk(path); continue }
      if (!/\.(ts|tsx)$/.test(name)) continue
      const text = readFileSync(path, 'utf8')
      for (const match of text.matchAll(VAR_ALPHA)) {
        const line = text.slice(0, match.index).split('\n').length
        hits.push(`${path.slice(CLIENT_ROOT.length)}:${line} ${match[0]}`)
      }
    }
  }
  walk(CLIENT_ROOT)
  assert.deepEqual(hits, [], `这些 var()+alpha 拼接会被浏览器整条丢弃（BUG-047）：\n${hits.join('\n')}`)
})
test('选中行视觉：color-mix 半透明 + 左侧 accent bar；未选中不覆盖背景', () => {
  const selected = libraryRowStyle(true)
  assert.match(String(selected.background), /^color-mix\(in srgb, var\(--[A-Za-z0-9-]+\) \d+%, transparent\)$/, '选中底色必须走 color-mix（合法半透明）')
  assert.match(String(selected.borderColor), /^color-mix\(in srgb,/, '选中边线必须走 color-mix')
  assert.match(String(selected.boxShadow), /inset 3px 0 0 var\(--/, '选中行要有左侧 accent bar')
  assert.deepEqual(libraryRowStyle(false), {}, '未选中不得覆盖行背景（否则 hover 失效）')
})
test('条目行：选中态用 aria-current="true" 表达（视觉锚点），选中名加粗', () => {
  const render = (selected: boolean): string => renderToStaticMarkup(createElement(LibraryRow, {
    name: '领域地图', summary: '摸清谁在做什么', selected, t: key => key, onSelect() {},
  }))
  const selected = render(true)
  assert.match(selected, /data-method-library-row/)
  assert.match(selected, /aria-current="true"/)
  assert.match(selected, /font-weight:600/)
  assert.match(selected, /领域地图/)
  assert.match(selected, /摸清谁在做什么/)
  const plain = render(false)
  assert.ok(!plain.includes('aria-current'), '未选中行不得带 aria-current')
  assert.ok(!plain.includes('font-weight:600'), '未选中行名字不加粗')
})
