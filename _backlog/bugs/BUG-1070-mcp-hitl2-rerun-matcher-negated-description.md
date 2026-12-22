---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1070：MCP HITL2 自动补研正则扫否定式 description——错选「定稿（按现稿交付）」执行补研

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：构造 description 含 `"不补研究，直接按现稿交付"` 的定稿选项并触发 `readiness: fail` auto-rerun；动态复现。

## 症状

`resolveHitlQuestion` 在 `readiness: fail`、`autoReruns: 0 < 1` 时错选了 `"定稿（按现稿交付）"`，同时附加 `"自动补研（第 1/1 轮）"` 指令自相矛盾。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/hitl-resolver.ts） / ② 行为
- DSH 不变量：fail-loud — 自动应答不得选择与目标意图相反的选项
- 触及面：mcp 公共行为 / HITL 安全
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `resolveHitlQuestion`

```text
resolveHitlQuestion({
  questions: [{ id: 'hitl2_delivery', question: '交付确认', options: [
    { label: '定稿（按现稿交付）', description: '不补研究，直接按现稿交付' },
    { label: '补研究', description: '针对缺口补查' },
  ]}],
  hitlMode: 'auto_all', preferences: {}, readiness: { verdict: 'fail', summary: 'critical=1' }, autoReruns: 0, maxAutoReruns: 1,
})
// Actual: selected=['定稿（按现稿交付）'], detail='auto_hitl2_rerun_1: 定稿（按现稿交付）'
```

## 根因（假设 → 已证）

已证：`mcp/src/hitl-resolver.ts:122-137,282,317,360` 的 `pickOptionLabel` 对 `opt.label` + `opt.description` 跑无否定感知正则（`hitl1_plan` 与 `hitl2` 定稿同理）。

## 牵出的失败类

- 同机制第 3 次（否定描述误匹配，参考 BUG-965）｜处置：类修。

## 修法

仅在 `opt.label` 上优先匹配锚定词；若回退 `description` 须过滤否定前缀（`不`/`非`/`勿`/`no`/`not`）并遇歧义时挂起。

## 修复判据

- 上述输入选中 `"补研究"`；仅在 `description` 含 `"不补研究"` 的选项绝不被选为补研；歧义时 `suspend`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1070",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-1070",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
