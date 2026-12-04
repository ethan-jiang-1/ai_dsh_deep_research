---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-587：`renderDeckHtml` 未把横向条形图 `barPct` 钳制在 `0..100%`，导出 HTML 条形图溢破卡片边界

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — renderDeckHtml 与 BriefView 共用 clampBarPct 将条形图宽度严格钳制于 [0, 100]%，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在线 `BriefView.tsx` 会把 `comparisons[].rows[].barPct` 钳制到 `[0, 100]` 范围，但同源独立导出函数 `renderDeckHtml`（`deck-html.ts`）直接输出 `width:${row.barPct}%`。当模型产出 `barPct: 180` 或负数 `-35` 时，导出的独立 HTML 简报渲染出 `style="width:180%"` / `style="width:-35%"`，导致条形填充溢破轨道边界或负数无效宽度。

## 分诊与授权
- 严重级：P2（导出 HTML 与驾驶舱实屏呈现同一 `brief-vN.json` 时行为不一致，极端比例值破坏导出报告排版）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/deck-html.ts`
- DSH 不变量：在线 `BriefView` 与离线 `renderDeckHtml` 应共享同一条 `barPct` 钳制与校验逻辑
- 触及面：`packages/deep-research-pack/src/lib/run/deck-html.ts`
- 授权：待定（在 `deck-html.ts` 复现或提取共享 clamp helper 至 `[0, 100]`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch5.mjs` `K4_deckBarClampAndToc`。

实测输出（输入 `barPct: 180` 与 `barPct: -35`）：
```json
{
  "barWidths": ["180%", "-35%"]
}
```

## 根因（假设 → 已证）
已证：`BriefView.tsx` 修补了 `barPct` 的 `[0, 100]` 钳制，但 `deck-html.ts` 直接拼接未经钳制的 `row.barPct`。

## 牵出的失败类
在线 React 视图与离线 HTML 导出模板两份渲染器分叉维护，修复只在 UI 组件侧落地而未同步至导出器。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "packages/deep-research-pack/src/client/research-final/BriefView.tsx",
    "tests/cockpit/lib/run/brief-deck.spec.mjs",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/brief-deck.spec.mjs tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-587：barPct=180 或负数在 HTML 与 BriefView 中输出超出 0..100% 的 width style"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/brief-deck.spec.mjs tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/brief-deck.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
