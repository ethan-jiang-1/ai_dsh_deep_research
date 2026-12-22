---
status: 修复落地
severity: P0
opened: 2026-12-23
source: toolchain
---

# BUG-1085：export-handoff 禁入正则漏放 research-workspace/drt_* 与 sessions 直子目录

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-51 Ch.05 门禁反常探针（对 `FORBIDDEN_ENTRY_PATTERNS` 注入直子目录样本）；node 当场复现。

## 症状

交接包边界检查正则在消费 `research-workspace/` 后又要求 `(?:^|/)`，导致 `ai_dsh_deep_research/research-workspace/drt_secret/final.md` 与 `.../research-workspace/sessions/s1.jsonl` 均不被拦截，可能将私密研究 bundle 或会话打进交接包。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：release toolchain（tools/release/export-handoff.ts:58） / ② 行为
- DSH 不变量：fail-loud — 交接包不得夹带运行态 bundle 或会话日志
- 触及面：release / 交付物安全边界
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `FORBIDDEN_ENTRY_PATTERNS.some(r => r.test("ai_dsh_deep_research/research-workspace/drt_secret/final.md"))` 实测 `false`；`sessions/s1.jsonl` 实测 `false`。

## 根因（假设 → 已证）

已证：`tools/release/export-handoff.ts:58` 写成 `research-workspace/.*(?:^|/)(?:sessions|drt_[^/]+)(?:/|$)`，前段 `research-workspace/` 吃掉了唯一的 `/`。

## 牵出的失败类

同机制第 1 次（正则锚点自相矛盾）｜处置：实例修 + 补正负样本矩阵。

## 修法

改为 `research-workspace/(?:.*/)?(?:sessions|drt_[^/]+)(?:/|$)`。

## 修复判据

- 直子目录与嵌套子目录下的 `sessions/`、`drt_*/` 均命中拒绝。
- 负控：`research-workspace/method-library.md` 等非禁项按现有策略处理。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "tools/release/export-handoff.ts",
    "tests/run/harness/port-reclaim.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/harness/port-reclaim.spec.ts -t \"BUG-1085\"",
    "exit": 1,
    "output": "false !== true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/harness/port-reclaim.spec.ts -t \"BUG-1085\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/harness/port-reclaim.spec.ts"
  }
}
```
