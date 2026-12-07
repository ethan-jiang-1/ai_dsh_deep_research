---
topic: "DSH 0.2.2-rc.5 测试、探针、检测、端到端与日志侦测第二轮补漏调研与六件套蓝图"
intent: "复核第一轮五件套落地后的三处半落地空壳与四类真实逃逸盲洞，基于对 vendor/dsh 全量 240 包与 428 脚本的逐源深挖及 28 个零 Vitest 模块的实机 tsx 导入验证，收敛出最顺手、最通畅、可直接落进 tests/checks/probes/tools 的第二轮精选六件套。"
---

# DSH 0.2.2-rc.5 测试、探针、检测、端到端与日志侦测第二轮补漏调研

> 调研对象：`vendor/dsh` 钉位 `dsh-v0.2.2-rc.5`（`9c2670d3bc`）vs 本仓第一轮已落地成果（[2026-12-07-dsh-022-dev-tooling-adoption.md](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) + S1–S4 探索易用性补丁 `6b5886b7`）vs 全仓 **714** 张已归档历史缺陷（详证见 [全量 714 缺陷取证附卷](2026-12-07-escaped-bugs-forensics-714.md)）。
>
> 范围纪律：纯只读研究与方案收敛，只落盘于 `_backlog/research/dsh-022-dev-tooling-round2/`，不改动仓库任何代码、配置、测试、门禁或 `vendor/dsh/`。

---

## §0 执行摘要与第一轮真实战绩体检

第一轮「五件套」+ S1–S4 不是白跑的——它已经实打实咬住了几条要命的防线：

1. **V4 线协议切入当场抓真 bug**：`tests/pack/dsh-host-bench-helpers.ts` 切至 V4 `sessionFormatCatalog.encodeCurrentEvent` 后，立即抓出并修复 `packages/deep-research-pack/src/lib/run/health.ts` 漏读 V4 `role: 'tool'` `message.isError === true` 的生产缺陷；
2. **WS 断连探针首次实跑当场抓 P0**：Batch 1 给 `checks/smoke/client-load.entry.mjs` 加上 `wsHarness.verifyDropAndRecover`（`remote.mux` `1012` 断连恢复）后，第三轮在干净 `HEAD` 上一跑直接报红，抓出 `BUG-703 [P0]`（`session-stream-store.ts` 把可恢复的 `RemoteStreamCarrierError` 当终态死刑且未接线 `connection/reset`）；
3. **打包与静态护栏收口**：`pack.e2e` 升格 Push CI 与 `assembled-client-boot` 上线后，打包漏依赖（`BUG-608 [P0]` 类）归零；`semantic-guardrails` 门面规则上线后，裸 `selectPanel`/`openTab` 与 `t`-in-`useEffect` 在 0.2.2 保持 0 复发；
4. **探索实战摩擦消除**：`installClientDom()` 注入紧凑 `util.inspect.custom` 把 JSDOM 失败卡顿从 ~57s 压到 `<10ms`，`withExploratorySession` 与 `live-incident --home` 隔离显著拉高了浏览器探索吞吐量。

**但是——第一轮之后紧接着又跑出两波探索（R3 `BUG-703..713` 与 R4 `BUG-714..726`），一共再挖出 24 张 P0/P1 缺陷。** 站在 Repo Owner 视角把第一轮已写代码和 `vendor/dsh` 源码逐行对照，发现问题出在两处：**一是第一轮自身有 3 处关键「空壳 / 半落地」**，**二是 `vendor/dsh` 里仍有一批零 Vitest 侵入的高杠杆原语在第一轮被误判或完全漏掉**。

### 第一轮落地中的 3 处「空壳 / 半落地」缺陷

