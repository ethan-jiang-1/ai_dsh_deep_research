# Agent Note: 落地 DSH 0.2.2 原生开发、观测与测试「五件套」

Status: implemented

## Problem

本仓将 `vendor/dsh` 升级至 `dsh-v0.2.2-rc.5`（`9c2670d3bc`，较旧钉位 `b830ec95` 跨越大量测试与观测基建升级）后，回溯历史逃逸缺陷（含 P0 级崩溃/锁死/挂载回归与大批 P1 级浏览器与 Host 边界缺陷）暴露出五处持续性盲区：

1. **运行现场排障盲区**：开发通道未接入 DSH 0.2.2 原生实验观测栈；`live-incident` 未采集 `$DSH_HOME/logs/startup-*.log` 的失活插件与缺失服务摘要；`run-trajectory` 仅有终端投影，缺少复用原生导出的可读 Markdown 复盘稿。
2. **浏览器冒烟静默漏网**：Chromium 冒烟只拦 `pageerror`，放过 `web boot: warning` / `connection lost` / `gap repair` / `discontinuous` 四类致命 `console.warn`；未验证窗口拖拽区不吞交互控件、未覆盖 `/api/remote.mux` 断连保草稿、未固定浏览器日历时钟；`scrubbedEnv` 未清洗大小写 `*_PROXY` 环境变量。
3. **Host 夹具停留在 V1 线协议且缺工具流水线 / KV-Cache 守卫**：`dsh-host-bench-helpers.ts` 仍依赖 `session-format-v0-to-v1`（上线切换到 V4 `session-format-catalog` 当场捕获并修复了 `packages/deep-research-pack/src/lib/run/health.ts` 漏读原生 V4 `role: 'tool'` `message.isError === true` 的真实生产缺陷）；`guards/`、`method-library-tool` 与多步 KV-Cache 前缀稳定性缺零 Vitest 的真实 `AgentLoop` 契约守卫。
4. **崩溃恢复、冷子会话与在飞流中断长期缺秒级离线验证**：缺乏基于真实 `JsonlSessionPersistence` 的程序化崩溃种盘恢复、基于 `@deepseek-ai/dsh-llm-replay` 外科覆写（`patches` / `hang+readyFile` / `{{fromRequest:<regex>}}` / `childFiles` / `assertConsumed()`）的脚本完整性验证，以及零 `sleep` 的 Cordis `llm/stream` `{ prepend: true }` 冻结屏障。
5. **打包产物与源码测试脱节**：既有 `browser-plugin.spec.mjs` 直接导入 TypeScript 源码，不覆盖真实编译产物 `lib/client.js` 经 `ClientModuleSystem` 加载的外部依赖闭包与 classic-script 求值；语言矩阵未覆盖上游全部发货语种；缺少上游已落地的插件入口导出面与顶层 `await` 静态防线。

## Decision

在严守 `vendor/dsh/` 零改动、测试运行器保持 Node 原生 `node:test` + `tsx`（不引入 Vitest）、不增加慢冒烟总数、不新增纯文档 L0 门禁、新测试件全部 `checkJs` 零诊断的边界下，按三批落地 DSH 0.2.2 原生「五件套」：

