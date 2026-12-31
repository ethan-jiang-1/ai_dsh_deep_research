# Agent Note: quick_factual 单源运行策略与 client-effect-wrap alias 门禁

Status: implemented

## Problem

2026-12-30 的运行期 quick 加固把“quick 类型”收窄成单一闭集：`critic=none && hitl2=none && claim_verification=off`。但 `protocol-schema.ts` 与 `team-assembly` / `question-patterns` 仍允许并指导 `critic=light|both`、`hitl2=review` 的 reviewed quick，真实 `research-workspace` quick run 也采用 `critic=both, hitl2=review, claim_verification=off`。结果是 schema 合法、canonical 的 quick 协议被 `run-policy` 判成 `protocol_conflict`，HITL2、present、freeze、schema-scan 与 MCP 全链误杀；`claim_verification=on` 的 quick 则可能被类型豁免吞掉。

同时，`client-effect-wrap` 只识别字面 `receiver.method(...)`，解构、`bind`、receiver alias、computed/optional 等写法可绕过；`checks/smoke/registry.json` 的 mutation 计数（32）与 `CURATED_MUTANTS` 实际值（40）漂移；README 仍残留 `0.4.28` 版本而当前发布线为 `0.5.0`（install-copies 已红）。

## Decision

1. **运行类型与审查义务分轴**（[run-policy.ts](../../../packages/deep-research-pack/src/lib/run/run-policy.ts)）：
   - quick 只由 `question.md` 的 `quick_factual` + approved protocol anchor 决定（approved + `effort.band=quick` + 与 `gates.hitl1` 一致的 approval + 合法 gates；无 protocol 的历史 quick 兼容保留）；deep/draft/损坏/非法 gates 仍 fail-closed 为 `protocol_conflict`。
   - `critic` / `claim_verification` 只派生 `EffectiveReviewPolicy`：`critic=none` 且 `claimPolicyOf=none` 才有 `reviewExempt`；`critic=light|report|claim|both` 要求 `review.md` + `review/readiness.json` PASS；`claim_verification=on` 需 claim-capable critic（`light` → `claims`，`claim|both` → `full`；`none|report` + `on` 由 schema/anchor fail-closed）。`gates.hitl2` 只作记录，HITL2 拍板记录始终强制。
   - `GATE_ENUMS` / `claimPolicyOf` 迁至 `run-policy.ts` 单源（`protocol-schema.ts` 重导出，仍无 shared→host 依赖/zod 泄漏）；Host guards、delivery-prereq、claim-coverage、verdict-audit、schema-scan、node-gate、MCP bundle-inspector / hitl-resolver / sdk-runner 全部消费同一份 `review` 义务。
2. **client-effect-wrap 升级为 alias-aware 语法分析核**（[client-effect-wrap.ts](../../../checks/lib/repo/client-effect-wrap.ts)）：按词法作用域解析 receiver alias、对象解构（含重命名/嵌套/rest）、方法引用、`.bind/.call/.apply`、简单赋值别名、静态 computed（含 `as const`）与可选链，并在声明遮蔽时清除继承绑定；统一落到 tracked surface 表。[`checks/verify/gates/b-pack.ts`](../../../checks/verify/gates/b-pack.ts) 只调用该核。显式盲区：`Reflect.get`、动态表达式 key、方法传入 helper/对象/数组、跨函数别名；不为了 `Reflect.get` 解析把线上合法 `dsh-seam` 判红。
3. **门禁自测与回归**：`gates-cases.ts` 新增 8 个 alias/绕过案例 + 2 个 valid/ordinary 对照；新增 `tests/checks/repo/client-effect-wrap.test.ts` + `tests/run/gates/run-policy.spec.ts`；guard/MCP/schema-scan/protocol tests 增 reviewed quick、claim on、reviewExempt 与 schema 交叉规则负控。
4. **文档与版本**：`docs/contracts/data-model.md` 固化 quick 运行类型/审查义务合同；`schema-scan-core` 过时注释、mutation 注册表与 `protocol_conflict` 归因文案同步；版本线升至 `0.5.1` 并重导出 `_dist`，修复 README 的 `0.4.28` 残留。
5. **满载下的假红收口**：`mcp/tests/unit/service-idempotency.spec.ts` 的墙钟断言改为“相对主动唤醒/超时”判定且保留真实余量（N19 从 AbortSignal 实发时刻计时；BUG-945 用 10s 轮询窗 + 5s 阈值；BUG-954 用 10s 等待窗 + 5s race；Wave F3b-1 用 10s wait / 5s 断言；BUG-1073 用 15s RPC timeout + 5s 断言；`waitForCondition` 默认 10s），使全量并发下不再把 CPU 调度延迟误报成实现回归。

