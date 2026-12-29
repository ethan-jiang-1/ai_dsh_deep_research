# Agent Note: Wave 2 深模块收口、运行目录私有化与 `stubAs` 批量清退

Status: implemented

## Problem

Wave 0（`a78a9f38`）解除了反减法锁并落地 AST 深模块入口边界门禁，Wave 1（`c4ffeb52`）将 L0 门禁收口至 45 道并减负逾 210 KB 治理文档。然而代码层仍留有四组高摩擦浅模块债务：

1. **会话继承前缀可漏传**：事件投影下游工具与审计入口接收裸 `events[]` 与可选 `sessionHeader`，遗漏头部参数不会在编译期报错；
2. **工件校验分支散落**：`guards/policy.ts` 的 `inspectWrittenArtifact` 以长分支链手写 11 类 run 工件写后校验，新增或调整契约容易漏改；
3. **`src/lib/run/` 内部件平铺外露**：外部与测试大量直连核心实现文件，缺乏 `shared` / `client` 分面的公开深入口；
4. **客户端扫描耦合与测试强转泛滥**：`useStatusFeed.ts`（580 行）混杂异步目录扫描、回执核验与 React hook，`tests/` 存在 54 个定义 `stubAs` 的测试文件（832 处词命中 / 856 处泛型调用），掩盖真实 vendor 类型契约漂移并撑高类型逃逸账本（243 条豁免）。

## Decision

在不修改 `vendor/dsh/`、`checks/root-layout.json` 与 `packages/deep-research-pack/{presets,content,workers}/` 的前提下，按 4 个垂直切片落地深模块收口与类型化夹具迁移：

