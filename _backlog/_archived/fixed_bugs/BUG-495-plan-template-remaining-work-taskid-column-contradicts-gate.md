---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-495：plan.md 模板「剩余工作」列名 task_id 与 plan-gate 节点 id 判据互相矛盾

> 状态：已修 — 模板列名改 node（行值=节点 id）+ plan-gate 表头闭集 {node, task_id 历史兼容} + §4.3 补口径；本场剩余工作改写节点 id，8 条红全清；守卫 plan-gate.spec 表头例 + 负控。W2.4 plan-only 残余归 BUG-504（lead 补建 task）（去向：none — 机械+类修，审查：agent）（2026-12-01）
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
- 授权：实例修自授权落地（用户 2026-12-01 批量指示「准备一个一个修」）；模板列名改（pack 面）随 W3 拍板批。

## 复现

复现状态：稳定 — 同一命令稳定红（立卡时形态）：

```text
node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick
  P 「## 剩余工作」条目 task-1 不在节点表；…；task-8 不在节点表
```

模板病灶 = `packages/deep-research-pack/content/templates/run/plan.md`「剩余工作」节列名
`task_id`；skills/research-planning §4.3 只说「同步更新 ## 剩余工作」未给行值口径。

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

## 修法

1. 实例修（已落地）：剩余工作 10 行按主表映射改写为节点 id——「条目不在节点表」8 条红全清；
2. 模板修（W3 拍板后）：列名 `task_id` → `node` + 注释点明行值 = 节点表 id；plan-gate 负例同 diff；
3. W2.4 新症状：lead 补建 Team task 回填 task_id（随 BUG-504 唤醒指令一并下发）；「subagent 执行
   无 Team task」形态要不要在闭集开口子 = W3 拍板项。

## 修复判据

- 报告例（实例面，已满足）：同一命令复跑，门P 的「条目不在节点表」8 条红转清；
- 报告例（模板面，拍板后）：新 run 照模板填表不再产生 task-N 行；plan-gate 用例负控在库；
- W2.4 面：lead 补建后 plan 主表 task_id 收闭集，门P 对 W2.4 转绿。

## 修复落地（2026-12-01）

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-495-plan-template-remaining-work-taskid-column-contradicts-gate.md",
    "checks/lib/gates/plan-gate.mjs",
    "packages/deep-research-pack/content/templates/run/plan.md",
    "packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md",
    "tests/run/gates/plan-gate.spec.mjs"
  ],
  "red": {
    "command": "node checks/run-gates/node-gate.mjs research-workspace/drt_gaming-gpu-flagship-pick",
    "exit": 1,
    "output": "P 「## 剩余工作」条目 task-1 不在节点表；…；条目 task-8 不在节点表（修复前实跑）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/run/gates/plan-gate.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/plan-gate.spec.mjs"
  }
}
```

- 修法：模板列名 `task_id` → `node`（注释点明行值 = 节点 id）；plan-gate 表头闭集 {node, task_id（历史兼容）}；
  research-planning §4.3 补行值口径；spec 增 BUG-495 表头例 + 负控（node 表头写 task-N 仍红）。
- 修复后实跑：本场剩余工作改写节点 id 后「条目不在节点表」8 条红全清；plan-gate.spec 全绿。
  W2.4 的 plan-only 红（subagent 执行无 Team task）仍属执行面，待 lead 补建（BUG-504 唤醒一并下发）。
