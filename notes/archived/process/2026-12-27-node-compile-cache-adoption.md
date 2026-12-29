# Agent Note: 启用项目级与 CI NODE_COMPILE_CACHE 并维持 Node 24 基线

Status: implemented
Archived: 2026-12-30

## Problem

本仓 CI 工作流（`.github/workflows/{ci,client-ui,mcp,model-smoke,nightly,release-anchor}.yml`）与本地开发链路（`tools/env.sh`、`tools/hooks/{pre-commit,pre-push}`、`verify`、`vitest`、`dsh`）大量调用短命 Node / pnpm / tsx 进程，每轮重复支付 V8 模块编译成本。同时，未显式重定向 `NODE_COMPILE_CACHE` 时，Node 默认将缓存写入根分区 `/tmp`——上游 `deepseek-harness` CI 已留有经验注释，必须在首次 `pnpm` 调用前将其改指 `runner.temp` 以避免写满根分区。另一方面，面对 Node 26 升级议题，需要明确固化「开缓存、维持 Node 24」的决定与重评估条件，避免后续重复争论。

## Decision

1. **CI 重定向到 `runner.temp`（零跨 job 持久化）**：
   - 在 [`.github/actions/setup-vendor/action.yml`](../../../.github/actions/setup-vendor/action.yml) 的 `runs.steps` 第一步（`shell: bash`，早于 `pnpm/action-setup`）写入 `NODE_COMPILE_CACHE=${{ runner.temp }}/node-compile-cache >> "$GITHUB_ENV"`，统一覆盖所有复用 `setup-vendor` 的工作流。
   - 在 [`.github/workflows/release-anchor.yml`](../../../.github/workflows/release-anchor.yml) 的 checkout 后、`pnpm/action-setup` 前内联同一条重定向。
   - 纯 shell 聚合 job（如 `all-checks-passed`）跳过注入；不做 `actions/cache` 跨 job 持久化（ephemeral 目录内 job 间命中已拿走主要收益，跨 job 命中率低且需维护失效与体积）。
   - 由 [`checks/lib/test-infra/ci-workflow.ts`](../../../checks/lib/test-infra/ci-workflow.ts) 的 `compileCacheRedirectProblems` 与 [`tests/checks/test-infra/ci-workflow.test.ts`](../../../tests/checks/test-infra/ci-workflow.test.ts) 的全仓断言及变异矩阵机械把守（核对 `shell: bash`、注入早于首个 `pnpm`/`node`、禁止非 `runner.temp` 目标、禁止 `actions/cache` 持久化 `node-compile-cache`）。

2. **本地项目级默认注入（不覆写、不 `mkdir`、不污染仓内）**：
   - 在 [`tools/env.sh`](../../../tools/env.sh)、[`tools/hooks/pre-commit`](../../../tools/hooks/pre-commit) 与 [`tools/hooks/pre-push`](../../../tools/hooks/pre-push) 中使用 `[ -z "${NODE_COMPILE_CACHE+x}" ]` 守卫：已有值一律保留（包括 CI 注入的 `runner.temp`、用户覆写与显式空串 `NODE_COMPILE_CACHE=""` 关闭）。
   - 缺席时按 `${XDG_CACHE_HOME:-${HOME:+$HOME/.cache}}` 校验绝对路径（`case "$_ncc_base" in /*)`）并去尾斜杠后导出 `${_ncc_base%/}/node-compile-cache`；不执行 `mkdir`（Node 自行创建可写目录并在不可写/沙箱场景静默降级为普通编译，`NODE_DISABLE_COMPILE_CACHE=1` 可显式关闭）。
   - 由 [`tests/run/channel/env-credentials.spec.ts`](../../../tests/run/channel/env-credentials.spec.ts) 的静态契约与 `scrubbedEnv` 透传测试把守；`bash -u` / `zsh -f -u` 实跑覆盖未设置、`XDG_CACHE_HOME` 尾斜杠、CI 预设、显式空串与 `HOME` / `XDG_CACHE_HOME` 全缺席五种情况。

3. **维持 Node 24 基线与 Node 26 重评估触发条件**：
   - `package.json` 维持 `engines.node: "^24.22.3 || >=26.13.1"`，根 `.nvmrc` 维持 `24`，CI 维持 `node-version: 24`（延续 [nvmrc Note](./2026-12-13-nvmrc-and-bootstrap-node-floor.md) 与 [研发流程尾部治理 Note](./2026-12-13-ci-gate-harness-sweep.md)）。
   - 仅当满足任一条件时重评估升级 Node 26：① Node 24.x 临近维护期结束（支持周期驱动）；② 上游 `deepseek-harness` 默认 runtime 切到 26 且 vendor 产物要求 26；③ 出现确证依赖 26 才能解决的问题。

