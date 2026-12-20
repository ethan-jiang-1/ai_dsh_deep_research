---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-864：`delivered.json` `sha256: null` 绕过防篡改 + `<...>` 占位符绕过路径边界

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；receipt sha256 必填比对、placeholder 只认模板形状、非法 <...> 路径拒收；去向：none — 机械修复；审查：通过 — agent 自审，receipt/final-target 相关 103 passed）

## 抓法
读 `checks/lib/shared/run-receipt.ts` 的 `receiptProblems` 与 `lib/run/final-target.ts` 的 `decodeDeliveredReceipt` / `deliveryFromReceipt`；用临时 node 脚本构造篡改后的 bundle 与回执（sha256:null），以及含 `<a>` 的 path。

## 症状
`receiptProblems` 对每个 sha 用 `typeof ... === 'string'` 包裹比较，`decodeDeliveredReceipt` 也不要求 sha 必填 → 将 `final.sha256` 置 null（或删 readable.sha256 / audit）后任意篡改终稿仍 0 问题通过 `deliveryGate`；`placeholderPath = /<[^>]+>/` 豁免整条路径与同 slug 校验，`deliveryFromReceipt:487` 原样返回含 `<...>` 的任意路径（绕过 BUG-799）。

## 分诊与授权
- 严重级：P0 — 交付后篡改检测失效；回执路径边界可绕过。
- 表面 / 边界：run gates / run data（`run-receipt.ts` + `final-target.ts`） / ② 行为
- DSH 不变量：verify the world — 回执必须与盘上内容对账
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`receiptProblems` / `decodeDeliveredReceipt` / `deliveryFromReceipt`）

```text
D8a_RECEIPT_NULL_SHA: {"problems":[], ...}
3_DECODED: {"ok":true,"value":{...,"present":{"path":"../../etc/passwd<a>"},...}}
C5_DELIVERY_PLACEHOLDER: {"path":"../../etc/passwd<a>","turn":0,"callId":""}
```

## 根因（假设 → 已证）
`receiptProblems` 的 sha 校验是条件式而非必填；placeholder 正则过度豁免。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「可选哈希 = 无哈希；占位符豁免把整条路径校验短路」。

## 修法
回执校验必须对 final / 读者版 / audit 的 sha 必填且比对；placeholder 豁免只限模板占位符（`<slug>` 等）且不得放行 `..` / 绝对路径，`deliveryFromReceipt` 不得把 `<...>` 当合法路径。

## 修复判据
sha 缺失或 null → 红；篡改 final 后红；带 `<...>` 的非法路径被拒；负控：合法回执通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`run-receipt.spec.ts` 24 passed，receipt/final-target 相关 103 passed）

```json fix-evidence
{
  "changes": ["checks/lib/shared/run-receipt.ts", "packages/deep-research-pack/src/lib/run/final-target.ts", "tests/run/gates/run-receipt.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/run-receipt.spec.ts -t BUG-864", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/run-receipt.spec.ts -t BUG-864", "exit": 0 },
  "guard": { "path": "tests/run/gates/run-receipt.spec.ts" }
}
```
