# Agent Note: runtime/ 纯运行态隔离、四桶契约与清理纪律

Status: implemented

## Problem

2026-12-03 盘点发现 `runtime/`（当时实测 ~641 MB）在“规则落点、目录组织与实际可清性”三层同时失守：

1. **契约住在运行区里**：把说明文档与占位文件放进 `runtime/` 迫使 `.gitignore`、`host-paths`、`export-handoff.mjs` 与指针账本各自维护例外，使 `runtime/` 无法整目录忽略或随时重建。
2. **清理工具“扫得动但删不动”**：`node tools/clean/runtime-clean.mjs` 实跑输出 `remove 0 项 / 0.0 MB`——`smoke-workspace/npm-cache`（113 MB）因内部 `_npx` 的 `.bin` 相对 symlink 触发整项保留；`run-verdicts/` 按父目录 mtime 永不过期；`tools/channel/run-e2e.mjs` 引入的 `runtime/instances/` 缺席白名单；`harness-home/` 被一刀切保护，反而逼出约 289 MB 的原地改名留尸（`_archive-*`、`_removed-*`、`_quarantine-*`）、弃用 profile 与 smoke 污染会话组。
3. **写方没有闭集守卫**：脚本可任意新建 `runtime/` 顶层目录，与文档、`shipped-surface.mjs`、清理核心四处口径脱节。

## Decision

在保留 [2026-11-04-runtime-clean](./2026-11-04-runtime-clean.md)「不自动 GC、默认 dry-run、按子树最新 mtime 判保留期」原则的基础上，确立长期结构契约与机械约束：

1. **`runtime/` 纯 gitignored 化**：[.gitignore](../../../.gitignore) 整目录忽略 `runtime/`，移除 `runtime/` 下全部 tracked 文档与 `.gitkeep` 占位，同步收缩 [f-repo.mjs](../../../checks/verify/gates/f-repo.mjs) 与 [export-handoff.mjs](../../../tools/release/export-handoff.mjs) 的例外；人类契约正本迁至 [docs/contracts/runtime-layout.md](../../../docs/contracts/runtime-layout.md)，操作入口归 [tools/clean/README.md](../../../tools/clean/README.md)，旧链接经 [test-path-redirects.json](../../../checks/test-path-redirects.json) 解析。
2. **顶层四桶闭集与写入隔离**：[runtime-clean-core.mjs](../../../checks/lib/channel/runtime-clean-core.mjs) 锁定四桶（`harness-home` / `smoke-workspace` / `instances` / `scenes`）与已登记实验前缀；禁止在 `harness-home/` 内保留留尸目录，禁止在 `scenes/` 根下平铺非五件套散件，一次性冒烟默认成功后自清临时工作区（失败或 `--keep` 留现场）。
3. **可落地清理能力与在飞保护**：[runtime-clean.mjs](../../../tools/clean/runtime-clean.mjs) 补齐在飞通道/实例锁与活 PID 保护（`LIVE_CHANNEL_CHILD_NAMES`）、可重建缓存清理（`--cache`，仅对缓存根目录本身拒删 symlink，不被内部 `.bin` 相对 symlink 阻断）、`run-verdicts/` 滚动保留（`--keep-latest`）、`--audit` 结构审计与 `--prune-home` 垃圾/污染会话清理。
4. **机械把守**：[runtime-layout.test.mjs](../../../tests/checks/shared/runtime-layout.test.mjs) 在每轮回归与 `pre-commit`（经 [change-scope-route.mjs](../../../checks/lib/harness/change-scope-route.mjs)）四向把守：`git ls-files runtime/` 为空、`.gitignore` 无 `!runtime` 反豁免、AST 扫描 `checks/`/`tools/`/`probes/` 的 `runtime/` 引用全在闭集内、且 `shipped-surface.mjs` 与 `docs/contracts/runtime-layout.md` 同覆盖四桶。

## Alternatives considered

- **继续保留 `runtime/README.md` 作为本地规则入口**：每次清空或重建 `runtime/` 都会弄脏 git 工作树，且持续在 `.gitignore`、handoff 与 verify 门禁中留例外，结构边界不纯，故退场。
- **仅靠文档约定合并进 `git-boundary.md`，不加 AST 闭集测试**：单靠散文约定已在 `instances/` 与 `scenes/` 上发生四处口径漂移；必须有 keyless AST 守卫与跨文档同步测试才能防止后续脚本再“随性建目录”。
- **直接放开 `harness-home/` 走按天 TTL 自动清理**：会误伤长期有效的 `.credentials.yaml`、`deep-research` profile 与真实研究会话；改为“默认保护 + `--prune-home` 只认显式垃圾/弃用 profile/smoke 污染会话组”。

## Verification

- 先红后绿（注入对照）：
  - `runtime-layout.test.mjs` 初跑时因契约文档未覆盖 `instances/` 报红；迁移正本至 `docs/contracts/runtime-layout.md` 并对齐四桶后转绿；
  - `runtime-layout.test.mjs` 合成负控（`join(ROOT, 'runtime', 'rogue-dir', 'x.txt')` / `'runtime/rogue-file.txt'` / 模板路径）3/3 点名拦截。
- 本批实跑验证：
  - `pnpm verify`：全绿；
  - `pnpm test:silent`：`2325 tests executed, 0 failed, 0 skipped`（含 `runtime-clean.spec.mjs`、`runtime-layout.test.mjs`、`layering.test.mjs`、`tests-typecheck.test.mjs`、`scripts-typecheck.test.mjs`、`navigability-contract.test.mjs`）；
  - `pnpm typecheck` & `pnpm lint`：0 错误、0 警告；
  - `node tools/clean/runtime-clean.mjs --older-than 0 --cache --prune-home --yes`：在活跃通道（`run-driver`）在飞时保护全部 16 项控制面与 2 项最新 `run-verdicts`，删除 30 项 / 421.2 MB 历史留尸、缓存与 smoke 污染会话组；清理后 `node tools/clean/runtime-clean.mjs --audit` 报 `AUDIT OK`。

## Consequences

- `runtime/` 成为零 tracked 文件的纯运行区，四桶定义、清理判据与文档形成单一闭集并在 `pnpm test` / `pre-commit` 机械自证；
- [shipped-surface.mjs](../../../checks/lib/repo/shipped-surface.mjs) 同步覆盖 `instances/` 与 `scenes/`，防止随包文本漏网；
- 残余边界：不阻止运行期手工在 `runtime/` 根下建未登记目录（依赖 `runtime-clean.mjs --audit` 体检发现），也不自动删除 `scenes/` 场景包（仍由人分拣）。
