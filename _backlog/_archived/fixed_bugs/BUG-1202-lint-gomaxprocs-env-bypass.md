---
status: 已修
severity: P1
opened: 2026-12-25
source: toolchain
---

# BUG-1202：run-lint 的 GOMAXPROCS 被继承的高值/非法值覆盖，tsgolint 线程预算可被环境绕过

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 环境变异（fake oxlint 真参数观测，Node v24.23.0）

## 症状
`GOMAXPROCS=abc` 或 `GOMAXPROCS=64` 时 `run-lint.ts type-aware` 仍给 oxlint `--threads=2`，但子进程 env 保留 `GOMAXPROCS=abc|64`：Go 运行时对非法值回退全核、64 则真用 64 线程，预算上限被继承环境旁路；唯一公布的逃生门应只有 `DR_LINT_THREADS`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：toolchain（tools/test/run-lint.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 工具链线程预算
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-worker-budget — 同源：环境变量预算（承 631e3fcf）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：toolchain（tools/test/run-lint.ts） / ② 行为
```
GOMAXPROCS=abc node runtime/bughunt8/worker-budget/fakeroot/tools/test/run-lint.ts type-aware
-> FAKEOXLINT GOMAXPROCS="abc", ARGS ["--threads=2", ...]
GOMAXPROCS=64 ... -> GOMAXPROCS="64"（预算推得 threads=2）
```

## 根因（假设 → 已证）
`tools/test/run-lint.ts:68`：`GOMAXPROCS: process.env.GOMAXPROCS || String(threads)` —— 已有值永不覆盖。docs/testing.md:41 与 note:17 声明 tsgolint GOMAXPROCS 在预算内均分；worker-budget.test.ts:180 只 regex 匹配字符串 `GOMAXPROCS`，从不跑 wrapper。

## 牵出的失败类
- 同机制第 1 次（本轮新接线）｜处置：类修 — 预算值必须由单一函数决定并覆盖继承环境

## 修法
`GOMAXPROCS` 一律设为按预算/显式 --threads 计算出的 threads（或只接受不超过预算的已有数值）；文档只保留 DR_LINT_THREADS 逃生门；测试应实际观测子进程 env。

## 修复判据
继承 `GOMAXPROCS=abc` / `64` 时子进程收到预算值（非继承值）；`DR_LINT_THREADS` 仍可显式覆盖；`--threads=1` 时两个引擎同得 1；未设置时行为不变。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "tools/test/run-lint.ts",
    "tests/contracts/round8-wave6.spec.ts",
    "checks/lib/test-infra/worker-budget.ts"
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
