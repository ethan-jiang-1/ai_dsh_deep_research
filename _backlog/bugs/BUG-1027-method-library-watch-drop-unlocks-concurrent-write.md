---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1027：watchCoach 断流时 resetWatchStream 清空 pendingOperationRef 且不进 operationUnknown——允许并发双写

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：对照 `client/apply.ts:498-499`（裸 `watchCoach`）与 `MethodLibraryView.tsx:300-313` 状态转换。

## 症状

保存/删除/设默认发出后 Host 已开始写盘，若 SSE/follow 流正常断开或报错，`resetWatchStream` 直接清除 `pendingOperationRef`、关 spinner 并报 `operationFailed`（不重试、不回读磁盘、不置 `operationUnknown` 锁），按钮立刻解锁放行第二次冲突写。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（client/method-library/MethodLibraryView.tsx · client/apply.ts） / ② 行为
- DSH 不变量：fail-loud — 未知是否已落盘的写操作不得静默解锁并发写入
- 触及面：pack 公共行为 / UI 与磁盘一致性
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需 mock `watchCoach` 流提前结束） — 读码确认 `MethodLibraryView.tsx:300-313` 与 `apply.ts:498-499`

```text
// apply.ts:498-499 passes bare watchCoach without followWithCleanEndRetry
// MethodLibraryView.tsx:300-313 clears pendingOperationRef & sending=false on close without readback
```

## 根因（假设 → 已证）

已证：BUG-909 重试机制未接到 `watchCoach`，断流清理路径直接等同于操作明确失败。

## 牵出的失败类

- 同机制第 2 次（UI vs 磁盘双投影失步，参考 BUG-930/931）｜处置：类修。

## 修法

为 `watchCoach` 接 `followWithCleanEndRetry`；流最终断开且 `pendingOperationRef.current !== null` 时转入 `operationUnknown` 并触发一次 `readLibrary` 回读确认，未确认前不解锁冲突写按钮。

## 修复判据

- 写操作在途中流断开 → 界面进 `operationUnknown` 并回读磁盘；重试后收到结果正常收敛；磁盘已变则刷新列表。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/apply.ts",
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-1027",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-1027",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  }
}
```
