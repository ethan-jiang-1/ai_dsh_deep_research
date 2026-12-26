---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1251：review_record_verdicts 接受同一 claim_id 跨批重复（同值）：total / counts 翻倍，且校验全绿

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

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
