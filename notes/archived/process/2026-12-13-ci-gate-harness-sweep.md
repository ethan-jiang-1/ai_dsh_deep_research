# Agent Note: 研发流程尾部治理（CI 共享前导、门禁路由与并发、端口/路径卫生与死配置退场）

Status: implemented
Archived: 2026-12-30

## Problem

在对照姊妹仓排查后逐项实测本仓研发流程尾部，确认五处真实结构缺口与成本热点：

1. **vendor 构建产物缓存缺口与校验盲区**：6 处 `actions/cache@v4` 块漏掉 `vendor/dsh/native/system/packages/*/lib`（`@deepseek-ai/node-addon-system` 无 `main` 与 `exports["."]`，仅靠子路径导出），缓存命中后无完整性校验；cache key 缺 `runner.arch` 与构建脚本哈希，`tools/build/vendor-build.sh` ⑥b 断言漏 `native/` 与子路径导出；`checks/lib/harness/vendor-artifacts.ts` 仅检查 2 件产物且 8 个冒烟入口缺自检。
2. **CI 前导重复与去重不足**：`checkout + pnpm + Node + install + vendor cache` 在多份 workflow 间复制 6 份；`model-smoke.yml` 无缓存、无 `paths:` 过滤且 PR 连续推送不会取消旧运行；多处不必要的全历史 checkout 增加抓取开销；`release-anchor.yml` 缺少 `concurrency`。
3. **verify 执行固定税与路由器粗粒度**：`checks/verify/verify.ts` 同步串行跑 `pack-lint` 两趟 `oxlint`，且 `--only` 仅做域级过滤（跑单一门禁仍触发整域 `oxlint` 或全树扫描）；`allFiles()` 走全仓运行区文件；`checks/lib/harness/change-scope-route.ts` 的 `hasCiOrRoot` 把 `.github/` 与 `.oxlintrc*` 改动误拉进全量文档门禁。
4. **端口 TOCTOU 与路径归一分叉**：`allocateEphemeralPort` 与 `demo-showcase.ts` 各持 `createServer` 副本，`cockpit-locale.entry.ts`、`exploratory-session.ts` 与 `demo-showcase.ts` 未接入 `bootOnFreePort`；`workspace-isolation.entry.ts` 的 `3151`/`3152` 端口未被 `port-exclusive` 识别；`tools/channel/run-e2e.ts` 把 `listenersOn(...) === null` 当空数组 fail-open；`checks/lib/shared/path-hygiene.ts` 相对与绝对分支归一基准不一致，`checks/smoke/release.entry.ts` 悬空 symlink 分支混用词法 `resolve`。
5. **死配置漂移**：根 `.npmrc` 声明的 `store-dir` 与 `verify-deps-before-run=false` 在 pnpm 11 下已静默失效（实际 store 由 `pnpm store path` 解析），留存形成虚假文档口径。

## Decision

1. **收口构建与缓存自检（[tools/build/vendor-build.sh](../../../tools/build/vendor-build.sh)、[checks/lib/harness/vendor-artifacts.ts](../../../checks/lib/harness/vendor-artifacts.ts)）**：
   - 将 `REPRESENTATIVE_ARTIFACTS` 扩至覆盖 `vendor/cordis`、`apps/cli`、`apps/web/dist`、`native/system/packages/entry/lib/{flock,index}.js`，并新增按当前 platform/arch/libc（darwin 或 linux glibc/musl）校验 `system.node` 的 `nativeHostAddonArtifact`。
   - `tools/build/vendor-build.sh` `--clean` 覆盖 `native/`，⑥b 遍历 `packages`/`apps`/`vendor`/`native` 并核对 `main` 与全部具体 `lib/` 子路径导出，末尾新增步 ⑩ 运行 `vendor-artifacts.ts`；在 `checks/smoke/loader-smoke.support.ts`、`snapshot-replay.entry.ts`、`product-boot.entry.ts`、`cockpit-locale.entry.ts`、`workspace-isolation.entry.ts`、`release.entry.ts`、`cold-start.entry.ts`、`lifecycle.entry.ts` 启动前接入 `requireVendorArtifacts`。
2. **统一 CI setup action 与触发策略（`.github/actions/setup-vendor/action.yml`）**：
   - 抽取共享 composite action `.github/actions/setup-vendor/action.yml`：包含 `vendor/dsh/native/system/packages/*/lib` 的 6 项缓存路径、含 `runner.arch` 与构建脚本 `hashFiles(...)` 的 v5 key，以及缓存命中/现建后均**无条件**运行的 `node checks/lib/harness/vendor-artifacts.ts`。
   - 更新 `ci.yml`、`client-ui.yml`、`model-smoke.yml`、`nightly.yml`、`release-anchor.yml`：将非必须的 `fetch-depth` 降为 `1`（仅 `ci.yml` `keyless` 与 `release-anchor.yml` 按需 fetch tags），为 `model-smoke.yml` 补齐 `paths:` 与仅针对 PR 的 `cancel-in-progress`，为 `release-anchor.yml` 增加 `concurrency`；扩展 `f-repo.ts` 的 `call-surface` 同步扫描 `.github/actions/*/*.yml`，并更新 `tests/checks/test-infra/` 契约测试与 [docs/testing.md](../../../docs/testing.md)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)。
