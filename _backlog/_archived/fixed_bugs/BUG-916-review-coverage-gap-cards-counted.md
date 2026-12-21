---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-916：review-contract 的 coverage 统计把 gap 卡当有效证据——矩阵说 0 张卡，覆盖门禁却接受「1 卡」

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/gates/review-contract.ts:125-135`：覆盖统计遍历 `isEvidenceCardName` 文件，读 frontmatter 的
`supports`/`lens`/`quality` 后直接 bump，没有 `isGapCardText` 过滤；对照 `evidence-matrix.ts:252-258` 已在 BUG-732
把 gap 卡排除出 `validCards`/cells。PoC `runtime/classics-round3/run-gates/poc-review-gap-card-count.ts` 用真实
review-contract 与 `foldEvidenceMatrix` 对同一份盘面求值。

## 症状

盘面只有一张 gap 卡（`# 缺口卡` / `本卡不承载任何结论`），review 表声称 `| T1 | 1 卡（A0/B0） evidence/gap-01.md |`：

```json
{
  "coverageIssues": [],
  "matrix": {"validCards": 0, "gapCards": 1, "cellCount": 0, "byQuality": {"A":0,"B":0,"C":0,"D":0,"unknown":0}}
}
```

即 review 覆盖门禁接受「1 张有效卡」，而同一份盘面的证据矩阵说该 cell 0 张有效卡。两个读者对同一事实给出相反结论。

## 分诊与授权

- 严重级：P1 — 覆盖门禁 fail-open：gap 卡被当作有效证据满足「每 cell ≥N 卡」的覆盖要求。
- 表面 / 边界：checks/lib/gates（review-contract） / ② 行为
- DSH 不变量：fail-loud — 同源事实只能有一个分类判据；gap 卡不算证据
- 触及面：门禁与验收合同 — `checks/lib/gates/review-contract.ts` 的 coverage 统计
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/run-gates/poc-review-gap-card-count.ts`

边界：② 行为（真实 review-contract 覆盖判据 + foldEvidenceMatrix）

```text
coverageIssues: []
matrix: validCards 0, gapCards 1, cellCount 0
```

## 根因（假设 → 已证）

已证：`review-contract.ts:125-135` 自建了一套证据卡读取/分类，没有复用 `isGapCardText`；`supported` 直接来自
`fm.supports`、quality/lens 来自原始 frontmatter，每个 `isEvidenceCardName` 文件都会 bump。BUG-732 只修了
`evidence-matrix.ts` 一处（同源缺失的第二个 reader）。

## 牵出的失败类

- 同机制第 2 次（BUG-732 的 gap 卡分类类）｜处置：类修 — 覆盖统计直接由 `foldEvidenceMatrix` 的结果派生，
  或共享同一 card classifier。

## 修法

在 review-contract 的覆盖计数中跳过 `isGapCardText(raw)`（及其跨 topic 脚注记账）；更稳妥是让覆盖表从
`foldEvidenceMatrix` 的唯一结果生成期望计数。

## 修复判据

- 只有 gap 卡、review 声称「1 卡」→ `coverageIssues` 非空。
- 真实有效卡 1 张 → 仍通过（负控）。
- BUG-732 的 matrix 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/review-contract.spec.ts` BUG-916 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.ts",
    "tests/run/gates/review-contract.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/review-contract.spec.ts -t BUG-916",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/review-contract.spec.ts -t BUG-916",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/review-contract.spec.ts"
  }
}
```
