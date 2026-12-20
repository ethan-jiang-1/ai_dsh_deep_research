---
status: 已修
severity: P1
opened: 2026-12-20
source: toolchain
---

# BUG-877：`hitl-answer.ts` 忽视 `readiness.json` + `staged-change-pairing.ts` 重命名绕过 + `schema-scan.ts` `--workspace <dir>` 错位

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；hitl-answer readinessOfBundle、pairing R/C、schema-scan cliArgsOf --workspace；去向：none — 机械修复；审查：通过 — agent 自审，三 spec 30 passed）

## 抓法
读 `tools/channel/hitl-answer.ts` 的 `terminalReadiness(review.md)` 用法、`checks/lib/repo/staged-change-pairing.ts` 的 status 过滤、`checks/run-gates/schema-scan.ts` 的 argv 解析；用临时 node 脚本调 `stagedChangePairingProblems` 喂 `R100`。

## 症状
- `hitl-answer` 仅用 `terminalReadiness(review.md)`，忽视权威 `review/readiness.json`（FAIL / invalid 时仍放行 HITL2 自动定稿）。
- `staged-change-pairing.ts` 只检查 status 匹配 `/^[AM]/` → `R100` 重命名翻 `修复落地` 且无 fix-evidence 也过（`E8b_PAIRING_RENAME: []`）。
- `schema-scan.ts` 把 `--workspace /path` 的值当单 bundle 扫描。

## 分诊与授权
- 严重级：P1 — HITL2 自动定稿绕过 readiness 权威声明；修复落地卡可绕过 fix-evidence 配对；CLI 误扫。
- 表面 / 边界：channel 运维工具 / repo gate（`checks/lib/repo/staged-change-pairing.ts`） / ② 行为
- DSH 不变量：fail-loud — 判据来源必须唯一（readiness.json）
- 触及面：入口链 / 门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本（`stagedChangePairingProblems`）
边界：② 行为（`stagedChangePairingProblems`）

```js
stagedChangePairingProblems({
  staged: [{ status: 'R100', paths: ['_backlog/bugs/BUG-999.md', '_backlog/bugs/BUG-999-renamed.md'] }],
  read: () => '---\nstatus: 修复落地\n---\nNo fix-evidence block!\n',
  exists: () => true, readHead: () => null,
}) // => []
```

## 根因（假设 → 已证）
`hitl-answer` 只读 prose readiness；pairing 的 status 过滤忽略 R/C；schema-scan argv 未跳选项值。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「声明件优先序未统一；git status 只认 A/M」。

## 修法
`hitl-answer` 用 `readinessOfSources` / `readinessOfBundle`；pairing 覆盖 R/C 重命名（用旧 / 新路径）；schema-scan argv 正确跳值。

## 修复判据
`readiness.json` FAIL 时 `hitl-answer` 拒；R100 夹具红；`--workspace` 正确。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`hitl-answer-custom-order.test.ts` / `staged-change-pairing.test.ts` / `gate-cli-args.spec.ts` 30 passed）

```json fix-evidence
{
  "changes": ["tools/channel/hitl-answer.ts", "checks/lib/repo/staged-change-pairing.ts", "checks/run-gates/schema-scan.ts", "tests/checks/repo/hitl-answer-custom-order.test.ts", "tests/checks/repo/staged-change-pairing.test.ts", "tests/run/gates/gate-cli-args.spec.ts", "tests/run/channel/ask-drive.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/checks/repo/hitl-answer-custom-order.test.ts tests/checks/repo/staged-change-pairing.test.ts tests/run/gates/gate-cli-args.spec.ts -t BUG-877", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/checks/repo/hitl-answer-custom-order.test.ts tests/checks/repo/staged-change-pairing.test.ts tests/run/gates/gate-cli-args.spec.ts -t BUG-877", "exit": 0 },
  "guard": { "path": "tests/checks/repo/hitl-answer-custom-order.test.ts" }
}
```