| 空壳位置（精确锚点） | 表面做了什么 | 实质留了什么洞（已对照源码与 R3/R4 逃逸实证） |
|---|---|---|
| **空壳 ①：孤立整壳装配**<br>`tests/cockpit/client/assembled-client-boot.spec.mjs:159-259` | 用真实 `createClientModuleSystem` 加载了编译产物 `lib/client.js`，跑了激活和 `fiber.dispose()` HMR。 | **它只装了我们自己的插件**！周边的 `HOST_SLOT_CHILDREN`、`sidebarRight`、`sessions`、`workspaces`、`uiWorkspace` 全是第 159–259 行手写的假对象。**根本看不到与真实 DSH 74 条 `webApp` 宿主插件共存时的冲突**——因此抓不住取代 `ui-sidebar`/`ui-workspace` 引起的 6 张 0.2.2 漏网 P1（`BUG-704/705/706/713/718/721`）以及历史上的 `BUG-664 [P0]`/`BUG-687 [P0]`/`BUG-690`/`BUG-693`。根因是第一轮误以为 `dsh-client-test-runtime` 强绑 Vitest，没拆开看它里面 **13 个核心子模块零 Vitest**。 |
| **空壳 ②：空心 Host/崩溃测试**<br>`tests/pack/contract/host-tool-pipeline.spec.mjs:275-341`<br>`tests/run/harness/crash-recovery-replay.spec.mjs:158-562` | `host-tool-pipeline` Test ③ 跑了 `expectPrefixExtension`；`crash-recovery-replay` 跑了 4 个 DSH 崩溃与回放用例。 | 1. `host-tool-pipeline` Test ③（275–341 行）是在**裸 `AgentLoop` + 玩具工具 `echo_fact`** 上跑前缀测试，**既没挂载本包 `content` / `defaults` / `guards` / `method-library-tool` / `fetch-fallback` / `session-title-fallback`**，也漏掉了原定计划里的 `fetch-fallback`（R1 蓝图明确写进去了但最终没写进测试）；<br>2. `crash-recovery-replay` 4 个用例只验证了 DSH `JsonlSessionPersistence` 与 `dsh-llm-replay` 自身能用，**完全没有挂载本包 `researchRun` 投影、`guards`、`run-state.mjs`、`silent-zone-core.mjs`**，也没有接进 `checks/smoke/snapshot-replay.entry.mjs`（多子会话 `childFiles` / `assertConsumed()` 仍未在快照车道落地）。 |
| **空壳 ③：浏览器神谕缩水与退化**<br>`checks/smoke/client-load-resilience.support.mjs:18-84,117-155`<br>`checks/smoke/client-load-audit.support.mjs:112-158,255-261,415`<br>`checks/smoke/client-load.entry.mjs:316` | 上了 `isDraggableAt` 拖拽区神谕、`routeWebSocket` 断连、`auditDomGeometry`、`evaluateContrastIssues`。 | 1. `verifyDropAndRecover`（`client-load-resilience.support.mjs:127`）竟用 **`composer.fill(draft)`** 向 Lexical 富文本输入框灌草稿——而上游 `vendor/dsh/apps/web/tests/support.ts:372-403` `writeComposerDraft` 专门写了 30 行注释警告 `fill()` 在 Lexical 下会静默吞编辑！且只断连 1 次、没测空 Hero 态、没验 `session/follow` `snapshot` 基线重同步（`sessionBaselines`）；<br>2. `auditWindowDragRegions`（`18-84` 行）只抽中心 1 点、不做 `elementFromPoint` 穿透过滤、不验 `RECALL_MARK` 脉冲，且 `client-load.entry.mjs:316` **只在 `blank-hero` 跑了一次**（直接漏掉 `MethodCoachPortal` `BUG-725`）；<br>3. `auditDomGeometry` 只跑在 `method-library` 与 `defaults-panel`（漏掉 FinalTab/StatusTab `<18px` 控件 `BUG-723` 与 `390px` 抽屉溢出 `BUG-720`）；`evaluateContrastIssues` 只跑在 `@media print`（漏掉 Light/Dark 活 DOM 对比度坍塌 `BUG-724`）；<br>4. **更警觉的趋势退化**：核对 `git show --stat 82c9241a`（R3）与 `git show --stat e88ec035`（R4），两次修复 `BUG-703..726` **对 `checks/smoke/client-load*` 的修改文件数均为 0**；`BUG-720/723/724` 虽在卡内写了补进 `client-load.entry.mjs`，实际落盘的守卫却退回成 `research-sidebar.spec.mjs` / `final-studio-sub.spec.mjs` 里的 CSS 源码文本断言（复犯 UI/UX v3 明确禁止的反模式）。 |

---

## §1 重大实证发现：第一轮漏掉/误判的 `vendor/dsh` 原生金矿

本轮对 `vendor/dsh` 全量 **36 组 ~240 个包** 与 **~275 个独特 `scripts/` 模块**、以及 `apps/{web,cli}/tests/`、`packages/client/ui-*/tests/` 做了逐源深挖，并用本仓真实的 `tsx` 测试加载器与静态脚本试跑了一遍，得出两项硬核实证：

### 1.1 突破 A：28 个零 Vitest 上游模块在当前 `pnpm test:spec` 环境下 100% 实测直通

第一轮最大的收获误判在于：**看到 `client-runtime/package.json` 和 `session-snapshot/package.json` 的 `dependencies` 里列了 `vitest`，就整包回避了。**
实际上这两个包都在 `exports` 里声明了 `"./src/*": "./src/*"`。只要绕开那几个导入 `vitest` 的顶层/runner 文件（`client-runtime` 仅 4 个、`session-snapshot` 仅 2 个），下面这 **28 个核心模块全部在本仓现有 `node --import tsx/esm` 下零报错实测导入成功**（含浏览器 CSS 模块钩子 `./tests/cockpit/css-module-helpers.mjs`）：

