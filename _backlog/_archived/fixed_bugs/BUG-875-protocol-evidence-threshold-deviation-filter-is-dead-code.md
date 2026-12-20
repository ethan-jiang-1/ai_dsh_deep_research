---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-875：`protocol-audit-core.ts` `checkEvidenceThreshold` 豁免过滤为 100% 死代码

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；checkEvidenceThreshold 解析结构化 gates deviation 对象 from/to/why，降 warning；去向：none — 机械修复；审查：通过 — agent 自审，protocol-core 55 passed）

## 抓法
读 `protocol-core.ts` 的 `validateDeviations`（要求 deviations 为对象）与 `protocol-audit-core.ts` 的 `checkEvidenceThreshold`（`.filter(d => typeof d === 'string')`）；用临时 node 脚本构造合法 deviations 对象并跑 `evaluateBundle`。

## 症状
合法 `deviations` 元素必为对象（字符串直接 red `deviation-shape`），但 `checkEvidenceThreshold` 只接受字符串过滤 → 永远空 → `evidence_threshold` 偏差无法豁免。实跑 `D6c_DEAD_DEV_FILTER: [{"code":"evidence-threshold","level":"red",...}]`。

## 分诊与授权
- 严重级：P1 — 合法的 evidence_threshold 偏差永远不能生效，合法 run 会被假红卡住。
- 表面 / 边界：run gates（`checks/lib/gates/protocol-audit-core.ts`） / ② 行为
- DSH 不变量：判据不猜 — 死代码 = 声明与实现不一致
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`evaluateBundle`）

```text
D6c_DEAD_DEV_FILTER: [{"code":"evidence-threshold","level":"red","message":"evidence/e1.md 的 quality=B 低于 protocol.gates.evidence_threshold=A（BUG-271）"}]
```

## 根因（假设 → 已证）
`validateDeviations` 强制 deviations 为对象，而 `checkEvidenceThreshold` 只过滤 string，两个形状声明冲突 → 死代码。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「同一字段两个 parser 形状不一致」。

## 修法
从结构化 deviation 的 `dimension` / `from` / `to` / `why` 中解析 evidence 路径豁免，或统一 deviations 形状。

## 修复判据
合法偏差对象豁免成功（warning）；负控：无偏差仍红。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/run/gates/protocol-core.spec.ts` 55 passed）

```json fix-evidence
{
  "changes": ["checks/lib/gates/protocol-audit-core.ts", "tests/run/gates/protocol-core.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-875", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-875", "exit": 0 },
  "guard": { "path": "tests/run/gates/protocol-core.spec.ts" }
}
```
