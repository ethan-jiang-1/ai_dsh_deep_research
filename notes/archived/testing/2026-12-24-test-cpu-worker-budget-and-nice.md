# Agent Note: 多仓同机测试与 Lint 的 CPU 预算与 POSIX 让路调度

Status: implemented
Archived: 2026-12-30

## Problem

同一台 10 核开发机常并行运行多个 DSH 仓的测试、校验与开发宿主。姊妹仓 BizSim on DSH 的现场复盘证实，Vitest 默认 `availableParallelism() - 1` 个 fork 在测试派生子进程时会把 load average 推高到数十倍核数并饿死 Web GUI 与浏览器。在本仓排查发现同类隐患分布在多个入口：`vitest.config.ts` 局部硬编码上限 `6` 且在 `CI === 'true'` 分支解除上限；`oxlint`（`pack-lint` 双并发子进程与 `type-aware` 下的 Rust/Go 双引擎）未限制 `--threads` 与 `GOMAXPROCS`；测试、门禁与 `pre-push` 也未主动降低 POSIX 调度优先级，导致多仓并发时互相挤占。

## Decision

1. 在 [worker-budget.ts](../../../checks/lib/test-infra/worker-budget.ts) 建立零外部依赖（仅 `node:os`）的单一预算与降权正本：
   - 统一预算公式 `max(1, min(4, floor(cores / 2)))`，留出一半核心给宿主、编辑器与浏览器；
   - `oxlintThreadBudget` 按并发进程/引擎数均分同一总预算（`pack-lint` 双进程与 `type-aware` 的 `oxlint`+`tsgolint` 均按 2 份切分）；
   - `lowerProcessPriority` 在 POSIX 上单调执行 `os.setPriority(0, target)`（默认 `nice 10`，绝不尝试提权），Windows 或受限环境 fail-soft 跳过，子进程自动继承 nice；
   - 提供 `DR_TEST_WORKERS`、`DR_LINT_THREADS`、`DR_TEST_NICE`（设为 `0` 关闭降权）三个显式逃生门，垃圾值安全回落默认。
2. 保留 `package.json` 的直调 `vitest run` 脚本形状（遵守 `layering.test.ts` 对命令形状的约束），直接在 `vitest.config.ts` 无条件应用根级 `maxWorkers` 并调用 `lowerProcessPriority()`；四个项目（`spec` / `checks` / `vendor` / `mcp`）不设独立 `maxWorkers`。
3. 所有入口统一接线：`tools/test/run-silent.ts`（将预算与 nice 诊断行写入日志且保持单行摘要 stdout）、`tools/test/src-coverage.ts`（优先直调本地 Vitest）、`tools/test/run-lint.ts`（接管 `pnpm lint:staged` 与 `pnpm lint:type-aware` 并同步约束 `GOMAXPROCS`）、`checks/verify/verify.ts`、`checks/verify/gates/b-pack-lint.ts`、`checks/smoke/gates.e2e.ts`（默认 `--jobs` 改用 `vitestWorkerBudget()`）、`checks/smoke/mutation.e2e.ts`、`checks/test/run-lane.ts` 与 `tools/hooks/pre-push`（在 `pnpm typecheck` 前执行单调 `renice`）。
4. 合同与说明收敛在 [docs/testing.md](../../../docs/testing.md) §L0「多仓同机 CPU 预算与让路」及 [commands.md](../../../docs/reference/commands.md)。

## Alternatives considered

**保留 `CI === 'true'` 豁免或硬编码 `6` 个 fork**：否决——高核机与子进程并发下仍会挤爆机器，且本地与 CI 口径割裂。

**用自定义 wrapper 脚本包住 `package.json` 的 `test*`**：否决——会打破 `layering.test.ts` 钉住的直调 `vitest run` 入口形状，并增加额外包装进程与维护面；直接在 `vitest.config.ts` 调 `os.setPriority(0, 10)` 与 `vitestWorkerBudget()` 可让直调 `vitest run`、IDE 扩展与包装脚本全部自动继承。

**一刀切启用 `--no-file-parallelism`**：否决——完全串行会让回归耗时严重恶化，无法在让路与迭代速度间取得平衡。

**引入跨仓 `/tmp` 全局测试锁**：否决——超出单仓可控边界，且容易因进程异常退出留下陈旧锁阻塞其他仓；有界并发加 POSIX 让路已足够消除抢占尖峰。

## Consequences

- 所得：所有 Vitest、Lint、verify、smoke runner 与 `pre-push` 共享同一套核数预算与 POSIX `nice 10` 让路语义，多仓同机并发时宿主与浏览器不再被无上限进程池饿死。
- 代价：这是让路策略而非性能优化；单仓空机跑全量测试或 lint 的墙钟耗时可能略慢。Vitest `isolate: true` 下旧 fork 异步退出与新 fork 并存，瞬时可见进程数仍可能略高于 `maxWorkers`。
- 边界：Windows 没有 POSIX `nice`，仅依赖 worker/线程预算；`DR_TEST_NICE=0` / `DR_TEST_WORKERS` / `DR_LINT_THREADS` 允许在受控场景显式覆盖。

## Verification

- `tests/checks/test-infra/worker-budget.test.ts` 钉住预算公式、环境变量覆盖与垃圾值回落、单调 `nice` 与受限环境 fail-soft，以及全部入口的接线契约（先红后绿：`4 passed / 1 failed` → `5 passed`）。
- 实跑确认：`run-silent` 日志记录 `maxWorkers=4`、`availableParallelism=10` 与 `nice=10`，其子进程继承 `priority=10`；`DR_TEST_WORKERS=2 DR_TEST_NICE=5` 窄跑按覆盖生效；`run-lint.ts staged`、`tsc -p tsconfig.scripts.json --noEmit`、`tsc --noEmit -p tsconfig.tests.json`、`bash -n tools/hooks/pre-push` 与 `pnpm dup` 通过；`verify.ts` 中 `pack-lint`、`lint-rule-fingerprint`、`repo-conventions`、`note-*`、`doc-*`、`host-paths` 均通过。
- 并行未提交 WIP（`packages/deep-research-pack/src/lib/shared/markdown-mask.ts` 重写为 mdast、`src/guards/index.ts` 等）下的全量结果：`verify.ts` 的 11 条失败全部由 WIP 触发（`count-free`、`pack-deps`、`cockpit-doc-registry`、`dist-tarball`），`docs/testing.md` 新增链接（Note、`checks/lib/test-infra/worker-budget.ts`）在四个新文件 `git add -N` 入索引后 `md-links` 转绿；全量 keyless `run-silent` 3565/3570 通过，5 个失败均由该 WIP 引起（`docs-reference`、`shipped-surface`、`mutation-core`、`package-contract`，以及 `round7-wave1` 的 100 ms 计时断言——mdast 重写拖慢被计时路径，`DR_TEST_NICE=0` 同样失败）。
- `run-lint.ts type-aware` 的 45 条诊断均落在预存文件，本次改动文件 0 条。