| 分组 | 已实测 `import` 通过的 `vendor/dsh/` 精确子模块路径 | 核心导出（开箱即用，零 Vitest） |
|---|---|---|
| **真宿主整壳装配**（原 `client-runtime` 宝藏） | `packages/test-support/client-runtime/src/assembly/test-client.ts`<br>`.../src/assembly/bundle-roster.ts`<br>`.../src/assembly/remote-default-responses.ts`<br>`.../src/access.ts`<br>`.../src/context-menu.ts`<br>`.../src/sessions.ts`<br>`.../src/workspaces.ts`<br>`.../src/fixtures.ts` | `TestClient`（`start`/`reload`/`unload`/`flush`/`dispose`）<br>`WEB_PROFILE_BUNDLES`, `bundleRoster`, **`webApp`**（实测直接解析出 **74 条**真实Web宿主行！）<br>`remoteDefaultResponses`（全量启动 unary+stream 默认应答表）<br>`StaticRemoteAccess`, `staticAccessPlugin(allows)`<br>`contextMenuHook`, `FixtureSession`, `TestSessions`, `TestWorkspaces`, 类型对齐的 `sessionSnapshot`/`workspaceSnapshot` |
| **槽位契约正本** | `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` | `CLIENT_SLOT_API`, `CLIENT_NOTES`（全量编译期 Web 槽位清单：`key`/`kind`/`scope`/`ownerProps`/`occupants`/`replaceRisk`/`declaredBy`） |
| **CSS/i18n 静态扫库** | `packages/client/ui-theme/tests/stylesheet-scan.ts`<br>`scripts/verify-client-ui-i18n.ts` | `parseRules`, `atRuleBlock`, `varReferences`, `packageFiles`<br>`findUiI18nViolations`（纯 TS AST 硬编码 UI 文案扫描器） |
| **Client 组件真引擎** | `packages/client/ui-sidebar-right/src/client/service.ts`<br>`packages/client/ui-sidebar-right/src/client/stores.ts`<br>`packages/client/ui-dockkit/tests/fixtures.client.ts` | `createSidebarRightController`, `createSidebarRightStore`（真实多栏 split/dedup/fullscreen/float 行为，彻底替代假 stub！）<br>`SEED_CONTENT_ID`, `asPane`, `asSplit`, `asTab` |
| **跨会话快照与多代理无 Key 编排** | `packages/test-support/session-snapshot/src/identity.ts`<br>`packages/test-support/session-snapshot/src/normalize.ts`<br>`apps/cli/tests/profiles/headless/tests/fixtures/team-llm.mjs`<br>`packages/subagent/tool-subagent/tests/scripted-provider.ts`<br>`packages/core/agent-loop/tests/mock-adapter.ts`<br>`apps/web/tests/chat-scroll-fixture.ts` | `redactSessionSnapshotIds`（父子日志跨文件保持关联的 ID 脱敏）<br>`normalizeSessionSnapshots`, `normalizeSessionLog`（V0–V4 对齐）<br>零 API Key 确定性 Agent Teams + Workflow 夹具 `team-llm.mjs`<br>`mountScriptedProvider`（含 `onStart` 屏障与结构化返回/中止）<br>`MockAdapter`（`hang`/`hang-slow`/`hangAfter`/`in-history`）<br>`createChatScrollFixture`（长历史滚动与工具展开夹具） |
| **发包/诊断/基础原语** | `scripts/publint-browser-format.ts`<br>`packages/util/crypto/src/index.ts`<br>`packages/util/error/src/index.ts`<br>`packages/util/http-proxy/src/index.ts`<br>`packages/boot/app-boot/src/startup-diagnostics.ts`<br>`packages/session-query/session-query/src/index.ts`<br>`packages/session/session-stats/src/projection.ts`<br>`packages/session/session-telemetry/src/index.ts` | `isBrowserBundleFormatFalsePositive`<br>`randomUUID`（`crypto.getRandomValues` 全环境兼容替代 `crypto.randomUUID()`）<br>`HarnessError`（标准结构化错误基类）<br>`clearedProxyEnv`（代理环境变量唯一权威清单）<br>`captureStartupComposition`（启崩 `same-scope`/`other-scope` 快照）<br>`SessionQueryEngine`, `sessionStatsProjectionDefinition`, 零 OTel 的 `SessionTelemetryCoordinator` |

### 1.2 突破 B：拿 DSH 未采纳规则直接试扫本仓源码，当场抓出 120+ 现成真实隐患

不靠猜，直接用从 `vendor/dsh` 抽出的规则实盘扫描 `packages/deep-research-pack/src/` 与 `.oxlintrc.json`，当场抓出以下真实隐患：

1. **局域网纯 HTTP 下浏览器直接崩溃的隐藏 P0/P1（10 处实弹命中）**：
   - `vendor/dsh/.oxlintrc.json:61-68` 通过 `no-restricted-properties` 明确封杀 `crypto.randomUUID`——因为浏览器只在 HTTPS/localhost 安全上下文暴露 `crypto.randomUUID()`，**一旦用户按 `dsh web --host <局域网IP>` 纯 HTTP 打开驾驶舱，方法库新建/草稿/Coach 与 Lead 发信会当场 `TypeError` 崩溃**；DSH 强制统一走 `@deepseek-ai/dsh-util-crypto`（底层用全上下文可用的 `crypto.getRandomValues`）。
   - **本仓实扫命中 `src/client/` 共 10 处**：`lead-prompt.ts:16`、`coach-sessions.ts:152`、`MethodLibraryView.tsx:237`、`method-library/useOperationQueue.ts:282,361,362`、`method-library/useDraftState.ts:174,196,241,258`。
2. **21 份客户端 CSS 命中 80 处 DSH 设计系统规则违例（0 门禁守卫）**：
   - 试跑 `vendor/dsh/packages/client/ui-theme/tests/` 的零依赖静态扫描规则（`stylesheet-scan.ts`）扫本仓 `src/client/**/*.css`（21 个文件）：
     - **42 处** `:hover` 裸写在 `@media (hover: hover)` 之外（`BUG-696` 触屏粘滞悬停同源根因）；
     - **13 处** `border-radius: 999px` / `50%` 缺 `corner-shape: round`（Chromium 139+ 下宿主 `corner-shape.css` 设全局 `superellipse(1.5)` 会把圆/胶囊压成超椭圆）；
     - **12 处** 粗 `1px solid var(--dsw-alias-border-*)`（上游统一要求 `0.5px` / `--dsh-hairline-width` 细线）；
     - **11 处** 越界圆角字面量（`5px..98px`，如 `13px`/`12px`/`6px`/`5px`，绕开 `--dsw-radius-*`）；
     - **2 处** 自定义 `:focus`/`:focus-visible` 规则绕过 `--dsw-focus-ring-color`；
     - 字面量硬编码颜色目前为 **0**（干净但没有任何自动化守卫防止下次 UI 改版破功）。
