---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 2 深模块收口、运行目录私有化与 `stubAs` 批量清退

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 来源研究：[what-and-eval-not-how-round2](../../research/what-and-eval-not-how-round2/README.md)
> 去向：implemented — [Wave 2 Note](../../../notes/implemented/architecture/2026-12-28-wave2-deep-modules-and-stubas-elimination.md)

**问题与期望结果：** Wave 0 解开了反减法锁并落下 AST `module-entrypoint-graph` 守卫，Wave 1 将 L0 门禁压到 45 道并减负 210 KB 文档。盘上仍存在 4 处结构性浅模块债务：下游可漏传 `sessionHeader` 导致 seeded/fork 继承前缀误算、`guards/policy.ts#inspectWrittenArtifact` 11 路分支手写散落、`src/lib/run/` 内部件全量平铺且测试穿透率高达 97.4%、以及 `useStatusFeed.ts` 耦合纯扫描与 React hook 加上 54 个测试文件复制 `stubAs`（基线 `c4ffeb52` 实测 54 文件 / 856 处泛型调用；初立卡口误记作 51）。本波在零触碰 `vendor/dsh/`、`checks/root-layout.json` 与 `presets/content/workers/` 的边界内，以 4 个垂直提交依次落地深模块并显著压降 `stubAs` 与类型逃逸基线。

**当前情况：** 四个切片全部落地并闭环双轴审查（`2.1` `fda94164`、`2.2` `3b488330`、`2.3` `0e261ea2`、`2.4` 本提交）。

**未决问题：** 无。

**下一步：** 已归档并交回规划启动 Wave 3（诚实 Layer-3 Eval 与运行态 Prompt 瘦身）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/architecture.md`、`docs/contracts/client-ui.md`、`docs/testing.md`、`notes/rejected/` 与 `notes/implemented/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md`；不改 `vendor/dsh/`、不改 `checks/root-layout.json`、不动 `presets/content/workers/`（属 Wave 3）。

## 方案与取舍

1. **Wave 2.1 `OwnSessionJournal`**：在 `src/lib/events/journal-wire.ts` 落地带 `private constructor` 的不透明值对象 `OwnSessionJournal.of(events, header)`（第二参必填），将 `latestWriteBundleSlugOf` / `writeBundleSlugsOf` / `extractFetchedUrlsFromEvents` 收口为仅接受 `OwnSessionJournal`，同时保留 `M-AP1` / `M-AP2` 变异锚点（初立卡口误写 `M-OS1`）与 `ownSessionEventsOf` 共享正本。
2. **Wave 2.2 `ArtifactCodec`**：在 `src/lib/run/artifact-codec.ts`（`shared` face）收敛 11 类工件校验注册表与字节级一致的 `[guard:...]` 提示，把 `guards/policy.ts#inspectWrittenArtifact` 压成薄分发壳。
3. **Wave 2.3 `src/lib/run/internal/` 私有化**：将 9 个被外部直连的核心文件迁入 `src/lib/run/internal/`，以三份 face-clean 公开入口（`run-bundle.ts` / `run-delivery.ts` / `run-client.ts`）对外重导出，由 AST `module-entrypoint-graph` 实守零越界、零环依赖。
4. **Wave 2.4 `status-scan` + typed test-bench builders**：将纯扫描与投影逻辑从 `useStatusFeed.ts` 抽到 `status-scan.ts`；新增零强转 `tests/cockpit/client-fixture-helpers.ts` 与 `tests/pack/host-fixture-helpers.ts`，迁空 `tests/cockpit/` 全部 30 个 `stubAs` 测试文件（`54 → 14`），同步删减 `checks/type-escape-baseline.json` 49 条过期豁免（`243 → 194`）。

## 验收标准

- [x] Wave 2.1–2.4 四笔独立提交完成（禁用 `--no-verify`），无新增 `as any` / `as unknown` / `as { ... }` / `as never`。
- [x] `OwnSessionJournal` 编译期拒绝裸 `events[]` / 漏传 `header`；`tests/run/shared/journal-wire.spec.ts` 覆盖 seeded / nested / rewind / brand 拒绝边界。
- [x] `ArtifactCodec` 注册表覆盖全部 11 类工件（pass/fail/重复键 JSON/未知路径），`guards/policy.ts` 移除重复散落校验逻辑。
- [x] `src/lib/run/internal/` 由 `module-entrypoint-graph` 实守通过，外部消费者经三份 face-clean 入口引入，`mutation.e2e.ts --file=.../internal/final-target.ts` 击杀变异（`M-FT1`）。
- [x] `useStatusFeed.ts` 从 `580` 行降至 `270` 行，`status-scan.spec.ts` 零 `stubAs` 零 React/JSDOM 通过；`stubAs` 文件数从 `54` 降至 `14`（`tests/cockpit/` 为 `0`），49 条过期豁免从 `checks/type-escape-baseline.json` 剔除（`243 → 194`）。
- [x] 构建、`pnpm docs:gen`、`node checks/verify/verify.ts`（45/45）、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm docs:check`、`pnpm release:check` 与 `pack.e2e.ts` / `preset.e2e.ts` / `client-load.entry.ts` / `mutation.e2e.ts` 全部通过。
- [x] Fresh-Context `Spec` / `Standards` 双轴审查闭环，毕业 Note 并归档本卡。

```json fix-evidence
{
  "schema": 1,
  "scope": "Wave 2.1-2.4 (fda94164, 3b488330, 0e261ea2, Wave 2.4)",
  "metrics": {
    "useStatusFeedLines": { "before": 580, "after": 270 },
    "stubAsDefFiles": { "before": 54, "after": 14 },
    "stubAsGenericCalls": { "before": 856, "after": 173 },
    "typeEscapeWaivers": { "before": 243, "after": 194 },
    "externalLibRunInternalImports": 0
  },
  "checks": [
    { "cmd": "node checks/verify/verify.ts", "exitCode": 0, "summary": "45/45 PASS" },
    { "cmd": "pnpm test", "exitCode": 0, "summary": "4 projects pass" },
    { "cmd": "pnpm typecheck:noemit", "exitCode": 0 },
    { "cmd": "pnpm lint:type-aware", "exitCode": 0 },
    { "cmd": "pnpm lint", "exitCode": 0 },
    { "cmd": "pnpm dup", "exitCode": 0, "summary": "0 clones" },
    { "cmd": "pnpm docs:check", "exitCode": 0 },
    { "cmd": "pnpm release:check", "exitCode": 0, "summary": "version=0.4.28" },
    { "cmd": "node checks/smoke/pack.e2e.ts", "exitCode": 0, "summary": "ALL PASS (133 tarball entries)" },
    { "cmd": "DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts", "exitCode": 0, "summary": "ALL PASS (5 roles + 2 workers)" },
    { "cmd": "node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109", "exitCode": 0, "summary": "ALL PASS" },
    { "cmd": "node checks/smoke/mutation.e2e.ts --file=packages/deep-research-pack/src/lib/run/internal/final-target.ts", "exitCode": 0, "summary": "1/1 mutants killed (M-FT1, 618ms)" }
  ]
}
```
