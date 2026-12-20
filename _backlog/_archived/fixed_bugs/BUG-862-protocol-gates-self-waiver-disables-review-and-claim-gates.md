---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-862：`protocol.gates` 自豁免击穿 `verdict-audit` / A1 审查 / 门② / `§Decisions`（另 `protocol-audit.ts` 崩毁）

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；quick 豁免以 question runKind 为准、protocol.gates 不能自证；protocol-audit CLI 对 {} 返回结构红；去向：none — 机械修复；审查：通过 — agent 自审，protocol-core.spec 54 passed）

## 抓法
读 `protocol-core.ts` 的 `validateApproval` / `checkProtocolStatus`（仅凭 `gates.hitl1 === 'none'` 判 quick）、`run-accept.ts` 的 `verifyClaims` / `requireReview` 派生、`node-gate-session-gates.ts` 的 presentGate；用临时 node 脚本构造 `deep_dive` run 的 protocol 与 question 跑 `evaluateBundle` 观察 0 RED；并直接运行 `checks/run-gates/protocol-audit.ts` 于 `protocol.json = {}` 观察崩溃。

## 症状
- `protocol.gates` 不投影进 `question.md §Protocol`；`validateApproval` / `checkProtocolStatus` 把 `gates.hitl1==='none'` 当 quick（不看 runKind/effort.band），`approval_basis:'auto'` 即可过。
- 设 `gates: {hitl1:'none', hitl2:'none', critic:'none', claim_verification:'off'}` 并省略 review.md → protocol-audit 0 RED；`run-accept` 跳过 verdict-audit 并向 node-gate 传 `--no-review`；presentGate 因 `readiness.pass` 为 null 返回 N/A。
- `protocol-audit.ts:207` 在 schema 校验前直接解引用 `protocol.method.kind`，`{}` 抛 TypeError 崩毁。

## 分诊与授权
- 严重级：P0 — 任意 deep_dive run 可用自写 protocol 关闭审查 / claim 验证 / HITL2 / `§Decisions` 核验。
- 表面 / 边界：run gates（`checks/lib/gates` + `checks/run-gates`） / ② 行为
- DSH 不变量：fail-loud / 判据不猜 — 门禁不能自证豁免
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`evaluateBundle` + CLI）

```js
// protocol: deep_dive, approval_basis 'auto', gates hitl1/hitl2/critic 'none', claim_verification 'off'
evaluateBundle({ protocol, questionText, planText, topicsText, finalText, ... }) // => []（无 RED）
```

```text
$ node checks/run-gates/protocol-audit.ts <bundle> --no-write   # protocol.json = {}
→ TypeError at protocol-audit.ts:207
```

## 根因（假设 → 已证）
`protocol.gates` 的「策略声明」可自证豁免且不受 `runKind` / `band` 约束；`validateApproval` 只看 gates；`protocol-audit.ts` 读取前未 `validateProtocol`。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「门禁的自声明开关可被被测对象改写；schema 校验前就解引用」。

## 修法
quick 判定必须同时要求 `runKind === 'quick_factual'` 且 effort band 合理；`protocol.gates` 应纳入 §Protocol 投影并显式核对；`run-accept` 不应让 protocol 自证跳过 critic/claim 门；`protocol-audit.ts` 读取前先 `validateProtocol`。

## 修复判据
同一 deep_dive 自豁免 protocol 被 red（至少 verdict / 审查门不跳过）；`protocol.json={}` 返回结构红而非 TypeError；负控：真正 quick_factual 的合法豁免仍可用。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/run/gates/protocol-core.spec.ts` 54 passed）

```json fix-evidence
{
  "changes": ["checks/lib/gates/protocol-core.ts", "checks/lib/gates/protocol-audit-core.ts", "checks/run-gates/protocol-audit.ts", "tests/run/gates/protocol-core.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-862", "exit": 1, "output": "Tests 2 failed | 52 skipped (54)" },
  "green": { "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-862", "exit": 0, "output": "Tests 2 passed | 52 skipped (54)" },
  "guard": { "path": "tests/run/gates/protocol-core.spec.ts" }
}
```
