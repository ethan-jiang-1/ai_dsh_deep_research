# AGENTS.md — 仓库脚本（门禁与生成器）

`checks/` 拥有**检查逻辑**：`verify/verify.ts` 是唯一 L0 聚合入口（门禁自动台账 = [gates-ledger.generated.md](../docs/reference/gates-ledger.generated.md)，本文件不复制计数），其余是分级冒烟、run 门与 run 验收、发布前裁决与
支撑库；run 观察住 [probes/analyze](../probes/README.md)，导出/清理住 [tools/](../tools/README.md)（[职责地图](../docs/guides/run-ops.md)）。上游对应物 = DSH `scripts/AGENTS.md` + `scripts/run-gates.ts`。

## 新增或改门禁

门禁落点（2026-10-27 拆域）：入口 `verify/verify.ts`（配参+调用+汇总）· 本体 `verify/gates/<域>.ts`（六域）·
共享助手 `verify/context.ts`（路径常量 / gates 名单 / gitOnce / trackedFiles / fail-note）。

流程与判据住在 [`.agents/skills/writing-a-gate`](../.agents/skills/writing-a-gate/SKILL.md)
——**先想红，再写绿**。本文件只记必须在场的事实：

- `verify/context.ts` 的 `gates` 数组与 [gates-ledger.generated.md](../docs/reference/gates-ledger.generated.md)
  **两处同步**（运行 `pnpm docs:gen` 刷新，`gate-ledger-sync` 门禁对账）；每条门禁的反证义务与记录方式 = 头行
  [writing-a-gate 技能](../.agents/skills/writing-a-gate/SKILL.md)正本，此处不复制配方。
- **门禁自测**：改门禁逻辑必跑 `node checks/smoke/gates.e2e.ts --gate=<改的门禁>`（**日常只跑该门禁的案例**；全量只在发布/nightly——重档不属于日常迭代，见 [guides/dev-loop.md §门禁分层](../docs/guides/dev-loop.md)）。案例表 `CASES` 增删同 diff；`tests/checks/harness/verify-gates.test.ts` 静态对账案例 ↔ gates 数组。
- **预算余量**：[doc-budgets 5% 余量 Note](../notes/implemented/process/2026-12-12-doc-budget-margin.md)——余量下限的触发与反例。
- 失败信息要给出**失败对象 + 违反的规则 + 修正入口**；不确定就 fail-loud，不静默跳过。

## 范围纪律（实测教训，不是风格偏好）

- **覆盖面用 `git ls-files` 驱动**（tracked-only）：运行区（`runtime/harness-home/`、`research-workspace/`
  的 `drt_*` 与 `archive/`）不进 L0——否则 pre-commit 会被 run 产物拦红；稀疏态（文件可能缺席）用
  `existsSync` 防御，目录扫描跳过 `.git` 与 `node_modules`。
- **子进程 git 环境两态**：index 面保留 `GIT_INDEX_FILE`，worktree/子模块面全剥；单源
  `checks/lib/repo/git-env.ts`（[理由](../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)）。
- **端口自持有**：脚本各自独占端口，用完释放；只在单独运行通过的脚本 = 缺陷。

## 语料面纪律（vendor checks/AGENTS.md 吸纳）

- **防空语料**：扫描型门禁必须能对"扫到 0 个文件"或"范围被收窄"判红——一个静默变成空集的
  门禁等于不存在。范围收窄要显式（例如 tracked-only），并在门禁注释里写清为什么。
- **测边界形态**：以语法/发现规则驱动检测的门禁，对**每个被纳入与被排除的形态**都要有断言
  （例如"路径含空格/是 symlink/在忽略目录下"各一条），否则检测边界只是猜的。

## 冒烟脚本可靠性纪律（test-strategy 语料采纳，2026-10-04）

