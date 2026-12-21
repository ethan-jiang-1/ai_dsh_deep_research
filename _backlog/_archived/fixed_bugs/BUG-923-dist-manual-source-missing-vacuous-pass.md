---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-923：dist-manual-version 在源手册缺席时静默跳过正文比较——删掉 `tools/release/product-manual.md` 后门禁仍 PASS

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/verify/gates/e-workspace.ts:223`：`if (existsSync(sourcePath)) { … }` 整块包住正文比较，没有 else；
同门禁对 `_dist/安装手册.md` 缺席却是 fail（line 206）。PoC
`runtime/classics-round3/toolchain/poc-dist-manual-source-missing.ts` 在 `git archive HEAD` 临时副本里删除
source 手册，跑真实 `verify --only=dist-manual-version`。

## 症状

```text
=== control: source present, body drift (exit=1) ===
FAIL  dist-manual-version
  [dist-manual-version] 源手册正文与 _dist/安装手册.md 不一致——改源后跑 node tools/release/export-dist.ts
=== BUG: source manual deleted (exit=0) ===
PASS  dist-manual-version
result: BUG CONFIRMED — gate is green with the source manual absent
```

## 分诊与授权

- 严重级：P1 — 门禁输入缺席时静默空跑（未跑 ≠ 通过），违反本仓「缺席即红」纪律。
- 表面 / 边界：checks/verify/gates（e-workspace.ts） / ② 行为
- DSH 不变量：fail-loud — 输入缺席必须显式红
- 触及面：门禁与验收合同 — `checks/verify/gates/e-workspace.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/toolchain/poc-dist-manual-source-missing.ts`

边界：② 行为（临时副本里的真实 verify 门禁）

```text
=== BUG: source manual deleted (exit=0) ===
PASS  dist-manual-version
result: BUG CONFIRMED — gate is green with the source manual absent
```

## 根因（假设 → 已证）

已证：`existsSync(sourcePath)` 的 `if` 无 else；source 缺失时只剩 header/version 检查并 PASS。与 BUG-922 的
`-1` slice 不同根因（guard vs slice），独立复现。

## 牵出的失败类

- 同机制第 1 次（门禁输入缺席静默跳过）｜处置：类修 — 输入缺席 fail-loud，并给所有门禁补「空语料/缺输入」负控。

## 修法

`if (!existsSync(sourcePath)) fail(gate, 'tools/release/product-manual.md 缺席……')`；其余比较照常执行。

## 修复判据

- source 手册被删 → FAIL 且 reason 指明缺席文件。
- source 在场且一致 → PASS（负控）。
- source 在场但正文漂移 → FAIL（现有 control）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/checks/repo/dist-manual-freshness.test.ts` BUG-923 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/dist-manual-body.ts",
    "checks/verify/gates/e-workspace.ts",
    "checks/lib/harness/gates-cases.ts",
    "tests/checks/repo/dist-manual-freshness.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/dist-manual-freshness.test.ts -t BUG-923",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/dist-manual-freshness.test.ts -t BUG-923",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/dist-manual-freshness.test.ts"
  }
}
```
