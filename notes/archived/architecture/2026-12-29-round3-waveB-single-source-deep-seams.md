# Agent Note: Round 3 Wave B — 单源深模块收口、巨石拆解、客户端 Layer-0 状态核与境界/类型逃逸封口

Status: implemented
Archived: 2026-12-30

## Problem

Wave A（`6c3187ec`）止血后，仓内仍存 4 类根因级结构负债：

1. **7 组跨树影子解析与契约分叉**：`findings`、`leads`、`topics`、`evidence`、`verdict-audit`、`readiness`、`hitl-resolver` 在 `pack/src`、`checks/lib/gates`、`mcp/src` 之间各自维护局部解析逻辑，易随单侧改动静默分叉；`checks/lib/shared` 反向依赖 `gates/` 形成目录环。
2. **巨石模块、死运行时代码与重复 helper**：`src/research-tools.ts`（1,871 L）、`src/index.ts`（994 L）、`mcp/src/service.ts`（2,128 L）职责混杂；原 checks/lib/harness 下的 exploratory-session.ts、exploratory-overlay.ts 与 subprocess zstd-read.ts（已于 `59a82a05` 删除）无生产调用方；单调用微文件与 `asRecord` / `rpcFailure` / `sessionIdOfCreated` 助手散落多处。
3. **客户端重复扫描与循环 ref 缠结**：5 条 Lead `followMonotonicEvents` 环各自订阅并触发重复磁盘扫描（`ResearchHeaderPill` 约 110 L 重复逻辑）；`src/client/method-library/` 长期挂着 2 处 `react-hooks/exhaustive-deps` 抑制以掩盖跨 hook 状态同步风险。
4. **边界与类型逃逸后门**：`module-entrypoint-graph` 未覆盖 `mcp/src/` 与 `checks/lib/` 也未接入 `pnpm verify`；15 份测试文件保留 `function stubAs<T>` 后门；`type-escape-ledger.ts` 未拦截作用域内泛型 `as T` 与复合类型包装，`type-escape-baseline.json` 含过期行号与可收窄的内部 `src/` 强转。

## Decision

按 4 条物理文件域零重叠轨道（B1–B4）落地 15 个提交（每切片均 `<= 25` 文件，含 1 笔 Fresh-Context 双轴审查修复）：

- **B1 · 单源解析器与跨面差分 Oracle（`108a9dca`、`00ab772f`）**：
  - 下沉 `findings-schema.ts`、`leads-schema.ts`、`topics-schema.ts`、`evidence-matrix.ts` 单源逻辑并同步 `checks/lib/gates/` 与 `pack/src`；统一 `verdict-audit-core` ↔ `research-tools`、`/domain`（`verifyReadinessBundleBinding`、`DRT_BUNDLE_DIR_RE`、`approvalLabelOf`）与 `/hitl`（`STANDARD_HITL1_INTAKE_IDS`）；修复 `mcp/src/hitl-resolver.ts` 与 `sdk-runner.ts` v2 未冻结错返旧 v1；消除 `checks/lib/shared ↔ gates` 目录环；新增跨面差分一致性测试 `tests/pack/contract/cross-surface-conformance.spec.ts`（覆盖 `findings` / `leads` / `topics` / `evidence` / `protocol` / `readiness` / `hitl`）。
- **B2 · 巨石拆解与死代码/微文件/helper 收敛（`59a82a05`、`0e30e1a8`、`fbd971ab`、`0bd9887f`、`9625eb14`、`c4c7a828`）**：
  - `src/research-tools.ts`（1,871 → 49 L 组合根）拆入 `src/host/research-tools/`；`src/index.ts`（994 → 95 L 生命周期编排）拆出 `host/cold-reconcile.ts`、`host/projection-codec.ts`、`host/run-anchor-and-title.ts`；`mcp/src/service.ts`（2,128 → 1,339 L）拆出 `mcp/src/internal/{answer-format,job-fingerprint,job-persistence}.ts`。
  - 删除死代码 exploratory-session.ts / exploratory-overlay.ts（及其死测试）与 zstd-read.ts（5 调用方切原生 Node 24 `session-log.ts#readSessionText`）；折叠 **8 个单调用微文件**（`bundle-path`、`pre-commit-paths`、`source-identity`、`sandbox-capability`、`startup-hint`、`client-load-select`、`role-picker`、`settings-leak`）并瘦身 `cli-entry.ts`；去重 `demo-showcase.ts`、`cockpit-smoke-predicates.ts`、`sessionIdOfCreated`、12 处 `asRecord` / `rpcFailure` 重复 helper，验证 `checks/lib/shared/` 对其他 `checks/lib/*` 子目录 **0 反向导入**。
