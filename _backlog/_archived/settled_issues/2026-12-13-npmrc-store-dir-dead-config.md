---
status: 已结
opened: 2026-12-13
---

# 推敲：`.npmrc` 在 pnpm 11 下静默失效——`store-dir` 钉位形同虚设，双 home 隔离口径与实际落点不符

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md`；业务验收：用户

**问题与期望结果：** `.npmrc` 钉 `store-dir=runtime/smoke-workspace/pnpm-store`，但 pnpm 11 已不读 `.npmrc` 的该设置，store 实际落在仓根 `.pnpm-store`（3.1G）。仓内已在 `pnpm-workspace.yaml:20` 记录了同一机制吃掉 `verify-deps-before-run` 的事实，但**没有回头处理 `store-dir` 这一条**。期望结果：配置写的落点 = 实际落点；或明确登记「此条已失效、真实落点是 `.pnpm-store`」并清理死配置。

**当前情况：** 经本机只读实测。

```
$ pnpm store path
/Users/bowhead/ai_dsh_deep_research/.pnpm-store/v11
$ pnpm config get store-dir
undefined
$ ls -d runtime/smoke-workspace/pnpm-store
（不存在）
$ du -sh .pnpm-store
3.1G
```

`.npmrc:2` 原文与注释：

```
# 工具态纪律（company §11 沿袭）：pnpm store 钉进本仓 gitignored 运行区，不落全局
store-dir=runtime/smoke-workspace/pnpm-store
```

`pnpm-workspace.yaml:20` 已记录同一机制：

```
# 运行前 deps 预检关闭（设置从 .npmrc 迁入：pnpm 11 只从本文件读 settings，.npmrc 的
```

即「pnpm 11 只从 `pnpm-workspace.yaml` 读 settings」是仓内已知事实，`verify-deps-before-run` 已迁入，而 `store-dir` 留在 `.npmrc` 里成了死配置。

**影响面核实：**

- `.pnpm-store/` 在 `.gitignore:58` → 未污染 tracked 面；`pnpm verify` 的 hygiene / root-layout 不受影响。
- CI 侧 `actions/setup-node@v5` 的 `cache: pnpm`（`ci.yml:43,114`、`client-ui.yml:72`、`model-smoke.yml:63`、`nightly.yml:43,113,184`）用 `pnpm store path` 解析到 `.pnpm-store` → **缓存有效、没缓存错位置**。所以本条不是 CI 故障。
- 真正的影响是**口径不符**：`.npmrc` 声称 store 钉在 `runtime/smoke-workspace/`（运行区），实际在仓根 `.pnpm-store/`。凡按 `.npmrc` 字面写的清理 / 备份 / 隔离判断都会找错地方。

**未决问题：**

1. 意图确认：`store-dir` 钉进 `runtime/smoke-workspace/` 是为了「工具态不落全局 / 不进仓根」的纪律，还是仅为避免全局 store？若前者，是否该把设置迁进 `pnpm-workspace.yaml`（与 `verify-deps-before-run` 同路）使落点真回到运行区？
2. 迁移成本：把 3.1G store 从 `.pnpm-store` 移到 `runtime/smoke-workspace/pnpm-store` 会让 CI 首次 miss（重拉依赖图）；且 `runtime/` 的 disposable 语义（100% disposable）意味着 store 可能被清掉——**这是否是可接受的**？需与 [docs/contracts/runtime-layout.md](../../../docs/contracts/runtime-layout.md) 的 runtime 契约对账。
3. `.npmrc` 里是否还有其他在 pnpm 11 下已失效的设置（本次只核了 `store-dir` 与 `verify-deps-before-run` 两条）——若是，`pnpm config list` 与 `pnpm-workspace.yaml` 的逐条对账应成为一次性动作。
4. 是否需要一条机械守卫防止 `.npmrc` 再积累死配置（例如 `pnpm config get <key>` 为 undefined 即红）——这会引入新门禁，按 [docs/testing.md](../../../docs/testing.md) 需先红后绿。

**下一步：** 已全量落地，见 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 [docs/contracts/runtime-layout.md](../../../docs/contracts/runtime-layout.md) · [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md) · [docs/guides/bootstrap.md](../../../docs/guides/bootstrap.md) 已读；`pnpm-workspace.yaml:20` 的注释是仓内既有的「pnpm 11 只读 workspace yaml」记录，本卡是它的未完成后果。`notes/rejected/` 未见「pnpm store 落点」相关否决。

## 方案与取舍

直接退役根 `.npmrc`（`git rm .npmrc`），同步清理 `checks/root-layout.json` 与 `docs/contracts/git-boundary.md`，并在 `pnpm-workspace.yaml` 注明 store 由 pnpm 11 `pnpm store path` 原生解析（已受 `.gitignore` 覆盖历史 `.pnpm-store/`）。不把易失的 `runtime/smoke-workspace/pnpm-store` 强写进 `pnpm-workspace.yaml`，避免与 `runtime/` 可丢弃语义冲突。

## 判据形状

`root-layout` 门禁与 `tests/checks/repo/root-layout.test.ts` 对移除根 `.npmrc` 后的索引双向对账。

## 验收标准

`pnpm store path` 正常解析、`--only=root-layout` 与 `root-layout.test.ts` 全绿。

## 关闭条件

已满足关闭条件：决定与实测结论归档至 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)，随卡结案。
