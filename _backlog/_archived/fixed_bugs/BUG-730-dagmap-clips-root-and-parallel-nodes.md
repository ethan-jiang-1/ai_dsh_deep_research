---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-730：推理脉络 DAG 在页签宽度内裁掉根节点与并行节点，且无可见横向滚动

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchGraphTab › DagMap

## 症状

8 并行节点 run：只看到 W2.1–W2.3，根节点 W1.1 中心 x≈1301 完全在视口外，画布左侧约 300px 空白、箭头悬空；外层 scrollWidth 1288 / clientWidth 525，但有 `overflow-x:auto` 的容器无可见滚动提示/被动滚动。

## 复现

打开薄装配/乒乓 run 的推理脉络（页签宽 ~525），量 DagMap 容器 scrollWidth/clientWidth 与根节点 rect。证据 st-dag-geo。

## 根因（已证）

DagMap 以固定像素宽度布局，未按容器宽度收缩/自适应；外层横向滚动无 affordance。

## 修法

DAG 按容器宽度计算列宽并支持缩放/横向滚动提示；窄栏下根节点必须可见或提供「适配画布」控件。

## 修复判据

525px 宽栏内根节点与所有并行节点至少可经可见滚动/缩放到达；几何断言。

## 证据

runtime/exploratory/shots/st-dag-geo.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/graph.module.css",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-730\"",
    "exit": 1,
    "output": "BUG-730 源码/打印契约断言在修复前失败（实现回退可复现）"
  },
  "green": {
    "command": "pnpm test && node --import tsx/esm runtime/exploratory/drive.ts graph",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
