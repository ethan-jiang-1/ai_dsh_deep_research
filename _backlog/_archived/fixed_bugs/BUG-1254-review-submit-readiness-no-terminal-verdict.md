---
status: 已修
severity: P2
opened: 2026-12-27
source: contract
---

# BUG-1254：review_submit_readiness 允许 review.md 完全没有终局判定行，也照样写 PASS 声明（「声明为准」把散文核对架空）

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
契约判据核（子代理 ToolRuntime 复现）：review.md 只写 `# Review\nLooks fine.`（无 readiness 判定行），
调 review_submit_readiness({readiness:'PASS',round:1,counts 全 0}) → 成功写 readiness.json。

## 症状
`review.md` 没有 `readiness: PASS/FAIL` 终局判定行，工具不拒；之后 `readinessOfSources(...).pass === true`（source=declaration）。
Critic skill 与之前的手写契约都要求 review.md 写明终局判定行并与提交参数同值。

## 分诊与授权
- 严重级：P2 — 让「review.md 无可核判定」也能 PASS（口径松）。
- 表面 / 边界：pack host review-readiness-tool / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_submit_readiness
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P2 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定（子代理实测）。
## 根因（假设 → 已证）
`review-readiness-tool.ts:171-177`：`analysis.value === null` 时跳过一致性检查（仅当非 null 且不同才拒）。
`review-readiness.ts:177-178` 允许 prose 无判定。
## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 无终局判定行 → RR_MISSING_VERDICT。
## 修法
`analysis.value === null` 时拒绝；保留「ambiguous → 拒」。
## 修复判据
无终局行 → 拒；有 PASS 行且参数 PASS → 过；冲突 → 拒。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/review-readiness-tool.ts",
    "tests/pack/contract/host-tool-pipeline.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1254 无终局判定用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/host-tool-pipeline.spec.ts" }
}
```
