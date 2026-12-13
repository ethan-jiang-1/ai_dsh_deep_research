---
status: 已结
opened: 2026-12-13
---

# 推敲：门禁执行架构——域同步串行 + 全 spawnSync + 零增量 + 按目录粗分路由把打扫动作推向重档

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md`；业务验收：用户

**问题与期望结果：** `pnpm verify` 的成本由「每次都重付的固定税」决定，而不是由仓库历史规模决定——域同步串行、全部 `spawnSync`、零增量，且 `pre-commit` 的改动面路由按目录粗分，使「改一行 CI / 记一条账本」这类打扫动作触发接近全量的门禁。期望结果：门禁成本与「这次改了什么」相关；打扫动作不再付全矩阵；并行化前后门禁结果逐项等价。

**当前情况：** 全部经本机只读复核与分项计时（**教训：必须分项计时，不凭直觉归因**）。

### 1. 分项计时：成本是固定税，不是历史规模

全量 `node checks/verify/verify.ts`（5 次）：`real 8.56 / 7.57 / 8.92 / 7.32 / 10.24 / 10.45 s`（首跑含冷盘）。

单进程逐域墙钟：

```
A  864 ms      B  3614 ms      B-lint-fp  1 ms
B-surface  0 ms   B-tokens  17 ms
C  140 ms      D  1546 ms      E   223 ms      F  1552 ms
SUM 7957 ms（real 8.23）
```

单域独立进程（`--only=<域内任一门禁>`）：`a-docs 0.96s · b-pack 3.91s · c-notes 0.29s · d-vendor 1.26s · e-workspace 0.29s · f-repo 1.02s · b-lint-fp 0.07s · b-surface 0.07s · b-tokens 0.09s`。

**最大单项是 `b-pack` 域 3.6–5.0 s**，拆解：`runB 4978 ms`，其中 `pack-lint`（`checks/verify/gates/b-pack-lint.ts:38-58`）**串行 spawn 两个 oxlint**——`oxlint pack src 0.96 s` + `oxlint checks+tools+probes+tests 1.54 s` = **2.5 s**，占 b-pack 域 ~65%、占全量 ~30%。这是每跑一次 verify 都重付的固定税，与归档/历史规模无关。

### 2. 归档区的真实成本远小于直觉（归因纠正）

冻结区规模：`notes/archived/` 205 文件 / 1.8M；`_backlog/_archived/` 1214 文件 / 14M（其中 `settled_issues` 166 / 2.8M）。tracked 总数 2967，归档区 tracked **1419 = 47.8%**；tracked `*.md` 1897 中 **1375（72%）是归档 md**，live md 仅 523。

`_backlog/_archived/` **未被任何 md 族门禁排除**（`a-docs.ts:126/218` 只对 `notes/archived/` 显式 continue），故 `md-utf8-newline`/`md-links`/`md-anchors`/`backlog-liveness`/`note-seal` 对归档文件数是 O(n)。实测对照：

```
全量 tracked md 读盘     1897 files / 8,992,272 chars / 51 ms
live md 读盘              523 files / 1,813,793 chars / 11 ms
md-links WITH-ARCHIVE    links 12087 / 315 ms
md-links NO-ARCHIVE      links  3648 /  31 ms
backlog-liveness ALL     1243 files / 386 ms
backlog-liveness ACTIVE    29 files /   3 ms
note-seal (sha256 全归档)                    22 ms
allFiles() 全树 walk     136,110 files / 271 ms
```

**归档相关门禁合计增量 ≈ 0.3–0.7 s，占 verify 全量 7–10 s 的 5–10%**；单调性存在但斜率极小（归档 1375 篇 md → +0.3 s）。`allFiles()` 的 271 ms 由**工作区运行态**（gitignored `runtime/` 456MB / 10,370 文件）驱动，不是仓库历史。提交数（1391）对 verify 耗时无实测耦合：verify 不读 git 历史（除 `release-version` 的 `rev-parse refs/tags/<v>` 与 `pin-agreement` 的 `describe --tags`）。

结论：**收尾成本主要由「每次都重付的固定全矩阵」决定，不是由归档数 / tracked 数 / 提交数增长决定。**

### 3. 串行 + spawnSync：换 `Promise.all` 也并行不了

`checks/verify/verify.ts:68-70` 是同步 `for (const [runDomain] of DOMAIN_RUNNERS) runDomain()`——**零并发**。域内所有子进程均为 `spawnSync`/`execFileSync`（`context.ts:94` `gitOnce`；`a-docs.ts:8,512`；`b-pack.ts:8,192`；`b-pack-lint.ts:4,52`；`d-vendor.ts:8,45,64`；`e-workspace.ts:8,149,186,253,258`；`f-repo.ts:8,245,258,349,365,403`）→ 同步 API 阻塞事件循环，`Promise.all` 无效。

重复劳动实测：全量 verify 只起 **24 个 git/tar 子进程**，其中 `git ls-files` **9 组不同参数**（`context.ts:137` 的 `gitOnce` 按参数去重后仍是 9 组），单独计时 `real 0.00s` → **枚举几乎零成本，不是瓶颈**。`gitOnce` 只去重**子进程**，**不缓存文件内容**：a-docs 域内 4 个 gate 各自 `ls-files *.md` + 全量读盘；`trackedFiles()`（`context.ts:136`）每门禁各自 `readFileSync` 全量。

typecheck 重复：`pnpm typecheck` 跑 4 个 tsc 面，`tests/checks/repo/scripts-typecheck.test.ts:17-50` 用 `ts.createProgram(tsconfig.scripts.json)` 再编译一遍 scripts 面——CI 已在 `ci.yml:71-73` 注释里显式承认并规避（「不在此重复起一遍 tsc 进程（省 ~10s）」），**重复劳动存在但仅剩 1 处**。

### 4. 零增量：`--only` 只做域级过滤

全仓 `git diff` 只出现在 `f-repo.ts:245`（`staged-change-pairing` 的暂存集配对判据，不是增量跳过）、`tools/test/pre-commit-scope.ts:63`、`tools/hooks/write-boundary-check.ts:16`、`tools/hooks/pre-commit:10`、`d-vendor.ts:412`（仅校验 hook 文案）→ **没有任何 gate 用 diff 缩小工作集**。`--only` 只做域级过滤（`verify.ts:69`），域内门禁仍全跑：实测 `--only=pack-manifest` 仍 3.4–8.1 s（= 整个 b-pack 域），`--only=count-free` 仍 0.7–1.7 s（= 整个 a-docs 域）。

### 5. 路由按目录粗分，打扫动作推向重档

`checks/lib/harness/change-scope-route.ts`：

- `:183` 改任意 `.md`（**含归档区**）→ `hasDoc` → DOC_GATES 13 道 + 4 个测试
- `:189` 改 `_backlog/` 任意文件（含 `_archived/` 一张卡）→ `hasDoc` + `hasBacklog`
- `:219` 改 `checks/` / `tools/` / `probes/` **任意一行** → `hasChecksOrTools` → REPO_TOOL_GATES 8 道（含 `pack-lint`）+ 8 个测试
- `:222-232` 改 `.github/` / `package.json` / `tsconfig*` → `hasCiOrRoot` → DOC_GATES 全部 + `pack-lint` + `lint-rule-fingerprint` + `gate-ledger-sync` + `pin-agreement` + 3 测试（≈ 全量 80%）
- `:209` 改 `packages/` 任意文件 → PACK_GATES 全 20 道
- `:10-25` `ALWAYS_VERIFY_GATES` 11 道无条件

打扫动作 → 实际档位：

| 打扫动作 | 触发 | 实际档位 |
|---|---|---|
| 改 `.github/workflows/*.yml` 一行 | `hasCiOrRoot` | a-docs 全域 + b-pack（含 pack-lint 2.5s）+ d-vendor 部分 ≈ **全量 80%** |
| 改 `checks/` 任意文件 | `hasChecksOrTools` | b-pack 全域（含 pack-lint）+ f-repo 部分 |
| 改 `docs/` / `notes/` / `_backlog/` | `hasDoc`(+`hasBacklog`) | a-docs 全域 + c-notes + backlog-liveness |
| 记账本（`docs/reference/alignment-ledger.json`、`discipline-matrix.md`） | `hasVendor`（`:178-179`） | **VENDOR_GATES 全 10 道**（含 align-ledger 全树 walk） |
| 版本 bump（`package.json`） | `hasCiOrRoot` + `hasPack` | 近似全量 |

高频账本（最近 300 次提交改动次数）：`_dist/安装手册.md` **170**、`package.json` **79**、pack `package.json` **75**、`checks/test-path-redirects.json` **46**、`docs/reference/gates-ledger.generated.md` **26**、`checks/archived-note-pointers.json` **13**、`docs/reference/alignment-ledger.json` **11**、`notes/archived/manifest.json` **6**、`checks/type-escape-baseline.json` **5**、`checks/doc-budgets.json` **4**、`checks/no-unknown-casts-baseline.json` **2**、`checks/root-layout.json` **1**。即「版本 / 搬家 / 导出 / 记账」这类打扫是常态，且各自触发重档。

### 6. 本仓没有 pre-push，「push 前付全矩阵」的成本落在 CI

`ls tools/hooks` = `README.md` / `pre-commit` / `write-boundary-check.ts`——**无 pre-push**；`.git/hooks` 只有 `*.sample`；活代码里 `pre-push` 零命中（仅归档 md 与 vendor 技能名提及）。`tools/hooks/pre-commit:17` 自述「全量重型 AST/TypeChecker 留 CI」。另有 `PRE_COMMIT_FULL=1`（`:19`）强制全量 verify + 全量 test。

**未决问题：**

1. 并行化的边界：`pack → pack-artifact → pack-install` 是否有必须串行的依赖链（本仓 gates 名单里 `pack-deps` 等是否互为前置）？哪些 gate 改子进程池后结果可能变（如 `gitOnce` 的共享缓存、`failures`/`notes` 收集顺序）？
2. 并行前后结果等价的验证方式：逐项 diff gate 结果，差异即回归——用什么载体留证（`runtime/reports/verify/*.json`？）
3. oxlint 两趟（2.5 s）能否合并为一趟或走 lint 的增量档（`.oxlintrc.staged.json` 已有 staged 档，`lint:staged` 是极速档别名）——`pack-lint` 为何不用极速档？
4. `allFiles()` 全树 walk 136,110 文件 / 271 ms 走的是 gitignored `runtime/`——是否该只走 tracked（`d-vendor.ts:186` 是唯一消费方）？
5. 路由会改 `tools/hooks/pre-commit` 与 [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 的门禁契约表述，需确认是否接受「记账 / 改 CI 不再触发重档」这一语义变化。
6. 是否需要把 md 族门禁的归档排除从 `notes/archived/` 扩到 `_backlog/_archived/`——收益 ~0.3 s，但归档卡是历史证据，排除是否与 `backlog-liveness` 的归档索引检查冲突？

**下一步：** 已全量落地，见 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 [docs/testing.md](../../../docs/testing.md) · [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [checks/AGENTS.md](../../../checks/AGENTS.md) 已读；`checks/verify/verify.ts:1-14` 记录了 2026-10-27 的域拆分理由（单文件改一道门禁要读全文件）与 2026-11-16 的管道异步截断实证；`notes/rejected/` 已有 [gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)。

## 方案与取舍

不推翻域拆分与 `gate-registry` 否决：① `checks/verify/context.ts` 加 `isGateActive` 与 `readTextCached`，`allFiles()` 跳过 `runtime/`、`.pnpm-store/`、`research-workspace/`、`vendor/`；② `b-pack-lint.ts` 将两路 `oxlint` 改为并发异步 `Promise.all`，`verify.ts` 提前并发启动并在域循环后汇合；③ `checks/verify/gates/*.ts` 逐门禁接入 `isGateActive` 短路；④ `change-scope-route.ts` 拆分 `hasCiWorkflow` / `hasLintConfig` / `hasRootConfig`，让 `.github/` 与 `.oxlintrc*` 脱离 `DOC_GATES`。

## 判据形状

保持全量 `verify.ts` 门禁集合与报错格式完全等价，更新 `tests/checks/harness/change-scope-route.test.ts` 验证分桶路由。

## 验收标准

全量 `verify.ts` 绿、`--only=pack-manifest` 与 `--only=root-layout` 单门禁耗时大幅下降、`change-scope-route.test.ts` 与相关 `gates.e2e` 全绿。

## 关闭条件

已满足关闭条件：实测前后计时与结论归档至 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)，随卡结案。
