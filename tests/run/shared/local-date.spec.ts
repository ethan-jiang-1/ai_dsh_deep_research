// local-date.spec.ts — 人读日期行的本地口径契约（BUG-017 正修的测试资产，先红后绿）。
// 纪律同源 = 研究手册「日期最小契约：先跑 bash date」：人读日期 = 系统本地日；
// 负例留证 2026-10-09：BUG-017——localDateStr 改回 UTC slice（正修前的原始红形态）→ 边界
//   时刻断言红（UTC 口径差一天）；还原 → 绿。红绿实录 = BUG-017 卡修复关联。
// 负例留证 2026-11-03：仍用 UTC slice 实现、`TZ=UTC` 跑本文件 → 上海时区断言必红（旧版此处
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { localDateStr } from '../../../checks/lib/shared/local-date.ts'
test('localDateStr：边界时刻按指定时区取日，UTC slice 实现在任何宿主时区都必红（BUG-017 形态判别）', () => {
  const at = new Date('2026-10-07T20:00:00Z')
  assert.match(localDateStr(at), /^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 形态（sv locale 零填充）')
  assert.equal(Reflect.apply(localDateStr, undefined, [at, 'Asia/Shanghai']), '2026-10-08', '东八区应给 10-08')
  assert.equal(Reflect.apply(localDateStr, undefined, [at, 'UTC']), '2026-10-07', 'UTC 应给 10-07')
})
test('localDateStr：缺省 = 当前时刻的本地日（与 bash date +%F 同源）', () => {
  assert.equal(localDateStr(), new Date().toLocaleDateString('sv'))
})