1. **Batch 1 — 现场观测与浏览器韧性（件 ① + 件 ②）**：
   - [tools/channel/boot-run-body.sh](../../../tools/channel/boot-run-body.sh)、[tools/channel/run-driver.mjs](../../../tools/channel/run-driver.mjs)、[checks/lib/channel/run-channel.mjs](../../../checks/lib/channel/run-channel.mjs) 与 [checks/lib/channel/channel-cache.mjs](../../../checks/lib/channel/channel-cache.mjs)：增加 opt-in `--inspector` / `DSH_DEV_INSPECTOR=1`（默认关、独立缓存键），按需在 dev overlay 挂载 `@deepseek-ai/dsh-experimental-inspector`、`@deepseek-ai/dsh-experimental-session-inspector` 与 `@deepseek-ai/dsh-experimental-client-ui-stats`。
   - [checks/lib/analyze/live-incident-core.mjs](../../../checks/lib/analyze/live-incident-core.mjs) 与 [probes/analyze/live-incident.mjs](../../../probes/analyze/live-incident.mjs)：扫描并脱敏摘要最近 `$DSH_HOME/logs/startup-*.log`（提取 `inactivePlugins` 与 `missingServices`）。
   - [probes/analyze/run-trajectory.mjs](../../../probes/analyze/run-trajectory.mjs)：增加 `--markdown` 复用原生 `formatSessionMarkdown` 输出可读复盘稿。
   - [checks/lib/harness/browser-tripwire.mjs](../../../checks/lib/harness/browser-tripwire.mjs)、[checks/lib/harness/playwright.mjs](../../../checks/lib/harness/playwright.mjs)、[checks/smoke/client-load-resilience.support.mjs](../../../checks/smoke/client-load-resilience.support.mjs) 与 5 支 Chromium 冒烟：全面接入 `attachConsoleTripwire`（四重 `console.warn` 绊线 + reload 豁免，由 [test-lanes.test.mjs](../../../tests/checks/shared/test-lanes.test.ts) 机械守卫）、`pinBrowserClock`、上游 `window-drag/regions.ts` `isDraggableAt` 拖拽区抽检、`page.routeWebSocket` 断连恢复，以及 [checks/lib/shared/env.mjs](../../../checks/lib/shared/env.mjs) 清洗 8 个大小写 `*_PROXY` 变量。
2. **Batch 2 — Host 工具流水线、V4 线协议与崩溃/回放底座（件 ③ + 件 ④）**：
   - [tests/pack/dsh-host-bench-helpers.ts](../../../tests/pack/dsh-host-bench-helpers.ts)：升级至原生 V4 `sessionFormatCatalog.encodeCurrentEvent` 并移除旧 `session-format-v0-to-v1` 依赖；当场暴露并修复 [packages/deep-research-pack/src/lib/run/health.ts](../../../packages/deep-research-pack/src/lib/run/health.ts) 漏读原生 V4 `message.isError === true` 的真实缺陷（并保持历史 V1/V3 嵌套块向后兼容）。
   - [tests/pack/contract/host-tool-pipeline.spec.ts](../../../tests/pack/contract/host-tool-pipeline.spec.ts) 与 [checks/smoke/l4-lite.e2e.mjs](../../../checks/smoke/l4-lite.e2e.mjs)：直接复用 `@deepseek-ai/dsh-tool-testkit` + `@deepseek-ai/dsh-agent-loop-testkit` + 真实 `AgentLoop`，验证 `guards/` 单调拦截、post-execute 修法上下文、`method-library-tool` 所有权、异常隔离与 `expectPrefixExtension` KV-Cache 前缀单调性；在 `l4-lite.e2e.mjs` 增加 `scout` 第 2+ 步 `cacheReadTokens > 0` 断言。
   - [tests/run/harness/crash-recovery-replay.spec.ts](../../../tests/run/harness/crash-recovery-replay.spec.ts)：复用真实 `JsonlSessionPersistence` 播种崩溃 `tool/call` 与父子冷会话 `subagent/catalog`，验证 `agentLoop.resume` 合成恢复、只读冷盘发现、`installLlmReplay` 外科覆写（`patches` / `hang+readyFile` / `{{fromRequest:<regex>}}` / `childFiles` / `assertConsumed()` 负控）与 Cordis `llm/stream` `{ prepend: true }` 零 `sleep` 冻结屏障。
3. **Batch 3 — 编译产物级整壳装配、全语种矩阵与入口 AST 护栏（件 ⑤）**：
   - [tests/cockpit/client/assembled-client-boot.spec.ts](../../../tests/cockpit/client/assembled-client-boot.spec.ts)：经真实 `createClientModuleSystem`（`window.__ModuleLoader__`）加载真实编译产物 `packages/deep-research-pack/lib/client.js` + `RemoteMock`，验证外部依赖闭包、导出形态、零 `web boot: warning`、全员激活、HMR 洁净卸载与重载（附未声明 `require('node:fs')` 负控）。
   - [tests/cockpit/client/host-capability-matrix.spec.ts](../../../tests/cockpit/client/host-capability-matrix.spec.ts)：引入上游 `SHIPPED_LOCALE_IDS`（全部 8 语种）与 `localeTokens` / `hasInvisibleLocaleCharacters`，校验真实 `LocaleRuntime` 全语种回退及全字典占位符与不可见字符守卫。
   - [tests/checks/repo/semantic-guardrails.test.ts](../../../tests/checks/repo/semantic-guardrails.test.ts)：并入「函数插件入口禁多余运行时值导出与 `default` 导出」（棘轮式清偿表，对齐上游 `verify-plugin-entry-exports.ts`）与「全 `src/` 禁模块顶层 `await` / `for await` / `await using`」（对齐上游 `verify-no-top-level-await.ts`）并附虚拟程序负控。
