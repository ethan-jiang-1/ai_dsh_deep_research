---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1052：DefaultsPanel output 轴（shape+audience）仍读陈旧闭包——并发修改会覆盖兄弟字段或整轴 unset（BUG-934 漏网）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：对照 BUG-934 已修的 `source` 轴 `applySource` 与同文件 `output` 轴 `commitAudience` / `shape` 回调。

## 症状

请求 1（修改 `shape` 为 `one_page_memo`）仍在飞时修改/清空 `audience` 并失焦，排队请求 2 使用旧闭包值构造 patch，覆盖掉 `shape` 或直接发送 `unset(["output"])`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（src/client/defaults/DefaultsPanel.tsx） / ② 行为
- DSH 不变量：fail-loud — 队列化并发写必须基于最新状态合并而非陈旧 render 闭包
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需异步延迟 `setPatch` 组件测试） — 读码确认 `DefaultsPanel.tsx:109-121,223-233`

```text
// DefaultsPanel.tsx:109-121 reads shape/audience from render closure instead of (latest) => ... updater
```

## 根因（假设 → 已证）

已证：BUG-934 修复只迁移了 `source` 轴，遗漏同组件的 `output` 轴。

## 牵出的失败类

- 同机制第 2 次（BUG-934 遗漏兄弟字段）｜处置：类修。

## 修法

将 `output` 轴的 `shape` 与 `audience` 写操作全部改为函数式 updater `(latest) => ...`，与 `applySource` 统一。

## 修复判据

- 写 `shape` 在飞期间改/清 `audience`，最终磁盘与 UI 同时保留新 `shape` 与新 `audience`（或仅清 `audience`）。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/defaults-contract.ts",
    "packages/deep-research-pack/src/client/defaults/store.ts",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts -t BUG-1052",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts -t BUG-1052",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts"
  }
}
```
