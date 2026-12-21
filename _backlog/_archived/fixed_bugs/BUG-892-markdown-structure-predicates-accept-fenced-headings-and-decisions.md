---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-892：Markdown 结构判据不过 `maskMarkdownLines`——代码围栏里的标题/决策行能冒充真实 §Protocol、§Decisions、final 六节

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；结构判据先 maskMarkdownLines（checkFinalSections/sectionOf/decisionsLines/reader/findings））

## 抓法

对照 `packages/deep-research-pack/src/lib/shared/markdown-mask.ts`（全仓唯一结构掩码，`verdictAnalysisOf` 已用）与一批**直接用原始行**做结构判据的消费者：`protocol-audit-core.ts:618`（checkFinalSections）、`protocol-core.ts:227`（sectionOf）、`review-readiness.ts:439`（decisionsLines）、`node-gate-reader-gate.ts:34/168`（sectionBodyOf / 六节）、`findings-core.ts:117/198`（parseTopicsReport / parseFindingsOf）。用 `runtime/classics-round2/lead/poc-fenced-structure.mjs` 直调验证。

## 症状

- `checkFinalSections(protocol, finalText)`：final 没有真正的 `## 决策摘要` / `## 关键依据`，只在代码围栏里写了两行 → 返回 `[]`（通过）。
- `sectionOf(questionText, /^##\s*Protocol/m)`：§Protocol 整节只在围栏里 → 找到；`decisionsProtocolVersionOf` 的 `## Decisions` 同理。
- `decisionsLines(q)` 返回围栏里的 `- 2026-12-21 HITL2 定稿`，`isHitl2DecisionMention` 为 true → `validatePresentGuard` 的「§Decisions 须有 HITL2 拍板记录行」可由围栏冒充；`deliveryGate` 的 escalation 分支也吃这个函数。
- `readerGate` 的六节检查同样只认行正则，围栏里的标题也计数；`parseTopicsReport` / `parseFindingsOf` 在围栏里的 `## T1` / `## F1` 也能生成真实 block（可让 `topicsContractIssues`/`findingsContractIssues` 少报缺块）。

## 分诊与授权

- 严重级：P1 — 多个交付/覆盖门用「代码示例」即可满足结构前置；属门禁假绿。
- 表面 / 边界：checks lib + pack lib（`src/lib/review/review-readiness.ts`） / ② 行为
- DSH 不变量：fail-loud — 结构判据必须按 CommonMark 语义读（代码块不是标题/不是节）
- 触及面：门禁与验收合同 — protocol-audit / reader-gate / present guard / findings / topics
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lead/poc-fenced-structure.mjs`

边界：② 行为（纯函数直调）

```text
checkFinalSections(fenced) = []
sectionOf(Protocol) = "- 方法：x\n- 版本：protocol: v1\n```\n"
decisionsLines = ["```markdown","- 2026-12-21 HITL2 定稿","```"] isHitl2 = true
```

## 根因（假设 → 已证）

已证：这些消费者对原始行做 `/^##\s/` / `/^##\s*F\d+/` 等结构正则，没有调用已有且被 `verdictAnalysisOf` 验证过的 `maskMarkdownLines`。同一失败类在 BUG-169/178/179/183/185 已经给 readiness 判定修过（mask 被引入），但其它结构判据没有跟着迁移。

## 牵出的失败类

- 同机制第 2 次（readiness 判定已用 mask，其它结构判据未用）｜处置：类修 — 把「按 Markdown 结构取节/取标题」收成共用 helper（先 mask 再解析），逐个消费者迁过去。
- 与 BUG-889 同根：`runTypeFromQuestionText` 也未 mask。

## 修法

所有按行/标题做结构判据的入口先 `maskMarkdownLines`（或统一 `sectionsOf(masked)` helper）；`decisionsLines` 在 mask 后的行上取；`parseTopicsReport`/`parseFindingsOf` 同理。补「围栏内标题不算」的负控与「真实标题仍算」的正控。

## 修复判据

围栏内 `## 决策摘要` 不满足 checkFinalSections；围栏内 `## Protocol` 不被 sectionOf 当节；围栏内 `- HITL2 定稿` 不算 HITL2 记录；真实标题/真实决策行仍被认（正控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/protocol-core.spec.ts BUG-892 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "checks/lib/gates/protocol-audit-core.ts",
    "checks/lib/gates/protocol-core.ts",
    "checks/lib/gates/findings-core.ts",
    "checks/lib/gates/node-gate-reader-gate.ts",
    "tests/run/gates/protocol-core.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-892",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/protocol-core.spec.ts -t BUG-892",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/protocol-core.spec.ts"
  }
}
```
