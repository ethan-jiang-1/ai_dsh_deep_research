# Agent Note: 五类工件纯校验核下沉 `src/lib/` 与运行期写后纠偏口径全对齐（M1.2d）

Status: implemented

## Problem

在 M1.1 落地之前与之后，运行期写后纠偏（`packages/deep-research-pack/src/guards/policy.ts#inspectWrittenArtifact`）与事后离线审计（`checks/lib/gates/*`）仍存在明显双标：
1. `protocol.json` 运行期仅检查 `schema` 为数字且 `status` 非空，放过非法枚举、预算字段、批准链与未知键；
2. `review/verdicts-r<N>.json`、`final/readable*.md`、`topics.md`、`plan.md` 四类核心工件在写后完全未检，格式/结构/依赖环/门 C 违约拖到交付或验收阶段才爆发；
3. `packages/deep-research-pack/src/lib/plan/plan-index.ts` 引用了 client-only 的 `i18n.ts`，导致 Host 侧无法直接复用 `plan.md` 纯解析核，且其中一处 `Object.fromEntries(...) as unknown as` 占据了一条非 seam 类型逃逸豁免。

## Decision

将五类工件的无 IO / 无 `node:crypto` 纯校验核统一下沉至 `packages/deep-research-pack/src/lib/`（`faces.json` 全登记为 `shared`，纳入 `tsconfig.host.json` 编译面），由 `src/guards/policy.ts` 与 `checks/lib/gates/*` 单源共用，彻底消灭双份逻辑：

1. **[protocol-schema.ts](../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts)**（自 `protocol-core.ts` 迁入 `validateProtocol`）：
   - `checks/lib/gates/protocol-core.ts` 直接 re-export 纯核与枚举常量；
   - 运行期 `inspectWrittenArtifact` 传 `runKind = null`（避免单文件写时对 `quick_factual` 跨文件误报）且仅对 `level === 'red'` 发 `[guard:protocol-schema]`（warning 不打扰）；驾驶舱宽读兼容面继续留在 `protocol-fold.ts#decodeProtocol`。
2. **[verdicts-schema.ts](../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts)**（自 `verdict-audit-core.ts` 迁入 `parseClaims` / `parseVerdicts` / `parseRawVerdicts` / `batchRawProjectionProblems` / `validateVerdictsFile`）：
   - 离线 `verdict-audit-core.ts` 直接复用；运行期写后校验文件名 `r<N>` 与 `round` 一致、`round <= 2`、`batches[].preset === 'critic'` 与 `raw ↔ verdicts` 投影一致性，违约发 `[guard:verdicts-schema]`。
3. **[readable-schema.ts](../../../packages/deep-research-pack/src/lib/run/readable-schema.ts)**（自 `node-gate-reader-gate.ts` 迁入门 C 校验核 `validateReadableDocument`）：
   - 统一校验六节标题、4500 字 / 180 行上限、禁 `[来源:` / `evidence/` / `drt_/` 及首段 canonical 指针（区分 `readable.md → final.md` 与 `readable-vN.md → final/vN.md`），违约发 `[guard:readable-format]`。
4. **[topics-schema.ts](../../../packages/deep-research-pack/src/lib/run/topics-schema.ts)**（自 `findings-core.ts` 迁入 `parseTopicsReport`）：
   - 离线 `findings-core.ts` 与 `protocol-core.ts` 直接复用；运行期写后校验 `scope_role` / `lenses` / `must_answer` / `depends_on` 环与重复 `T#`，违约发 `[guard:topics-format]`。
5. **[plan-core.ts](../../../packages/deep-research-pack/src/lib/plan/plan-core.ts)** + **[plan-validate.ts](../../../packages/deep-research-pack/src/lib/plan/plan-validate.ts)**：
   - 从 `plan-index.ts` 拆出零 `i18n.ts` 依赖的纯解析与依赖图核 `plan-core.ts`（同时用显式类型对象字面量消除 `plan-index.ts` 原有 `as unknown as` 类型逃逸，从 `checks/type-escape-baseline.json` 销账 1 条豁免）；`plan-index.ts` 退化为薄 i18n 包装并 re-export；
   - `validatePlanDocument` 接收外部注入的角色集合（运行期用 `loadPackPresetIds()`、离线 `plan-gate.ts` 用 `presetRoles(ROOT)`，零硬编码角色名以守住 `role-list-sync`）；初写 `task_id: —` 合法放行，违约发 `[guard:plan-format]`。
6. **模板豁免保护**：`content/templates/run/*` 经 `isRepoScaffoldPath` 豁免，写入随包模板不触发写后纠偏；全变更零改动模型可见 persona / skill / `content/manual.md`（零 `snapshot-replay` 影响）。

## Alternatives considered

- **在 `src/guards/policy.ts` 内手写精简版正则检查**：否决——制造第二事实源与双份维护，容易与 `checks/lib/gates/*` 语义漂移且触犯 `pnpm dup` 零克隆门禁。
- **直接让 `guards/policy.ts` 导入 `plan-index.ts` 或 `checks/lib/gates/*`**：否决——`plan-index.ts` 依赖 client-only `i18n.ts` 会击穿 `src-lib-faces` 双面隔离；发布 tarball 不包含 `checks/`，Host 代码绝不可反向依赖 `checks/`。

## Consequences

- **代码收敛与类型逃逸净降**：5 个离线门禁净删 ~800 行重复代码；`checks/type-escape-baseline.json` 豁免数净降 1 条（销账 `src/lib/plan/plan-index.ts`）。
- **验证证据**：
  - [guards-post-execute.spec.ts](../../../tests/pack/guards/guards-post-execute.spec.ts) 覆盖 5 类工件全部红/绿矩阵、初写 `plan.md` `task_id: —` 与模板豁免负控，并直接导入全部 6 个 `src/lib/*` 纯核与离线门禁断言同源一致；
  - `pnpm verify`（68/68）、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 克隆）、`export-dist` 与 `src-lib-faces.spec.ts` 全绿；`cjk-source.test.ts` 已登记 6 个非 UI 模型/门禁诊断模块。
