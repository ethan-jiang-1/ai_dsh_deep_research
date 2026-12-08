# Agent Note: 质量工程架构升级（v2）——真类型契约、真 DSH 运行时夹具、全仓共享原语与资产再平衡

Status: implemented

## Problem

截至 2026-12-05，本仓产品代码已演进为 88.5% 富客户端 + 状态投影插件，但在 2026-12-03 至 12-05 经六波探索性测试仍连续漏出 **205 处真实缺陷**（`EXP-001..074` 74 项 + `90ffac42` 6 项 + `BUG-515..639` 125 项，含 2 P0、116 P1）。实证解剖定位出五类结构性盲区：

1. **执行面与依赖闭包断档**：`packDepsIssues` 缺席 L0 `verify` 与 Push CI 产物闭包（放行 P0 `BUG-608`）；`pre-commit` 客户端路由 `tests/cockpit/client/*.spec.mjs` 漏跑 7 个子目录；`host-health.mjs` 仅因常态 `load/cpu > 1.5` 预检早退令 `client-load.entry` 本机连续 `NOT-RUN`。
2. **影子契约制造机**：`packages/deep-research-pack/src/` 散落 125 处 AST 类型逃逸（`as unknown as` / `as any` / 匿名对象字面量强转），`tests/cockpit/` 未纳入类型检查面且大量使用手写 Stub（虚构 `layout.activePanelId`、扁平假 `tool/result`、无重入保护假 `SessionStore`），同时 `asset-ledger.mjs` 的 `prodImports.length >= 2` 捷径虚高了 `canonical` 指标。
3. **同类结构缺陷跨文件连环复发**：BOM 剥离、`.md` 大小写、跨进程原子锁与跨面板共享态（`selectedWorkspacePath`、`archivedSessionIds`、`deliveredPath`、`hubLeaveGuard`）缺全仓编译器级禁绕过守卫与单一所有者。
4. **有状态交互机与慢资产失衡**：方法库写操作队列、终稿多产物中止加载、跨面板快捷键/离页守卫、Host 活/冷标题恢复缺交错序列属性覆盖；L0 门禁 77% 集中于文档/元数据外围层。

## Decision

建立第二代质量工程架构（M0–M4），在不推高总验证维护税且严格保持 `vendor/dsh/` 零改动的前提下，完成五项结构性升级：

1. **止血执行断档与诚实仪表盘（M0）**：
   - 将 `pack-deps` 升格进 L0 [b-pack.mjs](../../../checks/verify/gates/b-pack.mjs)（源码静态扫描 + 构建后 `lib/` 产物闭包双态），并在 [.github/workflows/ci.yml](../../../.github/workflows/ci.yml) `typecheck` job `pnpm build` 后加跑 built 闭包门禁（负控案例 `pack-deps-client-inject-missing` 登记于 [gates-cases.mjs](../../../checks/lib/harness/gates-cases.mjs)）。
   - 修复 [change-scope-route.mjs](../../../checks/lib/harness/change-scope-route.mjs) 客户端路由为 `tests/cockpit/client/**/*.spec.mjs` 并并入 `pack-deps`。
   - 校准 [asset-ledger.mjs](../../../checks/lib/test-infra/asset-ledger.mjs) 去除 `prodImports.length >= 2` 虚高捷径，重生成 `asset-ledger` 与 `guard-ledger` 对账。
   - 新增 `pnpm test:coverage:src`（[src-coverage.mjs](../../../tools/test/src-coverage.mjs)）提供 `packages/deep-research-pack/src/**` per-file 覆盖率诊断雷达（不设盲目百分比硬红线）。
   - 重校 [host-health.mjs](../../../checks/lib/harness/host-health.mjs) 与 [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs)：启动前仅在真实 OOM 风险（`freeMB < minFreeMB` 或未知）时早退，高负载+充裕内存只告警并继续实跑真浏览器。

