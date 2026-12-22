---
status: 已修
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-987：T1–T3 的 mcp-contract 套件是 dev-only 且 mcp.yml 的 paths 无 vendor/dsh——DSH 升 pin 不会触发唯一真消费者契约；docs/testing 也没点名它

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `checks/smoke/registry.json:213-228` 的 tier=dev-only、`.github/workflows/mcp.yml:8-25` 的 paths 过滤器（无 vendor/dsh/**）、`docs/testing.md`（无 mcp-contract/mcp:consumer-dsh/mcp.yml）与 checks/test/run-lane.ts 的入口。

## 症状

run-lane entry --list 里没有 mcp；--all --list 才出现 mcp-contract dev-only slow。ci.yml 只跑 pnpm test（T0）；mcp.yml 是 path filter 且没列 vendor/dsh/** → vendor pin 升级不会触发。docs/testing 没提这几条入口。

## 分诊与授权

- 严重级：P1 — V2 的交付证据声称 T1–T3 3/3 绿，但它们不在 required/收尾路径，升 vendor pin 也不触发——唯一验证 DSH mcp-client/mcp-resources 真挂载的契约可以静默失效。
- 表面 / 边界：mcp/checks（门禁路由） / ② 行为
- DSH 不变量：fail-loud — 声称关键的跨进程 gate 必须在 required 路或至少被 pin 变动触发，且 docs 要点名
- 触及面：门禁与验收合同 — `checks/smoke/registry.json`、`.github/workflows/mcp.yml`、`docs/testing.md`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm checks/test/run-lane.ts entry --list | grep -ci mcp   # 0; --all --list → mcp-contract dev-only`

```text
$ node --import tsx/esm checks/test/run-lane.ts entry --list | grep -ci mcp
0
$ node --import tsx/esm checks/test/run-lane.ts entry --all --list | grep -i mcp
checks/smoke/mcp-contract.entry.ts	dev-only	slow
$ grep -n 'vendor/dsh' .github/workflows/mcp.yml
(no output)
$ grep -c 'mcp-contract' docs/testing.md
0
```

## 根因（假设 → 已证）

已证：registry.json:213-228 将 mcp-contract 标 tier dev-only（run-lane 默认 entry 不含）；mcp.yml 的 push/pull_request paths 只列 mcp/** 等、没有 vendor/dsh/**；docs/testing.md 中 mcp-contract/mcp:sim/mcp:consumer-dsh/mcp.yml 均 0 命中；ci-routing.test.ts 也没有 mcp.yml 的断言。

## 牵出的失败类

- 同机制第 1 次（C7 必需路缺口 / C2 消费者忘）｜处置：类修 — 给 mcp.yml 补 vendor/dsh paths + ci-routing 断言；至少把 mcp-wire 放进 required lane。

## 修法

mcp.yml paths 加 vendor/dsh/**；把 mcp-contract 提到 required/ci 或 nightly；ci-routing 对 mcp.yml 做路由断言；docs/testing.md 的测试面清单点名这三条入口。

## 修复判据

- 改 vendor/dsh 的提交触发 mcp-contract（路由断言红→绿）。
- 默认 lane/CI 确实执行 mcp-contract（或 nightly）。
- docs/testing 提及 T1–T3 与命令。
- 既有 T0 CI 不回归。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/checks/test-infra/ci-routing.test.ts` 的 BUG-987 用例红→绿）

```json fix-evidence
{
  "changes": [
    ".github/workflows/mcp.yml",
    "docs/testing.md",
    "tests/checks/test-infra/ci-routing.test.ts",
    "checks/smoke/registry.json"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/test-infra/ci-routing.test.ts -t BUG-987",
    "exit": 1,
    "output": "AssertionError: push.paths 缺 vendor/dsh/**——DSH pin 或 mcp-contract 依赖改动会绕过 T1–T3 契约 (1 failed | 2 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/test-infra/ci-routing.test.ts -t BUG-987",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/test-infra/ci-routing.test.ts"
  }
}
```