1. **Wave 2.1 `OwnSessionJournal`（`fda94164`）**：在 [journal-wire.ts](../../../packages/deep-research-pack/src/lib/events/journal-wire.ts) 新增带 `private constructor` 与私有字段 `#ownEvents` 的不透明值对象 `OwnSessionJournal.of(events, header)`（第二参必填；`header = null` 时若首条为 `session` 事件仍按其裁切，否则原样保留），将 `latestWriteBundleSlugOf` / `writeBundleSlugsOf` / `extractFetchedUrlsFromEvents` 收口为仅接受 `OwnSessionJournal`；保留变异锚点 `M-AP1` / `M-AP2`，在 [journal-wire.spec.ts](../../../tests/run/shared/journal-wire.spec.ts) 补齐 seeded / nested / rewind / 编译期 `@ts-expect-error` 边界。
2. **Wave 2.2 `ArtifactCodec`（`3b488330`）**：在 [artifact-codec.ts](../../../packages/deep-research-pack/src/lib/run/artifact-codec.ts)（`shared` face）收敛 11 类工件校验注册表与字节级一致的 `[guard:...]` 提示；将 [policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 的 `inspectWrittenArtifact` 压成薄分发壳，并由 [artifact-codec.spec.ts](../../../tests/cockpit/lib/run/artifact-codec.spec.ts) 覆盖全部 11 类正反例、重复键 JSON 与未知路径。
3. **Wave 2.3 `src/lib/run/internal/` 私有化（`0e261ea2`）**：将 9 个核心内部实现迁入 `packages/deep-research-pack/src/lib/run/internal/`，对外收敛为三份 face-clean 入口——[run-bundle.ts](../../../packages/deep-research-pack/src/lib/run/run-bundle.ts)（`shared`）、[run-delivery.ts](../../../packages/deep-research-pack/src/lib/run/run-delivery.ts)（`shared`）与 [run-client.ts](../../../packages/deep-research-pack/src/lib/run/run-client.ts)（`client`），由零新依赖 AST 门禁 [module-entrypoint-graph.ts](../../../checks/lib/repo/module-entrypoint-graph.ts) 实守零越界、零环依赖，并在 `checks/test-path-redirects.json` / `checks/waiver-metadata.json` 登记搬家映射。
4. **Wave 2.4 `status-scan` 拆分 + 类型化夹具清退 `stubAs`**：
   - 将纯扫描、控制文件写入追踪与投影派生从 [useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 抽到零 React / 零 JSDOM 的 [status-scan.ts](../../../packages/deep-research-pack/src/client/research-status/status-scan.ts)（`isAborted()` 函数式读取规避 `await` 间收窄），新增单测 [status-scan.spec.ts](../../../tests/cockpit/client/research-status/status-scan.spec.ts)（复用共享 `makeMemoryRunSource`）；
   - 新增零强转测试夹具构造器 [client-fixture-helpers.ts](../../../tests/cockpit/client-fixture-helpers.ts)（同步对齐 `makeStartCardProps` 的 `input` 与 `useInput`，默认 `session.blank = true`）与 [host-fixture-helpers.ts](../../../tests/pack/host-fixture-helpers.ts)（`makeSessionHeader`、`makeHostSessionSummary`、`makeSessionRecord`、`makeHostLogger` 变长格式化），并在 [host-session-titles.spec.ts](../../../tests/pack/contract/host-session-titles.spec.ts)、[evidence-tool.spec.ts](../../../tests/pack/contract/evidence-tool.spec.ts)、[research-tools.spec.ts](../../../tests/pack/contract/research-tools.spec.ts)、[host-tool-pipeline.spec.ts](../../../tests/pack/contract/host-tool-pipeline.spec.ts) 实接全部导出；
   - 迁空全部 `tests/cockpit/` 下的 `stubAs`（`30 → 0`），保留的 14 个定义文件均位于需包装 vendor 私有 Host 类/装配边界的 `tests/pack/`、`tests/run/`、`tests/vendor/`；将 [sidebar-shell-and-wiring.spec.ts](../../../tests/cockpit/client/sidebar/sidebar-shell-and-wiring.spec.ts) 的 `readSlotInjected` 升级为带运行时字段校验的 reader 并移除无校验 downcast 与两处内联 `as { ... }`；同步在 [start-card.spec.ts](../../../tests/cockpit/client/start-card.spec.ts) 保留正常 `setDraft` 与缺失 `useInput` 回退 `insertDraftText` 两条分支回归，在 [v60-inbox-contracts.spec.ts](../../../tests/cockpit/client/v60-inbox-contracts.spec.ts) 恢复 `peek: () => 'unknown' as const` 语义；
   - 严格只降不升销账 [type-escape-baseline.json](../../../checks/type-escape-baseline.json) 中 49 条过期豁免（`+0` 新增）。

## Alternatives considered

- **在 `tests/pack/` 强行清零全部 14 份 `stubAs`**：剩余 14 个文件依赖 vendor 私有 `Agent` / `SessionQuery` / `SessionProjectionRegistry` 等宿主大接口的最小测试桩，强行造全量替身收益低且易随上游升级脆断；留待按需沉淀或归入后续专项。
- **保留 `readSlotInjected(entry): object` 加调用点 `as <Face>`**：被 `Standards` 审查驳回；改写为逐字段运行时 `typeof` 校验并抛错的 `readWorkspaceInjected` / `readShellInjected` / `readLeadingInjected`，彻底消除测试侧无校验强转与内联 `as { ... }`。
- **在 `start-card.spec.ts` 删除缺失 `useInput` fallback 断言**：被 `Standards` 审查驳回；保留正常 `setDraft` 断言同时补齐一条剥离 `useInput` 的回退单测，覆盖 `StartCard.tsx` 两条运行分支。

## Consequences

- **体量与安全指标实测（相对基线 `c4ffeb52`）**：
  - `useStatusFeed.ts`：`580 → 270` 行（`-53%`；纯扫描逻辑迁入 399 行 `status-scan.ts`）；
  - `tests/` 内 `stubAs` 定义文件：`54 → 14`（`-40` 文件；`tests/cockpit/` 为 `0`）；泛型调用 `stubAs<`：`856 → 173`（`-683` 处，`-79.8%`）；
  - `checks/type-escape-baseline.json` 豁免：`243 → 194`（净销账 **49** 条，`+0` 新增）；
  - `tests/` 直连 `packages/deep-research-pack/src/lib/run/internal/` 导入：**`0`** 处（由 `module-entrypoint-graph` 实守）。
- **边界与待办**：`vendor/dsh/`、`checks/root-layout.json` 与 `packages/deep-research-pack/{presets,content,workers}/` 零改动；其余预存在测试辅助重复与 `host-session-titles.spec.ts` 剩余 `as never` 留作低优先卫生项；下一波进入 Wave 3（诚实 Layer-3 Eval 与运行态 Prompt 瘦身）。

## Verification

- **静态与单元测试**：最终工作树通过 `pnpm docs:gen`、`node tools/record/render-test-index.ts`、`node tools/release/export-dist.ts`、`node checks/verify/verify.ts`（**45/45 PASS**）、`pnpm test`（4 projects 全绿）、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（**0 clones**）、`pnpm docs:check` 与 `pnpm release:check`（`0.4.28`）。
- **四项 Smoke 实跑**：
  - `node checks/smoke/pack.e2e.ts`：**ALL PASS**（133 tarball 条目；publint 与 13 个 `exports.*.types` 严格编译通过）；
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`：**ALL PASS**（5 角色 + 2 worker profile 全部真挂载绿）；
  - `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109`：**ALL PASS**（真浏览器几何/对比度/打印/WS 断连恢复全绿，零 `pageerror` / `console.error` / 4xx / 5xx）；
  - `node checks/smoke/mutation.e2e.ts --file=packages/deep-research-pack/src/lib/run/internal/final-target.ts`：**PASS — 1/1 mutants killed**（`M-FT1`，618ms）。
- **Fresh-Context 双轴审查**：`Spec Reviewer` 返回 **PASS WITH MINOR**（零 Blocker / 零 Major）；`Standards Reviewer` 指出的 2 项 Major（`research-sidebar.spec.ts` 无校验 `as` downcast、`makeStartCardProps` `input`/`useInput` 分歧与 `start-card.spec.ts` fallback 覆盖）及 5 项 Minor（复用 `makeMemoryRunSource`、收敛 helper 与 `CONTROL_FILE_RE` 内部导出、`makeHostLogger` 变长参数、恢复 `v60-inbox-contracts` `'unknown'` 语义、修正 3 处过时注释）均在提交前修复并复验通过。
- **边界检查**：`git diff --name-only c4ffeb52..HEAD -- vendor/ checks/root-layout.json packages/deep-research-pack/presets packages/deep-research-pack/content packages/deep-research-pack/workers` 与工作树均为空。
