---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1255：bundle_freeze_delivery 的 canonical 指针替换不锚「首段」且只替第一处：可留下真正首段的 final.md 指针而门 C 仍 PASS

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


## 抓法
contract 判据核（子代理 ToolRuntime 复现）：readable.md 在真正首段头**之前**先出现一句含
`对应 canonical: final.md` 的引用（如模板引语），首段头也写 `对应 canonical: final.md`。
`normalizeReadableCanonicalPointer` 只 replace 第一处（无 g）→ 首段仍是 final.md；
`validateReadableDocument`（readable-schema.ts:43-49）全文任意位置找 expected canonical → PASS。

## 症状
冻结副本 `final/readable-v1.md` 的首段指针还指 `final.md`（工作稿），违反「首段 `对应 canonical: final/vN.md`」；
门 C 仍通过、`readerGate` 也 PASS。

## 分诊与授权
- 严重级：P1 — 读者版首段指错 canonical（读者会被引到工作稿）；门 C 未拦住。
- 表面 / 边界：pack host research-tools / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — bundle_freeze_delivery 的指针规范化
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定（子代理实测）。
## 根因（假设 → 已证）
`research-tools.ts:190-192` 的 `CANONICAL_HEADER_POINTER_RE` + `.replace(...)` 无 `g`、无行首/首段锚；
`readable-schema.ts:43-49` 的 `canonicalRe` 全文任意处匹配。
## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 「首段」必须有位置语义（行首/首个非空段、且只允许一次）。
## 修法
规范化时要求目标串恰好在首段落，只替换那里；validateReadableDocument 同步要求首段指针（锚定）。
## 修复判据
前置引语 + 首段 final.md 的双指针案例 → 拒或首段被正确改成 final/v1.md（且不得留旧指针作为「满足」证据）；
正常 readable → 过。
