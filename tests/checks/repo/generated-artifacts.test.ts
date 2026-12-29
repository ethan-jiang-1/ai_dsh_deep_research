// generated-artifacts — 生成物头必须与生成器模板一致（2026-11-17 审计）。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const GEN = join(ROOT, 'checks', 'smoke', 'snapshot-replay.entry.ts')
const HEADER = /生成物：`([^`]+)` 从真实回放渲染捕获/
const commandOf = (text: string, label: string): string => {
  const m = text.match(HEADER)
  assert.ok(m !== null && m[1] !== undefined, `${label} 缺「生成物：…从真实回放渲染捕获」头行——模板与生成物都必须带可对账的命令行`)
  return m[1]
}
test('snapshot 渲染金标准头 = 生成器命令（防生成物停在旧根名）', () => {
  assert.ok(existsSync(GEN), 'snapshot-replay.entry.mjs 缺席——生成器不在盘上，本契约失去对象')
  const gen = commandOf(readFileSync(GEN, 'utf8'), '生成器')
  const dir = join(ROOT, 'snapshots', 'replay')
  const artifacts = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory())
      .map(e => join(dir, e.name, 'ui.expected.md')).filter(f => existsSync(f))
    : []
  assert.ok(artifacts.length > 0, '防空语料：snapshots/replay 下没有 ui.expected.md')
  for (const f of artifacts) {
    assert.equal(commandOf(readFileSync(f, 'utf8'), relative(ROOT, f)), gen,
      `${relative(ROOT, f)} 的生成命令与生成器不一致——重跑 node ${gen} --update-expected（或修模板），不要手改`)
  }
})
