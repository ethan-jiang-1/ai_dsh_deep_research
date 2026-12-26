---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1257：review_record_verdicts 没验 parent Lead 的 boundSlugs 含本 bundle：写出的 verdicts 被 audit 的 session-owner 判红（跨 bundle Critic 可重放）

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 判据核：对照 `checks/lib/gates/verdict-audit-core.ts:395-404` 的 session-owner 规则（parent 必须是
preset=lead、depth=0、且 `boundSlugs.includes(bundleSlug)`）与 `research-tools.ts:320-331` 只验 preset/depth/parentSession。

## 症状
同一 Lead 会话的 Critic child（parentSession 一致）可以对一个 Lead 从未写过的 bundle 记录 verdicts：
工具通过并写 `review/verdicts-r1.json`；随后 `auditClaimVerdicts` 报
`session-owner: parentSession … 不是本 bundle 的 Lead（… boundSlugs=[…]）——跨 run Critic 会话不得重放`。
工具自己的自检（validateVerdictsFile）不含该规则 → 成功落盘 → 下游红。

## 分诊与授权
- 严重级：P1 — 工具成功写出 audit 必红的不可覆写文件（跨 bundle 裁决可重放）。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_record_verdicts
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：静态确定（代码对照）+ 可用 executeModelToolFixture 复现（Lead 会话无 `drt_x/` 写，record x 的 verdicts）。
## 根因（假设 → 已证）
`research-tools.ts:310-331` 的校验只有 preset/depth/parentSession === leadSessionId，没有读 Lead 会话的写绑定
（audit 的 `parentSessions[parentId].boundSlugs`）。缺「本 bundle 的 Lead」证明（BUG-876 的规则未在工具里复用）。
## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 复用 verdict-audit-core 的 session-owner 判据（或同一 helper）。
## 修法
在 record 前读当前 Lead 的会话事件，算出它写过的 bundle slug（own session events），要求含目标 bundle；
否则 RT_NOT_BUNDLE_LEAD。
## 修复判据
Lead 没写过该 bundle → 拒；写过 → 过；
同一 Lead 的另一 bundle critic 不得被记录（跨 bundle 重放）。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/research-tools.ts",
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "tests/pack/contract/research-tools.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1257 Lead boundSlugs 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/contract/research-tools.spec.ts" }
}
```
