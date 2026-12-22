---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1058：hitlAskGate 漏检 isLeadLog，且 BUG-897 (workspaceRoot, slug) 隔离在 4 处门禁漏接

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：追踪 BUG-897 的所有 `scanWitnessLogs` / `bundleSlug` 调用点。

## 症状

`hitlAskGate` 不调 `isLeadLog` 也不绑 `workspaceRoot`（子代理或别仓同 slug 即可过 HITL1）；`scanWitnessLogs` 在 `header.cwd === null` 时跳过 cwd 过滤且调 `finalPathOf` 而非 `finalPathOfWithin`；`presentedInLogs`/`hitl2ReplyInLogs`/`hitl2RowGate`/`run-accept.ts:202`/`silent-zone-core.ts:311` 均漏传 `workspaceRoot`；`verdict-audit.ts:222` 对非 `drt_` 目录置 `bundleSlug: null` 关闭 `session-owner` 检查。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（node-gate-session-gates.ts · run-accept.ts · silent-zone-core.ts · verdict-audit） / ② 行为
- DSH 不变量：fail-loud — 见证会话必须绑定 `(workspaceRoot, slug)` 且 HITL1 仅认 Lead 日志
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `node-gate-session-gates.ts:356-388,514,530,569-605,680`、`run-accept.ts:202`、`silent-zone-core.ts:311`、`verdict-audit.ts:222`

```text
// node-gate-session-gates.ts:569-605: hitlAskGate never calls isLeadLog(text) or filters by workspaceRoot
```

## 根因（假设 → 已证）

已证：BUG-897 只给部分入口补了参数，未将 `workspaceRoot` 设为 `scanWitnessLogs` 必填项并强制 `isLeadLog`。

## 牵出的失败类

- 同机制第 2 次（BUG-897 修复不全）｜处置：类修。

## 修法

`workspaceRoot` 改为必填（缺失 fail-closed）；`hitlAskGate` 强制 `isLeadLog(text)`；`finalPathOf` 换为 `finalPathOfWithin(path, workspaceRoot)`；非 `drt_` 目录不静音关闭 `session-owner`。

## 修复判据

- 别仓同 `drt_demo` 会话、subagent HITL1 日志、`header.cwd === null` 会话均不再满足门禁；同工作区合法 Lead 会话照常通过。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-session-gates.ts",
    "checks/run-gates/verdict-audit.ts",
    "tests/run/gates/node-gate-session.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-session.spec.ts -t BUG-1058",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-session.spec.ts -t BUG-1058",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/node-gate-session.spec.ts"
  }
}
```