3. **AST UI 硬编码文案扫描命中 31 处（含真实漏翻译 UI 标签）**：
   - 本仓 `cjk-source.test.mjs` 只抓中文字符，漏掉硬编码英文。直调 `vendor/dsh/scripts/verify-client-ui-i18n.ts` 的 `findUiI18nViolations` 扫 `src/client/` 全量 113 个 TS/TSX 文件，共命中 **31 处**，剔除合理的业务字面量（`drt_`/`/evidence/`）后，当场抓出真漏翻译 UI：`GraphVersionRail.tsx:61`（`"· deps"`）、`NodeCard.tsx:22,24,25,26,28,29,30,31,69,76,77,78,91,107`（`"plan:"`/`"· stage"`/`"· depth"`/`"· plan owner"`/`"· ready"`/`"· deps"` 等 15 处）以及 `method-library/operation-prompts.ts:15`（`"新建"`/`"更新"`）。
4. **工具守卫与错误码结构化缺失 + Optional Peer 无守卫 + `typeAware` 关着**：
   - `src/guards/index.ts:155-186` 全部拒绝路径只返回裸中文字符串，没有走 DSH 0.2.2 的 `ToolGuardDenial { reason, info: { name, code } }`；`src/method-library-tool.ts` 抛出 **16 处** 裸 `throw new Error(...)`（未继承 `@deepseek-ai/dsh-util-error` `HarnessError`），导致 `tool/result` 上无法按稳定 `error.code` 分流归因；另外 `tool-fs` 的 `applyPatch` 虽然目前上游与本仓均默认 `false`，但用户配置或上游一旦开启，`guards/index.ts:169,193` 目前只拦 `write`/`edit` 而放过 `apply_patch`；
   - `packages/deep-research-pack/package.json` 全部 **37 个 `peerDependencies`** 全部标记了 `optional: true`，却没有引进 `verify-optional-dependency-imports.ts` 禁止对可选 peer 做顶层值 `import`；
   - `.oxlintrc.json:8` 设为 `"typeAware": false`，缺失上游视为 #1 静态抓虫利器的 `typescript/no-floating-promises`、`no-misused-promises`、`no-deprecated` 与 `switch-exhaustiveness-check`。

---

## §2 第二轮精选收敛：「六件套」落地蓝图

筛选铁律与第一轮一脉相承：**① 零 Vitest 迁移；② 零新增慢冒烟脚本（不涨 `smoke-cost-budget`）；③ 零新增纯文档 L0 门禁；④ 优先修补第一轮半落地空壳 + 吸收零依赖原生原语；⑤ 每一件都直接咬死 [714 缺陷取证附卷](2026-12-07-escaped-bugs-forensics-714.md) 中的具体逃逸簇。**

---

### 件 ①：真 DSH 宿主整壳 jsdom 测试 + 上游槽位对等自动守卫（专杀「取代宿主插件漂移」头号漏洞簇 C1）

- **借什么（`vendor/dsh` 精确源锚点，全部已实测零 Vitest 直导）**：
  1. `packages/test-support/client-runtime/src/assembly/{test-client,bundle-roster,remote-default-responses}.ts` + `src/{access,context-menu,sessions,workspaces,fixtures}.ts`（`TestClient`、`webApp`、`remoteDefaultResponses`、`staticAccessPlugin`、`contextMenuHook`）；
  2. `packages/client/ui-sidebar-right/src/client/{service,stores}.ts`（真 `createSidebarRightController` + `createSidebarRightStore` 多栏 `split()`/同栏去重/`floating` 状态机，取代手写假 `sidebarRight`）；
  3. `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts`（`CLIENT_SLOT_API` 编译期槽位合同正本）。
- **为什么特别顺手 & 解决哪些历史逃逸**：
  - 彻底消灭「取代 `ui-sidebar` / `ui-workspace` / `ui-brand-official` / `ui-permission` 后和真宿主脱节」这一 0.2.2 时代最大单一漏洞簇（占 0.2.2 全部 47 个 bug 中的 **12 个**、R3/R4 24 个 bug 中的 **6 个**：`BUG-687[P0], 688, 690, 693, 696, 704, 705, 706, 713, 718, 721` + `BUG-715/716`）；
  - 当上游改了某个 slot 的 `kind`/`scope`/`ownerProps`、`ui-sidebar` 多了新子槽位、`StaticRemoteAccess` 只读拒权（`BUG-721`）、`ui-sidebar-right` 多栏去重规则（`BUG-715`）或 DockKit `isFloating`（`BUG-716`），**在 `pnpm test` 里 1 秒钟报红**，再也不用等真浏览器跑完整一轮才发现！
- **精确落地位置**：
  - `tests/vendor/slot-parity.vendor.spec.mjs`（新 spec，~80 行）：用 `CLIENT_SLOT_API` 对账本包 `src/client/keys.ts` 的全部槽位名/基数/作用域与被取代槽位（`sidebar`、`sidebar.workspaces`、`conversation.hero.brand.*`、`research.guide`）的子槽位/occupants 清单，任何上游增删槽位立刻提醒；
  - 升级 `tests/cockpit/client/assembled-client-boot.spec.mjs` 与 `tests/cockpit/dsh-client-bench-helpers.ts`：引入 `TestClient` + `webApp`（完整 74 行真实 DSH 客户端组合）+ 本包编译产物 `lib/client.js` 跑真宿主共存挂载、`reload`/`unload`、`staticAccessPlugin` 只读模式与真 `createSidebarRightController` 多栏 `split()` / `isFloating` 矩阵；
  - 把 `BUG-704/705/706/713/718/721`（同名工作区后缀、按 ID 搜索、右键 `anchorPoint` 上下文菜单、`SectionScroller` 滚轮交接、`useRemoteAccess` 只读门禁）作为「被取代侧栏对等合同」统一收进 `tests/cockpit/client/research-sidebar.spec.mjs` 矩阵。

---

### 件 ②：零依赖 CSS 设计系统守卫 + UI 文案 AST + 局域网/可选依赖/咽喉点静态哨兵（专杀 C2/C4 与隐蔽崩溃）

