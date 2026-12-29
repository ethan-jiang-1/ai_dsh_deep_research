# Agent Note: Round 4 Wave F — 真 6 大深模块、MCP 安全与事件化、`mountCockpitBench` 与 Host 独占 Zod

Status: implemented

## Problem

Wave E 收口后，`HEAD 5e1d360a` 仍存在四类结构隐患：

1. **MCP 安全与热路径成本**：`mcp/src/runtime/internal/bootstrap.ts` 拆离前的 tarball 列表解析依赖正则，存在含空格路径穿越绕过；任务状态长轮询依赖每秒同步全盘扫描，读盘缺乏字节封顶；`mcp/` 维护了与 pack 重复的凭据诊断实现。
2. **伪 barrel 与领域边界泄漏**：`packages/deep-research-pack/src/domain.ts` 膨胀至 1,181 行；`packages/deep-research-pack/src/lib/run/` 存在 3 个 `export *` 假 barrel 且混入 DOM `draftInProgress` 状态；`packages/deep-research-pack/src/client/method-library/` 挂有 46 处 `useRef` 镜像状态，且 9 个客户端域的 `.tsx` 视图未收入 `internal/` 物理边界。
3. **客户端体积与 Schema 散落**：仅 `method-library-commands` 使用 Zod，协议与裁决解析仍散落于手写校验；`packages/deep-research-pack/lib/client.js` 必须零 `zod`/`yaml` 依赖并维持 `<= 1.98 MB`，外部消费的 `.d.ts` 闭包不得泄露 `zod`/`yaml`/`internal/`/`host/`。
4. **单 `as` 类型逃逸盲区与 `reviewSha256` 裂脑**：`type-escape-ledger` 未拦截 `unknown → NamedType` 单 `as` 断言；`review/readiness.json` 缺乏对 `review.md` 原始字节的哈希绑定。

## Decision

按 `48d6b4d8` → `b21d5555` 系列提交收敛为 6 个无环深模块并完成安全、Schema 与客户端边界收口：

