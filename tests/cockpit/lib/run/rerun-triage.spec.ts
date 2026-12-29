// rerun-triage 文案回归 — 「还不满意？三种改法」的单一正本（keyless 纯常量）。
// 两处折叠块（状态页 ⑤ / 终稿页脚）共用本模块；这里钉三行的用户语言、代价与可复制话术，
// 以及"只读出口"的边界（模块内不得出现动作 API）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  RERUN_TRIAGE_HINT, RERUN_TRIAGE_ROWS, RERUN_TRIAGE_TITLE, triageFoldLines,
} from '../../../../packages/deep-research-pack/src/lib/run/rerun-triage.ts'

test('三种改法：用户语言 + 版本后果 + 可复制一句话', () => {
  assert.equal(RERUN_TRIAGE_ROWS.length, 3)
  assert.deepEqual(RERUN_TRIAGE_ROWS.map(r => r.label), ['补研究', '改说法', '另起一个 bundle'])
  for (const row of RERUN_TRIAGE_ROWS) {
    assert.ok(row.consequence.length > 0, `${row.label} 缺后果`)
    assert.match(row.copy, /这份|方向/, `${row.label} 的话术必须是一句可直接发的话`)
  }
  const [supplement, revise, restart] = RERUN_TRIAGE_ROWS
  assert.ok(supplement !== undefined && revise !== undefined && restart !== undefined)
  assert.match(supplement.consequence, /vN\+1|新版本/, '补研究必须说清出新版本')
  assert.match(revise.consequence, /版本不变/, '改说法必须说清版本不变')
  assert.match(restart.consequence, /旧报告/, '另起必须说清旧报告保留')
})

test('折叠块纯文本 = 标题 + 三行 + 脚注（client-load 与测试共用同一拼法）', () => {
  const lines = triageFoldLines()
  assert.equal(lines[0], RERUN_TRIAGE_TITLE)
  assert.equal(lines.at(-1), RERUN_TRIAGE_HINT)
  assert.equal(lines.length, 5)
  for (const row of RERUN_TRIAGE_ROWS) {
    assert.ok(lines.some(l => l.includes(row.label) && l.includes(row.copy)), `折叠块缺 ${row.label} 的完整行`)
  }
})

// 注：rerun-triage.ts 为纯数据模块（无动作导出），L1-L34 与 tests/contracts/rerun-triage-contract.spec.ts 已覆数据结构与导出面。
