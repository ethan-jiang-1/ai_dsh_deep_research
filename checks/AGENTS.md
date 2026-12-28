# AGENTS.md — 仓库脚本（门禁与生成器）

`checks/` 拥有检查逻辑：`verify/verify.ts` 是唯一 L0 聚合入口（台账 = [gates-ledger.generated.md](../docs/reference/gates-ledger.generated.md)），其余为分级冒烟、run 门与验收、发布裁决与支撑库；观察住 [probes/analyze](../probes/README.md)，导出/清理住 [tools/](../tools/README.md)。上游对标 `vendor/dsh/scripts/AGENTS.md`。

## 新增或改门禁

落点：入口 `verify/verify.ts` · 本体 `verify/gates/<域>.ts`（六域）· 共享 `verify/context.ts`。流程正本 = [`.agents/skills/writing-a-gate`](../.agents/skills/writing-a-gate/SKILL.md)（**先想红，再写绿**）。

- `verify/context.ts` 的 `gates` 数组与 [gates-ledger.generated.md](../docs/reference/gates-ledger.generated.md) 须同变更运行 `pnpm docs:gen` 刷新（`docs-reference-fresh` 对账）。
- **门禁自测**：改门禁必跑 `node checks/smoke/gates.e2e.ts --gate=<name>`（日常只跑所改门禁；全量留给发布/nightly，见 [dev-loop.md](../docs/guides/dev-loop.md)）。`CASES` 增删同 diff，由 `tests/checks/harness/verify-gates.test.ts` 对账。
- **预算余量**：触发与反例见 [doc-budgets 5% 余量 Note](../notes/implemented/process/2026-12-12-doc-budget-margin.md)。
- 失败信息须含**对象 + 规则 + 修正入口**；不确定就 fail-loud。

## 范围纪律

- **tracked-only**：覆盖面用 `git ls-files` 驱动，运行区（`runtime/harness-home/`、`research-workspace/`）不进 L0；稀疏态用 `existsSync` 防御，跳过 `.git`/`node_modules`。
- **git 环境两态**：保留 `GIT_INDEX_FILE`，剥 worktree/子模块变量；单源 `checks/lib/repo/git-env.ts`（[理由](../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)）。
- **端口自持有**：脚本独占端口并用完释放；只在单独运行通过 = 缺陷。

## 语料面纪律

- **防空语料**：扫描型门禁须对“0 文件”或范围被收窄判红；收窄理由显式注释。
- **测边界形态**：对语法/发现规则的纳入与排除形态（如空格/symlink/忽略目录）各设断言。

## 冒烟脚本可靠性纪律

- **薄装配与下沉即退役（[E2E 雷达宪章](../docs/testing.md#e2e-radar-charter)）**：新增 `*.entry`/`*.e2e` 须证明进程内原语不可观测（仅限 CSS 几何 / 打包连线 / 干净室安装 / 真模型）；`uniqueClaim` 被 `tests/` 吸收后同 diff 删旧脚本并登记 [test-path-redirects.json](test-path-redirects.json)。
- **零 `pageerror` 底线**：启 Chromium 的 `*.entry.ts` 必挂 `.on('pageerror', ...)` 并在收尾断言零异常（`test-lanes` 把守）；首跑先 `pnpm run browser:install`（缺浏览器 = exit 2）。
- **verdict 契约**：`exit 0` 全绿 / `1` 断言红 / `2` 未跑（前置缺席）；未跑 ≠ 通过，报告分列。
- **retry 白名单**：只许真模型/浏览器等外部边界且带理由；确定性检查加重试 = 掩盖竞态。
- **显式状态与静默释放**：等就绪谓词而非固定 sleep；kill 后 await 退出码防孤儿进程。
- **跨平台复现不走 Docker**：判据 = 本机直跑 + CI `check-runs`；Docker Desktop 实测失真（红绿只记 U），仅「平台特有 + 无本地替代 + 已向用户说明」三条件齐备才用一次。

## 依赖与分层

- 测试运行器统一 Vitest 4；支撑库尽量用 Node stdlib，浏览器 smoke 用 Playwright。
- 独立真模型档为 closed set：调用 `requireCredentials` 的 `checks/` 与 `probes/` 入口须恰为 [smoke-contract.test.ts](../tests/checks/shared/smoke-contract.test.ts) 名单；默认回归禁模型/浏览器/网络/子进程（[tests/AGENTS](../tests/AGENTS.md)）。
- 投影脚本（`run-dashboard.ts`）只读日志与 bundle，产出的抛弃型 HTML 不入库、不手改。
- **命名即层**：`*.spec.{ts,tsx}` = 进程内 keyless（`pnpm test:spec`）；`tests/checks/*/*.test.ts` = 门禁（`pnpm test:checks`）；`tests/vendor/*.vendor.spec.ts` = vendor 源契约；`checks/smoke/*.e2e.ts` = 真进程（`pnpm test:e2e`）；`*.entry.ts` = 真浏览器/profile/tarball（`pnpm test:entry`）；`*.support.ts` = 支援件；`*-probe` = 探针（`probes/`）；`*-gate`/`*-audit`/`*-scan` = run 门。
