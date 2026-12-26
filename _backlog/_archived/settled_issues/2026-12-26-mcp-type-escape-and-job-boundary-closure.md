---
status: 已结
opened: 2026-12-26
---

# 推敲：清零 `mcp/src/` 类型逃逸、纳管零豁免守卫并补齐持久化 `job.json` 边界校验

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 已落地并通过全量类型/守卫/MCP 回归） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — 补齐既有类型逃逸守卫范围与磁盘边界校验，沿用 [2026-12-25 Note](../../../notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md) 与 [code-discipline.md](../../../docs/contracts/code-discipline.md) R7 既定规则
> 审查：已自审 — `mcp/src/` 9 处逃逸清零、零新增 waiver、持久化枚举采用编译期穷举 `Record<T, true>` 杜绝影子契约

**问题与期望结果：** [shape-data-and-evals-adoption 调研](../../research/shape-data-and-evals-adoption/2026-12-26-code-schema-and-test-diet.md) 审计发现：① `checks/lib/repo/type-escape-ledger.ts` 仅扫描 `packages/deep-research-pack/src`，`mcp/src/` 游离在类型逃逸防线之外，当前存在 9 处 `as { ... }` 类型逃逸（`bootstrap.ts` ×2、`doctor.ts` ×1、`sdk-runner.ts` ×3、`stdio-client.ts` ×2、`tools.ts` ×1）；② `mcp/src/service.ts:654` 的 `loadPersistedJobs` 在 `parseStrictJson` 后直接裸强转 `strictJob.value as JobRecord`，只查了 `jobId` 与 `workspaceDir`，缺 `status`/`hitlMode`/`hitlLog`/`preferences` 等边界校验。期望：清零 `mcp/src/` 全部 9 处类型逃逸（零新增 waiver，不触发只降不升棘轮），将 `mcp/src/` 纳入 `type-escape-ledger.ts` 永久零逃逸守卫，并用显式边界校验函数 `parsePersistedJobRecord` 替换裸 `as JobRecord`。
**当前情况：** 9 处逃逸行号与 `JobRecord` 类型定义已逐行核实，均可通过纯 `isRecord` 窄收窄消除，不改任何 MCP 公开工具契约或线协议。
**未决问题：** 无。
**下一步：** 先红后绿补 `tests/checks/repo/type-escape-ledger.test.ts` 与 `mcp/tests/unit/` 边界负控测试 → 清零 9 处逃逸 + 扩展 `type-escape-ledger.ts` + 补 `parsePersistedJobRecord` → 跑全量检查与 MCP 单测 → 收尾归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/code-discipline.md` R7、`notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md`：要求类型逃逸账本只降不升、新文件零容忍；
  - `docs/testing.md §2.11`：已确立 `mcp/src/**` 纳入全仓零盲区静态防线；
  - `notes/rejected/`：无冲突（不放宽棘轮、不新增纯元数据 L0 门禁）。
- **排除项：** 本卡不动 `mcp/src/schemas.ts` 的 480 行 wire JSON Schema 三头漂移重构（留 Wave 2 独立处理），不改 `checks/type-escape-baseline.json` 中现有 65 条 pack 豁免。

## 方案与取舍

1. **清零 `mcp/src/` 9 处 `isTypeEscapeAs` 并纳管 `type-escape-ledger.ts`**：
   - 在 `mcp/src/` 内用显式窄辅助函数（`isRecord` + 字段 `typeof` 校验）替换 9 处 `as { ... }`；
   - `checks/lib/repo/type-escape-ledger.ts` 的 `scanTypeEscapeOccurrences(root)` 同时扫描 `packages/deep-research-pack/src`（路径前缀 `src/...`）与 `mcp/src`（路径前缀 `mcp/src/...`）；`parseTypeEscapeLedger` 保持拒绝非 `src/` 豁免，使 `mcp/src/` 天然处于**永久零豁免**状态，且不碰 `checks/type-escape-baseline.json`（零触发只降不升棘轮）。
   - 弃用方案：往 `type-escape-baseline.json` 新增 9 条 `mcp/src/` 豁免——违背只降不升原则且 9 处本身极易一次性清零。
2. **持久化 `job.json` 边界强解析（`mcp/src/service.ts`）**：
   - 抽取可单测纯函数 `parsePersistedJobRecord(raw: unknown, expectedJobId: string, jobDir: string): JobRecord | null`：逐项验证 `jobId`、`sessionId`、`topic`、`hitlMode`（闭集）、`status`（闭集）、`workspaceDir`（受限于 `jobDir`）、`createdAt`/`updatedAt`、`autoReruns`/`maxAutoReruns`（非负安全整数）、`preferences`（对象）、`hitlLog`（数组且每项结构合法）以及可选的 `pendingQuestion`/`report`/`error` 基本结构；
   - 非法/畸形 `job.json` 一律返回 `null` 并由 `loadPersistedJobs` fail-closed 跳过，避免脏磁盘文件把 `undefined` 语义渗入服务内存。

## 判据形状

- 权威事实：`checks/lib/repo/type-escape-ledger.ts` 对 `packages/deep-research-pack/src` 与 `mcp/src` 的全量 AST 扫描结果；`parsePersistedJobRecord` 对磁盘 `job.json` 的边界解码结果。
- 读取方：`tests/checks/repo/semantic-guardrails.test.ts`、`tests/checks/repo/type-escape-ledger.test.ts`、`mcp/src/service.ts`。
- 坏输入：`mcp/src/` 出现任意 `as any` / `as unknown as` / `as { ... }` / `as never` → `verifyTypeEscapeLedger` 红；磁盘 `job.json` 缺必填键、非法 `status`/`hitlMode`、非法 `hitlLog` 或 `workspaceDir` 越界 → `parsePersistedJobRecord` 返回 `null` 且服务启动不崩溃、不装载该坏任务。
- 旧形态：合法的既有 `job.json`（含历史无 `requestFingerprint` 或带 `report.content` 的记录）继续无损装载。
- 反证：`tests/checks/repo/type-escape-ledger.test.ts` 注入临时 `mcp/src/probe.ts` 含 `as any` 必须报红；`mcp/tests/unit/service-idempotency.spec.ts` 注入多类畸形 `job.json` 必须被拒收且合法记录正常加载。

## 验收标准

1. 先红后绿：`type-escape-ledger.test.ts` 增补 `mcp/src` 扫描与零豁免拦截反证测试；`mcp/tests/unit/` 增补畸形 `job.json`（缺 `status`/非法 `hitlMode`/非数组 `hitlLog`/越界 `workspaceDir`）拒收与合法历史 `job.json` 装载测试。
2. `mcp/src/` 9 处 `isTypeEscapeAs` 全部清零，`verifyTypeEscapeLedger(ROOT)` 覆盖 `pack/src + mcp/src` 零报错，`checks/type-escape-baseline.json` 零新增豁免。
3. `node checks/verify/verify.ts`、`node_modules/.bin/vitest run --project mcp`、`node_modules/.bin/vitest run tests/checks/repo/type-escape-ledger.test.ts tests/checks/repo/semantic-guardrails.test.ts` 与 `pnpm typecheck:noemit` 全绿。

## 关闭条件

上述 3 条验收标准全部满足，更新研究题 [shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md) 的 `产出的卡`，同变更将本卡归档至 `_backlog/_archived/settled_issues/`。

## 交付验证证据（2026-12-26）

- 先红后绿：① `tests/checks/repo/type-escape-ledger.test.ts` 新增 `mcp/src` 逃逸必红反证用例（实施前实证漏放行报红，实施后拦截 `mcp/src/bad.ts` 转绿）；② `mcp/tests/unit/service-idempotency.spec.ts` 新增 5 类畸形 `job.json` 拒收测试（实施前实证 5 类畸形全被放行进 `listJobs()`，实施后全部 fail-closed 拒收，且合法历史记录无损加载）；
- 静态与全量回归：`mcp/src/` 全部 9 处 `isTypeEscapeAs` 清零，`checks/type-escape-baseline.json` 零新增豁免；`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）、`vitest run --project mcp`（8 files / 111 tests）、`type-escape-ledger.test.ts` + `semantic-guardrails.test.ts` 与 `node checks/verify/verify.ts` 全绿。
