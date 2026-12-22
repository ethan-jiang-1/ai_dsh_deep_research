---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1122：hitl-resolver 否定词遗漏叠加 description 回退与宽泛正则，auto_all 会反向误选定稿/暂缓

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 HITL 决策矩阵反审。

## 症状

`NEGATED_OPTION_PREFIX_RE` 漏掉 `暂缓/跳过/取消/放弃/先修订/稍后/skip/cancel/defer`，叠加 `pickOptionLabel` 回退 `description` 与宽泛 `/确认|交付/i`：`"暂缓交付并补查数据"` 被选为 `auto_hitl2_finalize_pass`，`"定稿（跳过补研究）"` 被选为 `auto_hitl2_rerun_1`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：mcp（mcp/src/hitl-resolver.ts:92-93,133-150,301-309,337-345,380-383） / ② 行为
- DSH 不变量：fail-loud — 自动应答歧义或含否定/暂缓语时必须挂起交由人工
- 触及面：mcp 公共行为 / HITL 安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：否定前缀覆盖不全；将 `description` 混作主决策标签匹配源；回退正则过于宽泛。

## 牵出的失败类

同机制第 2 次（BUG-1070 残留）｜处置：类修。

## 修法

扩充中英文否定/暂缓/跳过词；高风险决策（finalize/rerun/approve）仅匹配 `label` 且拒收含冲突动词选项；不唯一或含歧义时 `mustAskUser: true`。

## 修复判据

- `"暂缓交付并补查数据"`、`"定稿（跳过补研究）"`、`"先修订范围，稍后再确认"` 均不被错误自动选中。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1122\" mcp/tests/unit/hitl-resolver.spec.ts",
    "exit": 1,
    "output": "AssertionError: 含暂缓/先修订选项误选 auto_hitl2_finalize_pass (reply !== suspend)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1122\" mcp/tests/unit/hitl-resolver.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
