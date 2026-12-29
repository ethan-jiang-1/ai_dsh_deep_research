// 人读日期口径守卫（BUG-416）：`toISOString().slice(0, 10)` 是**机器时间戳**切片，不是本地日。
//
// 昨天，append-only 次序被打破（BUG-017 的失败形态）。本仓已有唯一正本
// 负例留证 2026-11-24：BUG-416——run-kickoff 的 closing provenance 用
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const ALLOWED = new Set(['checks/lib/shared/local-date.ts'])
const UTC_SLICE = /toISOString\(\)\.slice\(0,\s*10\)/g
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (/\.(mjs|ts|tsx)$/.test(entry.name)) out.push(path)
  }
  return out
}
test('BUG-416：tools/、checks/ 与 packages/deep-research-pack/src/ 不得用 UTC 切片冒充人读日期（唯一正本 = localDateStr）', () => {
  const offenders = []
  for (const dir of ['tools', 'checks', 'packages/deep-research-pack/src']) {
    for (const path of walk(join(ROOT, dir))) {
      const rel = relative(ROOT, path).split('\\').join('/')
      if (ALLOWED.has(rel)) continue
      const text = readFileSync(path, 'utf8')
      for (const match of text.matchAll(UTC_SLICE)) {
        const line = text.slice(0, match.index).split('\n').length
        offenders.push(`${rel}:${line}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `这些位置用 UTC 切片写人读日期（应改 localDateStr()）：\n${offenders.join('\n')}`)
})
test('BUG-416 接线：run-kickoff 的 closing provenance 走 localDateStr（2026-12-01 迁到 resume-kickoff owner）', () => {
  const cli = readFileSync(join(ROOT, 'tools', 'channel', 'run-kickoff.ts'), 'utf8')
  assert.match(cli, /resumeKickoff/, 'run-kickoff 续跑分支未接线到 resume-kickoff（记账时序正本）')
  const owner = readFileSync(join(ROOT, 'checks', 'lib', 'channel', 'resume-kickoff.ts'), 'utf8')
  assert.match(owner, /localDateStr/, 'closing provenance owner 未接入 localDateStr')
  assert.doesNotMatch(owner, UTC_SLICE, 'closing provenance owner 仍用 UTC 切片写日期')
})
test('BUG-416 判据：固定时刻下本地日 ≠ UTC 日（守卫的反证基础）', async () => {
  const { localDateStr } = await import('../../../checks/lib/shared/local-date.ts')
  const formatLocalDate = localDateStr
  const at = new Date('2026-11-23T16:30:00Z')
  assert.equal(formatLocalDate(at, 'Asia/Shanghai'), '2026-11-24')
  assert.equal(at.toISOString().slice(0, 10), '2026-11-23', 'UTC 切片在这里确实是前一天')
})
