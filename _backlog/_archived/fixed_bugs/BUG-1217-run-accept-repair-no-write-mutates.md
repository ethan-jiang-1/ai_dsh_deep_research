---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1217：run-accept --repair --no-write 仍删 acceptance.md、重写 delivered.json 后才 exit 1（只读旗标名不副实）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 只读旗标变异（真 CLI + 临时 bundle，Node v24.23.0）

## 症状
临时 bundle 有旧 delivered.json 的绝对 present.path 与 acceptance.md；`run-accept ... --repair --no-write` 先打印 `REPAIR delivered.json ...`、`REPAIR acceptance.md: 删除`，delivered.json 被重写成 path:null/unportable:true，acceptance.md 被删，然后预检失败 exit 1。文件契约：「--no-write = 只跑预检、不写 bundle（绿也退出 0）」「红跑不写 bundle」。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / CLI（checks/run-gates/run-accept.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — acceptance.md 是人工走查唯一载体（不可再生）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-gates — 同源：no-write 语义；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / CLI（checks/run-gates/run-accept.ts）
```
DSH_HOME=$PWD/runtime/harness-home node checks/run-gates/run-accept.ts \
  runtime/bughunt8/gates/tmp/drt_repairnowrite --repair --no-write
-> REPAIR delivered.json ... ; REPAIR acceptance.md: 删除
-> delivered.json 变 path:null ; acceptance.md 消失 ; exit 1
```

## 根因（假设 → 已证）
`checks/run-gates/run-accept.ts:84-94` 在任何预检/写保护之前执行 `if (flag("--repair")) repairReceiptPaths(bundle)`；`:193-197` 才检查 `--no-write`。`run-receipt.ts:438-459` 的 repair 会删 acceptance.md/node-gate.md 并写 delivered.json。

## 牵出的失败类
- 同机制第 1 次（本轮新 no-write 接线）｜处置：类修 — 组合冲突先拒绝（exit 2），或把 no-write 检查放到任何写前

## 修法
`--repair` 与 `--no-write` 同时出现应 usage exit 2（或让 repair 也 observe no-write）。确保 repair 前无写盘。

## 修复判据
`--repair --no-write` 对 fixture 不产生任何文件变化并 exit 2；`--repair` 单用仍工作；`--no-write` 单用仍只读；无回归。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/run-gates/run-accept.ts",
    "tests/contracts/round8-wave2.spec.ts",
    "checks/lib/gates/run-accept-args.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
