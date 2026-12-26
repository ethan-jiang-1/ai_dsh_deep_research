---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1253：review_record_verdicts 的成功自检漏掉 audit 的 rechecked_urls 规则：带 URL 的 supported 裁决无 rechecked_urls → 工具成功、audit 立即红

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


## 抓法
契约判据核（子代理 ToolRuntime 复现）：claim C1 urls=['https://example.com/1']，child 回 supported+quote 但无 rechecked_urls。

## 症状
工具成功并把 verdicts-r1.json 落盘；`auditClaimVerdicts` 立刻报
`verdict-invalid: C1 带 URL 却没有任何 rechecked_urls`。工具自己的 `validateVerdictsFile(serialized, round)` 返回 []。

## 分诊与授权
- 严重级：P1 — 工具自检 ≠ 下游 audit，成功落盘 → 下游判红（假绿；不可覆写）。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review_record_verdicts
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定（子代理实测）。最小输入：claim urls 非空 + verdict supported + quote、无 rechecked_urls 字段。

## 根因（假设 → 已证）
`research-tools.ts:345-358` 投影时把 rechecked_urls 归一成 `[]` 并以自检过；
`checks/lib/gates/verdict-audit-core.ts:369-372` 另有「带 URL 的 claim 必须 ≥1 rechecked_urls」规则——两处判据不共享。
根因证据：实测 + 源码对照。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 工具自检必须调 audit 的同一校验核（或其规则表）。
## 修法
把 audit 的 rechecked_urls 等判据抽成 shared pure 函数，review_record_verdicts 在落盘前调用。
## 修复判据
rechecked_urls 空 + urls 非空 → 拒；有 rechecked_urls → 过；audit 对成功写出的文件 0 problem。
