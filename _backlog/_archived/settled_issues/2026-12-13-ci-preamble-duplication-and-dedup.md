---
status: 已结
opened: 2026-12-13
---

# 推敲：CI 前导重复与去重缺口——6 份五件套、model-smoke 无缓存、fetch-depth 全量、跨事件不互斥

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md`；业务验收：用户

**问题与期望结果：** 同一份「checkout + submodule + pnpm install + vendor cache + 条件 vendor build」前导在仓内被复制 6 遍；`model-smoke` 连 vendor 缓存都没有，每次 push/PR 都从零构建；8 处 checkout 全部 `fetch-depth: 0`，而真正需要完整历史/tags 的消费者只有 3 个。期望结果：单次 run 的前导成本只付一次，重复触发被取消，为迁就个别 gate 付全历史代价的 job 不再付。

**当前情况：** 全部经本机只读复核。

### 1. 前导五件套被复制 6 遍

有完整前导的 job 共 7 个：`ci.keyless`（`ci.yml:24-67`）、`ci.typecheck`（`:98-137`）、`client-ui.client-ui-geometry`（`client-ui.yml:56-95`）、`nightly` 三个 job（`nightly.yml:27-70` / `:97-142` / `:168-215`）——**同一份前导逐字复制 6 遍**。第 7 个 `model-smoke.l4-lite` 走另一条路，见下。

### 2. model-smoke 无 vendor 缓存，每次从零构建

`model-smoke.yml:68-69` 是**无条件** `run: bash tools/build/vendor-build.sh`；全仓 `actions/cache` 只命中 6 处（ci×2、client-ui×1、nightly×3），**model-smoke 零命中**。触发面是 `push:[master]` + `pull_request:[master]` + dispatch（`:14-19`），无 paths 过滤 → 每次 master push 与每次同仓 PR 都付一次全量 vendor 构建。

脚本规模可核（不跑构建）：`vendor-build.sh` 有 10 个编号步骤，含 ⑧ 完整前端构建（`pnpm --filter @deepseek-ai/dsh-web-frontend run build`）与 ⑨ native 编译。workflow 注释里的「~3.5 分钟」（`ci.yml:64`、`nightly.yml:55/126/200`）出处是 `notes/archived/process/2026-11-16-ci-platform-alignment.md:14`，而 vendor pin 在 2026-12-06 升到 `dsh-v0.2.2-rc.5`（`notes/implemented/process/2026-12-06-vendor-pin-bump-022rc5.md`）——**升 pin 后无任何重新计时**，该数字已过期。

### 3. cache miss 时多 job 并行各跑一遍构建

vendor cache key 只含 pin sha，最近 300 次提交里 **6 次**改了 `vendor/dsh`。每次换 pin，`ci` 两个 job 同时 miss 并各自跑一遍 `vendor-build.sh`，外加 client-ui / nightly 三个 job → 同一次 pin bump 触发 **2~5 份并行全量构建**。

### 4. `fetch-depth: 0` 为迁就 3 个消费者摊给 8 个 checkout

8 处 checkout 全部 `fetch-depth: 0`。真正需要完整历史或 tags 的具名消费者只有 3 个：

- `checks/lib/repo/release-anchor.ts:192,196,200-202`（`git describe --tags --exact-match`、`refs/tags/<tag>`）→ `release-anchor.yml` 与 `pnpm verify` 的 `release-version` 门禁（`checks/verify/gates/e-workspace.ts:157-190`）需要**父仓 tags**；
- `checks/verify/gates/d-vendor.ts:64` `pin-agreement` 的 `git -C vendor/dsh describe --tags --exact-match` 需要**子模块 tags**（这正是 `ci.yml:30-31` 那条 fetch tags 的原因）。

不需要深历史的（已逐个核实）：`git rev-parse HEAD:vendor/dsh`（只读 HEAD tree）、`git ls-files`（只读 index）、`git show HEAD:<rel>`、`git diff --cached`、`git archive HEAD`、`git submodule status`。**全仓无任何 `git log` / `git rev-list` / `git merge-base` / `git ls-tree` 的代码消费者**。

量级（本地只读）：父仓 `size-pack 34.78 MiB` / 1391 commits；子模块 `size-pack 385.95 MiB` / **15121 commits** / 41 tags。即每个 job 要拉 ~35 MiB + ~386 MiB 全历史，其中 **6 个 job（ci.typecheck、client-ui、model-smoke、nightly×3）为迁就上述个别 gate 付全历史代价**。

### 5. concurrency 跨事件不互斥

`ci.yml:3-7` 同时有 `push: branches:[master]` 与**无 branches 限制的 `pull_request`**。`github.ref` 在两类事件下不同（push = `refs/heads/master`；PR = `refs/pull/<N>/merge`）→ `concurrency: group: ci-${{ github.ref }}`（`:12-14`）**跨 push/PR 完全不去重**，只能取消同 ref 的连续触发。另：`model-smoke.yml:24-26` 是 `cancel-in-progress: false`（同一 PR 连续推送会排队累积，每次都无条件重跑 vendor build）；`release-anchor.yml` 无 concurrency。

口径要讲准：本仓历史线性、最近 300 次提交 **0 个 merge commit、0 个重复 sha**，所以「同 sha 跑两遍」不是主形态；重复的粒度是「同一改动内容在 PR 阶段与合入 master 后各跑一次全矩阵」。

### 6. ci.yml 无 paths 过滤，流程提交付全矩阵

`ci.yml` 无任何 `paths:`。最近 300 次提交（`2026-11-16` ← `2026-12-13`）实测：

- 只改 `_backlog/ | notes/ | docs/ | .github/ | checks/` 的：**82/300 = 27.3%**
- 收紧到不含 `checks/`：**67/300 = 22.3%**
- 触及 `.github/` 的：61/300 = 20.3%（只改 `.github/` 的仅 1）

这 27.3% 的纯流程/文档提交每一次都付 `ci` 完整两 job 矩阵，外加同样无 paths 过滤的 `model-smoke`（还多付一次无缓存的 vendor 全量构建）。对照：`client-ui.yml` 的 14 条 paths 命中率 133/300 = 44.3%，过滤是有效的。

### 7. pnpm store 缓存：有效，但 `.npmrc` 是死配置

`.npmrc:2` 钉 `store-dir=runtime/smoke-workspace/pnpm-store`，但 pnpm 11 下已静默失效（与 `pnpm-workspace.yaml:20` 注释记录的同一机制）：实测 `pnpm store path` → `/Users/bowhead/ai_dsh_deep_research/.pnpm-store/v11`，`pnpm config get store-dir` → `undefined`，`runtime/smoke-workspace/pnpm-store` 不存在，实际落点 `.pnpm-store` 3.1G。`setup-node` 的 `cache: pnpm` 解析到的正是 `.pnpm-store` → **缓存有效、没缓存错位置**。但缓存的是 store 不是 `node_modules`，7 个 job 仍各自跑完整 `pnpm install --frozen-lockfile`（workspace 含 `vendor/dsh/packages/*/*`、`apps/*`、`vendor/*`、`native/system`）→ **链接成本每 job 一次、共 7 次**。

**未决问题：**

1. `vendor-build.sh` 在当前 pin 下的真实耗时未知（3.5 分钟是 2026-11-16 口径，升 pin 后未重测）——本卡所有收益估算都卡在这个数上，需一次 CI 实测或本机计时。
2. 抽 setup job + artifact 在本仓是否可行：vendor 产物是符号链接农场还是纯文件树？根与 vendor 的 `node_modules` 规模多大？跨 job 传产物树的风险 vs 缓存共享 store 的收益，需实测。
3. paths 过滤能否安全做：`pnpm verify` 的 `release-version` / `pin-agreement` 依赖 tags，`baseline` 类门禁是否需要对账全树？哪些路径可以安全跳过整条 workflow 需要单独定性——**避免把「省时间」换成「漏检」**。
4. `concurrency` 是否该按内容而非 ref 分组（跨 push/PR 去重），以及 `model-smoke` 的 `cancel-in-progress: false` 是刻意（真模型档不半途而废）还是遗漏。

**下一步：** 已全量落地，见 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 [docs/testing.md](../../../docs/testing.md) · [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) 已读；`notes/archived/process/2026-11-16-ci-platform-alignment.md`（3.5 分钟口径出处）与 `notes/implemented/process/2026-12-06-vendor-pin-bump-022rc5.md`（升 pin）已读；`notes/rejected/` 未见「CI 前导去重 / paths 过滤」相关否决。

## 方案与取舍

抽取 `.github/actions/setup-vendor/action.yml` 收口全部工作流的依赖安装、vendor 缓存与产物自检；各工作流降为 `fetch-depth: 1`（仅 `ci.yml` `keyless` 与 `release-anchor.yml` 显式 fetch tags）；`model-smoke.yml` 增加 `paths:` 过滤、仅 PR 取消旧运行及 vendor 缓存（`ci.yml` 因 `all checks passed` 分支保护必跑而不加 `paths:`）；`release-anchor.yml` 补 `concurrency`；`call-surface` 扩扫描 `.github/actions/*/*.yml`。

## 判据形状

更新 `tests/checks/test-infra/{ci-jobs,ci-workflow,model-workflow}.test.ts` 与 `checks/verify/gates/f-repo.ts` `call-surface`。

## 验收标准

`tests/checks/test-infra/`、`record-ci-oracle.ts --check` 与 `--only=call-surface` 全绿。

## 关闭条件

已满足关闭条件：决定与验证结果归档至 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)，随卡结案。
