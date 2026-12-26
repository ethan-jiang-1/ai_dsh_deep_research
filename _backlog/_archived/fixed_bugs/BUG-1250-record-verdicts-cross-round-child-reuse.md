---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1250：review_record_verdicts 允许跨轮复用同一 Critic child 会话：写出不可覆写的 verdicts-r2.json，audit 立即 not-verbatim（轮次坏掉无法修）

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
契约判据核（子代理 ToolRuntime 复现）：round=1 sessions=[c1,c2] 成功后，再用同一 sessions 调 round=2。

## 症状
round=2 同一 sessions 被接受并落 `review/verdicts-r2.json`（内容同 r1 的 raw）。
用 auditClaimVerdicts 合并 r1+r2 → 两条 `not-verbatim`（该 session 的助手正文已被 r1 的 cursor 用掉）。
verdicts-r2 已存在且工具拒绝覆写 → 轮次文件永久是坏的，bundle 修不回来。

## 分诊与授权
- 严重级：P1 — 写坏不可覆写的轮次裁决文件（数据完整性）。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_record_verdicts
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定（子代理用 ToolRuntime 实测）。步骤：合法 r1 → 同 sessions 调 r2 → 成功 → audit not-verbatim。

## 根因（假设 → 已证）
`research-tools.ts:308-364` 只在当前调用内校验 preset/depth/parent/文本，不读已有 verdicts 轮的 cursor/session 使用情况；
`verdict-audit-core.ts:409-418` 的跨轮 cursor 单调（session 文本只能用一次）没被复制到工具里。
根因证据：实测 + 两处源码对照。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 工具要跑与 audit 同一套跨轮 cursor 校验（或直接复用其函数）。
- 横切：`review_submit_readiness`/`bundle_freeze_delivery` 是否也有「不跑 audit 就落盘」的同族。

## 修法
在写入前加载已有 verdicts-r*.json，算出各 session 已消费到第几条 assistant 文本（与 audit 同算法），
新批必须匹配更后面的新文本；不匹配则 RT_STALE_CHILD_SESSION 拒。

## 修复判据
同 session 不能再供 r2（除非其确实有新助手正文并逐字一致）；
r1 正常；新 session 正常；跨轮状态错误不得先写盘再报错。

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
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1250 跨轮 child cursor 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/research-tools.spec.ts" }
}
```