2. **编译器语义墙与受审 DSH 防腐缝层（M1）**：
   - 建立唯一受审防腐缝 [src/client/contract/dsh-seam.ts](../../../packages/deep-research-pack/src/client/contract/dsh-seam.ts) 与 [src/host/dsh-seam.ts](../../../packages/deep-research-pack/src/host/dsh-seam.ts)，并在 [src/lib/shared/text-fold.ts](../../../packages/deep-research-pack/src/lib/shared/text-fold.ts) 提供共享 `asRecord` / `hasMdExtension` 守卫。
   - 首批收口 `final-target.ts`、`health.ts`、`tool-card.ts`、`research-turn.ts`、`StartCard.tsx`、`research-sidebar-wiring.ts`、`client/index.ts`、`src/index.ts` 等返修热点，将 `src/` 非缝层 AST 类型逃逸从 **125 处降至 66 处（-47.2%）**，并以 [type-escape-baseline.json](../../../checks/type-escape-baseline.json) 锁死只降不升（新文件与增量 0 容忍；两份 seam 分别有界封顶 `6 / 7`）。
   - 在 [semantic-guardrails.test.mjs](../../../tests/checks/repo/semantic-guardrails.test.ts) 新增四条真实 `ts.TypeChecker` 语义规则与虚拟程序负控：类型逃逸棘轮、禁绕过 BOM-safe 读 JSON、禁裸 `.endsWith('.md')`（覆盖 `src/` 与 `checks/lib/gates/`）、跨进程文件锁双正本契约；规则上线当场捕获并修复 5 处真实兄弟缺陷（`src/method-library-io.ts` 缺 `stripBom` 及 `checks/lib/gates/` 4 处大小写敏感 `.endsWith('.md')`）。

3. **成功之坑：真 DSH 运行时夹具与客户端测试类型棘轮（M2）**：
   - 沉淀两套严格类型化、零 `layering` 违规的真运行时夹具：[dsh-client-bench-helpers.ts](../../../tests/cockpit/dsh-client-bench-helpers.ts)（一步装配真实 `Context` / `LocaleRuntime` / `SlotRegistry` / `LayoutController` + `createLayoutStore` / `SidebarRightTabRegistry`）与 [dsh-host-bench-helpers.ts](../../../tests/pack/dsh-host-bench-helpers.ts)（一步装配真实 `SessionStore` / `SessionProjectionRegistry` / `SessionTitleService` + 经 `vendor/dsh/packages/session/session-format-v0-to-v1` `assertReleasedPayloadSemantics` 实时校验的规范 wire 事件构造器），两件均登记进 `asset-ledger` `CANONICAL_LIBS`。
   - 新增 `tsconfig.tests-client.json` 与客户端 checkJs 棘轮 `checks/checkjs-client-baseline.json`（复用 `checks/lib/test-infra/checkjs-ratchet.mjs` 与 `tests/checks/test-infra/tests-typecheck.test.mjs`，新文件 0 诊断），清偿 D62 留待另轮的 `tests/cockpit` 类型面欠账。
   - 将最高发假绿的三套代表测试（[research-sidebar.spec.mjs](../../../tests/cockpit/client/research-sidebar.spec.ts)、[health.spec.mjs](../../../tests/cockpit/lib/run/health.spec.ts)、[host-session-titles.spec.mjs](../../../tests/pack/contract/host-session-titles.spec.ts)）迁至新夹具，删除 `dsh-seam.ts` 中的历史 `LegacyLayoutPanelFallback` 与 175 行重复手工 Stub 样板。

