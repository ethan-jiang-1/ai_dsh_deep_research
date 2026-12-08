---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-729：已交付 run 的「推理脉络」仍显示完成度不足与「可能卡住」警示

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：研究状态页签 › 推理脉络（ResearchGraphTab / plan-graph attention）

## 症状

乒乓与头部 GPU 两个已交付 run：图头仍 `完成 4/8`、`⚠ 2 可能卡住`，W3.1/W3.2 标「⚠ 可能卡住」，W4.1「● 进行中（owner 未知）」，并出现「需要你注意」琥珀卡；工业自动化 11/11 是唯一干净的对照。

## 复现

打开「中美乒乓球的差异」或「头部 GPU 显卡游戏选购对比」→ 分屏看状态 → 推理脉络，读图头与警示卡；截图 st-graph2/st-graph-detail。

## 根因（已证）

图模型只消费 Team task 状态与 owner 活跃度，未消费 run 交付事实（final/present），已交付后仍按「任务在飞」启发式告警。

## 修法

图侧注入 delivery/final 事实：已交付 run 的 attention 降级为「交付后残留（只读）」或抑制；节点终态按交付事实收口。

## 修复判据

已交付 run 不再出现 `⚠ N 可能卡住`/「需要你注意」当且仅当无真实未完成交付项；未交付 run 仍保留告警。

## 证据

runtime/exploratory/shots/st-graph2-1280x800.json；st-graph-detail-1.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/plan/plan-graph.ts",
    "packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx",
    "packages/deep-research-pack/src/client/research-graph/types.ts",
    "packages/deep-research-pack/src/client/contract/status-types.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/lib/plan/plan-graph.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/plan/plan-graph.spec.ts --test-name-pattern \"BUG-729\"",
    "exit": 1,
    "output": "delivered 态 attentionOf 仍返回 stalled 告警"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/plan/plan-graph.spec.ts"
  }
}
```