4. **Batch 4 — 探索测试与探针实战顺滑度补齐（第三轮 UI/UX 探索后收口）**：
   - [tests/cockpit/client-dom-helpers.ts](../../../tests/cockpit/client-dom-helpers.ts)：`installClientDom()` 在 `win.Node.prototype` 安装幂等 `[Symbol.for('nodejs.util.inspect.custom')]` 紧凑标签格式器，根治 Node 24 + JSDOM `assert.equal(el, null)` 失败时的 ~57s 递归展开卡顿（降至 `<10ms`，保持 helper 文件零断言）。
   - [checks/lib/harness/browser-tripwire.mjs](../../../checks/lib/harness/browser-tripwire.mjs) 与 [checks/lib/harness/playwright.mjs](../../../checks/lib/harness/playwright.mjs)：`recordConsole` 同步采集 `location.url`，`createConsoleTripwire` / `attachConsoleTripwire` 支持 opt-in `{ ignoreConsoleError }` 并将命中项显式记账至 `ignoredConsoleErrors`（默认零过滤），导出 `isExpectedNonGitChanges404` 仅精准放行非 git 种子工作区的 `/api/changes.summary?` 404。
   - [checks/lib/analyze/live-incident-core.mjs](../../../checks/lib/analyze/live-incident-core.mjs) 与 [probes/analyze/live-incident.mjs](../../../probes/analyze/live-incident.mjs)：新增 `resolveIncidentScope`（仅传 `--home` 且未传 `--state` 时 `stateScoped=false`/`stateDir=null`，绝不串台读取默认 `runtime/smoke-workspace`，不存在 `--home` 必 `exit 2`）与确定性顶层 `summarizeLiveIncident`（向后兼容原 JSON 字段）。
   - [checks/lib/harness/exploratory-overlay.mjs](../../../checks/lib/harness/exploratory-overlay.mjs) 与 [checks/lib/harness/exploratory-session.mjs](../../../checks/lib/harness/exploratory-session.mjs)：收口 `buildExploratoryOverlay`（与 `boot-run-body.sh` 双向对账三合一 `--inspector` 观测栈、`allowMutableLocale` 精准剥离顶层 `- id: locale` 并在缺失时 fail-loud）、`runExploratoryLifecycle`（异常路径 100% `closeBrowser → stopServer → reclaimPort`）与 `withExploratorySession`（将 ~80 行探索样板压缩至 ≤30 行调用）。

## Alternatives considered

1. **全仓迁至 Vitest 以直接导入上游 `apps/web/tests/assembled-boot.ts` 与 `dsh-session-snapshot`**：会引入第二套测试运行器并破坏 `layering` / `test-lanes` / `package.json` 既有 `node:test` 体系，收益远不及零 Vitest 精简复用；否决。
2. **接入 OpenTelemetry / 外置可观测基础设施或新增更多慢速 Playwright E2E 脚本**：违背「零新重包」与 `smoke-cost-budget` 只降不升原则，且排障与回归重心应压在毫秒~秒级 `tests/` 与既有冒烟入口；否决。
3. **继续保留 V1 `session-format-v0-to-v1` 与手写扁平事件构造器**：直接放过了 `health.ts` 对 V4 一等 `role: 'tool'` `message.isError` 的漏读，已实证不可取；直接替换为 V4 `sessionFormatCatalog.encodeCurrentEvent`。

## Consequences

- **正向收益**：全部五类高发历史缺陷面（现场失活插件与启动诊断、浏览器静默 `console.warn` 与拖拽区/断连退化、Host V4 线协议/工具守卫/KV-Cache 前缀漂移、崩溃恢复/冷子会话/回放脚本漏消费、编译产物 `lib/client.js` 外部依赖闭包与插件入口导出/顶层 `await`）均获得秒级离线或既有冒烟级机械拦截，不新增任何慢冒烟脚本、不引入 Vitest 或第三方重包。
- **维护约束**：`LEGACY_PLUGIN_ENTRY_EXPORTS` 棘轮只缩不增，后续移除 `content/index.ts` 或 `startup/index.ts` 的历史辅助导出时须同 diff 删行；任何新增 Chromium `*.entry.mjs` 均须挂接 `attachConsoleTripwire`（由 `test-lanes.test.mjs` 把守）。

