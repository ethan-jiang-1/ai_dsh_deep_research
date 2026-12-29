---
status: 已结
opened: 2026-12-29
closed: 2026-12-29
---

# 推敲：Round 3 Wave B — 单源深模块收口、4 轨并行深化与边界/类型逃逸封口

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Wave B Note](../../../notes/implemented/architecture/2026-12-29-round3-waveB-single-source-deep-seams.md)（业务验收 owner：用户）
> 来源研究：[what-and-eval-not-how-round3](../../research/what-and-eval-not-how-round3/README.md) · [8 工具全生命周期规格](../../research/what-and-eval-not-how-round3/2026-12-29-8tool-lifecycle-and-cross-surface-parity-spec.md) · [客户端拓扑与工具链蓝图](../../research/what-and-eval-not-how-round3/2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md)

**问题与期望结果：** Wave A 止血后，仓内仍存 7 组跨树影子解析/契约分叉（`findings`/`leads`/`claims`/`evidence`/`topics`/v3 readiness/`hitl-resolver`）、3 座巨石模块与 `checks/lib/` 450 L 死代码及 13 个微文件、`src/client/method-library/` 3 向循环 ref（26 ref + 2 抑制）、6 条平行 `followMonotonicEvents` 环、`module-entrypoint-graph` 仅护 `3.7%` 代码、以及 **15 文件 / 163 处 `stubAs<T>`** 逃逸后门。按 4 条物理文件域零重叠并行轨彻底收口。
**当前情况：** 全部目录拓扑约束（`client-domain-graph`、`faces.json`、`tsconfig.host.json`、`pack-mirror`、`mutation-core.ts` 40 锚点）与 6 个客户端预解坑位均已核实。
**未决问题：** 无待人裁决的工程前提（依赖 Wave A 先合入）。
**下一步：** Wave A 收口后，以 `/goal` 并行或按序推进 B1–B4 四条独立轨道（每切片 `<=25` 文件）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 尊重 `client-domain-graph` 三层域拓扑与 `faces.json` 三面隔离；沿用「零新依赖自建 TS AST 门」决定（不引 `dependency-cruiser`）；不改 `checks/root-layout.json`、不动 `vendor/dsh/`。
- **施工约束前置：** 新增 `src/lib/` 文件必同步 `faces.json` 与 `tsconfig.host.json#include`；`tests/cockpit/shared/` 须保持 `>=2` 份各引 `>=2` 个客户端域；重构命中 `mutation-core.ts`（40 策展变异体）须同 diff 维护锚点并跑 `mutation.e2e.ts --file=...`。

## 方案与取舍

四条**零文件重叠并行轨**（可独立 worktree / subagent 推进，各自必走 Fresh-Context 三查）：

- **B1 · 单源解析器与跨面一致性（`checks/lib/gates/` + `mcp/src/artifacts.ts` + `pack/src/lib/`）**：
  - 下沉 `findings-schema.ts`（统一 `## F<n>:`、masked、`evidence: []`）与逐节 `leads` 校验核（含 A–D 等级与代码围栏遮罩）；统一 `topics.md` 单一解析器并全链路按逐 topic `lens` 校验；补齐 `[guard:evidence-format]` 的 `isPublisherDomain`/`LENS_IDS`/URL/日期、`formatEvidenceCardMarkdown` 幂等剥 `> `、`file://` 限定 `bundleDir` 内并原子写 `provenance/<id>.json`、修 `URL_RE` 括号与 `byTopic` 拆键；从 `/domain` 导出同步 `verifyReadinessBundleBinding`、`DRT_BUNDLE_DIR_RE`、`approvalLabelOf` 与 `/hitl` 导出 `STANDARD_HITL1_INTAKE_IDS`（修 `mcp/src/hitl-resolver.ts:436` 与 `research_type`、修 `sdk-runner.ts` v2 未冻结错返旧 v1）；收敛 `verdict-audit-core` ↔ `research-tools` 4 处重复；消除 `checks/lib/shared ↔ gates` 目录环；新增跨面差分一致性 Oracle 测试。
- **B2 · 巨石分解与死代码/微文件清理（`Design-It-Twice` 先定接口）**：
  - 跑 `Design-It-Twice` 拆解 `src/research-tools.ts`（1,676 L）、`src/index.ts`（994 L，5 子系统）、`mcp/src/service.ts`（2,128 L）；
  - 删除 **450 L 死运行时代码** `checks/lib/harness/exploratory-{session,overlay}.ts`（+ 290 L 死测试 + `client-load.entry.ts:38` 无用类型断言）；
  - 删除 subprocess `checks/lib/shared/zstd-read.ts`（5 调用方切原生 Node 24 `session-log.ts#readSessionText`）；
  - 合并 13 个 `<=25 L` 单调用微文件；去重 `demo-showcase.ts`（`-200 L`）、`rpcFailureTextOf`（8×）、`asRecord`/`objectOf`（9×）、`sessionIdOfCreated`（5×）、`settings-leak`（2×）。
