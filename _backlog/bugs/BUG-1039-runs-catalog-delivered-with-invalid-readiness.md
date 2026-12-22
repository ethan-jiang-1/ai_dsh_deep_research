---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1039：runs-catalog 在 review/readiness.json 损坏（invalid）时仍返回 status: "delivered"

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：走读 `runs-catalog.ts:90-100,218-235` 对照 `brief-fold.ts` 状态折算。

## 症状

当 `review/readiness.json` 含损坏 JSON（`state: "invalid"`）但 `delivered.json` 与 `final.md` 在盘时，`scanRunsCatalog` 未设置 `unreadableError`，`verdict` 折成 `"unconfirmed"`，`deriveStatus` 仅拦截 `"fail"`/`"conflict"`，最终仍返回 `{ status: "delivered", reviewVerdict: "unconfirmed" }`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/workspace/runs-catalog.ts） / ② 行为
- DSH 不变量：fail-loud — 审查声明损坏不得展示干净的已交付绿态
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需 tmpdir 束夹具） — 读码确认 `runs-catalog.ts:90-100,218-235`；判读：`deriveStatus` 漏判 `reviewVerdict === "unconfirmed"`

```text
// runs-catalog.ts:218-235: deriveStatus blocks only 'fail' and 'conflict', falls through to 'delivered'!
```

## 根因（假设 → 已证）

已证：`review/readiness.json` 读取态 `invalid` 未参与 `unreadableError` 或阻断 `"delivered"` 分支。

## 牵出的失败类

- 同机制第 1 次（RE-51 静默降级假绿）｜处置：类修。

## 修法

在 `readiness.state === "invalid"` 或 `"unreadable"` 时阻断 `"delivered"`（置为不可读/待复核态），对齐 `brief-fold.ts`。

## 修复判据

- 含 `{CORRUPT` `readiness.json` 的束不再返回 `status: "delivered"`；合法 `PASS` 声明仍返回 `"delivered"`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/workspace/runs-catalog.spec.ts -t BUG-1039",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/workspace/runs-catalog.spec.ts -t BUG-1039",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/workspace/runs-catalog.spec.ts"
  }
}
```
