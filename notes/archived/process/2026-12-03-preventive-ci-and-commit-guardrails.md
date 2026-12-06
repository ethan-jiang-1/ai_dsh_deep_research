# Agent Note: 预防性提交门与 CI 防退化闭环（防绿→黄/红滑坡）

Status: implemented
Archived: 2026-12-07

## Problem

上一轮 `0.3.9` 全绿收口后，后续仅推进 36 个 commit 就在 `BUG-514`、`manual.md` 预算与发布锚上出现多处回退，到下一次 12 维体检才一次性暴露。根因不在规则文档不足，而在日常写代码时的反馈链有三处滞后：

1. **改 `packages/deep-research-pack/src/**` 时本地提交不跑 AST 语义守卫**：[`change-scope-route.mjs`](../../../checks/lib/harness/change-scope-route.mjs) 此前将 `semantic-guardrails.test.mjs` 一并列入 `HEAVY_TYPECHECKER_TESTS`（注释误估 26–42s），实测其全套耗时仅 **6.8s**；结果写 `src/` 时新增静默回退 `catch`、越界 `homedir() + '.dsh'` 或外置 `AbortController` 全部在 `pre-commit` 放行，直到全量回归才暴露。
2. **CI `keyless` 作业未挂 `release:check` 与 `docs:check`**：本地绕过 `--no-verify` 或漏重跑文档/发布校验后推上远端时，[`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) `keyless` job 仍可通过。
3. **`verify` 只盯硬顶/死链，缺少近阈趋势预警**：`manual.md` 在 `9,993/10,000`、`notes/implemented/` 在高存量及空类目子目录存在时仍无任何可读提示，只能等突然撞红后再大规模补救。

## Decision

1. **改 `pack src/` 时在 `pre-commit` 即时运行 `semantic-guardrails.test.mjs`**：从 `HEAVY_TYPECHECKER_TESTS` 移出 `tests/checks/repo/semantic-guardrails.test.mjs`（保留 `scripts-typecheck.test.mjs` 在 Push CI 与全量回归），并在 [`change-scope-route.mjs`](../../../checks/lib/harness/change-scope-route.mjs) 新增 `hasPackSrc` 路由——仅当暂存变更命中 `packages/deep-research-pack/src/` 时拉起该 ~6.8s AST 守卫；文档、presets、checks 等其它改动保持原低耗时，[`change-scope-route.test.mjs`](../../../tests/checks/harness/change-scope-route.test.mjs) 补正/负用例。
2. **CI `keyless` 作业并入 `pnpm release:check` 与 `pnpm docs:check`**：在 [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) 的 `keyless` job（已有 `fetch-depth: 0` 取回历史 tag）增加上述两步，确保版本锚/tag 复用与参考生成物一致性在每次 PR/push 都被强验证。
3. **`verify` 增加非阻塞早期趋势 `note` 预警**：[`content-budget.mjs`](../../../checks/lib/repo/content-budget.mjs) 新增 `T0_WARN_CHARS = 9_000`（Trigger `10,000` 的 90%），[`e-workspace.mjs`](../../../checks/verify/gates/e-workspace.mjs) 超 `9,000` 字时打印近阈余量 `note`；[`c-notes.mjs`](../../../checks/verify/gates/c-notes.mjs) 在 `note-owner` 对活跃 `implemented` Note 超 `145` 篇打印代谢提醒，并在 `note-tree` 对空类目子目录打印清理提示——均仅作可见预警 `note()`，不误伤或阻塞紧急修复。
4. **反回退工程自查沉淀入指引**：在 [`packages/deep-research-pack/AGENTS.md`](../../../packages/deep-research-pack/AGENTS.md) 与 [`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md) 同步最小可执行规则（含跨面/门禁/发布锚变更需按 `reviewing-a-delivery` 做「打完本版 tag 后下一轮升版是否死锁」的反向复核）。

## Alternatives considered

