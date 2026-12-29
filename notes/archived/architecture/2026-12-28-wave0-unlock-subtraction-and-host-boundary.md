# Agent Note: Wave 0 解开反减法锁、AST 深模块入口门、死代码清理与 HostToolBoundary

Status: implemented
Archived: 2026-12-30

## Problem

一轮采纳 `what-and-eval-not-how` 之后，二轮源码审计（见调研 [what-and-eval-not-how-round2](../../../_backlog/_archived/research/what-and-eval-not-how-round2/README.md) 与已结卡 [2026-12-28-wave0-unlock-subtraction-and-host-boundary](../../../_backlog/_archived/settled_issues/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)）实证发现四项阻塞结构减法与深模块收敛的问题：

1. **反减法锁阻挠「先减后加 / Replace-Don't-Layer」**：`test-surface.test.ts` 与 `client-surface.test.ts` 保留冗余逐文件直引断言；`navigability-contract.test.ts` 强制 `checks/README.md` 手抄 185 行 `checks/lib/` 逐文件与 `被谁消费` 双向 import 图镜像；`skill-golden` 对开发态 `.agents/skills/` 加字节哈希锁；`asset-ledger.test.ts` 将 `SELF_REFERENTIAL_BUDGET` 锁为刚性相等且下限偏高；`guard-ledger.test.ts` 无 `superseded` 终态，无法退役已被取代的逐卡绑定。
2. **缺乏深模块入口边界守卫**：`packages/deep-research-pack/src/` 声明 `internal/` 子目录后，没有静态守卫阻断外部生产代码、测试或符号链接穿透私有实现及模块内环依赖。
3. **死生产模块滞留**：`receipt-fold.ts`（原位于 pack `src/lib/run/`，122 行）已零生产消费，仅剩旧单测、`faces.json`、`i18n.spec.ts` 与类型逃逸基线残留。
4. **窄 Host 工具防线分散重复**：`evidence-tool.ts`、`review-readiness-tool.ts` 与 `research-tools.ts` 各自手抄日志前缀、errno 提取、YAML 标量防注入、调用方 preset/subagent/`cwd` 鉴权及继承前缀裁切逻辑。

## Decision

1. **解锁反减法锁并保留真防线**：
   - `tests/checks/test-infra/test-surface.test.ts` 删除冗余 `pack/src/lib` 直引断言，将 `checks/lib` 覆盖升级为传递静态可达性（防空下限 `>= 15`），复用共享 `.js` 回退助手并保留 `pack/src/**` 与 `mcp/src/**` 传递可达性；退役冗余 `tests/checks/test-infra/client-surface.test.ts`，在 `change-scope-route.ts` 改路由至 `test-surface.test.ts`。
   - `tests/checks/repo/navigability-contract.test.ts` 移除 `checks/README.md` 逐文件镜像 `checks/lib/` 与 `被谁消费` 列的锁，保留顶层目录与入口覆盖；清理 `docs/testing.md` 与 `checks/README.md` 对 `client-surface` 的残留引用。
   - `checks/lib/shared/skill-golden.ts` 与 `tests/checks/shared/skill-golden.test.ts` 仅锁定随包运行态 `presets/*/skills/*/SKILL.md`（15 件），开发态 `.agents/skills/` 在 `change-scope-route.ts` 分流至 `dev-skill-format` 与 `docs-consistency.test.ts`。
   - `tests/checks/test-infra/asset-ledger.test.ts` 将防空下限调至 `>= 80`，并将 `SELF_REFERENTIAL_BUDGET` 改为只降不升上界（`<= 38`）。
   - `tests/checks/test-infra/guard-ledger.test.ts` 新增 `superseded` 终态（强制 `guard === null`、`oracleType === 'none'`、在盘 `supersededBy` 与非空 `reason`，配齐全负控）；`tests/fixtures/guard-ledger/ledger.json` 将 `BUG-290`、`BUG-293` 转为 `superseded` 并指向 `checks/verify/gates/c-notes.ts`。
2. **新增零新依赖 AST 深模块入口门**：
   - 复用 `checks/lib/repo/client-domain-graph.ts#extractRelativeSpecifiers` 新增 [module-entrypoint-graph.ts](../../../checks/lib/repo/module-entrypoint-graph.ts) 与 `tests/checks/repo/module-entrypoint-graph.test.ts`，默认扫描 `packages/deep-research-pack/src`、`tests`、`mcp/tests`、`mcp/src`、`checks`、`tools`、`probes`（并在 `change-scope-route.ts` 对应分支全覆盖路由）。
   - 强制 `entrypoint-boundary-outside`、`tests-through-entrypoints`、`no-circular-deep-module`（有向循环旋转规范化，含自环）三规则：先过滤 `SKIP_DIRS` 再拦扫描目录内与入口根（`lstatSync`）的符号链接，并在 `resolveTargetRel` 剥离 `[?#]` 后缀且经 `realpathSync` 识别外部符号链接绕过 `internal/`。
