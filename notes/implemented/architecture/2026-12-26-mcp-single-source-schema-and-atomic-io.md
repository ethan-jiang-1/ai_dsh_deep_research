# Agent Note: MCP Schema 单源化、删 V1 `getReport()`、四组重复解析收口与原子写补齐（C4.2 + C4.3）

Status: implemented

> 现行合同落点：[docs/architecture.md](../../../docs/architecture.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md)

## Problem

1. `mcp/src/schemas.ts` 手抄了 470+ 行 DSH Wire JSON Schema，与 Zod Schema 和 `mcp/src/types.ts` 形成三头漂移；`mcp/src/service.ts` 仍残留 V1 `getReport()` 包装；
2. 全仓存在 4 组重复解析且 3 组已发生真实语义分叉：多帧 Zstd 日志两套实现（一缺防炸弹上限、一缺 skippable 帧与三态）；`checks/lib/analyze/run-dashboard-core.ts` 用 `e.supports === t.id` 导致多 topic 证据卡 `[T1, T2]` 漏计为 0 且不排除缺口卡；`mcp/src/doctor.ts` 逐字抄写 105 行 Semver 区间解析；多处本地 `isRecord` 漏判 `!Array.isArray`；
3. `mcp/src/{service,bootstrap,sdk-runner}.ts` 与 `checks/tools` 的 5 处缓存/回执/发布落盘存在裸 `writeFileSync` 或缺 `wx` + `fsync` + symlink 防护。

## Decision

1. **MCP 输入/输出双单源（C4.2）**：
   - `mcp/src/schemas.ts` 新增 `zodToDshWireSchema(zodSchema)`，从 Zod 4 唯一正本自动投影出严格满足 `vendor/dsh` `assertSupportedJsonSchema` 8+4 白名单的 10 份 Wire Schema（5 输入 + 5 输出），统一将 `type: [T, 'null']` 与 `anyOf` 规约为 `{ oneOf: [...] }`；
   - `mcp/src/types.ts` 经 `DeepExactReadonly`（兼容 `exactOptionalPropertyTypes: true`）从 Zod 派生 `JobStatus`/`HitlMode`/`CallerPreferences`/`InquireInput`/`ReportViewMode`/`ReportArtifactKind`/`MultiQuestionAnswerInput`，保留 `AnswerInput` 判别联合并通过 `narrowAnswerInput()` 零逃逸衔接 `tools.ts`；
   - 迁移 `checks/smoke/mcp-contract.entry.ts` 4 处调用至 `getReportView(..., { view: 'full', exposeLocalPaths: true })` 并删除 V1 `service.getReport()`；保留有守卫锁定的 `legacyRequestFingerprint`（BUG-951）、`JobReportArtifact.content` 无盘兜底槽（BUG-956）与 `verifiedOf`（BUG-952）。
2. **四组重复解析收口（C4.3）**：
   - 新建 host-only [zstd-frames.ts](../../../packages/deep-research-pack/src/host/zstd-frames.ts)（仅引 `node:zlib`，物理隔离出 `tsconfig.client.json`），统一 skippable 帧、`contentSize`、8MB/32MB 防炸弹上限与三态尾截断，`session-log-fallback.ts` 与 `checks/lib/shared/session-log.ts` 双向委托；
   - `checks/lib/analyze/run-dashboard-core.ts` 复用 `evidence-matrix.ts` 的 `parseEvidenceMeta` 与 `isGapCardText`，修复 `[T1, T2]` 多 topic 证据卡漏计与缺口卡混入真缺陷；
   - `packages/deep-research-pack/src/domain.ts` 导出 `satisfiesVersion`，`mcp/src/doctor.ts` 删 95 行副本直调正本；
   - `checks/` 与 `tools/` 5 处本地 `isRecord` 统一迁入 `checks/lib/shared/unknown-readers.ts`（修复 `release-check.ts`/`channel-start.e2e.ts`/`record-archive-seal.ts` 漏判数组）；`pack/src/` 4 处本地 `isRecord` 收口到 `src/lib/shared/text-fold.ts`（同步修复 `session-title-fallback.ts` 漏判数组）。
3. **原子写全点补齐（C4.3）**：
   - 新建 [atomic-fs.ts](../../../mcp/src/atomic-fs.ts)（`openSync('wx', 0o600)` + `fsyncSync` + `renameSync` + symlink/hardlink 防护 + 失败删 `.tmp`），统一替换 `mcp/src/{service,bootstrap,sdk-runner}.ts`；
   - `checks/lib/shared/safe-write.ts` 拆出复用原语 `atomicWriteFile`，统一替换 `channel-cache.ts`、`run-driver.ts`（3 处）、`export-dist.ts:217`、`market.ts:68`、`artifact-freshness.ts:127`。

## Alternatives considered

- **把 `zstd-frames.ts` 放进 `src/lib/shared/`**：`packages/deep-research-pack/tsconfig.client.json` 无条件包含整个 `src/lib/` 且不载 `@types/node`，放入 `src/lib/` 会导致 client 编译面报 TS2591；归入 `src/host/` 天然隔离 Node 依赖且零额外 tsconfig 特例。
- **全面将 `packages/deep-research-pack/src/lib/` 既有零依赖解码器重写为 Zod**：既有解码器已由单测与门禁锁定且需保零额外 client bundle 体积，仅在 MCP 边界推行 Zod 单源化收益最高。

## Consequences

- `mcp/src/` 保持零类型逃逸（`type-escape-ledger.test.ts` 全绿），净删重复 Schema 与解析代码 ~600+ 行；
- `deals-guard-compat.spec.ts` 双向锁死 10 份派生 Wire Schema 过真 `assertSupportedJsonSchema()`、5 工具实测输出过 Output Zod `safeParse()`、Semver 同源对拍与 `atomic-fs` symlink/零 `.tmp` 负控；
- `session-log.spec.ts`、`run-dashboard.spec.ts`、`safe-write.test.ts`、`mcp-contract.entry.ts --suite=all`、`pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）全绿。
