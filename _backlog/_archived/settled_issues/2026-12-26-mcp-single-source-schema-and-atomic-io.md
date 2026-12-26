---
status: 已结
opened: 2026-12-26
---

# 推敲：[6/7] MCP Schema 单源化、删 V1 `getReport()`、四组重复解析收口与原子写补齐（C4.2 + C4.3）

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 已落地并经 mcp-contract --suite=all 与全量门禁验绿） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/architecture/2026-12-26-mcp-single-source-schema-and-atomic-io.md)（业务验收 owner：用户）

**问题与期望结果：** ① `mcp/src/schemas.ts` 存在 472 行手抄 DSH Wire JSON Schema，与 Zod Schema 和 `types.ts` 形成三头漂移，`service.ts` 残留 V1 `getReport()` 兼容包装；② 全仓存在 4 组重复解析且 3 组已发生真实语义分叉（Zstd 多帧日志缺炸弹上限/缺三态、`run-dashboard-core.ts` 用 `e.supports === t.id` 导致多 topic 证据卡 `[T1, T2]` 漏计为 0、3 处手写 `isRecord` 漏判 `!Array.isArray`、Semver 在 `mcp/doctor.ts` 逐字抄写 105 行）；③ `mcp/src/`、`channel-cache.ts`、`run-driver.ts`、`export-dist.ts:217`、`market.ts:68`、`artifact-freshness.ts:127` 存在非原子/缺 `wx+fsync` 落盘。期望一次性收口单源契约、修复全部语义分叉与补齐原子写，并净删 ~650+ 行重复代码。
**当前情况：** 已在本仓 Node 24 + `zod@4.6.6` + 真 `vendor/dsh` `assertSupportedJsonSchema` 实跑验证 `zodToDshWireSchema()` 100% 覆盖 5 输入 + 5 输出 Schema，全部落点已定性，见 [code-schema-and-test-diet.md §一–§二](../../research/shape-data-and-evals-adoption/2026-12-26-code-schema-and-test-diet.md)（研究题：[shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 执行序 **6/7**（纯代码/契约收敛，零快照与模型可见面影响）→ 按先红后绿验收标准落地。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/code-discipline.md`（零重复、零类型逃逸、双面隔离）、`notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md`；
  - 保留有近期守卫锁定的 `legacyRequestFingerprint`（BUG-951）、`JobReportArtifact.content`（BUG-956 无盘兜底正文，仅修注释）与 `verifiedOf`（BUG-952），不强删 `parseTopics`/`parseQuestion` 与 `export-dist.ts:151`（临时目录写）。
- **排除项：** 不动 `packages/deep-research-pack/src/lib/` 中既有稳定的单源工件解码器（不全面重写为 Zod）；不跨包导出 `isRecord` 污染 `domain.ts`。

## 方案与取舍

1. **C4.2 MCP 三头漂移彻底单源化**：
   - `mcp/src/schemas.ts` 新增 ~45 行 `zodToDshWireSchema(zodSchema)`：调 `z.toJSONSchema()` → 仅保留 `assertSupportedJsonSchema` 8+4 关键字 → 规约 `type: [T,'null']` 与 `anyOf` 为 `{ oneOf: [...] }`；给 5 输入 Zod 补 `.describe(...)`、定义 5 输出 Zod，全部 10 个 `*_WIRE_SCHEMA` 改为派生（净删 ~400 行）；
   - `mcp/src/types.ts` 派生非判别联合类型；**保护 `AnswerInput` 维持判别联合**，在 `schemas.ts` 补 6 行 `narrowAnswerInput(raw)` 供 `tools.ts` 零逃逸调用；
   - 迁移 `checks/smoke/mcp-contract.entry.ts` 4 处 `getReport()` 为 `getReportView(..., { view: 'full', exposeLocalPaths: true })` 并一波删除 `mcp/src/service.ts:1875-1909`。
2. **C4.3 四组重复解析单源收口**：
   - 新建 host-only `packages/deep-research-pack/src/lib/shared/zstd-frames.ts`（`faces.json` 记 `host`，仅引 `node:zlib`），`session-log-fallback.ts` 与 `checks/lib/shared/session-log.ts` 双向委托（同时补齐 skippable frames + `contentSize` + 8MB/32MB 防炸弹 + 三态）；
   - `checks/lib/analyze/run-dashboard-core.ts` 复用 `evidence-matrix.ts` 的 `parseEvidenceMeta` + `isGapCardText`，修复多 topic `[T1, T2]` 漏计真 bug；
   - `packages/deep-research-pack/src/domain.ts` 导出 `satisfiesVersion`，`mcp/src/doctor.ts` 净删 ~105 行逐字副本；
   - `checks/` + `tools/` 19 处 `isRecord` 统一导入 `checks/lib/shared/unknown-readers.ts`（同步修复 3 处漏判数组分叉）；`pack/src/` 5 处收口到 `src/lib/shared/text-fold.ts` 导出 `isRecord`。
3. **C4.3 原子写全点补齐**：
   - 新建 `mcp/src/atomic-fs.ts`（`openSync('wx', 0o600)` + `fsyncSync` + `renameSync` + `catch` 删 tmp + symlink/hardlink 防护），统一替换 `mcp/src/service.ts:593`、`bootstrap.ts:76`、`sdk-runner.ts:166`；
   - `checks/lib/shared/safe-write.ts` 拆出复用原语 `atomicWriteFile`，统一替换 `channel-cache.ts:255`、`run-driver.ts:496-499`（3 处）、`export-dist.ts:217`、`market.ts:68`、`artifact-freshness.ts:127`。

## 判据形状

- 权威事实：Zod Schema（经 `zodToDshWireSchema()` 派生并由真 `assertSupportedJsonSchema` 验证）、`zstd-frames.ts`、`evidence-matrix.ts`、`version-range.ts`、`unknown-readers.ts`、`atomic-fs.ts` / `safe-write.ts`。
- 读取方：`mcp/`、`packages/deep-research-pack/`、`checks/`、`tools/`。
- 坏输入：超限 Zstd 炸弹 / 坏中间帧 / 多 topic 证据卡 / 数组冒充 Record / 原子写失败或目标为 symlink → 全部 fail-closed。
- 旧形态：`CANONICAL_TOOL_DEFINITIONS` 与对外 MCP 线协议 100% 兼容。
- 反证：`deals-guard-compat.spec.ts`、Zstd 同源差分、仪表盘多 topic 先红后绿、Semver 同源验证、原子写失败与 symlink 负控。

## 验收标准

1. 先红后绿：`mcp/tests/unit/deals-guard-compat.spec.ts` 验证 `zodToDshWireSchema()` 100% 通过真 `assertSupportedJsonSchema()` 且 5 工具实测输出过 Output Zod `safeParse()`；Zstd 同源差分测试通过；`run-dashboard-core` 多 topic 证据卡 `[T1, T2]` 修复前红、修复后绿；Semver 与 `isRecord` 拒数组单测通过；原子写异常零 `.tmp` 残留与 symlink 拒写负控通过。
2. `pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm --filter dsh-deep-research-mcp build` 与 `source tools/env.sh && node checks/smoke/mcp-contract.entry.ts --suite=all` 全绿；`mcp/src/` 保持零类型逃逸。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/architecture/2026-12-26-mcp-single-source-schema-and-atomic-io.md` 并原地挂链至 `docs/architecture.md`，归档本卡并更新研究题 `产出的卡`。