3. **删除死模块 `receipt-fold.ts`**：
   - 移除已无生产消费的 `receipt-fold.ts` 与旧单测 `receipt-fold.spec.ts`，同步清理 `packages/deep-research-pack/src/lib/faces.json`、`tests/cockpit/shared/i18n.spec.ts` 与 `checks/type-escape-baseline.json`。
4. **沉淀并接入 `HostToolBoundary` 深模块**：
   - 新增 `packages/deep-research-pack/src/host/tool-tx.ts`，收拢 `logHostTool`、`errnoCodeOf`、`assertSafeYamlScalar`、`requireAuthorizedToolCaller`（安全校验缺失 `header` 与归一化缺失 `session.id`）、`readAuthorizedToolSession`（仅暴露经 `ownSessionEventsOf` 裁切后的 `ownEvents`，不含 `rawEvents`，并对 `readEvents()` 缺失返回兜底 `[]`），重导出 `commitFrozenFiles`。
   - 接入 `evidence-tool.ts`、`review-readiness-tool.ts` 与 `research-tools.ts`，保持既有 `[EV_*]`、`[RR_*]`、`[RT_*]` 错误码契约不变；新增零 `stubAs`、零类型强转契约测试 `tests/pack/contract/host-tool-boundary.spec.ts`；在 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md) RS6 指明共享正本位置。

## Alternatives considered

### Why not 引入 `dependency-cruiser` 替代自建 AST 入口门？

本仓已具备零新依赖的 TS AST 相对导入提取核 `client-domain-graph.ts#extractRelativeSpecifiers`；复用它新增毫秒级 `module-entrypoint-graph.ts` 既避免引入额外包与配置漂移，又原生支持本仓的符号链接 fail-loud、`realpathSync` 防绕过与 `SKIP_DIRS` 口径。

### Why not 把 `guard-ledger` 主键改成机制键？

沿用 [2026-12-09-guard-ledger-mechanism-key](../../rejected/process/2026-12-09-guard-ledger-mechanism-key.md) 否决结论，不改主键结构；仅增加严格校验的 `superseded` 终态（强制 `guard: null` 与 `oracleType: 'none'`），既允许退役被取代的逐卡绑定，又不虚增活跃守卫计数。

### Why not 在本轮一并完成大规模文档退役与运行态 Prompt 重构？

若反减法锁仍在场，大规模合并/删减会被旧直引断言、镜像锁和刚性账本反复拦截；先以小切口解除阻碍并立好深模块入口门与 `HostToolBoundary`，后续文档减负、目录重整与评测重建（登记在 [_backlog/triggers.md](../../../_backlog/triggers.md) 与调研目录）才有低摩擦落点。

## Consequences

- **所得**：深模块内部重构与删减不再被逐文件直引、双向镜像表、开发态技能哈希锁或刚性相等下限误杀；新增 `internal/` 子目录即自动受 AST 边界与零环守卫约束；窄 Host 工具防线收敛至单一正本且杜绝调用方绕过 `ownEvents` 裁切；死模块 `receipt-fold.ts` 彻底出树。
- **代价与残余边界**：`en-fold.ts`/`zh-fold.ts` 中 12 个未再消费的 `receipt*` i18n 键暂保留以维持向后兼容；`docs/testing.md`、`_backlog/methods/`、Tier-C L0 元门禁退役、`src/lib/run/` 重整、`stubAs` 迁移与真模型 Eval 重建不在本变更范围，继续由 [_backlog/triggers.md](../../../_backlog/triggers.md) 与二轮调研跟踪。

## Verification

- **双重反证与契约测试**：`tests/checks/repo/module-entrypoint-graph.test.ts` 覆盖真仓零违例及临时仓库 `Pass → Fail → Pass`（直导、`export *`、目录导入、`?raw`、反弹路径、测试直插 `internal/`、双节点环、自环、外部 symlink `realpath` 绕过、跳过目录内 symlink 放行与扫描目录/入口根 symlink fail-loud）；`tests/pack/contract/host-tool-boundary.spec.ts` 零 `stubAs` 覆盖 `errnoCodeOf`、`logHostTool`、`assertSafeYamlScalar`、`requireAuthorizedToolCaller`（含缺失 `id`/`header`、subagent、`cwd`）、`readAuthorizedToolSession`（无 `rawEvents` 与 `undefined` 返回兜底）与 `commitFrozenFiles` 回滚。
- **门禁与双轴审查**：经 Fresh-Context `Spec` / `Standards` 双轴独立审查并逐项闭环上述边界加固（移除 `rawEvents`、补 `header`/`id`/`?? []` 防御、`realpathSync` 与 `SKIP_DIRS` 序、`tools`/`probes` 与 `change-scope-route` 扩域、`superseded` 强制 `guard: null`/`oracleType: 'none'` 及残留文档/注释清理）。未跑面：`preset.e2e`、`client-load.entry`（本次未改动运行态 preset 或 client 逻辑）；最终树上的 `verify.ts`、四工程 Vitest、`typecheck:noemit`、`lint:type-aware`、`lint`、`dup`、`release:check` 在收口阶段全量执行。
