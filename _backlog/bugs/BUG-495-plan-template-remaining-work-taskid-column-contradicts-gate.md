---
status: 排查中
severity: P2
opened: 2026-12-01
---

# BUG-495：plan.md 模板「剩余工作」列名 task_id 与 plan-gate 节点 id 判据互相矛盾

> 状态：排查中 — 模板原文与门禁红证两面对齐；修复未授权（本轮指令 = 报卡）｜严重级：P2
> 发现于：真实 run `drt_gaming-gpu-flagship-pick`（门P 8 条红）。

**症状：** `content/templates/run/plan.md` 的「## 剩余工作」表格**列名就叫 `task_id`**：

```text
| task_id | state |
|---|---|
| — | 完成 |
```

照模板填的 run（本场：task-1…task-8）被 plan-gate 判 8 条红——门P 校验**行值必须是节点表
id（W1.1 等）**：「『## 剩余工作』条目 task-1 不在节点表…task-8 不在节点表」。模型是按模板
列名的字面义填的（task_id 列填 task-N，完全自洽）；判据要的是节点 id。模板与门禁对同一列
各说一套。

**机械红证（已跑）：**

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  P 「## 剩余工作」条目 task-1 不在节点表；…；条目 task-8 不在节点表
```

## 分诊与授权

- 严重级：P2 — 每个照模板填表的 run 都会稳定红门P（模板诱导违约），但被门拦下、可修。
- 表面 / 边界：pack 模板 + run 门判据 / 真实 run bundle × 机械门。
- DSH 不变量：不适用（门如实红；病在模型可见面自相矛盾）。
- 触及面：pack 公共行为（改 `content/templates/run/plan.md` 模板列名 + 可能的 plan-gate
  同步）→ 修复走等人拍板。
- 授权：未授（用户 2026-12-01 指示「有问题就报bug」——报卡不修）。

## 复现

复现状态：稳定 — 模板行（`packages/deep-research-pack/content/templates/run/plan.md`「剩余工作」
节）与门禁红（同一条 node-gate 命令）双面对照；skills/research-planning §4.3 只说
「同步更新 ## 剩余工作」未给行值口径，模板列名是唯一形状线索。

## 根因（假设 → 已证）

模板沿用了节点表 task_id 映射列的列名，而门P 的判据（按节点表 id 集合校验行值）从没和模板
列名对齐过——两套口径各写各的。修复方向两选一（修复时就近定）：模板列名改 `node` / `id`，
或门P 放行 task-N 形态。前者更符合「剩余工作 = 节点状态投影」的语义（task_id 本就是
「当前会话映射、不作引用」——skills §0 自己说的）。

## 牵出的失败类

- 同机制第 N 次：**模板↔门禁口径分叉**（历史：BUG-465 plan 模板对齐 PLAN_KINDS 是同族——
  模板修过一轮，漏了这个列名）。
- 处置：类修——修模板列名 + 同 diff 跑 plan-gate 负例。

## 下一步

1. 修模板列名（`task_id` → `node`）+ 注释一行点明行值 = 节点表 id；改夹具看红再还原；
2. 修复判据：本场按节点 id 重填「剩余工作」后门P 转绿 + plan-gate 既有用例全绿。
