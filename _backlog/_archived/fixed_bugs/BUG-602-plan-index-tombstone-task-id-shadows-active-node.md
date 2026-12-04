---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-602：`planIndex` 将已退场墓碑节点（`superseded_by`/`retired`/`merged_into`）优先索引进 `byTaskId`，遮蔽接替活节点导致状态错判与任务溢出

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — planIndex 与 planNodeOf 保护活跃节点不被退场墓碑节点覆盖，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `plan.md` 节点表中，当被取代/退场的墓碑行（如 `W1.1` 标为 `superseded_by:W2.1`）出现在接替它的活节点行（`W2.1`, `active`）之前且沿用了同一 `task_id`（如 `task-1`）时，`planMappingOf` 将活节点 `W2.1` 错标为 `state: 'duplicate'`（前端显示 `"状态未知（task_id 重复：task-1）"`），并把真实运行中的 `task-1` 丢进 `tasksOutsidePlan`（`mapped: 0, duplicate: 1, tasksOutsidePlan: 1`）。

## 分诊与授权
- 严重级：P1 — v2+ 计划演进引入墓碑行后会导致图谱页面把正常推进的活节点全部判为未知/重复并丢失任务映射
- 表面 / 边界：`packages/deep-research-pack/src/lib/plan/plan-index.ts`（315–320, 490–493 行）、`packages/deep-research-pack/src/lib/plan/graph-model.ts`（113–148 行） / pack lib 纯函数边界
- DSH 不变量：图谱投影真值 — 已退场墓碑不得遮蔽活跃节点对 `task_id` 的唯一合法绑定
- 触及面：none — 计划图索引构建局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 构造包含 `superseded_by:W2.1`（`W1.1`）与 `active`（`W2.1`）共享 `task-1` 的 `plan.md` 调用 `planIndex` / `planMappingOf`。
边界：`pack lib` / `plan-index` + `graph-model` 边界 —

```bash
./node_modules/.bin/tsx -e "
import { planIndex } from './packages/deep-research-pack/src/lib/plan/plan-index.ts';
import { planMappingOf, planNodeStateOf, coverageOf } from './packages/deep-research-pack/src/lib/plan/graph-model.ts';
const md = [
  '# Plan — demo', '', '图版本：v2', '', '## 节点表', '',
  '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  '| W1.1 | — | superseded_by:W2.1 | broad-scan | old scan | scout | — | leads.md | ok | 1 | L1 | task-1 |',
  '| W2.1 | — | active | deep-dive | new dive | analyst | — | evidence/e1.md | ok | 1 | L1 | task-1 |',
].join('\n');
const idx = planIndex(md);
const tasks = [{ id: 'task-1', status: 'completed', ready: true, blockedBy: [] }];
const mapRes = planMappingOf(idx, tasks);
console.log('E4 mapping W2.1:', JSON.stringify(mapRes.mapping.get('W2.1')));
console.log('E4 state W2.1:', JSON.stringify(planNodeStateOf(mapRes.mapping.get('W2.1'), false, undefined)));
console.log('E4 tasksOutsidePlan:', JSON.stringify(mapRes.tasksOutsidePlan.map((t) => t.id)), 'coverage:', JSON.stringify(coverageOf(idx, tasks, mapRes)));
"
```

实测输出：
```
E4 mapping W2.1: {"planId":"W2.1","state":"duplicate","declaredTaskId":"task-1"}
E4 state W2.1: {"text":"状态未知（task_id 重复：task-1）","icon":"?","color":"var(--dsw-alias-state-warn-label)"}
E4 tasksOutsidePlan: ["task-1"] coverage: {"planNodes":1,"topNodes":1,"mapped":0,"unmapped":0,"stale":0,"planOnly":0,"duplicate":1,"teamTasks":1,"tasksOutsidePlan":1}
```

## 根因（假设 → 已证）
已证：`planIndex`（`plan-index.ts:315-320`）对全部节点（含墓碑节点）按行序先到先得填入 `byTaskId`，`planNodeOf`（490–493）返回首个匹配行 `W1.1`；随后 `planMappingOf`（`graph-model.ts:113-148`）跳过 `!isActivePlanNode(W1.1)` 并将 `W2.1` 误判为 `duplicate`。

## 牵出的失败类
生命周期过滤只做在消费侧（`graph-model`）而未同步做在索引侧（`planIndex.byTaskId`），导致墓碑与活节点混用同一查找表时发生遮蔽。

## 修法

plan-index.ts 区分 superseded_by 墓碑与活跃节点，建索引与查节点优先保留活跃行。

## 修复判据

tests/cockpit/lib/plan/plan-index.spec.mjs BUG-602 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/plan/plan-index.ts",
    "tests/cockpit/lib/plan/plan-index.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/plan/plan-index.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-602 planIndex & planNodeOf：墓碑节点（superseded_by）不得遮蔽共享 task_id 的活跃节点"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/plan/plan-index.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/plan/plan-index.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