- **Host 独占 Zod / `yaml@2.9.1` 与 `reviewSha256` 绑定（`48d6b4d8`、`b21d5555`）**：将 `protocol-schema` 与 `verdicts-schema`（[protocol-schema.ts](../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts) · [verdicts-schema.ts](../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts)）迁入 Host 独占 Zod v4（清理弃用 `.safe()` 与 `z.ZodIssue` 改用 `z.core.$ZodIssue`），凭据 YAML 解析迁入 `yaml@2.9.1`（`nodeProtocol: true`）；`review/readiness.json` v3 增绑可选 `reviewSha256`（核验 `review.md` 原始字节，兼容无该字段的历史包）；公开类型输入 `DomainBundleProgressInput` 下沉至 [domain-types.ts](../../../packages/deep-research-pack/src/domain-types.ts)，确保 [domain.ts](../../../packages/deep-research-pack/src/domain.ts) 与 20 份 `type-closure.json` `.d.ts` 零 `zod`/`yaml`/`internal/`/`host/` 泄露。
- **6 大真深模块与假 barrel 清退（`727c35fb`、`35fc0d2c`、`db878ede`、`41eebe7b`–`780553b4`、`09ffd4fa`、`ad95a6f0`）**：
  - `packages/deep-research-pack/src/guards/` 与 `packages/deep-research-pack/src/fetch-fallback/` 拆分为无环深模块（[guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 复用 [claim-coverage.ts](../../../packages/deep-research-pack/src/host/claim-coverage.ts) 的 `NODE_CLAIM_COVERAGE_IO`）；
  - `packages/deep-research-pack/src/doctor/` 隔离并暴露 `./doctor` 出口；
  - `packages/deep-research-pack/src/lib/review/` 收口裁决与 readiness 绑定（提取共享 `AMBIGUOUS_REVIEW_READING`）；
  - `packages/deep-research-pack/src/lib/run/` 迁移完毕并删除 3 个 `export *` 假 barrel，`draftInProgress` 迁回客户端，[domain.ts](../../../packages/deep-research-pack/src/domain.ts) 从 1,181 行降至 **250 行**；
  - `mcp/src/jobs/` 落地事件驱动 `StatusWaiterHub` 与 `JobQueueScheduler`（移除每秒同步全盘扫描，回调异常隔离、复用 `resolveBundleDir`、移除 `service.ts` 冗余 `changeListeners` 字段）；
  - `mcp/src/bundle/` 与 `mcp/src/runtime/` 收口产物读取、零影子投影与无头自举，`mcp/src/atomic-fs.ts` 保持纯零依赖叶子模块，`mcp/src/artifacts.ts` 改用显式具名再导出。
- **MCP 安全与缺陷修复（`8fb1e8ab`、`09ffd4fa`、`03476c83`）**：[bootstrap.ts](../../../mcp/src/runtime/internal/bootstrap.ts) 改为双遍 `tar -tzf`/`tar -tzvf` 与 allowlist（`typeChar !== '-' && typeChar !== 'd'`）阻断含空格路径穿越；磁盘读盘实施 16 MB 封顶并复用 `errnoCodeOf`；移除重复凭据模块改用 `./doctor`；[bundle-inspector.ts](../../../mcp/src/bundle/internal/bundle-inspector.ts) 用 `try/catch` 包裹 `readBundleFileBytesSafe`，遇到 symlink/hardlink/超限文件按 `actualReviewSha256: null` fail-closed（`verified: false`、`UNCONFIRMED`）；修复 `BUG-978` SIGTERM 监听注册顺序竞态与 `BUG-977` 确定性 `activeTimeouts === 0`（并保留 `trailingMs < 8_000` 兜底非 `Timeout` 泄漏）。
- **客户端 Store、9 域物理边界与 W1 Seam（`79b1cdea`、`b21d5555`）**：新建零 React 的 Layer-0 [store.ts](../../../packages/deep-research-pack/src/client/method-library/store.ts)（`useSyncExternalStore`），将 `method-library/` 的 `useRef(` 调用点从 46 处压至 **1 处**（[coach.tsx](../../../packages/deep-research-pack/src/client/method-library/internal/coach.tsx) `callbacksRef`）；移除 `useGraphFeed` 5 秒轮询，为 [useEvidencePreview.ts](../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts) 补齐 `AbortController` 与不缓存瞬态 `'unreadable'`；将 9 个客户端域共 **51/52 份 `.tsx`** 移入 `<domain>/internal/`（仅保留共享 Layer-0 原语 [BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 在域根）；在 [dsh-client-bench-helpers.ts](../../../tests/cockpit/dsh-client-bench-helpers.ts) 新增 `mountCockpitBench` W1 seam 并落地 [cockpit-w1-seam.spec.ts](../../../tests/cockpit/cockpit-w1-seam.spec.ts) 与 [method-library-store.spec.ts](../../../tests/cockpit/method-library-store.spec.ts)。
- **类型逃逸棘轮与 `Rule 7b`（`79b1cdea`、`03476c83`）**：清理客户端 39/43 条及 Host/lib 9/9 条非 seam 豁免（含 `coach-sessions.ts` 与 `rightbar-nav.ts`），在 [semantic-guardrails.test.ts](../../../tests/checks/repo/semantic-guardrails.test.ts) 新增 `Rule 7b`（`unknownToNamedCast`）覆盖 `TypeOperatorNode`/`TupleTypeNode` 及 `mcp/src` 零豁免负控；清零 `lint:type-aware` 与 3 处 `jscpd` 克隆（`b21d5555`）。

## Alternatives considered

- **向 `packages/deep-research-pack/src/client/index.ts` 暴露测试辅助**：明确否决——破坏 `export-shape.spec.ts` 锁死的 `{ inject, apply }` 公开契约；改为在 [dsh-client-bench-helpers.ts](../../../tests/cockpit/dsh-client-bench-helpers.ts) 经真实 DSH 服务槽位装配 `mountCockpitBench`。
- **在 `domain.ts` 中 `import type` 自 `./host/`**：明确否决——会把宿主内部路径泄露进 `exports['./domain'].types`；改为将 `DomainBundleProgressInput` 置于 [domain-types.ts](../../../packages/deep-research-pack/src/domain-types.ts) 并单向复用。
- **在客户端包中共享 Zod/yaml 或留存 `export *` 转发 barrel**：明确否决——会推高 `lib/client.js` 体积并隐藏真实边界；全部改由 Host 独占依赖、具名再导出与 `module-entrypoint-graph` 守卫锁死。
- **在双轴审查中放宽 `bundle-inspector.ts` 的 `unconfirmed` 语义为 `conflict`**：明确否决——`reviewVerdictOf` 已明确规定 `review === 'unreadable'`（如 symlink）返回 `unconfirmed` 且 `verified: false`；负控断言对齐既有 canonical 契约。

## Consequences

- **边界与体量收益**：`domain.ts` 为 **250 行**（自 1,181 行）；`lib/client.js` 为 **1,960,050 B**（`<= 1.98 MB`）且 **0 `zod`/`yaml`**；`type-closure.json` **20 份 `.d.ts` 0 泄露**；`method-library/` `useRef(` 调用点为 **1 处**；51/52 客户端 `.tsx` 物理收敛至 `internal/`；[type-escape-baseline.json](../../../checks/type-escape-baseline.json) 总豁免 **107 条**（`src/` 非 seam 仅 **4 条**，`seamCaps` 维持客户端 5 / 宿主 6）；`jscpd` **0 克隆**（550 文件 / 130,494 行）。
- **诚实延后披露**：`mountCockpitBench` 与 `cockpit-w1-seam.spec.ts` 已落地，但存量约 32–35 份旧组件单测尚未批量迁入 `mountCockpitBench`（全部 `.tsx` 已物理锁入 `internal/` 并受 `module-entrypoint-graph` 把守），留作后续渐进迁移。

## Evidence

| 验证 | 结果 |
|---|---|
| `pnpm build` + `record-type-closure.ts --check` + `export-dist.ts` | PASS（20 份 `.d.ts` 闭包最新；`0.4.28` / 139 条目 / 985 文件） |
| `lib/client.js` 体积与依赖检查 | **1,960,050 B**（`<= 1,980,000 B`），`zod/yaml: false` |
| `pnpm verify`（全量 L0，含 `module-entrypoint-graph`） | **39/39 PASS** |
| `pnpm test` / `pnpm test:mcp`（`03476c83` 后实跑；`b21d5555` `pre-commit` 复验 2,528/2,528） | **382/382 文件（3,541/3,541 PASS）** / **5/5 文件（121/121 PASS）** |
| `pnpm typecheck` / `pnpm lint:type-aware` / `pnpm lint` / `pnpm dup` / `pnpm release:check` | **全绿**（5 工程 0 错误；**0 克隆 / 550 文件**；`OK version=0.4.28`） |
| `pack.e2e.ts` / `run-accept.e2e.ts` / `snapshot-replay.entry.ts --read-only --layers a,b` | **ALL PASS**（14 个 `exports.*.types` 严格 NodeNext；回执 ①–⑪；5 场景回放） |
| `client-load.entry.ts --seed tests/fixtures/client-load-home` | **ALL PASS**（真 Chromium 几何/print/拖拽透射/WS 1012 双断连恢复/零 console.error） |
| `mutation.e2e.ts` | **PASS — 40/40 KILLED**（0 survived, 0 unapplied, 61.1s） |
| Fresh-Context 双轴审查（Spec + Standards/RS7） | 16 + 8 项审查发现已于 `03476c83` 与 `b21d5555` 闭环 |