## Alternatives considered

- **继续收窄闭集并改 skill 为“quick 不得有 critic”**：否决。真实 quick run、team-assembly 与 schema 都支持 reviewed quick；这会丢对抗审查并破坏既有包。
- **运行期直接调用完整 `validateProtocol`**：否决。当前 schema 对历史 quick bundle 的旧字段（如 `source_scope.domains` 路径、`output.length.unit=lines`）会报红；运行期锚点只验证 quick 身份和 gates 完整性，完整 schema 仍归 `protocol-audit` / `protocol_commit`。
- **用 TypeChecker / 数据流扩到 `Reflect.get`**：否决。当前 `dsh-seam.ts` 有合法的 `Reflect.get(scoped, 'on')` 同步通道，直接纳入会全仓基线 FAIL；改为文档化盲区，不用豁免名单掩盖。
- **为 alias 门禁新增独立 doctor/gate**：否决。扩展现有 `client-effect-wrap` 与 `client-effect-wrap` 案例表即可，避免治理尿布。

## Consequences

- reviewed quick 恢复 quick 类型并必须完成 Critic 审查；claim-capable quick 的 `claim_verification=on` 在 host/offline 审计中都不再被 quick 类型吞掉（`critic=none|report` 的无效组合由 schema/anchor 拒绝）；纯 quick 与无 protocol 历史 quick 行为保留。
- `schema-scan` / node-gate 对 reviewed quick 缺 review 不再给编制豁免；MCP 对 reviewed quick 缺 review 不再 `verified=true` / 自动定稿。
- alias 识别是 intraprocedural 语法解析；`Reflect.get`、动态 key、跨函数传递仍有盲区。历史 `drt_dsh-0.3.0-projection-api` 旧字段在 `protocol-audit` 仍可能红，但运行期 quick 不再因 `critic=both` 被误杀。
- `_dist` 版本线升至 `0.5.1`，README/贡献指南随版同步。

## Verification

- `pnpm build`、`node tools/release/export-dist.ts`（0.5.1 全绿、139 条目、source 指纹）。
- `pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm release:check`、`pnpm verify`（全部门禁绿）。
- `pnpm test`：全量 383 文件 / 3550 tests 通过（含新增 alias、quick policy、MCP、schema-scan、schema-claim 回归；满载下先暴露的 MCP 墙钟阈值假红已按上条收口后复跑绿）。
- `node checks/smoke/gates.e2e.ts --gate=client-effect-wrap`：12 个注入案例 + 2 个对照全绿。
- `node checks/smoke/run-accept.e2e.ts`：ALL PASS（协议强审/claim 契约/旧档伪造 gates/--require 等全链）。
- 真实 quick 样本：只读 probe 确认 reviewed quick 不再 `protocol_conflict`，reviewExempt/criticReview/claimPolicy 派生符合上表。

## Related

- 现行合同：[docs/contracts/data-model.md](../../../docs/contracts/data-model.md)
- 原 quick 运行期加固与先例：[preference-protocol-layer](../architecture/2026-11-11-preference-protocol-layer.md)
- 交付审查纪律：[reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md)
