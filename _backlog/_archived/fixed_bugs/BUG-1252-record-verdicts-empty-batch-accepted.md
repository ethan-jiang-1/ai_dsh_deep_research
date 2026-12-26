---
status: 已修
severity: P2
opened: 2026-12-27
source: contract
---

# BUG-1252：review_record_verdicts 接受空裁决批次（raw="[]"）：total=0 也成功落盘，与 «每批至少一条裁决» 的参数描述矛盾

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
契约判据核（子代理 ToolRuntime 复现）：claims 无 critical 但有合法 critical_exemption，child 最终文本 `[]`。

## 症状
调用成功：batches[0].raw="[]"，verdicts=[]，validateVerdictsFile 通过。
参数描述写「本轮各批 Critic child 会话 ID 列表（按批次顺序，每批至少一条裁决）」。

## 分诊与授权
- 严重级：P2 — 与描述不符、无覆盖；实质危害低（覆盖 critical 的校验还会拦）。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_record_verdicts
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P2 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定（子代理实测）。
## 根因（假设 → 已证）
`research-tools.ts:335-363` 不检查 parsedRaw.value.length === 0；verdicts-schema 仅要求 batches 非空。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 空 batch 直接 RT_EMPTY_CHILD_BATCH。
## 修法
每个 batch 至少 1 条裁决。
## 修复判据
`[]` → 拒；正常数组 → 通过；与「每批至少一条」描述对齐。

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
    "tests/pack/contract/research-tools.spec.ts",
    "tests/run/gates/verdict-audit.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1252 空 batch 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/research-tools.spec.ts" }
}
```
