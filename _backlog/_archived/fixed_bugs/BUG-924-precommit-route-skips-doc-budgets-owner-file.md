---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-924：pre-commit 改动面路由漏了 doc-budgets 的 owner 文件——改 `checks/doc-budgets.json` 后钩子不跑已红的 doc-budgets

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/harness/change-scope-route.ts:49`（doc-budgets 只在 `DOC_GATES`，只有 `hasDoc` 才加）、`:93-102`
（`REPO_TOOL_GATES` 不含 doc-budgets）、`:286-296`（任何 `checks/…` 只设 hasChecksOrTools）、`tools/hooks/pre-commit:43`
（钩子只调 `verify --only="$gates"`）。PoC
`runtime/classics-round3/toolchain/poc-precommit-route-doc-budgets.ts` 在 `git archive HEAD` 副本里把
`checks/doc-budgets.json` 的 docs/README.md 预算改小后暂存，调真实 `routePreCommitScope` 与 `verify --only`。

## 症状

```text
mode: scoped
verifyGates: 20 -> vendor-pin,...,docs-reference-fresh
doc-budgets in verifyGates? false
testPatterns: 8  (no doc-budgets test)
=== verify --only=doc-budgets on the modified tree (exit=1) ===
FAIL  doc-budgets
  [doc-budgets] docs/README.md 7768 B > 预算 1 B——处置序：下放/压缩；升顶须改 manifest 并在同一变更登记理由
result: BUG CONFIRMED — doc-budgets is red on the tree, yet the pre-commit route would not run it
```

路由出的 20 道门里没有 doc-budgets，8 个测试模式也无；钩子唯一 verify 调用只看这份路由 → 提交可带红入树。
同类还有 `checks/test-path-redirects.json` → `md-links` 不在路由集合（PoC 已核对）。

## 分诊与授权

- 严重级：P1 — 日常 commit 门禁在改动 owner 文件时漏跑其 gate，红树可被钩子放行。
- 表面 / 边界：checks/lib/harness（change-scope-route） / ② 行为
- DSH 不变量：fail-loud — 改动 owner 必须路由到其 gate
- 触及面：门禁与验收合同 — `checks/lib/harness/change-scope-route.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/toolchain/poc-precommit-route-doc-budgets.ts`

边界：② 行为（临时副本里真实 routePreCommitScope + verify --only）

```text
routed gate set contains doc-budgets? false
routed test patterns contain any doc-budgets test? false
=== verify --only=doc-budgets on the modified tree (exit=1) ===
FAIL  doc-budgets
```

## 根因（假设 → 已证）

已证：`checks/doc-budgets.json` 不属于 `hasDoc` 面，也没有 `checks/*.json → owner gate` 的显式映射；`doc-budgets`
只出现在 `DOC_GATES` 常量里。`test-path-redirects.json → md-links` 同型。

## 牵出的失败类

- 同机制第 1 次（config owner 文件 → gate 路由缺失）｜处置：类修 — 为所有 `checks/*.json` 配置建立
  owner → gate 的显式边，并加一条 route 完备性测试（staged 每个 config 必须路由到读它的 gate）。

## 修法

在路由表补 `checks/doc-budgets.json → doc-budgets`、`checks/test-path-redirects.json → md-links`；并穷举 config →
gate 边。

## 修复判据

- 暂存 `checks/doc-budgets.json` 的改动 → 路由集合含 doc-budgets（且 testPatterns 覆盖其契约测试）。
- 暂存 `checks/test-path-redirects.json` → 路由含 md-links。
- 无改动的普通路由不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/checks/harness/change-scope-route.test.ts` BUG-924 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/change-scope-route.ts",
    "tests/checks/harness/change-scope-route.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/change-scope-route.test.ts -t BUG-924",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/harness/change-scope-route.test.ts -t BUG-924",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/harness/change-scope-route.test.ts"
  }
}
```
