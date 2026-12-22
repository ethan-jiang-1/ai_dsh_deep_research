---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1077：loadPersistedJobs 轻信 job.json 的 jobId 与 workspaceDir——可覆写兄弟任务或越界读宿主目录

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：审读 `mcp/src/service.ts:590-616` 持久化加载逻辑。

## 症状

仅查 `JOB_ID_RE.test(parsed.jobId)` 而未核验 `parsed.jobId === entry.name`，也未校验 `parsed.workspaceDir` 落在 `join(this.jobsRoot, entry.name)` 内。篡改 `drj_aaaa/job.json` 可覆写 `drj_bbbb` 内存记录并指向任意宿主目录供后续读取/GC。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/service.ts） / ② 行为
- DSH 不变量：fail-loud — 持久化索引必须与目录身份及 `jobsRoot` 边界一致
- 触及面：mcp 公共行为 / 路径边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现 — 读码确认 `mcp/src/service.ts:590-616` 零 `parsed.jobId === entry.name` 与 `workspaceDir` containment 校验

```text
// mcp/src/service.ts:600 checks JOB_ID_RE.test(parsed.jobId) only, never entry.name match or workspaceDir realpath
```

## 根因（假设 → 已证）

已证：加载盘面 JSON 时过度信任内容自报的身份与路径。

## 牵出的失败类

- 同机制第 1 次（RE-51 自述与物理身份未对账）｜处置：类修。

## 修法

强制 `parsed.jobId === entry.name`，并对 `parsed.workspaceDir` 执行 `realpathSync` containment（必须位于 `join(this.jobsRoot, entry.name)` 内）；不符则 fail-closed 跳过并记警告日志。

## 修复判据

- `drj_aaaa/job.json` 内写 `jobId: "drj_bbbb"` 或 `workspaceDir: "/etc"` 时加载阶段跳过且不影响 `drj_bbbb`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1077",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1077",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
