---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-873：`deliveryGate` 升级豁免与 `isHitl2Mention` / `approvalLabelOf` / `resolved-critical` 负向 / 宽泛绕过

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；HITL2 否定句/escalation 只认 Decisions/resolved-critical all 整值/approvalLabelOf 否定词表；去向：none — 机械修复；审查：通过 — agent 自审，四 spec 106 passed）

## 抓法
读 `node-gate-delivery-gate.ts` 的 escalation 判定（扫整个 question.md）、`review-readiness.ts` 的 `isHitl2Mention`、`review-contract.ts` 的 `resolved-critical` 拆词、`node-gate-session-gates.ts` 的 `approvalLabelOf`；用临时 node 脚本构造三组负例跑 `deliveryGate` / `severityIssues` / `approvalLabelOf`。

## 症状
- deliveryGate 扫整个 `question.md`（非 `## Decisions`）：模板里的 `- 交互契约：仅 HITL1 与 HITL2 两点交互` 就能豁免 readiness FAIL → `C7c_10_FAIL_ESCAL_GATE: PASS`；`validatePresentGuard` 放行 `## Decisions` 的 `- 尚未完成 HITL2 拍板`（`10_GUARD_WITH_NEGATIVE_HITL2: null`）。
- review-contract 的 `resolved-critical:` 后整行按空白拆词找 `all` → `resolved-critical: none resolved at all` 返回 `[]`（全免 CRITICAL）。
- `approvalLabelOf` 漏中文否定前缀 / 后缀及英文 reject → 三个否定句被当定稿批准。

## 分诊与授权
- 严重级：P1 — 未审查 / 未拍板的交付可被模板文字 / 否定句假绿放行。
- 表面 / 边界：run gates（`checks/lib/gates` + `checks/lib/shared`） / ② 行为
- DSH 不变量：判据不猜 — 否定句不得当批准
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`deliveryGate` / `severityIssues` / `approvalLabelOf`）

```text
C7c_10_FAIL_ESCAL_GATE: {"status":"PASS",...}
10_GUARD_WITH_NEGATIVE_HITL2: null
E6a_SEVERITY_ALL: []
E6b_APPROVAL_NEG: ["拒绝定稿","定稿不行，先修改","reject finalize"]
```

## 根因（假设 → 已证）
`isHitl2Mention` 只做正则包含；escalation 扫描全文而非 `## Decisions`；`resolved-critical` 拆词含 `all`；`approvalLabelOf` 用正向子串。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「语义否定 / 宽泛词被当作肯定判据」。

## 修法
escalation 只认 `## Decisions` 的结构化 HITL2 记录并核否定 / 肯定语义；`resolved-critical` 只认结构 id 列表（不接受散文中的 `all`）；`approvalLabelOf` 用否定词表 / 结构字段。

## 修复判据
上述三负例全部红 / 非批准；负控：合法 escalation、合法 resolved-critical、肯定定稿仍通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；四 spec 106 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/review/review-readiness.ts", "checks/lib/gates/node-gate-delivery-gate.ts", "checks/lib/gates/review-contract.ts", "checks/lib/shared/node-gate-session-gates.ts", "tests/run/gates/review-contract.spec.ts", "tests/run/gates/node-gate-delivery.spec.ts", "tests/run/gates/node-gate-session.spec.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/review-contract.spec.ts tests/run/gates/node-gate-delivery.spec.ts tests/run/gates/node-gate-session.spec.ts tests/pack/guards/guards-effect.spec.ts -t BUG-873", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/review-contract.spec.ts tests/run/gates/node-gate-delivery.spec.ts tests/run/gates/node-gate-session.spec.ts tests/pack/guards/guards-effect.spec.ts -t BUG-873", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