- **借什么（`vendor/dsh` 精确源锚点）**：
  1. `packages/client/ui-theme/tests/stylesheet-scan.ts` + 7 条 CSS 设计系统契约规则（`color-tokens` / `hover-styles` / `focus-ring-styles` / `app-region-styles` / `elevation-styles` / `radius-styles` / `corner-shape-styles` / `scrollbar-styles`）；
  2. `scripts/verify-client-ui-i18n.ts`（`findUiI18nViolations`）+ `scripts/verify-locale-metadata.ts`；
  3. `.oxlintrc.json:61-68` 禁 `crypto.randomUUID`（客户端迁移至 `packages/util/crypto/src/index.ts`）+ 评估开启 `typeAware: true`（`no-floating-promises` / `no-misused-promises` / `no-deprecated`）；
  4. `scripts/verify-optional-dependency-imports.ts` + `scripts/verify-client-route-resolution.ts`；
  5. 补齐 `BUG-699→712` 与 `BUG-653/672→726` 暴露的编译器级咽喉点（Choke-Point）。
- **为什么特别顺手 & 解决哪些历史逃逸**：
  - **100% 秒级 keyless、零浏览器开销**，立刻清除已经实扫命中的 **10 处纯 HTTP 局域网崩溃雷区**、**80 处 CSS 契约违规**、**31 处扫描命中的真实漏翻译标签**，并封死 R3/R4 反复出现的「改 A 漏 B/C 兄弟调用点」现象（`BUG-694/709/712/722/725/726`）。
- **精确落地位置**：
  - `packages/deep-research-pack/src/client/`（将来落地修补时）：10 处 `crypto.randomUUID()` 迁至安全上下文无关的 `randomUUID()`（`@deepseek-ai/dsh-util-crypto`）；清理真实漏翻英文/中文硬件字符串；修复 `@media (hover: hover)`、`corner-shape: round`、`0.5px` 细线等 CSS 违例；
  - `tests/cockpit/client/design-system-contracts.spec.mjs`（新 spec，~140 行，复用 `stylesheet-scan.ts` + `findUiI18nViolations`，带白名单棘轮防现有存量挡路）；
  - `tests/checks/repo/semantic-guardrails.test.mjs`：并入「客户端禁根绝对 `/api/` 路由」「禁顶层值 `import` 37 个可选 `peerDependencies`」「`inputActions.insertText` 必须走唯一草稿咽喉（防 `BUG-712`）」「`openFinal`/`openEvidence` 必须经过 `useObservedSessionId`（防 `BUG-726`）」「禁裸 `crypto.randomUUID`」；
  - `.oxlintrc.json`：加入 `no-restricted-properties` 禁 `crypto.randomUUID`，并评估开启 `typeAware` 清理浮动 Promise 债务。

---

### 件 ③：修补第一轮浏览器神谕“半落地”并扩面 4 条 DSH 0.2.2 活 DOM 神谕（彻底终结「CSS 字符串假守卫」与 C2/C3/C5）

- **借什么（`vendor/dsh/apps/web/tests/`）**：
  1. `support.ts:43-75`（`collectWindowSurface` **5 点采样 + `elementFromPoint` + `containersWithDragRows`**）+ `support.ts:372-403`（`writeComposerDraft` 替代有毒的 `composer.fill()`）；
  2. `window-drag-coverage.e2e.ts`（`RECALL_MARK` 滑动脉冲 + `settled(page)` 取代固定 `await wait(1_500)`）；
  3. `connection-recovery.e2e.ts:31-89`（3 连 `1012` 断连 + 空 Hero 与活跃会话双态 + `session/follow` `sessionBaselines` 帧计数 + `2 × rAF`）；
  4. `focus-rings.e2e.ts:10-93,285-320`（`ringCutBy` 溢出裁切检测 + `ringReport` 活 DOM 明/暗双主题 WCAG 对比度 `>= 3.0`）；
  5. `startup-rpc-budget.e2e.ts:30-83`（冷启动 `/api/*` RPC 调用次数预算防请求风暴）+ `client-plugin-live.e2e.ts` 触摸视口（`hasTouch: true, isMobile: true`）。
- **为什么特别顺手 & 解决哪些历史逃逸**：
  - **0 条新增慢冒烟文件**，全部插回现有 `checks/smoke/client-load.entry.mjs` 与其两个 `.support.mjs`（顺便兑现 R3/R4 没落地的 `BUG-720/723/724/725` 真浏览器防线），外加修复 `BUG-703` 测试本身用错 `composer.fill()` 的隐患；
  - 直接堵死 C2（已有神谕未全场景调用导致 `BUG-720/723/724/725` 漏网）与部分 C5（`BUG-707/714/715/717/719`）。
- **精确落地位置**：
  - `checks/smoke/client-load-resilience.support.mjs`：升级 `auditWindowDragRegions` 为 5 点 `collectWindowSurface` + `elementFromPoint` + `RECALL_MARK`；升级 `verifyDropAndRecover` 为 `writeComposerDraft` + 空/活双态 + `sessionBaselines` 计数；
  - `checks/smoke/client-load-audit.support.mjs` + `checks/smoke/client-load.entry.mjs`：
    1. 将 `auditDomGeometry` 扩至 `[data-testid="research-sidebar-shell"]`（`390×844` 抽屉，`BUG-720`）、`[data-final-layout]` 与 `[data-sidebar-right-tab]`（`BUG-723`）以及嵌入式推理脉络页；
    2. 将 `evaluateContrastIssues` 扩至**活 DOM 浅色与深色双主题** + `focus-rings` `ringCutBy` / `ringReport`（`BUG-724` + 焦点环可见性）；
    3. 将 `auditWindowDragRegions` 扩至 Research Hub / `MethodCoachPortal` / 终稿全屏（`BUG-725`）；
    4. 增加冷启动 `/api/*` RPC 预算计数器（防止 `useStatusFeed`/`useGraphFeed` 静默发风暴）与「研究图谱 → `revealStatusTab` / 多版本切换不丢用户视角 / Hub 开着按 `Meta+Shift+U`」交互检查（`BUG-707/714/717/719`）；
    5. 用 `settled(page)`（`document.getAnimations()`）替换 `client-load.entry.mjs` 里的固定 `wait(1_500)` / `wait(2_000)`。

