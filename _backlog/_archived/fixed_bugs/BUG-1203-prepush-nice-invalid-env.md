---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1203：pre-push 把原始 DR_TEST_NICE 直接交给 renice 并吞错，垃圾值让让路静默失效且不回退 10

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 环境变异 (stubbed pnpm 打印 os.getPriority，Node v24.23.0)

## 症状
`DR_TEST_NICE=abc`、`" 10 "`、`-5` → hook 退出后 typecheck nice=0（应回退 10）；`DR_TEST_NICE=20` → macOS 上 nice=20（TS resolver 应为 10）；未设置=10、`0`=0 正常。hook 无任何提示。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / CLI（tools/hooks/pre-push shell hook）
- DSH 不变量：fail-loud
- 触及面：none — 工具链 hook
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-worker-budget — 同源：环境变量解析双份实现（承 631e3fcf）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / CLI（tools/hooks/pre-push shell hook）
```
DR_TEST_NICE=abc PATH=$PWD/runtime/bughunt8/worker-budget/fakebin:$PATH bash tools/hooks/pre-push
-> 0 （期望 10）
DR_TEST_NICE=10 ... -> 10
```

## 根因（假设 → 已证）
`tools/hooks/pre-push:11-13`：`renice "${DR_TEST_NICE:-10}" -p $$ ... || true` 把原始字符串交给 renice 并吞掉失败。`checks/lib/test-infra/worker-budget.ts:78-90` 的 `resolveTargetNice` 对未设/非 `^\d+$`/越界（1..19 外）统一回退 DEFAULT_TEST_NICE=10；docs/testing.md:42 与 note:17/15 明说同一口径。

## 牵出的失败类
- 同机制第 1 次（本轮新接线）｜处置：类修 — shell 与 TS 共用同一 nice 解析口径（委托 worker-budget 或等价 shell 校验）

## 修法
shell 端按 `^[0-9]+$` 且 1..19 解析（0=off，其余回退 10），或直接 `node --import tsx/esm -e` 调 `resolveTargetNice`；不吞掉显式失败。

## 修复判据
`DR_TEST_NICE=abc/` 10 `/ -5/20` 均回退 10；未设→10；0→不改 nice；合法 1..19 正常；提示/无提示不得静默。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "tools/hooks/pre-push",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