4. **边界与 owner 文档**：
   - 本项不解决 `tsc` typecheck 瓶颈（扫描与编译工作本身，应靠 incremental / `tsbuildinfo`）；Node 在 `NODE_V8_COVERAGE` 下自动禁用编译缓存，不影响覆盖率门禁精度；不改动 `mcp/src/sdk-client.ts` 的 `buildScrubbedChildEnv` 最小白名单（安全边界优先，且 MCP 为长生命周期 worker）。
   - 人类文档 owner 落在 [`docs/guides/bootstrap.md`](../../../docs/guides/bootstrap.md) 与 [`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md)（并同步 [`tools/README.md`](../../../tools/README.md) 索引行）。

## Alternatives considered

- **升级 Node 到 26**：当前 CI 与本地瓶颈在串行作业、全量 `tsc` 扫描与进程 spawn 数，V8 14.6 的收益点非本仓痛点，且引入迁移成本（如 ABI 与模块钩子变更风险）。输。
- **在仓库根提交 `.envrc`**：`.envrc` 命中 `.gitignore` 机密置底段、`secrets-untracked` 门禁与冻结的 `root-layout` 白名单，且无法覆盖未安装 direnv 的贡献者与 CI。输（direnv 用户可自行在本地保留未跟踪 `.envrc`）。
- **把编译缓存指向仓库内 `runtime/` 或写入全局 shell profile**：`runtime/` 受四桶闭集契约（`runtime-layout.test.ts`）约束，写入仓内也会污染工作区；写入全局 shell profile 会让无关项目共享堆积并造成收益错配。输。
- **用 `actions/cache` 跨 job 持久化 `node-compile-cache`**：ephemeral `runner.temp` 内单 job 多 spawn 命中已拿走主要收益，跨 job 缓存命中率低且增加上传/压缩耗时与失效维护负担。输。
- **在每份 workflow 内逐 job 内联重定向而非收口到 `setup-vendor`**：与既有 `setup-vendor` 收口策略相悖，易漏改与漂移；仅独立使用 `pnpm/action-setup` 的 `release-anchor.yml` 内联一条。输。
- **在 `tools/env.sh` 里无条件 `export` 或 `mkdir -p` 缓存目录**：无条件 `export` 会覆盖 CI 通过 `GITHUB_ENV` 注入的 `runner.temp` 及用户显式空串关闭；`mkdir -p "$HOME/.cache"` 在 `workspace-write` 沙箱与 `set -e` 下会直接报错。输。
- **将 `NODE_COMPILE_CACHE` 加入 `mcp/src/sdk-client.ts` 的 `buildScrubbedChildEnv` allowlist**：该 allowlist 是 BUG-976 确立的最小凭据防泄漏安全边界，且 MCP 服务面向长命 worker，编译缓存边际收益极低。输。

## Consequences

- **所得**：CI 全部 Node/pnpm lane 在首个 `pnpm`/`node` 调用前即重定向编译缓存至 `runner.temp`，消除写满 runner 根分区 `/tmp` 的风险；本地开发与 git hooks 在不污染工作区、不破坏沙箱与不覆盖既有值的前提下默认吃到模块编译缓存；AST 契约与变异矩阵防止新增 workflow 或重构 `setup-vendor` 时漏配/错序/误加 `actions/cache`。
- **代价与维护约束**：新增不经 `setup-vendor` 的 Node/pnpm CI workflow 时，必须在首个 `pnpm`/`node` 调用前内联 `runner.temp` 重定向，否则 `ci-workflow.test.ts` 报红；`tools/env.sh`、`tools/hooks/pre-commit` 与 `tools/hooks/pre-push` 保持同一段守卫式导出逻辑，避免漂移。
- **未验证边界**：远端 GitHub Actions runner 上的端到端 step timing 对比（预期每 job 约 1–3%，spawn 密集 step 更高）需在 GitHub 上实跑 PR 后观测；本机测得为短命 CLI 入口微基准（不作为 CI 绝对秒数承诺）。

## Verification

- 先红后绿契约测试：`node_modules/.bin/vitest run tests/checks/test-infra/ci-workflow.test.ts tests/run/channel/env-credentials.spec.ts` 在实施前精确报红于 `setup-vendor/action.yml`、`release-anchor.yml` 与 `tools/env.sh` / hooks，实施后连同 `ci-jobs`、`ci-routing`、`model-workflow`、`asset-ledger`、`layering`、`docs-consistency`、`language-discipline`、`note-owner`、`change-scope-route` 全部通过（11 文件 / 99 用例绿）。
- `bash -u` 与 `zsh -f -u` 五态实跑（未设置、`XDG_CACHE_HOME` 尾斜杠、CI 预设值、显式空串、`HOME` 与 `XDG_CACHE_HOME` 均未设置）全部退出 0 且输出与预期逐字一致。
- 隔离临时缓存目录实跑 `node checks/verify/verify.ts --only=call-surface,root-layout,note-owner`（Node v24.23.0）：缓存写入 157 个文件，开关 ON/OFF 的 stdout（196 字节）逐字节一致且 exit 0；本机 3 次样本 OFF `[3.297, 2.067, 1.689]`（中位 `2.067s`）、WARM `1.553s`、ON `[2.599, 1.783, 1.207]`（中位 `1.783s`）；短命入口另测 `verify --only=root-layout`（OFF `[0.755, 0.751]` → ON `[0.498, 0.375]`）、`tsx` 版 `dsh --version`（OFF `[0.369, 1.274]` → ON `[0.257, 0.211]`）。
- 全量校验（临时 `GIT_INDEX_FILE` 纳入本 Note、真实暂存区保持未动）：`node checks/verify/verify.ts` 全绿（含 `md-links`、`pack-lint`、`note-tree`、`note-format`、`note-owner`、`call-surface`、`doc-budgets`、`root-layout`、`dev-parity`、`prereq-sync`、`host-paths`）；全量 `vitest run --project spec --project checks --project vendor --project mcp` 通过（416 文件 / 3645 用例）；`pnpm lint`、`pnpm typecheck:noemit`、`pnpm dup`（520 文件、0 clones）、`pnpm docs:check` 全绿；`oxlint --type-aware` 定向检查本次 3 个 TS 文件 0 错误（全仓 `pnpm lint:type-aware` 存在 110 处非本次改动文件的既有错误）。