## Verification

- **真实红→绿收获**：升级 `dsh-host-bench-helpers.ts` 至 V4 `sessionFormatCatalog.encodeCurrentEvent` 后，`tests/cockpit/lib/run/health.spec.ts` 立即转红，暴露 `packages/deep-research-pack/src/lib/run/health.ts` 漏读原生 V4 `message.isError === true`；修复后 27/27 全绿。
- **逐批独立负控**：
  - Batch 1：`browser-tripwire.spec.mjs` 验证四重绊线与 reload 豁免；`env-credentials.spec.mjs` 验证 8 代理变量清洗；`live-incident-core.spec.mjs` 验证 `startup-*.log` 脱敏解析；`run-trajectory.spec.mjs` 验证 `formatSessionMarkdown`；`run-driver-contract.spec.mjs` 验证 `--inspector` 开关与缓存隔离。
  - Batch 2：`host-tool-pipeline.spec.mjs` 验证 V1 包装块与错位 `error` 拒收、Critic/present 前置硬拦、KV-Cache 前缀扩展与异常隔离；`crash-recovery-replay.spec.mjs` 验证未消费回放脚本 `assertConsumed()` 必红与流中屏障。
  - Batch 3：`assembled-client-boot.spec.mjs` 验证未声明 `require('node:fs')` 必红；`host-capability-matrix.spec.mjs` 验证 8 语种全集与字典护栏；`semantic-guardrails.test.mjs` 虚拟程序负控验证入口多余导出、`default` 导出与顶层 `await` 必红。
  - Batch 4：`ui-perturbation-contract.spec.mjs` 验证 JSDOM 失败检查 `<500ms`（实测 `<10ms`）；`browser-tripwire.spec.mjs` 验证默认严格 + opt-in 仅放行 `/api/changes.summary?` 404 并记入 `ignoredConsoleErrors`；`live-incident-core.spec.mjs` 验证独立 `--home` 作用域隔离与 `summarizeLiveIncident` 全故障面翻 `healthy=false`；`exploratory-overlay.spec.mjs` 验证与 `boot-run-body.sh` 双向对账、合法 YAML 组装与五路径 `finally` 资源释放；真实 Chromium 29 行探索脚本 12s 全绿实证 `bootstrapStatus=200`、`统计` 等观测页签共存、动态切 `en`/`ja` 零 `settings/rejected`、深色主题生效、`ignored404s=5` 且非预期错误为 0、`live-incident --home` 独立态 `summary.healthy=true` 且不存在 `--home` 退 `exit 2`。
- **全量收口地板**：`pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify` 全部绿灯，新增测试 `checkJs` 诊断为 0。

## Related

- 现行测试合同：[docs/testing.md](../../../docs/testing.md)
- 探针与观测指南：[docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)
- 同域续篇（第二轮六件套）：[2026-12-07-dsh-022-dev-tooling-round2.md](./2026-12-07-dsh-022-dev-tooling-round2.md)
- 后续局部取代：测试运行器与类型检查收敛至 Vitest 4 + 严格 `.ts`/`.tsx`（取代继续留在 `node:test` + `checkJs` 棘轮的过渡方案），见 [2026-12-07-ts-02-tests-vitest-convergence.md](./2026-12-07-ts-02-tests-vitest-convergence.md)
- 归档实施卡：[2026-12-07-dsh-022-dev-tooling-adoption.md](../../../_backlog/_archived/settled_issues/2026-12-07-dsh-022-dev-tooling-adoption.md) · [2026-12-07-dsh-022-exploratory-tooling-ergonomics.md](../../../_backlog/_archived/settled_issues/2026-12-07-dsh-022-exploratory-tooling-ergonomics.md)
- 归档调研题：[dsh-022-dev-tooling-audit](../../../_backlog/_archived/research/dsh-022-dev-tooling-audit/README.md)