- **B3 · Client Layer-0 `RunSessionStore` 与纯 `method-library-reducer`（`c113db09`、`42355319`）**：
  - 新增 Layer-0 `src/client/contract/run-bundle-scan.ts` + `run-session-store.ts`（`createDisposableFlag`、引用计数 `none/receipt/full`、`apply.ts` 经 `scoped.effect` 回收），收敛 5 条 Lead `followMonotonicEvents` 环（保留独立 `useMemberActivity.ts`），删除 `ResearchHeaderPill.tsx` 重复扫描。
  - 新增纯状态机 `src/client/method-library/method-library-reducer.ts`（`OperationPhase` 判别联合，零 React / 零 CJK）与单元测试 `method-library-reducer.spec.ts`，**清零 `src/client/method-library/` 全部 2 处 `react-hooks/exhaustive-deps` 抑制**并保留 `BUG-930/931/595/596/1165`。
- **B4 · AST 入口边界扩域与 `stubAs<T>` / 泛型 `as T` 封口（`67ad252b`、`cde69eb8`、`81a9fcab`、`268d1747`）**：
  - 扩展 `checks/lib/repo/module-entrypoint-graph.ts` 覆盖 `packages/deep-research-pack/src`、`mcp/src`、`checks/lib`（保护 `internal/`、非相对 `*/internal/*`、文件环与 `checks/lib/*` 目录环），复用 `client-domain-graph.ts#extractModuleSpecifiers` 保持 0 克隆，并接入 `pnpm verify` 作为 **L0 门禁 #45**。
  - 清零全部 **15 个测试文件 `stubAs<T>` 定义（`15 → 0`）**，迁回真实 DSH harness（`mountAgentLoopTestDependencies` / `mountAgentLoopTestHarness` / `ctx.agents.create` / `executeDefinitionFixture` / `createDetachedSession`）与零强转类型化夹具，同步修复 `evidence-tool.spec.ts` 缺失 `{ inherited: true }` 的假通过边界。
  - 扩展 `checks/lib/repo/type-escape-ledger.ts` 拦截作用域内泛型 `as T` / `<T>x`（含括号/联合/交叉），收窄 **10 处**内部非 client `src/` 强转，同步 `src/` 全部过期行号并替换 116 条过时 `"stubAs<T>()"` 豁免理由（总豁免 **`194 → 168`**，`src/` **`62 → 52`**）。
- **双轴审查与冒烟收口修复（`d024af6e`）**：
  - 清理 `src/host/research-tools/shared.ts:8` 开发面路径注释（`shipped-surface` 绿）。
  - 在 `topics-schema.ts` 提取单源 `lensScopeIssueOf`（并集 + 忽略大小写）同步 `evidence-tool.ts` 与 `evidence-audit-core.ts`；`evidence-tool.ts` 先验 `provenance/`、双写失败回滚卡片、改写 `https://` 时清理旧 `provenance/*.json`。
  - `artifact-codec.ts` 为 `retrieved_at` 补齐公历日期往返校验；`session-log-fallback.ts` + `session-title-fallback.ts` 保留 `surfaceOp`；`run-bundle-scan.ts` + `run-session-store.ts` 区分 `receiptConfirmedAbsent` 与瞬态不可读（保 `BUG-1164`）、在晚到 `runSource` 时调用 `recomputeTrustFromSource` 并禁止 `updateRunSource(undefined)` 冲掉活跃订阅源（同时修复真 Chromium 实测命中 `face=unknown` 隐患）；`useStatusFeed.retry()` 补接 `retryJournal` 且仅在 `slug !== null` 时置 `retryTargetVersion`。
  - `useOperationQueue.ts` 移除冗余 `pendingOperationRef.current = operation` 覆写、改用局部 `isCurrentPending()`（防 `no-unnecessary-condition` 与失步）、未达标时清 `operation.timeout`、跨会话清理走 `commitPhase(IDLE_OPERATION_PHASE)`（同步更新 `method-library-queue.spec.ts` `BUG-1165` 断言）。
  - `type-escape-ledger.ts` 递归覆盖 `T[]` / `[T]` / `readonly T[]` / `T[K]` 并处理 `static` 退出实例泛型与块级 `type`/`interface`/`class` 遮蔽，顺手移除被新规则捕获的 `workspace-files.ts:44` 冗余强转；`module-entrypoint-graph.ts` 对非相对导入仅剥 `dist/` 前缀（保留真实 `src/lib/` 路径）。

## Alternatives considered

