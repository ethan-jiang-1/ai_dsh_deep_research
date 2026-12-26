---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1257：review_record_verdicts 没验 parent Lead 的 boundSlugs 含本 bundle：写出的 verdicts 被 audit 的 session-owner 判红（跨 bundle Critic 可重放）

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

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
