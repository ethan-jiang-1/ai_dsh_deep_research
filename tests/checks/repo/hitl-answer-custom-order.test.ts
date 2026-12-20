// 负例留证 2026-12-01：`hitl-answer --custom` 在预选推荐项命中 pick 时直接走 Submit——custom 文本
// 从未填卡，答复批里只有「定稿」label；一次误触就把预选项当成用户决定（BUG-504 实例修现场实录）。
// 红配方：把 custom 填写移回 click-option 分支 / 删提交前闸 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SOURCE = readFileSync(join(ROOT, 'tools', 'channel', 'hitl-answer.ts'), 'utf8')

test('custom 必须在提交前填卡；填不进去就拒绝提交（不把预选项当答复）', () => {
  const gate = SOURCE.indexOf('CUSTOM !== null && !customConsumed')
  const submit = SOURCE.indexOf('const now = await clickSubmit()')
  const optionBranch = SOURCE.indexOf("act.action === 'click-option'")
  assert.ok(gate > -1, '提交前 custom 闸缺席——预选推荐项命中时 custom 永不被填')
  assert.ok(submit > gate, 'custom 闸必须在 clickSubmit 之前（否则先提交再发现 custom 缺失）')
  assert.ok(gate > optionBranch, 'custom 闸必须在 click-option 分支之外——预选项已匹配时仍要填')
  assert.match(SOURCE, /拒绝提交/, '填卡失败必须拒绝提交并给处方')
  assert.match(SOURCE, /process\.exitCode = 3/, '填卡失败退出码 = 3（未答 ≠ 已答）')
})

// 负例留证 2026-12-20：BUG-877——hitl-answer 只看 review.md prose，忽视权威 review/readiness.json：
// prose PASS + 声明 FAIL/invalid 时仍放行 HITL2 自动推荐的「定稿」。修复后改用 readinessOfBundle
//（行为回归住 tests/run/channel/ask-drive.spec.ts，本文件只钉接线）。
test('BUG-877 hitl-answer 接线：用 readinessOfBundle，不再 terminalReadiness prose-only', () => {
  assert.match(SOURCE, /readinessOfBundle\(dir\)/, 'hitl-answer 必须读权威结构化 readiness')
  assert.doesNotMatch(SOURCE, /terminalReadiness\(/, 'hitl-answer 不得只读 prose readiness')
})