3. **优化 L0 执行与路由器分桶（[checks/verify/verify.ts](../../../checks/verify/verify.ts)、[checks/lib/harness/change-scope-route.ts](../../../checks/lib/harness/change-scope-route.ts)）**：
   - `checks/verify/context.ts` 提供 `isGateActive`（域内按 `--only` 精准短路）、`readTextCached`（`trackedFiles` 与 A 域 Markdown 共用读盘缓存），并在 `allFiles()` 跳过 `runtime/`、`.pnpm-store/`、`research-workspace/`、`vendor/`。
   - `checks/verify/gates/b-pack-lint.ts` 将两路 `oxlint` 改为并发异步 `Promise.all`，由 `verify.ts` 在同步域 A–F 之前启动并于循环后汇合（保持归因顺序确定）。
   - `change-scope-route.ts` 将 `hasCiOrRoot` 拆分为 `hasCiWorkflow`、`hasLintConfig`、`hasRootConfig`，CI 与 lint 配置改动不再拉起全套文档门禁。
4. **消除端口 flake 与路径归一分叉**：
   - `port-reclaim.ts` 的 `allocateEphemeralPort` 委托给 `pickFreePort`；`cockpit-locale.entry.ts`、`exploratory-overlay.ts`/`exploratory-session.ts` 与 `tools/channel/demo-showcase.ts` 接入 `bootOnFreePort`；`workspace-isolation.entry.ts` 显式用 `port: 3151`/`3152` 纳入 `port-exclusive`；`checks/lib/channel/run-e2e.ts` 新增纯函数 `selectRunE2ePort` 使 `listenersOn` 返回 `null` 时按 fail-closed 拒跑。
   - `checks/lib/shared/path-hygiene.ts` 新增 `canonicalPathBestEffort`（回溯至最近存在祖先再 `realpathSync`），统一 `portableBundlePath` 相对/绝对两分支输出同源 `realpath` 基名，`release.entry.ts` 悬空 symlink 分支改用同一函数。
5. **退役失效配置并对齐版本**：
   - 移除根 `.npmrc` 并同步清理 [checks/root-layout.json](../../../checks/root-layout.json) 与 [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md)，在 [pnpm-workspace.yaml](../../../pnpm-workspace.yaml) 说明真实 `pnpm store path` 解析口径；版本由 `0.4.13` 推进至 `0.4.14` 解除 `release-version` tag 复用阻塞。

## Alternatives considered

- **保留 `.npmrc` 或把 `storeDir` 硬写死进 `pnpm-workspace.yaml`**：将强制全仓与 CI 在 `runtime/smoke-workspace/` 重拉并反复因清理动作失存；pnpm 11 已原生支持 `pnpm store path` 与 `.gitignore` 兜底，退役死配置更诚实。
- **在 `ci.yml` 增加 `paths:` 过滤**：`all checks passed` 作为分支保护必需检查，被跳过会被当成异常；因此只为非必需的 `model-smoke.yml`（及既有 `client-ui.yml`）配置 `paths:`。
- **按门禁重写全量 `verify` 注册表**：已被 `notes/rejected/process/2026-10-23-gate-registry.md` 否决；沿既有按域模块化加 `isGateActive` 与 `runPackLint` 异步重叠即可消除核心固定税。
- **在各调用点自建端口重试循环**：违背单一真相源规则，统一复用 `checks/lib/shared/boot-port.ts` 与 `pickFreePort`。

## Consequences

- **所得**：CI `vendor-build` 缓存覆齐 `entry/lib` 且跨脚本修改与平台架构不串键，恢复后即刻校验不带病继续运行；`verify --only` 窄跑免受无关域拖累；CI / lint 改动在 pre-commit 精准路由；端口竞争与 symlink bundle 标签漂移均由共享纯函数与单测钉住；移除失效根目录文件消除误导口径。
- **代价与维护约束**：每次修改 `.github/actions/setup-vendor/action.yml` 或构建脚本会触发新 cache key 构建；`run-e2e` 在无 `lsof` 环境改为显式 fail-closed（exit 2）；根路径删除与版本演进须继续同步 `checks/root-layout.json` 与 `export-dist.ts`。

## Verification

- 基准（改前，2026-12-13 `source tools/env.sh`）：`node checks/verify/verify.ts` `real 52.35s`（65 PASS / `release-version` 预期红）；`--only=pack-manifest` `real 34.49s`；`--only=root-layout` `real 4.57s`。
- 收口实测（`0.4.14` 定稿态全矩阵）：
  - `node checks/verify/verify.ts`：66/66 PASS（`real 3.20s`）；`--only=pack-manifest` `real 0.07s`；`--only=root-layout` `real 0.13s`。
  - `pnpm release:check`、`pnpm docs:check`、`pnpm lint`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`（456 文件、0 clones）全绿。
  - `pnpm test`（`spec` 279 文件 / 2399 用例；`checks` 83 文件 / 401 用例）、`pnpm test:vendor`（6 文件 / 16 用例）、`node tools/record/record-ci-oracle.ts --check`（35 fixtures, 0 mismatches）全绿。
  - `node checks/smoke/gates.e2e.ts --gate=pack-lint,call-surface,port-exclusive,root-layout,backlog-liveness,align-ledger,md-links,doc-paths`（67 注入案例 + 8 对照）、`node checks/smoke/pack.e2e.ts`（92 条目）、`node checks/smoke/method-library-tool.e2e.ts` 与 `node checks/lib/harness/vendor-artifacts.ts` 全绿；`git -C vendor/dsh status --porcelain` 为空（零改动）。
- 未跑边界：远端 GitHub Actions runner 实跑（含 `actions/cache` / Windows / Linux `glibc` 与 `musl` 实跑）、重型真实浏览器/安装/真模型冒烟（`client-load.entry`、`snapshot-replay.entry`、`cockpit-locale.entry`、`product-boot.entry`、`workspace-isolation.entry`、`release.entry`、`cold-start.entry`、`lifecycle.entry`、`demo-showcase --check`、`run-e2e`、`l4-lite.e2e`），以及 `--gate=` 之外的其余 `gates.e2e` 案例。
