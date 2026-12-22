---
status: 修复落地
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1079：foldEvidenceMatrix 原型键污染 JS 内建函数并硬崩溃

> 严重级别：P0｜发现：2026-12-23｜状态：修复落地（Wave 0 P0 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.03 原型键 fuzz 扫描（supports: [toString]/[constructor]/[valueOf]/[hasOwnProperty]）；node 当场复现。

## 症状

任意证据卡 frontmatter 含 `supports: [toString]` 且带有效 `lens` 时，`foldEvidenceMatrix` 向 `Object.prototype.toString` 等内建对象写入属性（`({}).toString.official === 1`）并抛 `TypeError: list.push is not a function` 击溃整个证据矩阵与状态流。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/隔离/可用性主路径，须优先处理
- 表面 / 边界：pack lib（src/lib/run/evidence-matrix.ts:276-298） / ② 行为
- DSH 不变量：fail-loud — 恶意/畸形证据卡字段不得污染全局原型链或崩溃渲染路径
- 触及面：pack 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `node --experimental-transform-types` 传入 `supports: [toString]`、`lens: official` 证据卡，实测抛 `TypeError: list.push is not a function` 且 `({}).toString.official === 1`。

## 根因（假设 → 已证）

已证：`evidence-matrix.ts:276-298` 中 `cells` / `cellCards` 及内层 `row` 使用普通字面量 `{}`，未用 `Object.create(null)` 或 `Map`，也未校验 `topicId`/`lens` 为 own key。

## 牵出的失败类

同机制第 1 次（全仓折叠器需统一原型键 fuzz）｜处置：类修。

## 修法

将 `cells`/`cellCards`/内层行改为 `Object.create(null)` 或 `Map`（查询改用 `Object.hasOwn`），并对 `supports` 与 `lens` 做键安全性校验。

## 修复判据

- `supports: [toString, constructor, valueOf, hasOwnProperty, __proto__]` 与任意 `lens` 均不抛异常、不污染 `Object.prototype` / `Object`。
- 负控：正常 `T1` + `official` 仍正确计入矩阵。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t \"BUG-1079\"",
    "exit": 1,
    "output": "TypeError: list.push is not a function"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t \"BUG-1079\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  }
}
```
