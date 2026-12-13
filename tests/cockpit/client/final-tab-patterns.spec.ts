// final-tab-patterns.spec.ts — 「终稿」页签认领 glob 的形态合同（2026-11-03 实红回归）。
//
// 事故形态：点状态页 ⑤「读终稿」→ 右栏开出 vendor 文档预览、页签标题 `v1.md`，
// 终稿页签的版本切换/静音条/折叠块/滚动口全缺。根因：vendor `tab-registry` 对**不含 `:`**
// 的 pattern 一律 `picomatch(..., { basename: true })` 编译（拿地址 basename 去匹配），
// 带分隔符的 `**/final/v*.md` / `final/v*.md` 永不命中——终稿页签从不进入候选，
// 地址被 fallback 文档预览认领。
//
// 本测试钉形态：pattern 只许写 basename，不带 `/`；精确性归 `canOpen: isFinalAddress`。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  RESEARCH_FINAL_PATTERN,
  RESEARCH_FINAL_PATTERN_BRIEF,
  RESEARCH_FINAL_PATTERN_LEDGER,
  RESEARCH_FINAL_PATTERN_READER,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'

test('终稿页签认领 glob：四个 pattern 都是 basename（不含分隔符）', () => {
  const patterns = [RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_BRIEF, RESEARCH_FINAL_PATTERN_LEDGER, RESEARCH_FINAL_PATTERN_READER]
  for (const pattern of patterns) {
    assert.equal(typeof pattern, 'string')
    assert.ok(pattern.length > 0, 'pattern 为空')
    assert.ok(!pattern.includes('/'), `${pattern} 含分隔符——vendor 按 basename 编译，带 / 永不命中`)
    assert.ok(!pattern.includes(':'), `${pattern} 含 scheme 分隔符——那是「整地址匹配」的另一条路，别再混用`)
  }
  assert.deepEqual(patterns, ['final.md', 'brief*.json', 'v*.md', 'readable*.md'], '四个 pattern 覆盖工作稿 / 结构化简报 / 版本账 / 读者版')
})

// 负例留证 2026-11-22：BUG-364/365/368——终稿页签只判 read.ok，空 reader/body 或读失败被静默当内容。
// 红配方：把 readArtifact 换回 viewIo.read，或删 finalViewOf 回退分支 → 本例红。
test('BUG-364/365/368 终稿读取走 artifact-read + finalViewOf；零裸 view.read', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const source = [
    readFileSync(join(root, 'packages', 'deep-research-pack', 'src', 'client', 'research-final', 'ResearchFinalTab.tsx'), 'utf8'),
    readFileSync(join(root, 'packages', 'deep-research-pack', 'src', 'client', 'research-final', 'brief-status.ts'), 'utf8'),
  ].join('\n')
  assert.match(source, /readArtifact\(viewIo/)
  assert.match(source, /finalViewOf\(/)
  assert.match(source, /reviewVerdictOf\(/)
  assert.match(source, /readinessOfSources\(/)
  assert.match(source, /watchTargetOf\(/)
  assert.doesNotMatch(source, /terminalReadiness\(/)
  assert.match(source, /finalReaderEmptyFallback|finalBodyReadFailedFallback|finalEmpty/)
  assert.doesNotMatch(source, /viewIo\.read\(/, '终稿页签不得裸 viewIo.read——必须走 readArtifact（G19）')
})

// 负例留证 2026-12-13：BUG-799——research-final 注册表漏 `brief*.json`，文件树打开 brief 落普通预览。
// 红配方：从 keys/apply 删掉 brief*.json → 上方 pattern 集合与下方 source 断言红。
test('BUG-799：research-final 注册 patterns 含 brief*.json', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const source = readFileSync(join(root, 'packages', 'deep-research-pack', 'src', 'client', 'apply.ts'), 'utf8')
  assert.match(source, /RESEARCH_FINAL_PATTERN_BRIEF/)
  assert.match(source, /patterns: \[RESEARCH_FINAL_PATTERN, RESEARCH_FINAL_PATTERN_BRIEF/)
})
