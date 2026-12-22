---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1042：run-version.ts 与 plan-index.ts 未遮罩围栏——代码块内 rerun 声明与 图版本 篡改真实状态

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：用 RE-31 蜕变神谕注入代码围栏包裹的 `> rerun: v2` 与 `图版本：v9`；动态复现。

## 症状

`isRerunPendingDelivery` 把围栏内的 `> rerun: v2 · evidence-expansion · 2026-10-01` 判为 `true`；`runVersionFaceOf` 把围栏内的 `图版本：v9` 认作 `currentPlanVersion = 9`（覆盖真实的 `v2`）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（run-version.ts · plan-index.ts） / ② 行为
- DSH 不变量：fail-loud — 所有 Markdown 结构化读者必须经 `maskMarkdownLines` 遮罩
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 动态复现

```text
isRerunPendingDelivery('```markdown\n> rerun: v2 · evidence-expansion · 2026-10-01\n```\n', 1)
// Actual: true  (Expected: false)
```

## 根因（假设 → 已证）

已证：`run-version.ts:144-160` 与 `plan-index.ts:242-251` 只用裸正则剥 HTML 注释，未调 `maskMarkdownLines`。

## 牵出的失败类

- 同机制第 5 次（未遮罩 Markdown，参考 BUG-932/1032）｜处置：类修。

## 修法

两处均改用 `maskMarkdownLines`（并接入 `markdown-metamorphic-oracle.spec.ts` 读者表）。

## 修复判据

- 围栏内的 `> rerun:` 与 `图版本：` 被完全忽略；正文声明正常解析。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-version.ts",
    "packages/deep-research-pack/src/lib/plan/plan-index.ts",
    "tests/cockpit/lib/run/run-version.spec.ts",
    "tests/cockpit/lib/plan/plan-index.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/run-version.spec.ts -t BUG-1042",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/run-version.spec.ts -t BUG-1042",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/run-version.spec.ts"
  }
}
```
