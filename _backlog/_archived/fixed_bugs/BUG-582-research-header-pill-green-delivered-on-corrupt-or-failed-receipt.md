---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-582：`ResearchHeaderPill` 对损坏 `delivered.json` 与 `gate: FAIL` 回执仍亮绿「报告已就绪」并跳向不存在的 `final.md`

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — ResearchHeaderPill 严格依 decodeDeliveredReceipt + deliveryFromReceipt 亮绿（移除磁盘兜底），去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
会话顶栏状态胶囊 `ResearchHeaderPill` 在 journal 窗口尚无 `present` 声明时回查磁盘 `delivered.json`。只要磁盘根目录存在名为 `delivered.json` 的文件条目，即使：
1. `delivered.json` 为损坏 JSON（`{corrupt json`）且束目录中没有任何 `final.md` / `final/vN.md`；或
2. `delivered.json` 明确记录 `gate: { status: "FAIL" }`（且没有 `final.md`），
`ResearchHeaderPill` 仍渲染绿色已完成胶囊 `「报告已就绪」`（`pillDelivered`），点击直接调用 `openFinal(sessionId, 'drt_<slug>/final.md')` 打开一个不存在的文件。

## 分诊与授权
- 严重级：P1（会话顶栏全时常驻按钮把失败门槛/损坏回执谎报成“报告已就绪”，点击打开空报错页签）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHeaderPill.tsx`（第 84–97 行）
- DSH 不变量：未通过 `decodeDeliveredReceipt` 且未核验 `gate` 与交付文件路径真实存在前，不得把运行状态置为 `delivered`
- 触及面：`packages/deep-research-pack/src/client/ResearchHeaderPill.tsx`
- 授权：待定（需去掉第 96 行对失败回执的无条件 `setDiskDelivered(fallbackPath)` 兜底，或仅在 `final.md` 真实可读时兼容老 legacy 无回执目录）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch4.mjs` `H1_headerPillCorruptOrFailedReceipt`。

实测输出：
```json
{
  "corruptReceiptPillText": "报告已就绪",
  "corruptOpenedPaths": [["s-h1", "drt_corrupt/final.md"]],
  "failGateReceiptPillText": "报告已就绪",
  "failGateOpenedPaths": [["s-h1b", "drt_failgate/final.md"]]
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/ResearchHeaderPill.tsx` 第 84–96 行在 `hasReceipt === true` 但 `readArtifact(..., decodeDeliveredReceipt)` 失败或 `deliveryFromReceipt(art.value, slug)` 返回 `null` 后，并未提前返回，而是落入第 96 行无条件执行 `setDiskDelivered(fallbackPath)`（`drt_<slug>/final.md`）。

## 牵出的失败类
磁盘补偿回退分支未区分「合法老格式 / 缺省回执」与「解码失败 / gate FAIL」，失败即回退为硬编码成功路径。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHeaderPill.tsx",
    "tests/cockpit/client/runs-view-ownership.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/runs-view-ownership.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-582：delivered.json 损坏或 gate:FAIL 时顶栏胶囊仍渲染「报告已就绪」并跳向不存在文件"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/runs-view-ownership.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/runs-view-ownership.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
