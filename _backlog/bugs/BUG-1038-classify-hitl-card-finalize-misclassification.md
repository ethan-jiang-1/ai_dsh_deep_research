---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1038：classifyHitlCard 在整段 JSON 优先扫 finalize——将含否定/范围问的卡误判为 hitl2_delivery

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：测试含 `"Before we finalize..."` 与 `"Do not finalize yet..."` 的问卡；动态复现。

## 症状

问题正文或描述中出现英文 `finalize` 时，无论是不是 HITL1 或澄清卡，`classifyHitlCard`（经 `src/hitl.ts` 供 MCP `HitlResolver` 复用）一律先命中 `HITL2_CARD_TEXT_RE` 返回 `"hitl2_delivery"`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（research-projection.ts · src/hitl.ts · hitl-fold.ts） / ② 行为
- DSH 不变量：fail-loud — 卡片分类只认结构化 ID 与正向选项标签，不误读散文提及
- 触及面：pack 公共行为 / HITL 路由
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `classifyHitlCard`

```text
classifyHitlCard({ questions: [{ header: '研究范围', prompt: 'Before we finalize the research type, which market?' }] }) // Actual: 'hitl2_delivery'
classifyHitlCard({ questions: [{ id: 'scope_q', prompt: 'Do not finalize yet — should we include EU?' }] }) // Actual: 'hitl2_delivery'
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/events/research-projection.ts:110-136` 在 `HITL1_*_TEXT_RE` 之前对 `JSON.stringify(obj)` 全文跑无否定感知的 `HITL2_CARD_TEXT_RE`。

## 牵出的失败类

- 同机制第 2 次（与 BUG-963/965 文本启发式夺权同源）｜处置：类修。

## 修法

只匹配结构化 `question.id` 与正向选项 `label`（不扫 `prompt`/`description`），且对否定前缀排除；与 `hitl-fold.ts:183` 收口同源。

## 修复判据

- 上述两例分别返回 `"hitl1_intake"` 与 `"clarification"`；真正的 HITL2 交付卡仍返回 `"hitl2_delivery"`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/lib/events/hitl-fold.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1038",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-1038",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-projection.spec.ts"
  }
}
```