- **在 `type-escape-baseline.json` 中强删 26 条重复 `(file, fingerprint)` JSON 条目**：否决——`v4` 账本按 `(file, fingerprint)` 多重集核验实际 AST occurrence（`src/` 3 组不同行、`tests/` 17 组），直接删行会导致合法存量校验报红；如需压缩重复 JSON 行需单独升级账本 schema 至带 `count` 的 `v5`，不在本波次扩大改动面。
- **在 `module-entrypoint-graph.ts` 中同时剥离 `lib/` 与 `dist/`**：否决——实测击穿 `tests/checks/repo/module-entrypoint-graph.test.ts` 对 `dsh-deep-research-pack/lib/sample/internal/impl.js`（真实 `src/lib/` 子目录）的拦截，改为仅剥 `dist/`。
- **用 `Reflect.get(ctx, 'logger')` 消除 `method-library-tool.ts` 强转**：否决——实测与 Cordis `Proxy` 下 `vi.spyOn(ctx.logger, ...)` 不匹配，改为与 `content/index.ts`、`defaults/index.ts` 一致的直接 `ctx.logger.warn/info` 调用。
- **强行继续把 `method-library/` 全部 DOM/回调 ref 压至 4 个**：否决——本波次优先落地纯 `OperationPhase` 状态机并清零两处 `react-hooks/exhaustive-deps` 抑制、守住 `BUG-930/931/595/596/1165`；其余回调镜像与 DOM ref 留待后续局部迭代，不在收口处做无回归收益的重写。

## Consequences

- **正向结果**：7 组跨面影子分叉与 `shared↔gates` 环清零；三座巨石拆解完成并通过 Deletion Test；死运行时代码与 8 个单调用微文件已清理；5 条 Lead follow 环收敛至 Layer-0 `RunSessionStore`；`method-library/` 零 `exhaustive-deps` 抑制；L0 门禁升至 **45/45**；`stubAs<T>` **`15 → 0`**；类型逃逸豁免 **`194 → 168`**（`src/` `62 → 52`，0 过期 `src/` 行号）；公平纯代码 LOC 比由 **`2.67x` 降至 `2.60x`**（含 `probes+tools` **`2.87x → 2.79x`**）。
- **如实记录的 3 项规格偏差/残留边界**（供后续波次衔接）：
  1. `src/client/method-library/` 的 `useRef` 总数为 `46`（基线 `38`：`MethodLibraryView`+`useOperationQueue` `18 → 26`），因暂存了回调镜像 ref 与 `operationPhaseRef` 并存；但 `OperationPhase` 单源判别联合已落地且 2 处 `exhaustive-deps` 抑制清零。
  2. `checks/type-escape-baseline.json` 保留 `9` 处非 client `src/` 豁免（8 处 Cordis/DSH 可选服务边界 + `src/fetch-fallback/index.ts:66`）以及 `26` 条 `v4` 多重集同指纹条目（`src/` 3 组不同行、`tests/` 17 组），待后续 `v5` schema 按需压缩。
  3. `checks/lib/` 中另有 `5` 份 `<=25 L` 文件保留未折叠（`local-date.ts` 14L、`doc-prose-paths.ts` 19L、`port.ts` 19L、`browser-cache.ts` 23L、`run-accept-fixture.ts` 25L），其余 8 份单调用微文件及 `zstd-read.ts` 已全部删/并。
- **Wave C 交接**：`health.spec.ts:108-109` 与 `method-library-queue.spec.ts:1181` 的既有 `readFileSync` 正则断言将在 Wave C 按 26 份切割表彻底替换为真实行为测试，并完成 4 簇 Replace-Don't-Layer 测试减负与 4 项真边界 Oracle 补位。

## Verification

