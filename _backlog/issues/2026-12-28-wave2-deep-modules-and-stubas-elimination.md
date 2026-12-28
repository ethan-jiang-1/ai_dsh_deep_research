---
status: 待落地
opened: 2026-12-28
---

# 推敲：Wave 2 深模块收口、运行目录私有化与 `stubAs` 批量清退

> 立卡：2026-12-28 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/architecture/2026-12-28-wave2-deep-modules-and-stubas-elimination.md`（交付时写）

**问题与期望结果：** Wave 0 解开了反减法锁并落下 AST `module-entrypoint-graph` 守卫，Wave 1 将 L0 门禁压到 45 道并减负 210 KB 文档。盘上仍存在 4 处结构性浅模块债务：下游可漏传 `sessionHeader` 导致 seeded/fork 继承前缀误算、`guards/policy.ts#inspectWrittenArtifact` 11 路分支手写散落、`src/lib/run/` 内部件全量平铺且测试穿透率高达 97.4%、以及 `useStatusFeed.ts` 耦合纯扫描与 React hook 加上 51 个测试文件复制 `stubAs`（826 处）。本波在零触碰 `vendor/dsh/`、`checks/root-layout.json` 与 `presets/content/workers/` 的边界内，以 4 个垂直提交依次落地深模块并显著压降 `stubAs` 与类型逃逸基线。

**当前情况：** Wave 0（`a78a9f38`）与 Wave 1（`c4ffeb52`）已合入且工作树在 Wave 2.1（`OwnSessionJournal`）起笔处。

**未决问题：** 无（边界与验收指标已由二轮调研锁定）。

**下一步：** 按 2.1 `OwnSessionJournal` → 2.2 `ArtifactCodec` → 2.3 `src/lib/run/internal/` → 2.4 `status-scan` + typed fixture helpers 清退 `stubAs` 顺序逐切片提交并验证，结束后做双轴审查、毕业 Note 并归档。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/architecture.md`、`docs/contracts/client-ui.md`、`docs/testing.md`、`notes/rejected/` 与 `notes/implemented/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md`；不改 `vendor/dsh/`、不改 `checks/root-layout.json`、不动 `presets/content/workers/`（属 Wave 3）。

## 方案与取舍

1. **Wave 2.1 `OwnSessionJournal`**：在 `src/lib/events/journal-wire.ts` 落地带 `private constructor` 的不透明值对象 `OwnSessionJournal.of(events, header)`（第二参必填），将 `latestWriteBundleSlugOf` / `writeBundleSlugsOf` / `extractFetchedUrlsFromEvents` 收口为仅接受 `OwnSessionJournal`，同时保留 `M-AP1` / `M-OS1` 变异锚点与 `ownSessionEventsOf` 共享正本。
2. **Wave 2.2 `ArtifactCodec`**：在 `src/lib/run/artifact-codec.ts`（`shared` face）收敛 11 类工件校验注册表与字节级一致的 `[guard:...]` 提示，把 `guards/policy.ts#inspectWrittenArtifact` 压成薄分发壳。
3. **Wave 2.3 `src/lib/run/internal/` 私有化**：将 9 个被外部直连的核心文件（`shared` 4 个 + `client` 5 个）迁入 `src/lib/run/internal/`，以三份 face-clean 公开入口（`run-bundle.ts` / `run-delivery.ts` / `run-client.ts`）对外重导出，由 AST `module-entrypoint-graph` 实守零越界、零环依赖。
4. **Wave 2.4 `status-scan` + typed test-bench builders**：将纯扫描与投影逻辑从 `useStatusFeed.ts` 抽到 `status-scan.ts`；新增零强转 `tests/cockpit/client-fixture-helpers.ts` 与 `tests/pack/host-fixture-helpers.ts`，迁走 `≥ 37 / 51` 个 `stubAs` 测试文件并同步删减 `checks/type-escape-baseline.json` 豁免。

## 验收标准

- [ ] Wave 2.1–2.4 四笔独立提交完成（禁用 `--no-verify`），无新增 `as any` / `as unknown` / `as { ... }` / `as never`。
- [ ] `OwnSessionJournal` 编译期拒绝裸 `events[]` / 漏传 `header`；`tests/run/shared/journal-wire.spec.ts` 覆盖 seeded / nested / rewind / brand 拒绝边界。
- [ ] `ArtifactCodec` 注册表覆盖全部 11 类工件（pass/fail/重复键 JSON/未知路径），`guards/policy.ts` 移除重复散落校验逻辑。
- [ ] `src/lib/run/internal/` 由 `module-entrypoint-graph` 实守通过，外部消费者经三份 face-clean 入口引入，`mutation.e2e.ts --file=.../internal/final-target.ts` 击杀变异。
- [ ] `useStatusFeed.ts` 显著瘦身，`status-scan.spec.ts` 零 `stubAs` 零 React/JSDOM 通过；`stubAs` 文件数从 `51` 降至 `≤ 14`，对应旧豁免从 `checks/type-escape-baseline.json` 剔除。
- [ ] 构建、`pnpm docs:gen`、`node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm docs:check`、`pnpm release:check` 与 `pack.e2e.ts` / `preset.e2e.ts` / `client-load.entry.ts` / `mutation.e2e.ts` 全部通过。
- [ ] Fresh-Context `Spec` / `Standards` 双轴审查闭环，毕业 Note 并归档本卡。
