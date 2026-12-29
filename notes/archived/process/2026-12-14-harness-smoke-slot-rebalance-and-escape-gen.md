# Agent Note: 冒烟槽位减负、channel-start 升格与 escape-rate-ledger 纯函数生成

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-14 的 Exp 3 与 v2 复审确认夜间证据组合存在四处结构性问题：

1. `checks/smoke/registry.json` 的 `CAP.nightly = 13/13` 与 `CAP.slow = 11/11` 双满格。`cold-start.entry.ts` 与 `release.entry.ts` / `lifecycle.entry.ts` 重叠证明干净室 L2 安装，`model-experience.e2e.ts` 独立占用一个夜间槽位却与 `method-library-tool.e2e.ts` 共用真 Loader 装配；同时真正抓过启动锁竞态的 `channel-start.e2e.ts` 与验证 `BUG-793/811` 的 `gates-git-env.e2e.ts` 被预算锁在 `dev-only`。
2. `.github/workflows/nightly.yml` 的 `deploy` 作业重复执行 `ci.yml` 已有的 `pnpm typecheck` 与 `pnpm test:vendor`。
3. `docs/reference/escape-rate-ledger.md` 由 `escape-ledger.test.ts` 手写对账，未进入 `pnpm docs:gen` / `docs:check`，台账 JSON 与页面漂移只能在测试运行时暴露。
4. `cold-start` 的唯一独立断言（真 Web token URL 换 cookie 并打开首页 HTTP 200）尚未出现在 `release.entry.ts` 或 `lifecycle.entry.ts`，直接退役会丢失该行为证据。

## Decision

- **退役 `cold-start.entry.ts`，把 token→cookie 断言合入 `lifecycle.entry.ts`**：在 lifecycle 真启动后解析 token URL、调用 `authenticate(url.origin, token)`、fetch 首页断言 HTTP 200；干净室 home/钉版 DSH/tarball 安装/模块解析不落仓根已由 `release.entry.ts` 与 `lifecycle.entry.ts` 覆盖。删除脚本与 registry/nightly 步骤，更新 `checks/test-path-redirects.json`（`.mjs` 与旧 `.ts` 均一跳指向 `release.entry.ts`），清理 `port-reclaim.spec.ts` / `port.spec.ts` 引用与文档。
- **把 `model-experience.e2e.ts` 合入 `method-library-tool.e2e.ts`**：方法库 mock LLM 增加 `resetCapture()` / `firstTurnRequestJson()` 与 pricing 提示分支；`tests/fixtures/method-library-tool/driver.ts` 在一次真实 Loader 启动内对全部 preset 逐角色捕获组装首请求，断言工具 token 与 `request/header` 一致、手册对非 method-editor 必注入、method-editor 不注入、并输出 `modelExperience` 计价；e2e 断言全角色 total/toolTokens 正整数、各角色预算上限、`manual.md <= 2500` token 与 Lead 占比。删除旧脚本与 `tests/fixtures/model-experience/`、registry 条目、nightly 步骤、`tsconfig.tests.json` 旧 exclude，重定向旧 `.mjs`/`.ts` 到 `method-library-tool.e2e.ts`。
- **把 `gates-git-env.e2e.ts` 折入 `gates.e2e.ts` 的 `runGitEnvChecks()`**：全量或 `--gate=staged-change-pairing` / `pin-agreement` 时实跑两态 env、隔离 `GIT_INDEX_FILE`（BUG-793）与继承 `GIT_DIR`（BUG-811）两条真 CLI 用例；gates CLI 对这两道 NO_CASE 门禁放行过滤并明确报告 `git-env 两态真 CLI`。删除旧脚本，更新 redirect、`tests/fixtures/guard-ledger/ledger.json` 对应 guard 与 `test-surface.ts`。
- **删 `nightly.yml` 重复的 `typecheck` / `test:vendor` 并把 `channel-start.e2e.ts` 升格 `nightly`**：registry 标 `tier: nightly`、`job: keyless`，nightly `deploy` 增加 `source tools/env.sh && node checks/smoke/channel-start.e2e.ts`。实测槽位：`nightly 12/13`、`slow 10/11`、`ci 3/3`、`required slow 3/3`，`SELF_REFERENTIAL_BUDGET = 47` 不动。
- **`escape-rate-ledger.md` 接入 `docs:gen` / `docs:check`**：`checks/lib/repo/docs-reference.ts` 新增 `renderEscapeLedger(root)` 与 `escapeRateLedgerProblems(root)`，从 `tests/fixtures/escape-ledger/ledger.json` 纯函数渲染与对账（不读 `_backlog/`）；`tools/record/render-docs-reference.ts` 增第四目标，`checks/verify/gates/a-docs.ts` 的 `docs-reference-fresh` 纳入校验；`docs-reference.test.ts` 增漂移/坏 JSON/缺件反证。

