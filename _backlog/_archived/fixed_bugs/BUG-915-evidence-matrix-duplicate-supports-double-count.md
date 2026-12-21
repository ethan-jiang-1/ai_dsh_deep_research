---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-915：foldEvidenceMatrix 按 supports 逐项累加不去重——同一张卡写两次 T1 被计为 2 张（cellCards 也重复）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/run/evidence-matrix.ts:71-76`（`parseInlineArray` 不去重）与
`:279-283`（`for (const topicId of meta.supports)` 每出现一次就 `row[meta.lens]++` 并 push 一次
`cellCards`）。PoC `runtime/classics-round3/run-gates/poc-evidence-duplicate-supports.ts` 用一张
`supports: [T1, T1]` 的合法证据卡调用真实 `foldEvidenceMatrix`。

## 症状

```text
{"validCards":1,"cellCount":2,"cellCardFiles":["e1.md","e1.md"],"cardSupports":["T1","T1"]}
```

一张有效卡、一个 topic 的合法重复写法，被算成 2 张 cell 卡（cell 计数超过 validCards，钻取列表里同一张卡出现两次）。
`evidence-audit-core` 只检查 `T\d+` 是已知 topic，不拒绝重复项，所以重复列表会走到矩阵。

## 分诊与授权

- 严重级：P2 — 覆盖矩阵的 cell 计数与钻取重复（数据面计数不守恒），非交付阻断。
- 表面 / 边界：pack lib（lib/run/evidence-matrix.ts） / ② 行为
- DSH 不变量：不适用（数据投影守恒）
- 触及面：pack 公共行为 — `foldEvidenceMatrix`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/run-gates/poc-evidence-duplicate-supports.ts`

边界：② 行为（纯函数）

```text
validCards: 1
cellCount: 2
cellCardFiles: ["e1.md","e1.md"]
```

## 根因（假设 → 已证）

已证：`parseInlineArray` split/filter 后不 `Set`；`parseEvidenceMeta` 原样保留 `supports`；`foldEvidenceMatrix`
逐项累加 `cells` 并逐项 push `cellCards`。没有别处拒绝重复 supports。`parseTopicsLenses` 同样保留重复 lens。

## 牵出的失败类

- 同机制第 1 次（集合值按多重集累加）｜处置：类修 — 在 fold 处对 `supports` 去重，并加「cell 计数 = distinct card」
  守恒不变量。

## 修法

`for (const topicId of new Set(meta.supports))`，`parseInlineArray`/多行列表装配时去重；可选在 evidence-audit
对重复 supports 发 warning。

## 修复判据

- `supports: [T1, T1]` → `cellCount: 1`、`cellCardFiles: ["e1.md"]`。
- `supports: [T1, T2]` → 两个 cell 各 1（负控）。
- 现有 matrix 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/run/evidence-matrix.spec.ts` BUG-915 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t BUG-915",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t BUG-915",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  }
}
```
