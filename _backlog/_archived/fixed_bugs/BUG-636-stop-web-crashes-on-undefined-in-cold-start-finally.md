---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-636：`stopWeb(undefined)` 未判 `undefined`，导致 `cold-start.entry.mjs` 启动失败时在 `finally` 抛 `TypeError` 并泄漏端口与临时目录

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — stopWeb 处理 null/undefined/已退出子进程安全返回 true，cold-start finally 隔离清理异常，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`checks/lib/harness/clean-room.mjs:125` 的 `stopWeb(child)` 只检查 `if (child === null || child.exitCode !== null)`，未处理 `undefined`。而在 `checks/smoke/cold-start.entry.mjs:50, 86` 中，`finally` 块先执行 `await stopWeb(web?.child)` 再执行 `await reclaimPort(PORT)` 与 `rmSync(home)`。一旦 `bootCleanRoom` 在赋值给 `web` 之前抛错失败，`web?.child` 为 `undefined`，`stopWeb(undefined)` 直接抛出 `TypeError: Cannot read properties of undefined (reading 'exitCode')`，掩盖原始失败异常并跳过端口回收与临时目录清理。

## 分诊与授权
- 严重级：P1 — 干净室烟测失败时不仅掩盖根因报错，还会在 `finally` 崩溃泄漏子进程端口与 `/tmp/dsh-cold-start-*` 临时目录
- 表面 / 边界：`checks/lib/harness/clean-room.mjs`（第 125 行）、`checks/smoke/cold-start.entry.mjs`（50, 86 行） / 干净室烟测夹具边界
- DSH 不变量：fail-loud 与资源清理 — `finally` 清理函数必须空值安全，不得掩盖 `try` 块原始失败
- 触及面：none — 测试夹具清理边界局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接调用 `stopWeb(undefined)`。
边界：`checks/lib/harness/clean-room` 边界 —

```bash
node -e "import('./checks/lib/harness/clean-room.mjs').then(m => m.stopWeb(undefined))"
```

实测输出（exit 1）：
```
TypeError: Cannot read properties of undefined (reading 'exitCode')
    at Module.stopWeb (file:///Users/bowhead/ai_dsh_deep_research/checks/lib/harness/clean-room.mjs:125:31)
```

## 根因（假设 → 已证）
已证：`clean-room.mjs:125` 仅判断 `child === null`，漏判 `child == null`（`undefined`）；同时 `cold-start.entry.mjs:86` 调用 `stopWeb(web?.child)` 传入 `undefined`。

## 牵出的失败类
清理函数以严格相等 `=== null` 防空但调用侧用可选链 `?.` 产出 `undefined`。

## 修法

clean-room-policy.mjs stopWeb 判定 === null || === undefined || exitCode !== null 后安全返回，cold-start.entry.mjs finally 按资源隔离清理异常。

## 修复判据

tests/checks/harness/clean-room-policy.test.mjs 8/8 PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/clean-room-policy.mjs",
    "checks/lib/harness/clean-room.mjs",
    "checks/smoke/cold-start.entry.mjs",
    "tests/checks/harness/clean-room-policy.test.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/checks/harness/clean-room-policy.test.mjs",
    "exit": 1,
    "output": "✖ BUG-636 stopWeb：undefined / null / 已退出子进程均安全返回 true 且不抛错 (TypeError: Cannot read properties of undefined)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/checks/harness/clean-room-policy.test.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/clean-room-policy.test.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