## Alternatives considered

- **保留 `cold-start.entry.ts` 或升格 `gates-git-env.e2e.ts` 到 nightly**：否决——`CAP.nightly` 与 `CAP.slow` 是只降不升棘轮，且两条都已有更高密度承载面（lifecycle/release 与 gates.e2e）。
- **把 `model-experience.e2e.ts` 并入 `preset.e2e.ts`**：否决——`preset.e2e.ts` 是 push 必需入口，会拉长每个 PR；并入同住 nightly deploy 且共用 Loader 装配的 `method-library-tool.e2e.ts` 直击重复成本（M1 修正）。
- **把 `_backlog/` 实时计数注入 escape-rate-ledger 渲染**：否决——会让 docs:gen 依赖动态盘面并破坏可复现渲染；页面只渲染 fixture JSON，缺陷卡实名校验仍归 `escape-ledger.test.ts`。
- **为腾槽位改宽 `asset-ledger` 分类或删 `run-inventory`/`stream-diagnostics`**：否决——复审已撤回该提议（B3/M4 边界），`SELF_REFERENTIAL_BUDGET` 与排障 CLI 保持原样。

## Consequences

- `nightly` 与 `slow` 预算各释放 1 个槽位（`channel-start` 占用 1 个 nightly 后：nightly `12/13`、slow `10/11`），registry 的必需条目与 CI 执行面继续逐条对账。
- 真 Loader 冒烟现在一次启动同时证明 Host Tool 写读与全 preset 首请求计价；`method-library-tool.e2e` PASS 输出含 5 个角色的 total/toolTokens 与 manual 占比。
- 两道真实 Git 环境 CLI 用例成为 `gates.e2e` 的常规过滤可跑面，不再依赖独立 dev-only 脚本。
- `escape-rate-ledger.md` 纳入 `docs:gen` / `docs:check`，JSON 与页面漂移可直接被 docs 门禁拦下；`escape-ledger.test.ts` 继续负责台账内容语义（分母、求和、BUG 实名、45 天新鲜度）。

## Verification

- **先红**：
  - `docs-reference.test.ts` 在新增 `escapeRateLedgerProblems` 断言后先红：`TypeError: escapeRateLedgerProblems is not a function`（3 failed / 1 passed）。
  - 退役/合并前 `smoke-registry` / `smoke-cost-budget` 显示 nightly 13/13 与 slow 11/11；`smoke-child-paths` 在删除 `model-experience` 夹具后先因 `patches.length >= 2` 失败，改为单夹具最小 1 + `checked >= 1` 防零扫描。
- **后绿（真实入口实跑）**：
  - `node checks/smoke/method-library-tool.e2e.ts`：**PASS**，5 个 preset 首请求计价（analyst 8366 / critic 9400 / lead 11059 / method-editor 6892 / scout 8430 tokens），`manual.md 2131 tokens ≈ 54.8% of Lead message tokens`，`method-editor + lead (14 checks w/ R1 cd guard)`。
  - `node checks/smoke/gates.e2e.ts --gate=staged-change-pairing,pin-agreement`：**全绿**（0 注入案例 + git-env 两态真 CLI）。
  - `node checks/smoke/channel-start.e2e.ts`：**exit 0；14 checks**。
  - `node checks/smoke/lifecycle.entry.ts`：**ALL PASS**，含新增 `④b token 换 cookie 后首页 HTTP 200`。
  - `node_modules/.bin/vitest run --project checks tests/checks/repo/docs-reference.test.ts`：**4 tests passed**；`smoke-registry` / `smoke-cost-budget` / `test-surface` / `ci-jobs` / `ci-routing` / `smoke-child-paths` / `navigability-contract` 目标套件通过。
  - `node checks/verify/verify.ts`：**全绿（66/66）**；`pnpm test`：**375 files / 2922 tests passed**；`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm docs:check` 均 PASS。
- **未跑 / 边界**：远端 GitHub Actions 上 nightly workflow 本机无法复跑；本机验证的是 nightly 将执行的同一条入口命令与本地 registry/CI 静态对账。`escape-rate-ledger` 的缺陷卡实名/45 天新鲜度仍由 `escape-ledger.test.ts` 覆盖（真实时钟分支照常按月变红）。

## Related

- Issue 2 结算卡（`_backlog/_archived/settled_issues/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md`）
- [单代理 Harness 双系统借调研](../../../_backlog/_archived/research/single-agent-harness-borrowing/README.md)
- [验证宪法](../../../docs/testing.md)
- [逃逸率台账](../../../docs/testing.md)（原 `docs/reference/escape-rate-ledger.md` 已于 2026-12-28 Wave 1 退役）