- **薄装配准入与下沉即退役（[E2E 雷达宪章](../docs/testing.md#e2e-radar-charter)）**：新增 `*.entry`/`*.e2e` 必须证明无法用 `vendor/dsh` 生产原语进程内观测（仅限真 CSS 几何 / 真打包连线 / 干净室安装 / 真模型）；其 `uniqueClaim` 一旦被 `tests/` 吸收，同 diff 删除慢脚本并登记 [test-path-redirects.json](test-path-redirects.json)。
- **Chromium 入口零 `pageerror` 底线**：所有启浏览器的 `*.entry.ts` 必须挂 `.on('pageerror', ...)` 并在收尾断言零未捕获异常（`test-lanes` 机械把守）。
- **Chromium 前置**：首次/换机跑 `client-load`/`product-boot` 前先 `pnpm exec playwright install chromium`（或设 `PLAYWRIGHT_BROWSERS_PATH` 指向已有缓存）；缺浏览器是 exit 2 前置，不是通过。
- **verdict 契约**：exit 0=全绿 / 1=断言红 / 2=未跑（前置缺席）；未跑 ≠ 通过，交付报告分列。
- **retry 白名单**：重试只许在真模型/浏览器等外部边界且带理由注释；确定性检查加重试 = 掩盖竞态。
- **等待显式状态**：等就绪信号/状态迁移/谓词（范本 = watch-run 事件形状判定）；固定 sleep 不是证据。
- **释放到静默**：kill 后 await 退出码——孤儿进程 = 脚本缺陷（"单独运行才通过"条款的孪生）。
- **跨平台复现不走 Docker**：迭代判据 = 本机（macOS）直跑 + CI `check-runs`；Docker Desktop（virtiofs/root/镜像缺件）已实测**不忠实**——无 `lsof` 时 `client-load` 在端口预收割即 exit 2、缺系统库时浏览器起不来、缺 CJK 字体时 1px 容差布局断言失真，其红绿只记 U。**仅当「平台特有 + 无本地替代（CI 日志不可读/无该平台机器）+ 已先向用户说明」三条件齐备**才用一次，并在报告标注镜像/挂载与不确定边界。

## 依赖与分层

- 测试运行器统一 Vitest 4（不叠第二套框架）；确定性/门禁支撑尽量用 Node 标准库，浏览器 smoke 使用 Playwright，运行脚本可调用本仓或 DSH 模块。
- 模型调用须显式申报：独立真模型档见根 [AGENTS §硬红线](../AGENTS.md)，CDP `--ask` 按会话档位；
  默认回归禁模型/浏览器/网络/子进程，静态守卫范围与执行路径审查见 [tests/AGENTS](../tests/AGENTS.md)。
- 投影类脚本（`run-dashboard.ts`）只读 canonical 会话日志与 bundle 文件，但会写抛弃型 HTML 投影；
  HTML 永不入库、永不手改。
- **命名即层**（DSH 后缀选层；新增检查先命名）：`tests/**/*.spec.{ts,tsx}` = 进程内 keyless（`pnpm test:spec`）、
  `tests/checks/*/*.test.ts` = 门禁（`pnpm test:checks`）、`tests/vendor/*.vendor.spec.ts` = vendor 源契约（`pnpm test` 单进程含）、`checks/smoke/*.e2e.ts` = 真进程（`pnpm test:e2e`）、
  `*.entry.ts` = 真浏览器/profile/tarball（`pnpm test:entry`）、`*.support.ts` = 支援件不进车道；`*-probe` = 探针
  （`probes/`，guides/probe-playbook.md）、`*-gate`/`*-audit`/`*-scan` = run 门；`checks/lib/`、`tests/fixtures/` 在 glob 外由 consumer 消费。
  独立真模型档 = closed set：要求凭据（`requireCredentials`）的 `checks/` 与 `probes/` 入口必须恰为名单
  （`tests/checks/shared/smoke-contract.test.ts`；`withModelKey` 是条件透传不作判据）；不发现经现有会话触发模型的路径。