- **每次任何改动在 `pre-commit` 全量跑 `scripts-typecheck` + `semantic-guardrails`**：`scripts-typecheck` 仍含全仓 `.mjs` 扫描，会让改两行文档的 commit 也等十几秒以上；按 `hasPackSrc` 精准路由把成本只精准摊在 `src/` 变更上。
- **把 `9,000` 字和 Note 数量做成硬 `fail()`**：紧急热修或专题冲刺期间可能临时略超；改成非阻塞 `note()` 预警兼顾早期可见性与开发灵活性（硬红线仍归 `10,000` / `12,288` 与 `note-owner`）。
- **继续只用口头提醒不改 `pre-commit` 与 `ci.yml`**：已在 `0.3.9 -> 32c9f256` 区间实证失效；只有把反馈链焊进 `git commit` 和 CI 才能在偏离刚发生时拦截。

## Verification

- `pre-commit-scope.mjs --files packages/deep-research-pack/src/index.ts` → 返回 `TEST=tests/checks/repo/semantic-guardrails.test.mjs`；`change-scope-route.test.mjs` 新增正负用例 7/7 绿（`docs/policy.md`、`presets/lead.patch.yml` 不误拉）。
- `node --import tsx/esm --test tests/checks/repo/semantic-guardrails.test.mjs` → 3/3 绿（6.78s）。
- `tests/checks/test-infra/{ci-workflow,ci-jobs,ci-workflow-oracle}.test.mjs` → 14/14 绿（`ci.yml` 执行面与规范 shape 全过）。
- `pnpm verify`（63/63 PASS）· `pnpm docs:check`（up to date）· `pnpm lint`（0 warn / 0 error）· `pnpm typecheck`（exit 0）· `node checks/release/release-check.mjs`（`OK version=0.3.10`）· `node checks/smoke/gates.e2e.mjs --gate=content-shape,note-tree,note-owner`（10 注入 + 1 对照全绿）· `pnpm test`（`test:spec` 1,992/1,992 + `test:checks` 346/346）。
- `packages/deep-research-pack/AGENTS.md` 实测 **5,722 字节**（`checks/doc-budgets.json` 上限 `6,144`）。
- **非阻塞预警说明**：`T0_WARN_CHARS` / `ACTIVE_NOTE_WARN` 仅输出 `note()`；当前仓处于健康基线（`8,489 <= 9,000`，活跃 `implemented` 141 篇 `<= 145`，空类目 `0`），未对阈值触发做额外 mock 注入。

## Related

- 承接前序 12 维体检收口与四道 AST/Tag 防线：[2026-12-03-anti-drift-health-guardrails](./2026-12-03-anti-drift-health-guardrails.md)
- 现行执行与路由实现：[change-scope-route.mjs](../../../checks/lib/harness/change-scope-route.mjs) · [ci.yml](../../../.github/workflows/ci.yml) · [content-budget.mjs](../../../checks/lib/repo/content-budget.mjs) · [e-workspace.mjs](../../../checks/verify/gates/e-workspace.mjs) · [c-notes.mjs](../../../checks/verify/gates/c-notes.mjs) · [dev-loop.md](../../../docs/guides/dev-loop.md) · [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md)

## Consequences

- **代价 = 改 `packages/deep-research-pack/src/**` 时本地提交增加 ~6.8s**：每次触及包源码的 `git commit` 都会过完整 TS TypeChecker 语义防线；文档/规则/脚本提交仍保持原秒级速率。
- **所得 = 偏离拦截点从“周期性 12 维体检”前移到“每次 commit 与 PR CI”**：`src/` 坏味道提交即拦，`release:check` 与 `docs:check` 进 PR 门，T0 逼近 90% 或活跃 Note 超 145 篇在 `verify` 提前出 `note()` 提示。
- **残余**：L1/L2 真进程与 Chromium 压测仍留按改动面路由与 `nightly.yml`，`pre-commit` 不运行重型浏览器/真模型检查；高负载跳过的 `client-load.entry` 需在低负载窗口自行补验。