---

### 件 ④：活态侦测与诊断四连补齐（落点：`probes/` + `checks/smoke/` + `tools/`）

- **借什么（`vendor/dsh` 原生运行时诊断入口）**：
  1. `pluginInventory/list`（`packages/host/plugin-inventory/src/index.ts`）：一次 RPC 拿到所有 Loader 条目激活 `phase` + 真实 Cordis fiber 失败诊断 + 全部 agentPreset 展平插件健康度；
  2. `dsh --profile <name> --dump-config-schema`（`apps/cli/src/dump-config-schema.ts`）：不激活插件即验证 profile schema 完整性并拦截 `x-cordis.complete === false`；
  3. `captureStartupComposition(ctx)` / `$DSH_HOME/logs/startup-*.log` 自动失败输出（`packages/boot/app-boot/src/startup-diagnostics.ts`）+ `default-product-isolation.e2e.ts` 浏览器 `ctx.root`/`modules.loadCache` 活捕获挂钩；
  4. `GET /api/session.export?sessionId=<id>&includeDescendants=true`（`packages/session-query/session-log-export/src/routes.ts`）+ `ctx.inspector.cordis.getTree()` / `ctx.inspector.publish()`（`packages/experimental/inspector/`）。
- **为什么特别顺手**：
  - 第一轮把 `$DSH_HOME/logs/startup-*.log` 接进了 `live-incident`，但 `preset.e2e` / `lifecycle.entry` / `cold-start.entry` 自己跑崩时仍然只吐超时不吐 `startup-*.log`；而 `pluginInventory/list` 是连运行中宿主「哪个插件 `pending`、哪个 preset 坏了」最直接的活探针，却一直闲置。
- **精确落地位置**：
  - `probes/analyze/live-incident.mjs`（仅限显式传 `--port` 或存活控制面时）：顺手调 `pluginInventory/list` 汇总非 `active` 插件与 `broken` preset；
  - `checks/smoke/{preset.e2e,lifecycle.entry,cold-start.entry}.mjs`：统一挂接公共助手，在启动超时/失败 `catch` 时自动打印最新 `$DSH_HOME/logs/startup-*.log` 脱敏摘要；在 `preset.e2e` / `lifecycle.entry` 增加 `pluginInventory/list` 全绿断言与 `--dump-config-schema` 校验；
  - `probes/analyze/scene-capture.mjs`：增加可选 `--export-zip` 直接调用原生 `/api/session.export?includeDescendants=true` 一键归档含所有子代理与附件的完整故障包；
  - `packages/deep-research-pack/src/{guards,defaults,fetch-fallback,method-library-tool}`（可选零开销增强）：当检测到 `ctx.get('inspector')` 存在时（仅 `--inspector` 开发态），调用 `ctx.inspector.publish('deep-research:*', ...)` 发结构化事件，配合 `client-ui-stats` 查看决策因果链。

---

### 件 ⑤：给 Host/多角色/崩溃测试“填真肉” + 无密钥确定性 Team/Subagent + `HarnessError`（专杀 0.2.1 遗留骨头与真实多代理链路）

- **借什么（`vendor/dsh` 精确源锚点，全部已实测零 Vitest 直导）**：
  1. `apps/cli/tests/profiles/headless/tests/fixtures/team-llm.mjs`（零 API Key 确定性 Lead + Researcher + Implementer + Workflow 夹具，用 `ctx.on('tools/execute')` + `Promise.withResolvers()` 零 sleep 同步）；
  2. `packages/subagent/tool-subagent/tests/scripted-provider.ts`（`mountScriptedProvider` 可控子代理替身）+ `packages/core/agent-loop/tests/mock-adapter.ts`（`MockAdapter`）+ `packages/workflow/workflow-ptc/tests/egress.spec.ts`（PTC 沙箱隔离测试模板）；
  3. `packages/core/agent-loop/tests/{request-freeze,properties,tool-order}.spec.ts` 模式（`deepFreeze` 不变量、`fast-check` 突发/取消不变量、工具注册序置换 KV-Cache 不变）；
  4. `packages/test-support/session-snapshot/src/identity.ts`（`redactSessionSnapshotIds` 父子会话脱敏）；
  5. `packages/util/error/src/index.ts`（`HarnessError`）+ `packages/core/tools/src/contracts.ts:410-418`（`ToolGuardDenial.info: { name, code }`）。
