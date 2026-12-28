# pnpm 命令字典

> 类型：reference。本页是根 [`package.json`](../../package.json) 全部 `pnpm` 脚本的完整字典，由 `docs-reference-fresh` 门禁与 `package.json` 双向校验（缺项或多出即红）。
> 任务级执行次序与运行通道脚本（`run-driver` / `boot-run` / 冒烟脚本）见 [guides/dev-loop.md §2](../guides/dev-loop.md)。

## 根 `package.json` 脚本全表

| 命令 | 档位 / 前置 | 做什么 |
|---|---|---|
| `pnpm verify` | keyless（首次先 `source tools/env.sh` 激活 hooks） | 运行全量 L0 结构门禁（`node checks/verify/verify.ts`；支持 `--only=<gate>`） |
| `pnpm test` | keyless（默认回归） | 单进程聚合跑 `vitest run --project spec --project checks --project vendor --project mcp`（pre-commit 与 CI keyless 必跑） |
| `pnpm test:spec` | keyless（进程内） | 通过 Vitest `--project spec` 跑 `tests/{run,cockpit,pack,contracts}/**/*.spec.{ts,tsx}` 行为与契约 spec |
| `pnpm test:checks` | keyless（进程内） | 通过 Vitest `--project checks` 跑 `tests/checks/*/*.test.ts` 门禁自身与仓库守卫测试 |
| `pnpm test:silent` | keyless（进程内） | 跑静默背压测试包装（`tools/test/run-silent.ts`：绿灯单行汇总、失败倾倒完整日志并写盘、强判 `executed_tests > 0` 且 `skipped == 0`） |
| `pnpm test:vendor` | keyless（fresh clone 可跑） | 通过 Vitest `--project vendor` 跑 `tests/vendor/*.vendor.spec.ts` vendor 源码组合层与导出契约 |
| `pnpm test:mcp` | keyless（进程内） | 通过 Vitest `--project mcp` 跑 `mcp/tests/**/*.spec.ts`（T0 三级 `HitlResolver`、幂等并发状态机与下游只读防火墙兼容断言） |
| `pnpm test:coverage` | keyless（观察面） | 以 `vitest run --project spec --coverage`（`@vitest/coverage-v8`）运行覆盖率采样 |
| `pnpm test:coverage:src` | keyless（观察面） | 按 `packages/deep-research-pack/src/**` 聚合 per-file 语句/分支覆盖率，定位 0% 退化分支与死代码（不设硬阈值） |
| `pnpm test:e2e` | 慢车道（真进程，经 `checks/test/run-lane.ts e2e`） | 按 `checks/smoke/registry.json` 跑 `*.e2e.ts`（默认 `ci ∪ nightly`；`--all` 含 dev-only） |
| `pnpm test:entry` | 慢车道（真浏览器/profile/tarball） | 按 `checks/smoke/registry.json` 跑 `*.entry.ts`（支持 `--only <substr>`、`--list`） |
| `pnpm build` | 需 vendor 构建产物 | 构建 `packages/deep-research-pack` 双半产物与 `mcp/` 服务包（`lib/`） |
| `pnpm browser:install` | 需 `pnpm install`（Playwright 来自 vendor 全树安装）与网络 | 用与 harness 同源的 Playwright CLI 安装 Chromium（`tools/build/install-browser.ts`；支持 `--dry-run`） |
| `pnpm lint` | keyless | `pnpm lint:staged` 的别名（本地/CI 同入口） |
| `pnpm lint:staged` | keyless | 经 `tools/test/run-lint.ts staged` 以受限 `--threads` 与 POSIX `nice 10` 运行极速档 oxlint（`typeAware: false`）：`packages/deep-research-pack/src`、`checks`、`tools`、`probes`、`tests`、`mcp/src`、`mcp/tests`，并对 `checks`/`tools`/`probes`/`tests`/`mcp` 启用 `--report-unused-disable-directives-severity=error`；CI `keyless` job 与 `pre-commit` 的 `pack-lint` 同口径 |
| `pnpm lint:type-aware` | keyless（需 vendor 产物解析类型） | 经 `tools/test/run-lint.ts type-aware` 以受限 `--threads`、`GOMAXPROCS` 与 POSIX `nice 10` 运行全量严格档 oxlint（`typeAware: true` + `sonarjs`）：`packages/deep-research-pack/src`、`tests`、`mcp/src`、`mcp/tests`，以及 `checks`/`tools`/`probes` 脚本面（脚本面按 R5 关闭 10 条 `@stylistic/*` 格式规则，保留全部类型感知与 `sonarjs` 判据）；CI `typecheck` job 必跑 |
| `pnpm dup` | keyless | 运行 `jscpd --config .jscpd.json` 检测 `packages/deep-research-pack/src` 与维护脚本面 `{checks,probes,tools}` 的代码克隆 |
| `pnpm typecheck` | pack 半需 vendor 构建产物 | 运行 `tsc -b packages/deep-research-pack` + `tsc -b mcp` + `tsc -p tsconfig.scripts.json` + `tsc -p tsconfig.tests.json` + `tsc -p tsconfig.tests.client.json` |
| `pnpm typecheck:noemit` | pack 半需 vendor 构建产物（纯只读） | 纯 `--noEmit` 校验 pack 双半、`mcp/`、脚本与测试双面（不写 `lib/types` 或 `.tsbuildinfo`） |
| `pnpm release:check` | keyless（只读） | 发布/移交锚检查（`node checks/release/release-check.ts`；支持 `--handoff` / `--receiver`） |
| `pnpm dsh` | 需 vendor 构建产物 | 直接从钉版 `vendor/dsh` 源码运行机制基线 CLI（等价 `tools/env.sh` 的 `dsh` 函数） |
| `pnpm demo` | keyless（需 `pnpm build` + vendor 产物） | 零 API Key 启动隔离示范工作台（`tools/channel/demo-showcase.ts`；支持 `--check` / `--no-open` / `--port`） |
| `pnpm docs:gen` | keyless | 重生成 `docs/reference/{package-catalog,cockpit-registry,gates-ledger}.generated.md` |
| `pnpm docs:check` | keyless（只读） | 校验三份 `docs/reference/*.generated.md` 新鲜度及本页与 `package.json` 的双向同步 |
| `pnpm backlog:gc` | keyless（默认 dry-run） | 按热窗淘汰 `_backlog/_archived/` 冷记录进 L1 账本（`tools/clean/backlog-gc.ts`；支持 `--apply` / `--next-bug-id`） |
| `pnpm backlog:history` | keyless（只读） | 查询/恢复 `_backlog/_archived/ledger.json` 冷指针与 git 历史 L2 原文（`probes/analyze/backlog-history.ts`） |
| `pnpm eval:ai` | 真模型（`DEEPSEEK_API_KEY`；缺凭据 exit 2） | 统一 6 大 Capability Seam 去泄题 Layer-3 AI Eval 门（支持 `--seam` / `--compare-vanilla` / `--blind-dir` / `--concurrency`；`probes/behavior/eval-ai.ts`） |
| `pnpm mcp:sim` | keyless（需 `pnpm build`） | 运行 `mcp/sandbox/sim-consumer.ts` 模拟消费者端到端驱动 `dsh-deep-research-mcp serve --stdio` |
| `pnpm mcp:consumer-dsh` | keyless（需 `pnpm build` + vendor 产物） | 运行 `mcp/sandbox/boot-consumer-dsh.ts` 挂载真实 `@deepseek-ai/dsh-mcp-client` 对接 `dsh-deep-research-mcp` |

## 常用非 `pnpm` 运维入口速查

完整命令块与前置条件正本 = [guides/dev-loop.md §2](../guides/dev-loop.md) 与 [tools/README](../../tools/README.md)：

- **冷启动前置**：`bash tools/build/bootstrap.sh --check` / `bash tools/build/vendor-build.sh`
- **环境隔离与 hooks**：`source tools/env.sh`
- **研究 run 通道**：`node tools/channel/run-driver.ts up`
- **门禁自测（改门禁时定向）**：`node checks/smoke/gates.e2e.ts --gate=<门禁名>`
- **刷新索引**：`node tools/record/render-overlay.ts`、`node tools/record/render-test-index.ts`、`node probes/_index.ts --write`
