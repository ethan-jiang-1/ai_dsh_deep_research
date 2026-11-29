// client-file-size.test.mjs — 驾驶舱 client 单文件行数受控预算（对齐 script-file-size 例外表形态）。
//
// 默认上限 500 行；任何超限组件必须登记到 EXCEPTIONS（含 reason + sunset），未登记即红，
// 已降至 <=500 行却仍留债务项同样判红（防止债务表说谎）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CLIENT = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')
const MAX_LINES = 500

/**
 * 受控债务登记表：`{ [repoRelPath]: { cap: number, reason: string, sunset: string } }`。
 * 当前驾驶舱已完成拆分，默认零例外；新增超限文件必须带合理理由与 sunset，不得无声抬上限。
 * @type {Record<string, { cap: number, reason: string, sunset: string }>}
 */
const EXCEPTIONS = {}

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = join(dir, entry.name)
  if (entry.isDirectory()) return walk(full)
  return /\.tsx?$/.test(entry.name) ? [full] : []
})

export function evaluateClientFileSizes(entries, exceptions = EXCEPTIONS, maxLines = MAX_LINES) {
  const problems = []
  const seenOver = new Set()
  for (const { file, lines } of entries) {
    if (lines <= maxLines) continue
    seenOver.add(file)
    const ex = Object.hasOwn(exceptions, file) ? exceptions[file] : null
    if (!ex) {
      problems.push(`未登记超限文件 ${file}=${lines} 行（>${maxLines}），先拆 hook/子组件或按 reason/sunset 登记例外`)
    } else {
      if (!ex.reason || !ex.sunset) problems.push(`${file} 的 EXCEPTIONS 条目缺少 reason 或 sunset`)
      if (lines > ex.cap) problems.push(`已登记文件 ${file}=${lines} 行超出专项 cap=${ex.cap}`)
    }
  }
  for (const rel of Object.keys(exceptions)) {
    if (!seenOver.has(rel)) {
      problems.push(`${rel} 已回落到 <=${maxLines} 行，请删掉过期 EXCEPTIONS 债务条目`)
    }
  }
  return problems
}

test(`client 单文件 ≤ ${MAX_LINES} 行（受控 EXCEPTIONS 债务表约束）`, () => {
  const files = walk(CLIENT)
  assert.ok(files.length >= 20, `防空语料：只找到 ${files.length} 个 client 文件`)
  const sizes = files.map((file) => {
    const text = readFileSync(file, 'utf8')
    const lines = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length
    return { file: relative(ROOT, file).split(sep).join('/'), lines }
  }).sort((a, b) => b.lines - a.lines)
  assert.deepEqual(evaluateClientFileSizes(sizes), [])
})

test('client-file-size 受控例外表判据自证：未登记超限红、过期债务红、合规受控绿', () => {
  const unlisted = evaluateClientFileSizes([{ file: 'src/Big.tsx', lines: 520 }], {})
  assert.ok(unlisted.some((p) => p.includes('未登记超限')))

  const stale = evaluateClientFileSizes(
    [{ file: 'src/Fixed.tsx', lines: 420 }],
    { 'src/Fixed.tsx': { cap: 600, reason: 'legacy view', sunset: 'split hook' } },
  )
  assert.ok(stale.some((p) => p.includes('过期 EXCEPTIONS')))

  const validDebt = evaluateClientFileSizes(
    [{ file: 'src/Exempt.tsx', lines: 560 }],
    { 'src/Exempt.tsx': { cap: 600, reason: 'transient table', sunset: 'split column view' } },
  )
  assert.deepEqual(validDebt, [])
})