- **为什么特别顺手 & 解决哪些历史逃逸**：
  - 直接**填实第一轮「空壳 ②」**，同时解决 0.2.1 遗留的两块大盲区：
    1. 真实尺寸（>200 行、多轮多批 `claims`/`verdicts-r1,r2`/`protocol`/`findings`）合成研究束同时穿过 `run-accept` 门禁与全部客户端/Host fold（专防 `BUG-385[P0], 436[P0], 437[P0], 463[P0]` 类生产者-消费者撕裂）；
    2. **零 API Key 测试完整 Agent Teams / Subagent / Workflow 委派、子代理取消、PTC 沙箱安全与 `subagent/catalog` 恢复**（覆盖 `BUG-683`、`BUG-711` `external` mode、L4 多角色与 `research-wave`），不再只靠昂贵且非 CI 的 `team-preflight.e2e.mjs`；
    3. 用结构化 `HarnessError` + `ToolGuardDenial.info` 让 `guards/`（含顺手兼容 `apply_patch` 预防缺口）与 `method-library-tool` 在 V4 日志里留下稳定可机读的 `error.code`。
- **精确落地位置**：
  - 填实 `tests/pack/contract/host-tool-pipeline.spec.mjs`：Test ③ 真正挂载本包 `content` + `defaults` + `guards` + `method-library-tool` + `session-title-fallback` 跑 `expectPrefixExtension` + `deepFreeze` + 工具乱序注册不破前缀 + `fetch-fallback` 真实超时/abort 合同 + `fast-check` 随机突发/取消闭环；
  - 填实 `tests/run/harness/crash-recovery-replay.spec.mjs`（或新增真实比例联动测试）：挂载本包 `researchRun` 投影 + `run-state.mjs` 验恢复后状态与 `silent-zone-core` 计数；并接入 `session-checkpoint-policy` 真实断点与一套 200+ 行多批金标准 bundle 跨面一致性测试；
  - 新增 `tests/pack/contract/subagent-team-orchestration.spec.mjs`（~150 行）：复用 `mountScriptedProvider` + `team-llm.mjs` 模式 + PTC `egress` 沙箱零环境变量泄漏检查；
  - `checks/smoke/snapshot-replay.entry.mjs`：真正接入 `childFiles`、`hang+readyFile` 与 `assertConsumed()`；
  - `packages/deep-research-pack/src/{guards/index.ts,method-library-tool.ts}`（将来落地）：接入 `ToolGuardDenial.info`、`HarnessError` 与 `apply_patch` 防御分支。

---

### 件 ⑥：发包兼容性 + 环境卫生 + `dev-only` 防腐收口（落点：`checks/smoke/` + `tests/vendor/` + `checks/lib/`）

- **借什么（`vendor/dsh` 精确源锚点）**：
  1. `scripts/publint-browser-format.ts`（`isBrowserBundleFormatFalsePositive`）+ `scripts/verify-node-next-types.ts`（外部 `NodeNext` `.d.ts` 消费实编）+ `scripts/browser-bundled-externals.ts`（浏览器产物外部依赖防意外打入）；
  2. `scripts/verify-cordis-config.ts`（`validatePresetPlaneSeparation` + `!!js` `vm.Script` 语法校）；
  3. `apps/cli/tests/profiles/packed-installation.ts`（`assertInstalledTree` 校验安装树无越界 symlink/junction）；
  4. `packages/util/http-proxy/src/index.ts`（`clearedProxyEnv()` 唯一代理清洗清单）+ `scripts/test-official-listing-guard.ts`（22 行防误打外网守卫）；
  5. `packages/test-support/llm-mock-server` 24 种行为中的关键漏网故障（`partial_disconnect`, `stall`, `context_overflow`, `max_tokens`, `stream_eof`）。
- **为什么特别顺手 & 解决哪些历史逃逸**：
  - 把第一轮自己记进 `audit` 但未落地的 `publint` / `browser-bundled-externals` 兑现；用 `clearedProxyEnv()` 消去 `checks/lib/shared/env.mjs` 的第二事实源；解决 0.2.1/0.2.2 历史反复出现的「`dev-only` 脚本长期不跑悄然腐烂」（`BUG-536/537/609/684/685`、`BUG-022..024/488`）。
- **精确落地位置**：
  - `checks/smoke/pack.e2e.mjs`：集成 `publint`（带 `isBrowserBundleFormatFalsePositive`）与 `NodeNext` `.d.ts` 消费校验；
  - `checks/smoke/release.entry.mjs`：集成 `assertInstalledTree`；
  - `tests/vendor/bundle-composition.vendor.spec.mjs`：补充 preset 与 host 平面隔离互斥检查及 `!!js` `vm.Script` 语法门；
  - `checks/lib/shared/env.mjs`：以 `clearedProxyEnv()` 派生代理清理清单；在 `tests/` 公共入口接入 22 行 `test-official-listing-guard`；
  - `checks/smoke/stream-fault.e2e.mjs`：把 4 种故障扩到 8+ 种（加 `partial_disconnect` / `stall` / `context_overflow` / `stream_eof`）；并评估利用现成 `smoke-cost-budget` 余量把 **~0.4s 无外网**的 `stream-fault.e2e.mjs` 与 `fetch-fallback.e2e.mjs`（或把 `fetch-fallback` 下沉至 `host-tool-pipeline.spec.mjs` 后退役慢件）收口进常规回归/nightly。

---

## §3 一图看清「六件套」落地地图与分批建议

> **总体约束检查**：6 件全落完仍然 **0 Vitest 迁移**、**0 新增慢冒烟文件**（`smoke-cost-budget` 零增反降）、**0 新增纯文档 L0 门禁**；且每件都有明确的现成命中或历史逃逸簇做背书。

