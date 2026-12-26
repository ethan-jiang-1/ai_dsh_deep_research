---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1251：review_record_verdicts 接受同一 claim_id 跨批重复（同值）：total / counts 翻倍，且校验全绿

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
契约判据核（子代理 ToolRuntime 复现）：claims 只有一个 critical C1，两个 child 都回 C1 supported。

## 症状
两次裁决都被接受：total=2，supported=2（counts 翻倍）。`validateVerdictsFile` 返回 []（只拦不同的 verdict 冲突：
`verdicts-schema.ts:359-368`），audit 只给 warning `verdict-duplicate`——但工具给出的 four counts 已被污染，且构成重复计权。

## 分诊与授权
- 严重级：P1 — 门禁计数/覆盖率读数失真（duplicate 不拦、计数翻倍）。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_record_verdicts 的 counts
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定 — 两个 session 的 raw 都有 `{"claim_id":"C1","verdict":"supported","quote":"q",...}`。

## 根因（假设 → 已证）
`research-tools.ts:340-363` 的 verdicts 循环没有 claim_id 去重（跨批）；
`verdicts-schema` 的 validateVerdictsFile 也只查冲突值；counts 直接 filter(verdicts)。
根因证据：实测。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 「同一 claim 每轮只能一条裁决」写进自检（或明确允许重复但 counts 取唯一）。

## 修法
在收批后检查跨批 claim_id 唯一（重复 → RT_DUPLICATE_CLAIM）；或按 claim_id 去重后再计 counts。

## 修复判据
跨批同 claim 重复 → 拒（不得落盘）；
跨批同 claim 不同 verdict → 仍拒（现状）；
正常一批一 claim → counts=1（不翻倍）。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/research-tools.ts",
    "packages/deep-research-pack/src/lib/run/verdicts-schema.ts",
    "checks/lib/gates/verdict-audit-core.ts",
    "tests/pack/contract/research-tools.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1251 重复 claim 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/research-tools.spec.ts" }
}
```
