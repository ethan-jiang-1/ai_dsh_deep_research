---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1022：reconcileColdSessions 未跳过 migration-required 就 write-open——仍强行迁移历史会话到 V4 且缺 liveness 复核

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：对照 `src/index.ts:341-399`（BUG-881 注释）与 vendor `session-persistence-jsonl/src/index.ts:547-548` 及 `session-data/src/data.ts:234`。

## 症状

尽管 BUG-881 注释声明冷对账绝不强行迁移旧版，代码仍对无条件 `host.sessionData.open(id, { mode: "write" })`（vendor 内部自动执行迁移并覆盖落盘 V4 文件）；且写前与 emit `api-session/added` 前未重查 `liveSessions.get(id)` 与 `aborted()`；同时 `fallbackTitle` 未经 `normalizeSessionTitle` 清洗控制字符。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：host plugin（src/index.ts）× vendor `session-persistence-jsonl` / ③ 注册
- DSH 不变量：fail-loud — 后台冷对账不得擅自迁移用户旧会话或覆盖活跃会话摘要
- 触及面：pack 公共行为 / 会话持久化
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需旧版 formatStatus 会话夹具） — 读码确认 `src/index.ts:341-399` 零处检查 `record.formatStatus` 与写前 `liveSessions.get`

```text
// src/index.ts:344 — opens write mode regardless of record.formatStatus === 'migration-required'
const writeData = await host.sessionData.open(header.id, { mode: 'write' })
// vendor session-persistence-jsonl/src/index.ts:547-548 publishes V4 migration immediately on write open
```

## 根因（假设 → 已证）

已证：BUG-881 移除 `sessionController.rename` 改为直开 `sessionData.open("write")`，未意识到 vendor 的 write-open 本身即触发自动迁移落盘。

## 牵出的失败类

- 同机制第 2 次（BUG-881 回归 / vendor 副作用漏审）｜处置：类修。

## 修法

若 `record.formatStatus !== "current"`（如 `migration-required`），仅在内存摘要中保留派生标题，跳过 write-open；write 与 emit 前重查 `aborted()` 和 `liveSessions?.get(id)`；追加标题前清洗 ANSI/bidi/控制字符。

## 修复判据

- `migration-required` 会话经冷对账后磁盘格式文件零变更、不触发 Worker 迁移。
- 并发 resume 时不覆盖活会话摘要；含 ANSI 控制符的消息生成干净标题。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1022",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1022",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.ts"
  }
}
```