- **B3 · Client Layer-0 Run-Session Store + `method-library-reducer`**：
  - 建 `src/client/contract/run-session-store.ts` + `run-bundle-scan.ts`（经 `apply.ts` `scoped.effect` 回收），收敛 5 条 Lead `followMonotonicEvents` 环（`useStatusFeed`、`ResearchStatusTitle`、`ResearchHeaderPill` 删 ~110 L 重复扫描、`ResearchFinalTab`、`useGraphFeed`；保留 `useMemberActivity` 独立），严守 6 个预解坑位（稳定引用、`control = { disposed: false }`、引用计数 `none/receipt/full`、`BUG-1164`、fallback `runSource` 重扫、3× 2s 重试）。
  - 先做 `prototype/LOGIC.md` 一次性 HTML 状态机原型拍板流转 → 落 `src/client/method-library/method-library-reducer.ts`（`OperationPhase` 判别联合，1 `stateRef` + 3 runner ref 替代 26 ref），**清零两处 `react-hooks/exhaustive-deps` 抑制**并保 `BUG-930/931/595/596`。
- **B4 · AST 入口边界扩域与 `stubAs<T>` 封口**：
  - 扩展 `module-entrypoint-graph.ts` 覆盖 `src/lib/*`、`src/host/`、`mcp/src/`、`checks/lib/` 循环与入口（补 `src/lib/run/` 根 16 文件豁免与非相对导入），**接入 `pnpm verify`** 并证 `Pass → Fail → Pass`。
  - 扩展 `type-escape-ledger.ts#hasEscapeType` 拦泛型 `partial as T`，清零剩余 **15 个测试文件 / 163 处 `stubAs<T>`** 调用；清理 `type-escape-baseline.json` 20 条过期行号、26 条重复项与 18 条可收窄的内部 `unknown` 豁免。

## 判据形状

- 权威事实：`src/lib/` 单源 Schema/解析器、Layer-0 `RunSessionStore`、`method-library-reducer`、AST 依赖图与 `type-escape-ledger`。
- 读取方：`pack/src`、`checks/lib/gates`、`mcp/src`、`src/client`、`verify` 与 `pnpm test`。
- 坏输入：跨面同一工件输出不同判定 → 差分一致性 Oracle 必红；跨模块穿透私有子目录或目录成环 → `module-entrypoint-graph` 必红；新增 `stubAs<T>` → `type-escape-ledger` 必红。
- 旧形态：7 组影子副本、`exploratory-*`、`zstd-read.ts`、13 个单调用微文件、15 份 `stubAs` 与 2 处 `exhaustive-deps` 抑制全部删除。
- 反证：每轨核心守卫与一致性测试均跑 `Pass → Fail → Pass`，命中 `mutation-core.ts` 锚点必跑 `mutation.e2e.ts`。

## 验收标准

- [x] 7 组跨面影子解析/契约分叉清零，且跨面差分一致性 Oracle 测试全绿（覆盖 `findings`/`leads`/`evidence`/`topics`/`protocol`/`readiness`/`hitl`；`d024af6e` 补齐 `lensScopeIssueOf` 单源）。
- [x] `src/research-tools.ts`、`src/index.ts`、`mcp/src/service.ts` 已拆清职责；`exploratory-*` 死代码与 `zstd-read.ts` 已删除；8 份单调用微文件已折叠、`demo-showcase.ts` 等重复 helper 已收敛（另 5 份多调用 `<=25 L` 文件如实保留于 Note）。
- [x] `ResearchHeaderPill` 重复扫描已删除，5 条 Lead `followMonotonicEvents` 环已收归 Layer-0 `RunSessionStore`；纯 `method-library-reducer` 已落地且 `method-library/` 零 `react-hooks/exhaustive-deps` 抑制（如实记录其余 DOM/回调 ref 保留现状）。
- [x] `module-entrypoint-graph` 已覆盖非 `run/` 模块与 `checks/lib/` 并接入 `verify`（L0 #45，零 `shared↔gates` 环）；剩余 `stubAs<T>` 定义 **`15 → 0`**；泛型 `as T` 与 `T[]` 拦截已上线；`type-escape-baseline.json` `194 → 168`（`src/` 0 过期行号，26 条 `v4` 多重集同指纹条目与 9 处非 client `src/` 边界豁免如实记录于 Note）。
- [x] 四轨全部切片 `<=25` 文件、通过 Fresh-Context `Spec + Standards + RS7` 双轴审查并完成 `d024af6e` 修复；`verify` 45/45、`pnpm test` 414/414 文件（3,627/3,627 用例）、`test:mcp` 118/118、`typecheck`、`lint:type-aware`、`lint`、`dup`（0 克隆 / 548 文件）、`pack.e2e`、`preset.e2e`、`client-load.entry --seed` 与 23/23 `mutation.e2e` 全绿。

## 关闭条件

已满足（提交范围 `108a9dca..d024af6e`），同变更沉淀 [Wave B Note](../../../notes/implemented/architecture/2026-12-29-round3-waveB-single-source-deep-seams.md)，已更新 `status: 已结` 与 `可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。
