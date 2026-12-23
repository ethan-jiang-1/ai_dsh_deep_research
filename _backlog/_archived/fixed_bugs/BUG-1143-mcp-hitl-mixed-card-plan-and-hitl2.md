---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1143：hitl-resolver 在 hitl1_plan 与 hitl2_delivery 缺失混合卡守卫自动代答澄清子题

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 Ch.07 RES-REM 对抗探索（BUG-1122/1123 残差，Node v24.23.0 动态复现）

## 症状
当 `hitl1_plan` 或 `hitl2_delivery` 卡片里夹带了非标准高风险子题（如 `billing_scope: "确认购买付费套餐"` 或 `data_scope: "补研究：购买昂贵商业库"`）时，`resolveHitlQuestion` 未挂起等人，而是自动代答选中高风险选项。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-hitl；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调 `resolveHitlQuestion`
边界：mcp / ② 行为
传入含 `hitl1_plan` + `billing_scope`（或 `hitl2_delivery` + `data_scope`）且 `hitlMode: "auto_all"` 的卡片；返回 `action: "reply"` 且分别选中 `确认购买付费套餐` 与 `补研究：购买昂贵商业库`。

## 根因（假设 → 已证）
`mcp/src/hitl-resolver.ts:313-330` 与 `:347-370` 未复用 `hitl1_intake`（`:290-303`）的混合卡检测；`buildAnchoredAnswers` 将宽松正则 `/确认|proceed|start/i`、`/补研究|rerun|expand|supplement/i` 同样作用到了附加澄清子题。
根因证据：Node v24.23.0 动态复现：`{"r1":"auto_hitl1_plan_approved: 按计划开跑 / 确认购买付费套餐","r2":"auto_hitl2_rerun_1: 补研究 / 补研究：购买昂贵商业库"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1123）｜处置：类修 — 对全部 `hitl1_intake` / `hitl1_plan` / `hitl2_delivery` 统一前置混合卡挂起守卫

## 修法
在 `resolveHitlQuestion` 顶层统一检查：凡存在任何非当前卡标准 ID 的子题且非明确安全白名单，一律 `suspend` 交人工裁决。

## 修复判据
三类 HITL 卡夹带任意未知/付费/范围子题时均返回 `action: "suspend"`；纯标准单卡正常自动作答。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1143\"",
    "exit": 1,
    "output": "AssertionError: mixed card auto-answered"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1143\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-p0.spec.ts"
  }
}
```