| 推荐批次 | 件 | 最终落点目录 | 改动体量 | 零 Vitest? | 不涨慢冒烟? | 直接干掉的当前命中 / 历史逃逸簇 |
|---|---|---|---|---|---|---|
| **第 1 批（止血 + 真防线）** | **件 ②** CSS/i18n AST + `crypto.randomUUID` + 可选 peer + 咽喉点 | `src/client/`、`tests/cockpit/`、`tests/checks/`、`.oxlintrc.json` | 中小（~180 行） | ✅ | ✅ | **立刻修复 10 处纯 HTTP 局域网崩溃 + 80 处 CSS 契约违规 + 31 处扫描命中中的真漏翻文案** + 堵死 C4 (`712, 726`) |
| **第 1 批（止血 + 真防线）** | **件 ③** 浏览器神谕纠偏（修 `composer.fill` + 5 点拖拽）与全场景扩面（活 DOM 对比度/焦点环/390px 抽屉/Final+Status/RPC 预算） | `checks/smoke/client-load*.mjs` | 中（~220 行） | ✅ | ✅ | 消灭第一轮空壳 ③，补齐 R3/R4 未接真浏览器的 C2/C3/C5（`BUG-703, 707, 714, 717, 719, 720, 723, 724, 725`） |
| **第 2 批（真宿主 + 活诊断）** | **件 ①** 真宿主 `TestClient` + `webApp` 74 行整壳装配 + `CLIENT_SLOT_API` 对等守卫 + 真 `SidebarRightController` | `tests/vendor/`、`tests/cockpit/` | 中（~200 行） | ✅ | ✅ | 消灭第一轮空壳 ①，锁死头号 0.2.2 漏洞簇 C1（`BUG-687[P0], 688, 690, 693, 704, 705, 706, 713, 715, 716, 718, 721`） |
| **第 2 批（真宿主 + 活诊断）** | **件 ④** `pluginInventory/list` + `--dump-config-schema` + 冒烟启崩日志 + `/api/session.export` + `ctx.inspector` 程序化 API | `probes/analyze/`、`checks/smoke/`、`src/`（opt-in） | 小（~100 行） | ✅ | ✅ | 解决通道/冒烟启崩与线上 `pending` 排障盲区，补齐 `session.export` 打包取证 |
| **第 3 批（真内核 + 发包收口）** | **件 ⑤** 填实 Host/崩溃测试 + 无密钥 Team/Subagent/PTC 沙箱 + `HarnessError` / `ToolGuardDenial.info` + 多批大 bundle 交叉测试 | `tests/pack/`、`tests/run/`、`checks/smoke/snapshot-replay.entry.mjs`、`src/{guards,method-library-tool}` | 中（~260 行） | ✅ | ✅ | 消灭第一轮空壳 ②，补齐 0.2.1 遗留（`BUG-385/436/437/463 [P0]`、`BUG-488`、`research-wave` 与多角色回归） |
| **第 3 批（真内核 + 发包收口）** | **件 ⑥** `publint` + `NodeNext` + `assertInstalledTree` + `verify-cordis-config` + `clearedProxyEnv()` + `stream-fault` 扩面 | `checks/smoke/`、`tests/vendor/`、`checks/lib/` | 小（~120 行） | ✅ | ✅ | 补齐发包外部消费与 `dev-only` 腐烂防线（`BUG-022..024, 488, 680`） |

---

## §4 依然坚守的克制清单（明确不借什么及原因）

1. **绝不迁 Vitest，绝不整包导入依赖 Vitest 的入口**：本仓仅直导已实测零 Vitest 的 `src/*` 子模块；`client-runtime/src/assembly/vitest.ts`、`client-runtime/src/snapshot.ts`、`session-snapshot/src/{harness,suite}.ts` 保持禁用。
2. **不接 OTLP 远程遥测底座**：`@deepseek-ai/dsh-otel` / `dsh-product-telemetry-otel` 仍不引入；零 OTel 的 `session-telemetry`（`SessionTelemetryCoordinator`）目前已有 `dev-tab-diag` 与 `session.v4.jsonl.zstd` 覆盖本地取证，仅作观察备案。
3. **不搞 100% 逐文件覆盖率硬红线与多分区 fork**：维持 `pnpm test:coverage:src` 诊断雷达，拒绝刷无意义行覆盖率。
4. **不复制上游 monorepo 文档/翻译治理门禁集群**：如 `verify-doc-*`、`verify-md-wrap`、`verify-translation-*` 等继续不进本仓，遵守质量架构 v2 冻结纯文档 L0 门禁原则。
5. **不整体引入 `benchmarks/` 与实验协作/远程桌面重包**：`webworker-runtime`、`liveshare`、`auto-review`、`cua-helper`、`libreoffice-*`、`python-runtime-*`、`ssh/*` 与研究插件定位无关，明确排除；`apps/web/tests/complex-history.perf.ts` 的 CDP 内存泄漏检查只在未来真实长会话出现卡顿时才作单点借鉴。

---

## §5 什么会改变以上结论

1. **若未来 `vendor/dsh` 升级把 `client-runtime/src/assembly/*` 或 `session-snapshot/src/*` 耦合进 `vitest`**：需在换 pin 阶段由 `tests/vendor/*.vendor.spec.mjs` 第一时间报警，并回退为最小适配层。
2. **若上游 `dsh-base` 或用户配置默认开启 `tool-fs.applyPatch: true`**：件 ⑤ 中为 `src/guards/index.ts` 预防性接入 `apply_patch` 守卫的优先级立即由 P2 升至 P0。
3. **若本仓未来下沉 `fetch-fallback.e2e.mjs` / `stream-fault.e2e.mjs` 至 `tests/` 进程内**：`checks/smoke/registry.json` 按宪章执行「下沉即退役」，继续压低慢冒烟水位。
4. **若本仓引入跨团队共享服务或远程托管研究环境**：届时 `packages/session/session-telemetry`（带 Fail-Closed 脱敏瀑布流）与 `dsh-otel` 将从观察升格为优先项。