4. **有状态属性测试、跨面板共享态单一所有者与薄浏览器闭环（M3）**：
   - 复用既有 `fast-check` 在 `pnpm test` 毫秒~秒级车道新增 4 套核心有状态交错属性测试：[method-library-state-machine.spec.mjs](../../../tests/cockpit/client/method-library/method-library-state-machine.spec.ts)、[final-loading-state-machine.spec.mjs](../../../tests/cockpit/client/research-final/final-loading-state-machine.spec.ts)、[cross-panel-state-machine.spec.mjs](../../../tests/cockpit/client/cross-panel-state-machine.spec.ts)、[host-title-state-machine.spec.mjs](../../../tests/pack/contract/host-title-state-machine.spec.ts)。
   - 建立 [cross-panel-state.ts](../../../packages/deep-research-pack/src/client/contract/cross-panel-state.ts) 统一收口 `selectedWorkspacePath` 归一与收敛、`archivedSessionIds` 集合派生与 `deliveredPath` 判定，消除 `ResearchHubPanel` / `ResearchSidebarBrowser` / `StartCard` / `ResearchHeaderPill` 的分散副本。
   - 实跑核验 `fetch-fallback.e2e.mjs`（3/3 PASS）与 `stream-fault.e2e.mjs`（4/4 PASS）均健康在线；审阅 `smoke-cost-budget` 既有 `dev-only` 边界，保留 `product-boot` / `cockpit-locale` / `channel-start` 入口护栏不删弱，并在 [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs) 无条件校验 Hub「返回对话」退出闭环，`smoke-cost-budget` 保持只降不升。

