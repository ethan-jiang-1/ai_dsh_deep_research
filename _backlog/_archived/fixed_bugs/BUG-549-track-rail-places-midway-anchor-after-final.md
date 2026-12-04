---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-549：`TrackRail` 将 `anchors.slice(2)`（`◆中途确认`）渲染在「交付」之后而非执行步骤之中

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — TrackRail 将中途扩展锚点插入主轨当前步骤之后、anchor-2 与交付之前，修正阶段时序位置，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当研究进行过程中出现契约外中途问询（`anchorMidway`，「◆中途确认（N 问） ⏳」）时，`TrackRail` 把第 3 个起之后的锚点（`anchors.slice(2)`）整段拼接在 `steps.slice(6)`（即末步「交付」）之后，在流程轨最右侧显示为：`◆交付审阅 ·` → `交付` → `◆中途确认（1 问） ⏳`，流程顺序与实际意义颠倒。

## 分诊与授权
- 严重级：P2（流程轨道位置语义错乱，「中途确认」看起来发生在「交付」之后）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/TrackRail.tsx` × `hitl-fold.ts` `deriveAnchors`
- DSH 不变量：流程轨语义忠实呈现
- 触及面：`packages/deep-research-pack/src/client/research-status/TrackRail.tsx:69-75`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — RTL 渲染 `deriveAnchors` + `TrackRail`（`explore-rtl-probe.mjs` `trackRailMidwayOrder`）
边界：keyless，`question.md` 已在场、`delivered` 为 false、末条开放 `ask_user_question` 为 `midway_confirm`

实测输出（`explore-rtl-probe.mjs`）：
```json
"nodeTexts": [
  "◆立项确认 ✓",
  "立项", "组队", "侦察", "挖掘", "综合", "审查",
  "◆交付审阅 ·",
  "交付",
  "◆中途确认（1 问） ⏳"
]
```

## 根因（假设 → 已证）
已证：`TrackRail.tsx:69-75` 先拼 `anchor-1` → `steps[0..5]` → `anchor-2` → `steps[6..]`（交付），最后才把 `...anchors.slice(2)` 放在数组最末位，忽略了 `anchor-extra` 实质是位于 `anchor-1` 与 `anchor-2` 之间的「中途确认」。

## 牵出的失败类
- 同机制第 1 次｜处置：无

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：将 `anchor-extra`（中途确认）插入当前正在执行的中间步骤处或 `steps[0..5]` 与 `◆交付审阅` 之间，而不是排在「交付」之后。

## 修复判据
1. `anchorMidway` 在流程轨中出现在 `◆交付审阅` 与 `交付` 之前（例如随当前活动中间步或 `审查` 前）。
2. 在 [tests/](../../../tests/) 补充带 `anchor-extra` 的轨道顺序断言。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/TrackRail.tsx",
    "tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-549：扩展锚点(pos=3022)必须排在「交付」(pos=2720)之前"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-status/protocol-radar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/protocol-radar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
