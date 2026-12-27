# Agent Note: 测试资产围栏：S0–S2 交付记录

Status: implemented
Archived: 2026-12-27

## Problem

研究实测留下的三处缺口都指向同一件事：快核健康，但慢档有成本悬崖；`src/client` 36/59 件没有直测；run-accept claim 夹具与 `readinessOfSources` 漂移会把 CI 判红。既有处置要么靠改标题掩盖夹具缺件，要么要求 `.ts` 全直测——前者误诊并放宽 D51 判据，后者对 `.tsx`/hook/entry/style/type-only 需要 DOM/浏览器，强塞会假红。若不用最小改动把这四件事落成可机械复核的围栏，快测补位、慢档只证装配、夹具同源、慢资产有账就只能靠人记，下一轮仍会以新增 E2E 换覆盖。

## Decision

S0–S2 全部落地，S3（慢档降本/退役/合并）按卡内边界另卡推进，不在本卡关闭条件内。

- **S0**：run-accept claim 夹具补 `review/readiness.json`，构造器住 `checks/lib/harness/run-accept-fixture.ts`，
  同源快测钉「有声明 = declaration/PASS、缺声明 = missing/红」。
- **S1**：`src/client` 6 个纯逻辑件直测 + `client-surface` 契约；`.tsx`/hooks/entry/style/type-only/
  字典内部件进 `CLIENT_SMOKE_ONLY`/`TSX_SMOKE_ONLY`，逐件写理由，不静默排除。
- **S2**：`checks/smoke/registry.json` 每条 smoke 加 `cost`/`uniqueClaim`/`oracle`/`sunset`/`lane`；
  `smoke-oracle-surface` 契约把「唯一证明面 + 判据核 + 退役条件」变成可对账字段。

## 为什么

研究实测指出：快核健康，但慢档有成本悬崖；客户端 36/59 无直测；run-accept claim 夹具与
`readinessOfSources` 漂移导致 CI 红。S0–S2 用最小改动把「快测补位、慢档只证装配、夹具同源、
慢资产有账」落成可机械复核的围栏，不以新增 E2E 换覆盖。

## Alternatives considered

- 改 `## readiness: PASS` 标题掩盖夹具缺件：误诊，且会放宽 D51 判据；不采纳。
- 要求 `src/client/**/*.ts` 全直测：`.tsx`/hook/entry/style/type-only 需要 DOM/浏览器，强塞会假红；
  改为逐件登记 `CLIENT_SMOKE_ONLY`。
- 新建独立台账文件：`smoke-registry` 已是 smoke 集合事实源，扩字段最小；不造第二份清单。
- 把 S3 塞进本卡：跨浏览器/安装/CI，且退役有升级路径前提；另卡/trigger。

## Verification

- S0：`run-accept.e2e` 由 3 FAIL → **ALL PASS**；`run-accept-fixture.spec` 2 例绿（有声明/缺声明）。
- S1：`client-surface` 与 `client-pure-logic.spec` 在 `pnpm test` 内全绿；红证 = 新增未测试
  `src/client/*.ts` → 契约点名红（头注记录）。
- S2：`smoke-oracle-surface` 在 `pnpm test` 内全绿；红证 = 删 oracle / 填不存在路径 / `none` 空理由 → 红。
- 当期总基线（本机 2026-11-14）：`pnpm test:spec` 1341 / 0、`pnpm test:checks` 104 / 0、
  `pnpm test:vendor` 4 / 0、`pnpm verify` 全绿；`test:e2e` 6/0、`test:entry` 3/0（全量车道）。
- S3 后续已另片完成一部分：`e2e-021rc2` 退役、`gates.e2e` 并行 248→86s、慢资产预算 ratchet；
  这些记在 [测试策略交付记录](./2026-11-13-test-strategy-institutionalization.md)，不回溯冒充本卡范围。

## 未证明 / 后续

- S3 中 `snapshot` 多角色共用 boot、`client-load` 纯逻辑外移、`install-shape` 合并仍按研究触发条件评估；
  当前未做。
- 用户验收：2026-11-14 用户确认两张卡可归档；本 Note 是交付记录，不是新的验收结论。

## 环境状态

本机 macOS / Node 22.23.1 / pnpm 11.7.0；`pnpm verify` / `pnpm test` 绿；工作树在归档提交前含
BUG-160（另卡）不混入本卡范围。

## Related

> 关联：程序卡 = 2026-11-13 测试资产围栏（`_backlog/_archived/settled_issues/2026-11-13-test-asset-fence.md`）；
> 研究 = test-asset-fence（`_backlog/_archived/research/test-asset-fence/README.md`）；
> 制度 = [D54](./2026-11-13-test-strategy-operating-model.md) / [guides/67](../../../docs/testing.md)

## Consequences

- **代价 = 慢档只证装配、覆盖不补**：S3（慢档降本/退役/合并）不在本卡关闭条件内，`snapshot` 多角色共用
  boot、`client-load` 纯逻辑外移、`install-shape` 合并当前未做；换来的是本卡不以新增 E2E 换覆盖——
  `test:e2e` 6/0、`test:entry` 3/0 的当期基线不被本卡挪动。
- **代价 = 客户端覆盖面靠逐件登记而不是全量直测**：`src/client` 36/59 件里只有 6 个纯逻辑件拿到直测，
  `.tsx`/hooks/entry/style/type-only/字典内部件进 `CLIENT_SMOKE_ONLY`/`TSX_SMOKE_ONLY` 并逐件写理由；
  换来的是 D51 判据不被放宽（改标题掩盖夹具缺件的路被否），也不对需要 DOM/浏览器的件强塞直测造成假红
  （红证 = 新增未测试 `src/client/*.ts` → `client-surface` 点名红）。
- **代价 = 夹具要与判据同源维护**：claim 夹具补 `review/readiness.json`、构造器住
  `checks/lib/harness/run-accept-fixture.ts`，`readinessOfSources` 一变夹具就得跟；换来的是
  `run-accept.e2e` 由 3 FAIL → ALL PASS，`run-accept-fixture.spec` 两例把「有声明 =
  declaration/PASS、缺声明 = missing/红」钉成两向判据。
- **代价 = 账本多一组要跟着资产改的字段**：每条 smoke 加 `cost`/`uniqueClaim`/`oracle`/`sunset` 与
  `lane`，退役或改判据都要同步；换来的是不必新建第二份台账（`smoke-registry` 已是 smoke 集合事实源），
  且 `smoke-oracle-surface` 的红证成立（删 oracle / 填不存在路径 / `none` 空理由 → 红）。