5. **制度内化与反官僚红线（M4）**：
   - 将「原生表面替换 Parity 清单」「高风险薄片合入前独立上下文探索」「修 Bug 兄弟调用点全仓清零」「四条反虚荣北极星指标」与「冻结新增纯文档/元数据 L0 门禁」写入 [docs/testing.md](../../../docs/testing.md#quality-architecture-v2)、[docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)、[exploratory-verification](../../../.agents/skills/exploratory-verification/SKILL.md) 与 [bug-to-fix.md](../../../_backlog/methods/bug-to-fix.md)。

## Alternatives considered

1. **继续按 BUG 补无类型 hand-mock 单测与新增慢速 Playwright E2E**：无法消灭影子契约假绿与跨文件同类复发，且会进一步推高 2.6× 测试维护税与 CI 时长；违背 D60/D61 宪章，否决。
2. **把 `tests/cockpit/` 与 `tests/pack/` 全面改为 `.spec.ts` 扩展名**：本仓 `package.json`、`layering.test.mjs`、`test-placement.mjs`、`pack-mirror.test.mjs`、`test-lanes.test.mjs` 与 `asset-ledger.mjs` 均强绑定 `*.spec.mjs` 发现面；改后缀会引发大面积无收益路径重构。采用 `tsconfig.tests-client.json` + 客户端 checkJs 棘轮（新文件 0 诊断）+ 强类型 `-helpers.ts` 夹具以最小改动面获得同等编译期真约束。
3. **重写 L0 gate registry 或引入 Vitest / 强制百分比覆盖率硬门槛**：分别与既有否决件 [gate-registry 否决](../../rejected/process/2026-10-23-gate-registry.md) 与 [floor-gates 否决](../../rejected/process/2026-09-24-floor-gates.md) 冲突，否决。

## Verification

### 五项历史真回归 L0 重放红→绿证明

| 历史回归 | 临时注入变异 | L0 拦截命令 | 红证 | 还原绿证 |
|---|---|---|---|---|
| `BUG-608` | 删 `packages/deep-research-pack/package.json` 的 `@deepseek-ai/dsh-client-ui-slots` | `node checks/verify/verify.mjs --only=pack-deps` | exit 1（`FAIL pack-deps` 点名缺失 peerDependency） | exit 0 |
| `BUG-613` | `src/client/contract/dsh-seam.ts` 改读不存在的 `layout.activePanelId` | `node --import tsx/esm ... --test tests/cockpit/client/research-sidebar.spec.ts` | exit 1（真实 `LayoutController` 下 `BUG-532/533/613` 失败） | exit 0 |
| `BUG-599` | `src/lib/run/health.ts` 去掉嵌套 `blockIsError` 判定 | `node --import tsx/esm --test tests/cockpit/lib/run/health.spec.ts` | exit 1（`assertReleasedPayloadSemantics` 规范事件用例失败） | exit 0 |
| `BUG-631` | `src/index.ts` 把 `turn/end` 回调改回同步执行 | `node --import tsx/esm --test tests/pack/contract/host-session-titles.spec.ts` | exit 1（真实 `SessionStore` 重入异常失败） | exit 0 |
| `BUG-606` | `src/lib/run/evidence-card.ts` 注入裸 `.endsWith('.md')` | `node --test tests/checks/repo/semantic-guardrails.test.ts` | exit 1（`caseSensitiveMdExt` 报错） | exit 0 |

### 四条反虚荣北极星指标实测前后对比

| 北极星指标 | 升级前（2026-12-05 基线） | 升级后（M0–M4 实测） | 判据与载体 |
|---|---|---|---|
| `src/` 非缝层 AST 类型逃逸数 | 125 处（正则口径 170 处） | **66 处（-47.2%）** + 两处受审 seam 有界封顶（6 / 7） | [type-escape-baseline.json](../../../checks/type-escape-baseline.json)（新文件/增量 0 容忍） |
| 真 `vendor/dsh` 原语测试占比 | client `6/50`（12.0%）；`asset-ledger` 虚高 `canonical=193` | client **`9/53`（17.0%）**、pack `10/41`（24.4%）；校准后 `canonical 164 → 168` | [asset-ledger/ledger.json](../../../tests/fixtures/asset-ledger/ledger.json) + 两套真运行时夹具 |
| `src/**` per-file 覆盖率雷达与有状态属性覆盖 | 无 per-file 雷达；0 套高危状态机交错属性测试 | `pnpm test:coverage:src` 覆盖 **167 文件**（同时列出磁盘未导入文件；均线 97.28% / 分支 87.45%，点名 2 处 `<50%` 文件）；**4 套** `fast-check` 状态机套件全进 `pnpm test`（~5.5s 零 flake） | [src-coverage.mjs](../../../tools/test/src-coverage.mjs) + 4 份 `*-state-machine.spec.mjs` |
| 验证体量效率比与慢资产预算 | `smoke-cost-budget` 11 slow；`client-load` 常态 `NOT-RUN` | TS-only 口径 `LOC(tests+checks)/LOC(src) = 91,365 / 34,770 = 2.63`（对比基线 `40,288` 含 CSS/JSON/YAML）；冻结文档 L0 门禁；`smoke-cost-budget` 守住 `required=1≤3 / nightly=12≤13 / slow=11≤11`；`client-load.entry --seed` 在 `load/cpu>4` 本机实跑 **PASS**，且收紧 `isHostUnhealthyVerdict` 防止高 CPU 内存充足时静默吞红 | [smoke-cost-budget.test.mjs](../../../tests/checks/test-infra/smoke-cost-budget.test.ts) + [host-health.mjs](../../../checks/lib/harness/host-health.mjs) |

### 独立上下文交付对抗评审与同批闭环修补

交付前由独立上下文评审子代理按 [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 逐面审计，发现 5 处真实 Blocker 与 5 项加固建议，均在交付前同批修补并复验全绿：
1. **Fresh-clone / CI `keyless` 零 `vendor/dsh/**/lib/` 依赖**：`tsconfig.tests-client.json` 改为直承 `./vendor/dsh/tsconfig.base.client.json` 保留 vendor 源码 `paths`，并新增无 `include`/`files` 限制的 `tsconfig.tsx.json` 统一 `TSX_TSCONFIG_PATH` 运行期门面（让包内与 `vendor/dsh` `.tsx` 均按 `react-jsx` 直达源码），同时将 `session-title` 导入全量切向 `src/`，实证 `import.meta.resolve` 零 `/lib/`。
2. **`turn/end` 已关闭会话守卫回归**：将 `getLiveHostSession` 修正为 `isLiveHostSession`（无 `sessions.get` 回退 `true`，有则核对 `registry.get(id) === session`），补加同步注销会话回归用例。
3. **`pack-deps` 词法级扫描**：以零外部依赖的 `tokenizeJs` 替换正则 `runtimeExternalImportsOf`，消灭 `export type ... \n import ...` 跨语句误吞与字符串误报，并补 4 项单测。
4. **`host-health` 防高 CPU 静默吞红 & `client-load` 必检**：`isHostUnhealthyVerdict` 要求 `connectionDeath || pageLost || memoryExhausted`，避免充裕内存高 CPU 下产品断言失败被吞成 `NOT-RUN`；`client-load.entry.mjs` 无条件断言 Hub「返回对话」按钮在场并点击验证退出主面板（当场抓出原正则误写「回到对话」导致静默跳过的缺口）。
5. **消除伪属性步骤与兄弟漏洞**：`cross-panel-state-machine.spec.mjs` 改为真实点击侧栏 DOM 完成归档与还原并断言非空执行；修补 `src/startup/settings.ts` 缺 `stripBom` 兄弟漏洞并升级 Rule 8 捕获两行 `readFileSync → JSON.parse`。

### 全量验证命令记录

- `pnpm build && pnpm docs:gen && pnpm docs:check` — PASS（client bundle 114ms，host 18 文件 138ms）
- `pnpm typecheck && pnpm lint` — PASS（0 TS errors，0 oxlint errors / 0 warnings on 730 files）
- `pnpm verify` — PASS（含新增 `pack-deps` 门禁与 `vendor-clean` 绿）
- `pnpm test`（`test:spec` + `test:checks`）— PASS（0 fail / 0 skip）
- `pnpm test:vendor` — PASS
- `node checks/smoke/gates.e2e.mjs --gate=pack-deps` — PASS（`BUG-608` 注入反证红→绿）
- `node --import tsx/esm checks/smoke/fetch-fallback.e2e.mjs`（3/3 PASS）· `node --import tsx/esm checks/smoke/stream-fault.e2e.mjs`（4/4 PASS）
- `source tools/env.sh && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109` — PASS（真实 Chromium 装配全绿，零 `pageerror` / 零 `console.error`）

## Consequences

- 后续所有新增 `src/` 代码若引入匿名类型强转、裸 `JSON.parse(readFileSync(...))` 或大小写敏感 `.endsWith('.md')`，均在本地 `pre-commit` 与 CI 秒级阻断；跨 DSH 服务边界的少量适配必须收口到 `src/{client,host}/dsh-seam.ts` 并附逐行理由。
- 后续所有新增 `tests/cockpit/**` 客户端测试均由 `tsconfig.tests-client.json` 强制要求零诊断，默认优先挂载 `dsh-client-bench-helpers.ts` / `dsh-host-bench-helpers.ts` 而不是手写影子 Stub。
- 两套基线文件（`checks/type-escape-baseline.json`、`checks/checkjs-client-baseline.json`）皆为只降不升棘轮，存量清零后即退役基线文件。
- 纯文档/元数据类 L0 门禁进入冻结态；高风险薄片（>500 净增行 / 原生表面替换 / Host 生命周期）合入前由独立上下文子代理执行轻量对抗探索。

## Related

- 活合同锚点：[docs/testing.md](../../../docs/testing.md#quality-architecture-v2) · [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) · [exploratory-verification](../../../.agents/skills/exploratory-verification/SKILL.md)
- 需求卡（已结归档）：[2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md](../../../_backlog/_archived/settled_issues/2026-12-05-quality-architecture-v2-typed-seams-and-rebalance.md)
- 调研背景（已归档）：[exploratory-bug-escape-postmortem](../../../_backlog/_archived/research/exploratory-bug-escape-postmortem/README.md)
- 既有前序决策：[D60 E2E 雷达与 DSH 原语下沉](2026-11-29-e2e-as-radar-dsh-native-assets.md) · [D61 评测与规则代谢](2026-11-29-agent-eval-and-harness-evolution.md) · [D62 测试策略 gap 收口](2026-11-30-dsh-test-strategy-gap-closure.md)
- 后续局部取代：测试运行时与校验口径（Vitest 4 + 严格 `.ts`/`.tsx`，取代保留 `node:test` / 局部 `tsc` 的阶段安排）见 [ts-02 测试树收敛 Vitest 4 Note](./2026-12-07-ts-02-tests-vitest-convergence.md)
- 否决边界核对：[gate-registry 否决](../../rejected/process/2026-10-23-gate-registry.md) · [floor-gates 否决](../../rejected/process/2026-09-24-floor-gates.md)