| 证据 | 层 | 覆盖的失败类 | 负控（见过红） | 结果 |
|---|---|---|---|---|
| `node tools/release/export-dist.ts` | 构建 / 发布物 | `0.4.28` tarball、`inventory` 与 `build-manifest` | 否（构建产出） | PASS（132 条目，902 文件，preset 5/5，skill 15，template 12） |
| `pnpm verify` | L0 机械门禁 | 45 道结构/内容/文档/入口图/发布门禁 | 是（`module-entrypoint-graph` 含 3/3 注入案例与 `M-ME1`） | PASS（45/45） |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 pnpm test` | oracle（Vitest） | 全量回归（含 `cross-surface-conformance`、`shipped-surface`、`type-escape-ledger`、`module-entrypoint-graph`） | 是（本波曾抓出 `shipped-surface`、`surfaceOp`、泛型 `as T` 与 `lib/` 前缀误剥） | PASS（414/414 文件，3,627/3,627 用例，83.16s） |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 pnpm test:mcp` | oracle（MCP） | `mcp/src/internal/` 拆分、`hitl-resolver`、`sdk-runner` | 是（Wave B1b/B2c 回归覆盖） | PASS（5/5 文件，118/118 用例，8.66s） |
| `pnpm typecheck` / `pnpm lint:type-aware` / `pnpm lint` | 静态检查 | 5 套 tsconfig、类型感知 lint、sonarjs | 是（曾拦 `useOperationQueue` `no-unnecessary-condition` 等） | PASS |
| `pnpm dup` | 重复检测 | `pack/src` + `mcp/src` + `{checks,probes,tools}` 零克隆 | 是（曾拦 `extractModuleSpecifiers` 重复） | PASS（548 文件 / 0 克隆） |
| `pnpm release:check` | 发布校验 | 版本锚、清单元数据与发布契约 | 否 | PASS（`version=0.4.28`） |
| `node checks/smoke/pack.e2e.ts` | L2 tarball 边界 | 132 条目、零 dev 引用、publint、NodeNext `.d.ts` | 否 | PASS |
| `node checks/smoke/preset.e2e.ts` | L1 预检 | preset/worker 挂载前置 | 否 | PASS（预检绿） |
| `node checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` | L3 真浏览器 | `RunSessionStore` 绑定/七步轨/证据计数/`350×844`/拖拽区/WS 1012/零 console 错误 | 是（修复前实测捕获 `face=unknown` 隐患） | PASS（全项绿，`face=bound`、`done=7/7`、`UI=9 disk=9`、`outcomes=4 defaultsBtn=0`） |
| `mutation.e2e.ts`（7 重合文件） | 变异击杀 | `guards/policy`、`fetch-fallback/policy`、`verdicts-schema`、`verdict-audit-core`、`journal-wire`、`review-readiness`、`session-log-fallback`、`module-entrypoint-graph` | 是（23/23 击杀） | PASS（23/23：`task-2401` 21/21 + `task-2418` 2/2） |
| `node tools/record/measure-seam-ratio.ts` | 遥测 | 非桶 Seam 占比与公平纯代码 LOC 比 | 否 | PASS（`tests 120/847 = 14.2%`，`checks 23/115 = 20.0%`，纯代码 `2.60x` / 原始 `2.52x`，含 `probes+tools` `2.79x`） |
| `node tools/hooks/type-escape-ratchet.ts --base HEAD` | 棘轮门禁 | 豁免只降不升、泛型 `as T` 与 `T[]` 阻断 | 是（新规则当场捕获 `workspace-files.ts:44`） | PASS（`194 → 168` waivers） |

**Fresh-Context 双轴审查结论（`6c3187ec..268d1747`）**：
- `Spec Reviewer`（`458bc4b2`）：`0 Blocker / 5 Major / 6 Minor` — 功能型 Major（#2 `recomputeTrustFromSource`、#3 `retry()` 卡死）与 Minor（#1 `provenance` 清理、#3 `isValidCalendarDate`、#4 `dist/` 剥离）已在 `d024af6e` 修复并经真浏览器与测试复验；口径类 Major（#1 ref 总数、#4 `v4` 多重集重复项、#5 5 份保留 `<=25 L` 文件）已在本 Note 如实披露并归档交接。
- `Standards & RS7 Reviewer`（`a29c0ecd`）：`0 Blocker / 6 Major / 8 Minor` — 全部 6 项 Major（`evidence-tool.ts` 双写回滚、`session-log-fallback.ts` 保留 `surfaceOp`、`run-session-store.ts` `receiptConfirmedAbsent`、`useOperationQueue.ts` `commitPhase` 收口、`lensScopeIssueOf` 单源统一、`type-escape-ledger.ts` 复合泛型与遮蔽处理）已在 `d024af6e` 修复并复验；RS7 反 Goodhart 全项通过（零 `as any`/`as unknown as T`/伪桶/新抑制/新豁免）。

**七问核对**：会红（✅ 23/23 变异 + 审查前实测红）/ 真入口（✅ `client-load.entry` + `pack.e2e` + `executeDefinitionFixture`）/ 验世界（✅ 磁盘状态与活 DOM 几何）/ 模型可见钉住（不适用，本波未改提示词/技能语义）/ 最低层（✅ 纯函数与组件回归为主）/ skip 可见（✅ `pre-commit` 0 skipped）/ 可重复（✅ 全 keyless 确定性验证）。

**显式未覆盖 / 后续波次承接**：
- 双轴审查采用同厂商模型 Fresh-Context 只读子代理（未做异源模型交叉复审）。
- 26 份脆 `readFileSync(pack/src)` 测试迁移与 4 大叠层测试簇瘦身归 **Wave C**；`eval-ai` / `critic-calibration` 真模型 `n >= 3` 实测与 D1 运行态硬化归 **Wave D**。
