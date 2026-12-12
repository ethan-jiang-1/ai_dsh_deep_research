# Agent Note: 常驻文档预算的 5% 余量门禁

Status: implemented

## Problem

`checks/doc-budgets.json` 的 `_raises` 与 `docs/AGENTS.md` 都写「每个受预算文档留 ≥5% 余量」，但 `doc-budgets` 门禁只判 `bytes > limit`。2026-12-12 的 `docs/README.md` 为 7799 B / 8192 B = 95.2%，只剩 393 B（5% 下限 410 B），仍然全绿；下一位 agent 给文档枢纽加一行就会撞顶，且只有撞顶才红。

## Decision

- `doc-budgets` 在超限判定之外增加余量判定：`free < ceil(limit * 5%)` 即红，报「文件 / 预算 / 余量 / 下限 / 处置序」。5% 是余量下限，不是新上限；超限仍走原处置序。
- 范围不变：只判 `checks/doc-budgets.json` 登记项；`guides/` 与正文档不进预算；运行区/vendor 不扫；新增 `AGENTS.md` 未登记仍红。
- 反例：`checks/lib/harness/gates-cases.ts` 的 `doc-budgets-margin` 把 `_backlog/AGENTS.md` 填到 cap 的 96%，`gates.e2e --gate=doc-budgets` 见红；`tests/checks/harness/verify-gates.test.ts` 静态对账案例 ↔ 门禁。

## Consequences

- `docs/README.md` 压缩到 7746 B（余量 446 B）；下一位加链接仍有 36 B 缓冲，超出即红。
- 新门禁会让任何常驻文档（`AGENTS.md`/`checks/AGENTS.md`/`pack`/`tests`）在余量 <5% 时红；升顶仍需同一变更登记理由。
- `gates.e2e --gate=doc-budgets` 的 `doc-budgets-margin` 与 `doc-budgets-underscore-file` 两条案例常驻；`docs/reference/gates-ledger.generated.md` 的“自测覆盖”列由 `docs:gen` 刷新。
- 成本：每次 `verify` 多一个字节比较（可忽略）；没有新增门禁名，未改 `verify/context.ts` 的 gates 数组。

## Alternatives considered

- **只保留超限判定、靠 review 守余量**：`checks/doc-budgets.json` 的 `_raises` 与 `docs/AGENTS.md` 已经写了 5%，实际 95.2% 仍绿——散文没有咬合力。输给机械余量判定。
- **把 5% 做成软告警（note 而非 fail）**：预算是入口膨胀的硬约束；软告警会像旧 review 一样被忽略。输给红。
- **给所有文档（含 guides/contracts）设顶**：生长面靠审查，设顶会逼出压缩墙与“为过门禁而删内容”。输给只判常驻清单。
- **升 `docs/README.md` 的上限**：上限过低是预算 bug，但当前不是上限低，而是入口确实接近顶；压缩 36 B 已恢复余量。输给下放/压缩。

## Evidence

- 红：加门前 `node checks/verify/verify.ts --only=doc-budgets` 点名 `docs/README.md 7799 B / 预算 8192 B：余量 393 B < 5%（下限 410 B）`。
- 绿：压缩 `docs/README.md` 到 7746 B（余量 446 B）后 `doc-budgets`/`md-links`/`doc-paths` 全绿；`pnpm docs:gen` 刷新台账，`gates.e2e --gate=doc-budgets` 2 个案例全绿。
- 备注：`docs/README.md` 的压缩只删冗余（`run-kickoff` 旁注与「与具体方法」），没有移走任何入口或链接。
