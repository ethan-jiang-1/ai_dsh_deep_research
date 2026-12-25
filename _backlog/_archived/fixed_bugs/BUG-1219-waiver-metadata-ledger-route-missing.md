---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1219：waiver-metadata.test 未路由到它读取的三本账本：改 type-escape/unknown-cast/redirect 账本时 pre-commit 仍绿

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 消费方覆盖 / RE-31 路由差分（routePreCommitScope + pre-commit-scope CLI，Node v24.23.0）

## 症状
`routePreCommitScope(["checks/type-escape-baseline.json"])` 选到 semantic-guardrails 但不含 `tests/checks/repo/waiver-metadata.test`（读取该账本 :43-48）；`no-unknown-casts-baseline.json`、`test-path-redirects.json` 同样。`tools/test/pre-commit-scope.ts --files ...` 输出里 waiver-metadata 计数 0；只有改 `checks/waiver-metadata.json` 本身才跑它。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / CLI routing（checks/lib/harness/change-scope-route.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — CHECK_CONFIG_OWNER_EDGES 的“每个 checks/*.json owner 消费测试都在路由内”契约
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-json-ratchet — 同源：账本消费方覆盖（承 BUG-924）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：gate / CLI routing（checks/lib/harness/change-scope-route.ts）
```
node --import tsx/esm runtime/bughunt8/json-ratchet-routing/probe-route.ts   # waiver=false for the 3 ledgers
node --import tsx/esm tools/test/pre-commit-scope.ts --files checks/type-escape-baseline.json | grep -c waiver-metadata
-> 0
```

## 根因（假设 → 已证）
`checks/lib/harness/change-scope-route.ts:119-131` 的 CHECK_CONFIG_OWNER_EDGES 里三条账本 edge 只列了部分消费测试，缺 `tests/checks/repo/waiver-metadata.test`；该测试 :43-48 读三本账本并要求 metadata 覆盖。`change-scope-route.test.ts:361-377` 只查「每个 checks/*.json 有 edge」，不查「edge 含全部消费者」。

## 牵出的失败类
- 同机制第 2 次（承 BUG-924 的 checks 配置 owner 边）｜处置：类修 — 由消费方静态发现反推 edge 或对账完整消费集合

## 修法
给三条 edge 补上 waiver-metadata.test（并对同类 owner 配置做 consumer 反查守卫）；更好的做法是从测试 import/read 账本名生成消费关系对账。

## 修复判据
对三本账本分别路由到 waiver-metadata.test；pre-commit-scope CLI 列出它；改账本并加坏 entry 时 scoped pre-commit 红；其它 edge 不误增。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/change-scope-route.ts",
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
