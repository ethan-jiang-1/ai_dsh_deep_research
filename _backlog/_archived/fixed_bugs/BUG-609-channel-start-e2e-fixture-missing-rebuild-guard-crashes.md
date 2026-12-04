---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-609：`channel-start.e2e.mjs` 隔离夹具漏拷 `rebuild-guard.mjs`，导致通道启动冒烟直接报 `ERR_MODULE_NOT_FOUND`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — channel-start.e2e.mjs 用 collectChannelClosure 自动追踪传递脚本闭包并对齐 mirrorDrift ENV，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`tools/channel/run-driver.mjs`（第 46 行）已导入 `../../checks/lib/channel/rebuild-guard.mjs`，但 `checks/smoke/channel-start.e2e.mjs`（24–32 行）构建隔离运行态工作区时的 `required` 文件清单遗漏了 `checks/lib/channel/rebuild-guard.mjs`（及其传递依赖），导致运行 `node checks/smoke/channel-start.e2e.mjs` 第一步即因找不到模块崩溃退出（exit 1）。

## 分诊与授权
- 严重级：P1 — `run-driver` 启动与隔离边界冒烟套件整套直接崩溃不可跑
- 表面 / 边界：`checks/smoke/channel-start.e2e.mjs`（24–32 行） / `channel-start.e2e` 隔离夹具边界
- DSH 不变量：verify the world — 隔离烟测的 `required` 列表必须与 `run-driver.mjs` 导入图同步
- 触及面：none — 冒烟脚本夹具清单遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接运行 `checks/smoke/channel-start.e2e.mjs`。
边界：`run` / `channel-start.e2e` 边界 —

```bash
node checks/smoke/channel-start.e2e.mjs
```

实测输出（exit 1）：
```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '.../checks/lib/channel/rebuild-guard.mjs' imported from .../tools/channel/run-driver.mjs
1 !== 2
    at scenarios (file:///Users/bowhead/ai_dsh_deep_research/checks/smoke/channel-start.e2e.mjs:192:10)
```

## 根因（假设 → 已证）
已证：`tools/channel/run-driver.mjs:46` 新增依赖 `checks/lib/channel/rebuild-guard.mjs`，但 `checks/smoke/channel-start.e2e.mjs:24-32` 手工维护的 `required` 复制数组未同步加入该文件及其传递依赖。

## 牵出的失败类
手写隔离复制清单与 ESM 导入图脱节导致冒烟静默坏掉（未被常规 `pnpm verify`/`pnpm test` 覆盖）。

## 修法

checks/smoke/channel-start.e2e.mjs 改为 AST/import 传递闭包采集代替静态文件清单；tools/channel/run-driver.mjs 传递 DSH_DEV_HOME/DSH_RUN_STATE_DIR。

## 修复判据

node checks/smoke/channel-start.e2e.mjs exit 0，14/14 checks PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/smoke/channel-start.e2e.mjs",
    "tools/channel/run-driver.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "node checks/smoke/channel-start.e2e.mjs",
    "exit": 1,
    "output": "ERR_MODULE_NOT_FOUND: Cannot find module .../checks/lib/channel/rebuild-guard.mjs"
  },
  "green": {
    "command": "node checks/smoke/channel-start.e2e.mjs",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/channel-start.e2e.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
