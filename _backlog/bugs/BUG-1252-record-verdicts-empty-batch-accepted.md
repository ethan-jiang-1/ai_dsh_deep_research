---
status: 排查中
severity: P2
opened: 2026-12-27
source: contract
---

# BUG-1252：review_record_verdicts 接受空裁决批次（raw="[]"）：total=0 也成功落盘，与 «每批至少一条裁决» 的参数描述矛盾

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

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
