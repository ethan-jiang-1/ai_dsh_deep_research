---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-573：`scanRunsCatalog` 仅凭 `delivered.json` 文件名判 `delivered`，损坏回执与 `gate: FAIL` 回执均被工作台标为「已交付」

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — scanRunsCatalog 复用 decodeDeliveredReceipt + deliveryFromReceipt 校验 delivered.json，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
工作区目录扫描函数 `scanRunsCatalog` 仅判断根目录是否存在名为 `delivered.json` 的文件条目，既不解码验证 JSON 合法性、不校验 `gate.status`，也不核对对应 `final/vN.md` 是否存在。结果：
1. `delivered.json` 内容为损坏文本 `{not valid json` 且 `final/` 下无任何 `vN.md` 时，`scanRunsCatalog` 仍返回 `status: 'delivered', delivered: true, latestFinalVersion: null`；
2. `delivered.json` 明确记录 `gate: { status: 'FAIL' }` 时，`scanRunsCatalog` 仍返回 `status: 'delivered', delivered: true`。

## 分诊与授权
- 严重级：P1（Research Hub「研究档案」列表会向用户把未过门槛或回执已损坏/截断的研究亮绿牌标为已交付）
- 表面 / 边界：`packages/deep-research-pack/src/lib/workspace/runs-catalog.ts`（第 157 行 `hasFileEntry(view, 'delivered.json')`）
- DSH 不变量：强正面终局态（`delivered`）只能基于结构解码与门禁状态通过，不得仅凭空/坏文件名冒充完成（fail-loud / 诚实语义）
- 触及面：`packages/deep-research-pack/src/lib/workspace/runs-catalog.ts`、`RunsView.tsx`
- 授权：待定（需决定对损坏 `delivered.json` 是降级 `unreadable` 还是拒绝标 `delivered`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3.mjs` `D1_runsCatalogDeliveredLie` 在真实临时工作区调用 `scanRunsCatalog()`。

实测输出：
```json
[
  {
    "slug": "corrupt_receipt",
    "status": "delivered",
    "delivered": true,
    "finalVersion": null
  },
  {
    "slug": "failed_gate",
    "status": "delivered",
    "delivered": true,
    "finalVersion": 1
  }
]
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/lib/workspace/runs-catalog.ts` 第 157 行直接写 `const delivered = hasFileEntry(view, 'delivered.json')`，随后在 `deriveStatus`（第 100 行）中只要 `args.delivered` 为真即无条件返回 `'delivered'`，完全跳过内容读取与校验。

## 牵出的失败类
存在性检查冒充契约通过校验（只检查文件名存在不检查 schema 与 gate 结论）。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-573：损坏或 gate:FAIL 的 delivered.json 仍被 scanRunsCatalog 判为 delivered"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/workspace/runs-catalog.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/workspace/runs-catalog.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
