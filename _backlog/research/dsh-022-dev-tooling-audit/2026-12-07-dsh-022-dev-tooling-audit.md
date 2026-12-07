---
topic: "DSH 0.2.2-rc.5 测试、探针、检测、端到端与日志侦测能力盘点与借鉴评估"
intent: "以 Repo Owner 视角全面盘点本仓既有验证与观测资产，系统审计升级后的 vendor/dsh（dsh-v0.2.2-rc.5）六大工程面原生工具，识别高价值可直接复用件、应借鉴模式与应明确拒绝项，为后续按需立卡提供零假设底座。"
---

# DSH 0.2.2-rc.5 测试、探针、检测、端到端与日志侦测能力借鉴评估

> 基线锚点：本仓分支 `feat/upgrade-dsh-0.2.2`（`dsh-deep-research-pack` `0.4.0`），`vendor/dsh` 钉位由 `b830ec950faba0a46dda564be3e2d854afed94f1`（`0.2.1` 线）升级至 `9c2670d3bce5275e0d1610272958121af87787bb`（`dsh-v0.2.2-rc.5`），上游跨度 **15,101 次提交**（其中 `test-support/`、`apps/web/tests/`、`session-query/`、`inspector*`、`docs/testing.md` 等工程基础设施面共变动 545 个文件、净增 28,244 行）。
>
> 范围纪律：本文只做只读调研与方案评估，不修改任何代码、测试、门禁、脚本或 `vendor/dsh`。

---

## 0. 执行摘要与决策总表

本仓作为一个独立的 DSH 领域插件包（4 研究角色 + 1 方法编辑 + 2 worker profile + 7 个 Host 入口 + 双语驾驶舱 + run bundle 方法论审计），**本身已经拥有相当成熟的验证与观测底座**：L0–L4 五面宪法（`docs/testing.md`）、质量架构 v2（唯一防腐缝 `dsh-seam.ts`、真原语夹具、TypeChecker 语义守卫、`fast-check` 属性测试）、UI/UX 防线 v3（通用 Chromium 几何神谕 + 活 DOM 命中率 + 7 维宿主能力矩阵）、DSH 五类原生测试武器（W1–W5）、以及 21 支 `probes/` 探针/取证件与 `dev-tab-diag` 黑匣子。

但把本仓现状与 `dsh-v0.2.2-rc.5` 逐源对照后，发现 **4 处已实证的真实滞后/盲区**，以及 **5 项上游 0.2.2 新增或强化的高杠杆能力**值得分批吸纳；同时有 **6 项上游能力明确不应照搬**（防止违背本仓 `node:test` 零重包底座与 v2「反虚荣北极星 / 控制 `LOC(tests+checks)/LOC(src)`」铁律）。

### 决策总表（按投入产出比与紧迫度排序）

| 优先级 | 能力 / 武器 | `vendor/dsh` 精确源锚点 | 0.2.2 变化 | 借鉴方式 | 解决本仓哪个真实痛点 / 盲区 | 建议节奏 |
|---|---|---|---|---|---|---|
| **P0-1** | **开发态三合一观测栈**（`inspector` + `session-inspector` + `client-ui-stats`） | `packages/experimental/inspector-profile/`、`inspector/`、`session-inspector/`、`client-ui-stats/` | **新增 `client-ui-stats`**；集成 DevTools 底栏与 `elementsFromPoint` 拾取器 | **直接挂载**（开发通道 opt-in `--inspector` overlay）+ Host 可选 `ctx.inspector.publish` | 长程多角色 run 的 KV-cache 击穿/context 膨胀/重试风暴/Host fetch SSE/Cordis 树实时可视化侦测（此前完全缺席） | 近期优先 |
| **P0-2** | **浏览器 `watchConsole` 四重绊线 + 确定性时钟** | `apps/web/tests/scaffold.ts:1789-1812`、`apps/web/tests/support.ts:170-207` | 强化 `web boot: warning` 为零容忍失败 | **借鉴内化**（~40 行合入 `checks/lib/harness/playwright.mjs` 与 5 支浏览器冒烟） | **实证盲区**：`client-load.entry.mjs:297` 当前只抓 `console.error` 与 `pageerror`，完全漏掉 `console.warn` 里的 `web boot: warning` / `connection lost` / `gap repair` / `discontinuous` | 近期优先 |
| **P0-3** | **Host 夹具线协议校验升级至 V4 正本** | `packages/session/session-format-catalog/`、`docs/session-format-status.md` | V4 为现行唯一写入代（扁平 V4 tool-role 消息） | **直接替换引用** | **实证滞后**：`tests/pack/dsh-host-bench-helpers.ts:20,35` 仍在用 `session-format-v0-to-v1` 的 `assertReleasedPayloadSemantics(..., 1)` 校验 V1 | 近期优先 |
| **P0-4** | **测试子进程代理环境清洗（8 个代理变量）** | `scripts/test-proxy-environment.ts` | 0.2.2 全面接入 `dsh-http-proxy`，本机 Clash/Squid 代理开始真实影响测试 | **借鉴内化**（~15 行合入 `checks/lib/shared/env.mjs`） | **实证盲区**：`checks/lib/shared/env.mjs:11` 只洗 `KEY/SECRET/TOKEN/PASSWORD`，不洗 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY`，开发机开代理时 loopback mock 或真 API 易误红 | 近期优先 |
| **P0-5** | **无 Vitest 依赖的工具流水线测试套件 `dsh-tool-testkit`** | `packages/test-support/tool-testkit/src/index.ts` | **0.2.2 全新包** | **直接复用**（零 Vitest 依赖，可直进 `pnpm test:spec`） | 把 `guards/`、`method-library-tool`、`fetch-fallback` 的真实 `ToolExecutionPipeline`（`prepare→dispatch→complete` + `ctx.tools.execute`）从慢速子进程下沉到毫秒级进程内直测 | 近期优先 |
| **P1-1** | **启动期失败诊断快照接管**（`$DSH_HOME/logs/startup-*.log` + `captureStartupComposition`） | `packages/boot/app-boot/src/startup-diagnostics.ts`、`apps/cli/src/startup-diagnostics.ts`、`compatibility-preflight.ts` | 0.2.2 强化结构化插件/缺失服务跨 scope 可见性快照与自动落盘 | **直接读取 + 按需调用** | `probes/analyze/live-incident.mjs` 与 `preset/lifecycle/cold-start` 冒烟目前未采集 `startup-*.log`，通道启崩时无法一键定位哪个 `inject` 缺服务或跨 scope | 中期 |
| **P1-2** | **构建产物级 jsdom 整壳装配模式**（无 Chromium 秒级验 `lib/client.js`） | `apps/web/tests/assembled-boot.ts`、`assembled-remote.ts`、`packages/test-support/client-runtime/src/assembly/` | 0.2.2 完善 `AppWebEntry` + `ModuleLoader` + `remoteDefaultResponses` + `reload`/`unload` | **借鉴模式内化**（避开 `vitest` 依赖，用 `node:test` + `RemoteMock` + 真实 `lib/client.js`） | 补齐「源码级单原语（ms 级）」与「真 Chromium（分钟级）」之间的空档：秒级验真构建产物打包连线、全员激活、HMR 重载 | 中期 |
| **P1-3** | **`dsh-llm-replay` 高级特性激活**（`patches` / `hang+readyFile` / `{{fromRequest}}` / `childFiles` / `assertConsumed`） | `packages/test-support/llm-replay/src/index.ts`、`packages/test-support/session-snapshot/README.md` | 0.2.2 增强 `accepted: true`、V4 catalog 恢复、`in-history` 路由、`fromRequest` | **直接复用**（无 Vitest 依赖） | 让多角色父子委派（Lead→Scout/Analyst/Critic）、中途取消/中断恢复、post-2xx 故障重试全部下沉为**零 API Key 确定性回放** | 中期 |
| **P1-4** | **原生会话导出/统计/查询原语复用**（`formatSessionMarkdown` / `sessionStats` / `turnOutline` / `sessionQuery`） | `packages/session-query/session-log-export/`、`session-query/`、`packages/session/session-stats/`、`session-turn-outline/` | 0.2.2 新增 `formatSessionMarkdown` 纯函数与 `observeSession` LRU 缓存 | **局部复用**（纯函数直引；离线 CLI 保留 `session-log.mjs` 底座并抽样互验） | `scene-capture` / `run-trajectory` 直接输出人类可读失败复盘稿；Host 侧减少重复手写耗时/turn 折算 | 中期 |
| **P1-5** | **编译器/打包/i18n 精选静态守卫 + CI 防抖动与 UI 评审方法论** | `scripts/verify-plugin-entry-exports.ts`、`verify-no-top-level-await.ts`、`publint-browser-format.ts`、`browser-bundled-externals.ts`、`verify-locale-metadata.ts`、`.agents/skills/dsh-ci-test-reliability/`、`docs/cookbook/reviewing-ui-design.md` | **新增 `verify-plugin-entry-exports`、`verify-locale-metadata`、`reviewing-ui-design`** | **并入现有守卫/技能**（不另开膨胀门禁） | 补强 7 个插件入口值导出/顶层 `await` 防线、`publint` 验发布包、消除 `client-load.entry.mjs` 中的固定 `wait(1500)`、对齐上游 UI 视觉评审规程 | 中期 |
| **P2 / 不借** | OTel 上报链 / 迁移 Vitest / 100% 覆盖率分区门 / monorepo 文档门禁群 / 全量 Benchmarks / 空目录 `runtime-diagnostics/invariants` | 见 [§3](#3-明确不建议引入或仅留观察的-dsh-手段) | — | **明确拒绝 / 仅留观察** | 避免引入重型外部依赖、Runner 割裂与违背 v2 反虚荣北极星 | 不立卡 |

---

## 1. 先审自己：本仓现有测试、探针与观测底座盘点

作为 Repo Owner，在向外借鉴前先客观盘清家底，避免「家里已有却重复造轮子」或「只看上游亮点忽略自家约束」。

### 1.1 本仓已经做得很好的部分（高水位资产）

1. **清晰的分层宪法与命名即车道**（`docs/testing.md`）：
   - `tests/`（`pnpm test` = `node:test` + `tsx`，秒级 keyless）只承载纯核、静态契约与 DSH 生产原语进程内装配；
   - `checks/smoke/*.e2e.mjs`（真进程）与 `*.entry.mjs`（真浏览器/干净室 tarball/profile）受 `smoke-cost-budget` 数量棘轮与 `registry.json`（`uniqueClaim`/`oracle`/`sunset`）管控；
   - `checks/run-gates/`（`node-gate` / `evidence-audit` / `verdict-audit` / `protocol-audit` / `silent-zone-audit` / `run-accept`）是本仓独有的 Deep Research 领域方法论审计，上游不存在替代品；
   - `tests/vendor/*.vendor.spec.mjs` 已在源码平面零构建直测 `bundle-composition` / `export-shape` / `client-primitives` / `loader-composition` / `config-volatile`。
2. **已经成功落地的 5 类 DSH 原生武器（W1–W5）**：
   - W1：`tests/cockpit/dsh-client-bench-helpers.ts` 已直挂真实 `Context` / `LocaleRuntime` / `SlotRegistry` / `LayoutController` / `SidebarRightTabRegistry`；
   - W2：`tests/pack/dsh-host-bench-helpers.ts` 已直挂真实 `Context` / `AgentRegistry` / `SessionStore` / `SessionProjectionRegistry` / `SessionTitleService`；
   - W3：`tests/vendor/*.vendor.spec.mjs` 守住了 `cordis.patch.yml` 组合与上游接口契约；
   - W4：`remote-stream-cockpit.spec.mjs` 与 `browser-plugin.spec.mjs` 已零 Vitest 直用 `vendor/dsh/packages/test-support/remote-mock` 测活流 `session/follow`；
   - W5：`stream-fault.e2e.mjs` 已直用 `llm-mock-server` + `agent-loop-testkit` 在 0.4s 内复现 4 类协议级 SSE 故障；`method-library-tool.e2e.mjs` 与 `model-experience.e2e.mjs` 已直用 `dsh-loader-smoke`；`snapshot-replay.entry.mjs` 与 `agent-eval.spec.mjs` 已接入 `dsh-llm-replay`。
3. **本仓特色探针与现场取证体系（`probes/` 21 支 + 1 支预载仪器）**：
   - 13 支只读 `analyze/`（`live-incident`、`run-trajectory`、`bundle-sessions`、`watch-run`、`session-events`、`stream-diagnostics`、`scene-capture`、`session-replay`、`unconsumed-evidence` 等）；
   - 7 支真模型 `behavior/` 探针（含 `--runs` 无偏 `pass@k`/`pass^k`、条件 NFR、`Mb = 0` 附带损伤、`first-attempt` 拆解、24 题埋雷 Critic Youden J 校准）；
   - 1 支裸 CDP 探针 `cdp-probe.mjs` + 1 支原始流预载仪器 `probes/stream/llm-stream-tee.cjs` + 开发态脱敏黑匣子 `tools/channel/dev-tab-diag`（`checks/lib/channel/dev-blackbox.mjs`）。
4. **质量架构 v2 + UI/UX 防线 v3**：
   - `tests/checks/repo/semantic-guardrails.test.mjs` 用真实 `ts.TypeChecker` 锁死了类型逃逸棘轮、闭集联合穷举、静默 `catch`、`AbortController` 泄漏、门面函数唯一入口；
   - `client-load.entry.mjs` + `client-load-audit.support.mjs` 已在 5 个视口 + 暗色 `@media print` 下实测几何溢出与活 DOM 选择器命中率。

### 1.2 本仓当前暴露的真实短板与架构约束

1. **已实证的 4 个滞后 / 盲区**：
   - **盲区 A（浏览器冒烟放过启动告警与流断连）**：`checks/smoke/client-load.entry.mjs:297` 只监听 `msg.type() === 'error'` 与 `pageerror`，未拦截 `console.warn` 中的 `web boot: warning` / `connection lost` / `gap repair` / `discontinuous`；
   - **盲区 B（Host 夹具停留在 V1 线协议）**：`tests/pack/dsh-host-bench-helpers.ts:20,35` 仍引用 `session-format-v0-to-v1` 做 `assertReleasedPayloadSemantics(..., 1)`，而 DSH 0.2.2 写入代已是 V4；
   - **盲区 C（子进程环境未清洗代理变量）**：`checks/lib/shared/env.mjs:11` 仅清洗 `/(KEY|SECRET|TOKEN|PASSWORD)/i`，未清洗 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY`（8 个大小写变量）；
   - **盲区 D（活态诊断缺席上游原生三件套与启动崩溃日志）**：`probes/analyze/live-incident.mjs` 未采集 DSH 0.2.2 自动落盘的 `$DSH_HOME/logs/startup-*.log`；日常开发通道 `run-driver` 没有一键挂载 DSH 原生 `inspector-profile`（DevTools + Session Inspector + Statistics 标签页）的开关，遇到长 run 的 KV-cache 击穿、context 膨胀或某个 DOM 节点背后的 Session 事件归因时，仍要切回终端手工翻离线脚本。
2. **本仓不可逾越的 3 条自身约束（筛选上游工具的硬尺子）**：
   - **测试 Runner = Node 原生 `node:test`**（不装 Vitest）；凡强依赖 `vitest` 运行时的上游包（如 `client-runtime` 顶层与 `session-snapshot` 顶层）不可直接整包 import，只能拆取无 Vitest 依赖的子原语或借鉴其设计；
   - **控复杂度（v2 反虚荣北极星）**：严控 `LOC(tests+checks)/LOC(src)`，冻结新增纯文档/元数据 L0 门禁，优先把新规则合入既有守卫或用上游原生工具**替代**自研慢脚本；
   - **`vendor/dsh` 绝对只读**：所有借鉴只能在本仓消费公开/源码原语或内化模式，绝不修改 `vendor/dsh`。

---

## 2. `vendor/dsh`（`dsh-v0.2.2-rc.5`）六大维度逐项深挖与借鉴方案

### 2.1 实时探针与开发态观测（最高杠杆：P0-1）

#### 武器 1：`@deepseek-ai/dsh-experimental-inspector-profile`（三合一开发观测套件）
- **真实源码锚点**：
  - `vendor/dsh/packages/experimental/inspector-profile/README.md` & `cordis.patch.yml`
  - `vendor/dsh/packages/experimental/client-ui-stats/README.md`（**0.2.2 全新包**）
  - `vendor/dsh/packages/experimental/inspector/README.md`
  - `vendor/dsh/packages/experimental/session-inspector/README.md`
- **它提供了什么**：
  1. **`client-ui-stats`（Statistics 会话标签页，0.2.2 全新）**：与 Chat / Trajectory 并列，按 turn → step 展开显示：
     - `context` 大小、`output` tokens、**token-weighted KV-cache 命中率**（避免单步冷启动被热步均值掩盖）、TTFT、model 耗时 vs tool 耗时（并行 tool 按区间并集画总时间条）、输出速度；
     - 可开关 `Show context delta`（高亮负增量如 compaction）和 `Show event rows (incl. compaction)`——把 `compaction`、`request/header`（provider/model/series/tool count）、`system/prompt` 变更、`tool-set` 增删、`llm/retry`、`assistant/attempt`、`context-refresh`、`approval`、`prune` 全部内嵌到时间线中！
     - **对 Deep Research 的独特价值**：Deep Research 是极典型的长程、多工具、多角色、强依赖 KV-cache 与上下文预算控制的场景。过去要查“为什么第 6 步缓存突然跌穿 / 工具集是否漂移 / 哪步触发了 compaction / 重试风暴花了几秒”，需要跑完再调 `run-trajectory` 或 `stream-diagnostics`；有了 `client-ui-stats`，跑中在浏览器里一眼可见。
  2. **`experimental-inspector`（Host + Client 双端内嵌 Chrome DevTools + 结构化观测 API）**：
     - 快捷键 **`Ctrl/Cmd+Shift+.`** 直接在底部展开完整内嵌 Chrome DevTools（已打包 `chrome-devtools-frontend`，零外部下载），同时附着 **Host NodeJS 进程** 与 **当前页面 Client 域** 的 Console / Sources / Memory / CPU Performance；
     - **内置 Host `globalThis.fetch` 捕获**（`captureFetch: true`）：记录完整 URL、请求/响应头、请求体与响应体，支持 `Network.streamResourceContent` 实时查看 **SSE EventStream** 与取消/截断状态；
     - **Elements 面板实时投影 Host + Client Cordis 树**（`CordisTreeSnapshot`，保留断连客户端快照带 `disconnected` 标记），且暴露 **CDP 无关的程序化 API**：
       - `ctx.inspector.publish(topic, jsonPayload)`（有界队列、不阻塞主流程、溢出报 sequence gap）
       - `await ctx.inspector.cordis.getTree()`（不开启 CDP 即可程序化抓取整棵 Host+Client Cordis Fiber 树！）
  3. **`experimental-session-inspector`（虚拟化 Raw Log + Chat Group + 十字准星拾取器）**：
     - 右栏打开 **Session log**，可在 `Raw log`（按 `turn/start`→`step/start`→`block-start` 分组，流式 delta 折叠，支持 `*delta*` 类型过滤）与 `Chat group`（懒展开对象树，支持引用面包屑跳转）间切换；
     - **十字准星拾取器（`elementsFromPoint`）**：直接点击主聊天区任意渲染元素，反向定位到背后对应的 Chat Node 与 Raw Session Event，无须人工 grep 日志！
- **与本仓现有观测手段的生态位分工（互补，非替代）**：
  - `inspector-profile`（**交互开发态实时剖析**）：仅在开发通道 opt-in 开启（例如未来给 `run-driver` 增加 `--inspector` 开关挂载 overlay，**严禁进入用户发布默认配置**，因其 `captureFetch` 不脱敏且 CDP 具备本地代码执行权限，须严格绑定 `127.0.0.1`）。
  - 本仓 `dev-tab-diag` 黑匣子 + `live-incident.mjs`（**常驻低开销、脱敏落盘、无人值守/事后取证**）：人遇到一闪而过的 Toast/异常后切回 Agent 一键诊断，仍然不可替代。
  - 本仓 `probes/stream/llm-stream-tee.cjs`（**无 GUI / CI / 原始未解码字节落盘取证**）：覆盖 Direct Undici 或无 Web Inspector 场景，仍然保留。
  - **额外高杠杆用法**：本仓 Host 插件（`fetch-fallback`、`guards`、`defaults`、`method-library-tool`）目前只打 `ctx.logger` 文本日志；未来可**可选检测 `ctx.get('inspector')`**，在开发者开启 Inspector 时额外调用 `ctx.inspector.publish('deep-research:guard', ...)` 发结构化 JSON 观测事件；甚至在 `preset.e2e` / 调试脚本中用 `ctx.inspector.cordis.getTree()` 诊断复杂的 Fiber 挂载问题。

---

### 2.2 测试工具与进程内 Harness（P0-3 / P0-5 / P1-2 / P1-3）

#### 武器 2：`@deepseek-ai/dsh-tool-testkit`（0.2.2 全新，零 Vitest 依赖，P0-5）
- **真实源码锚点**：`vendor/dsh/packages/test-support/tool-testkit/src/index.ts`（92 行，仅依赖 `@deepseek-ai/cordis`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-llm`）。
- **核心能力**：
  - `defineContentToolFixture(options)`：快速构造符合新输出契约（canonical JSON schema）的测试工具；
  - `executeToolFixture(ctx, input)`：不跑 Agent turn，直跑生产级 `ToolExecutionPipeline`（`prepare → dispatch → complete`）；
  - `executeModelToolFixture(ctx, input)`：把原始 JSON 字符串参数喂给 `ctx.tools.execute`（真实选定执行器 + 解析 + guard + post-execute 全链路）。
- **本仓借用场景**：
  - 本仓有 3 块高频演进的 Host 工具/拦截面：`packages/deep-research-pack/src/guards/`（角色写边界拦截、`present` 前置门、post-execute 纠偏）、`src/method-library-tool.ts`、`src/fetch-fallback/`。
  - 以前测试这些模块与真实 `ToolExecutionPipeline` 的交互，要么手写桩上下文，要么跑慢速子进程 `checks/smoke/method-library-tool.e2e.mjs`。
  - 直接在 `tests/pack/`（`pnpm test:spec` 进程内）引入 `dsh-tool-testkit`，可在 **几十毫秒内** 跑完真实 `ToolExecutionPipeline` × 本仓 `guards` × `method-library-tool` × `fetch-fallback` 的全量正反例（非法 JSON 参数、越权路径被 `ctx.tools.guard` 拒绝后不触发 `execute`、post-execute 改写输出等），彻底落实「E2E 是雷达，回归下沉进程内」。

#### 武器 3：V4 会话格式官方校验目录 `session-format-catalog`（修补 P0-3 真实滞后）
- **真实源码锚点**：
  - `vendor/dsh/docs/session-format-status.md`（明确 `latestFinalizedVersion: 4`、`latestReleasedVersion: 4`）
  - `vendor/dsh/packages/session/session-format-catalog/src/index.ts`（`sessionFormatCatalog`、`createSessionFormatCatalogWithChildren`、`historicalSessionFormatCatalog`）
- **实证问题**：`tests/pack/dsh-host-bench-helpers.ts:20,35` 仍使用 `vendor/dsh/packages/session/session-format-v0-to-v1/src/index.ts` 的 `assertReleasedPayloadSemantics(event, 1)`，校验口径滞后了 3 个代次（V1 vs V4，0.2.2 的 V4 已引入扁平 tool-role 消息等变更）。
- **借用方案**：将 `dsh-host-bench-helpers.ts` 升级为消费 `sessionFormatCatalog` 的当前代校验逻辑，并让 `checks/lib/shared/session-log.mjs` 在测试中与 `sessionFormatCatalog` 对齐抽样互验，消灭「夹具通过 V1 校验但与真实 V4 写入器脱节」的隐患。

#### 武器 4：构建产物级 jsdom 整壳装配模式（`assembled-boot.ts` + `client-runtime/src/assembly/`，P1-2）
- **真实源码锚点**：
  - `vendor/dsh/apps/web/tests/assembled-boot.ts`（372 行）& `vendor/dsh/apps/web/tests/assembled-remote.ts`
  - `vendor/dsh/packages/test-support/client-runtime/src/assembly/`（`bundle-roster.ts`、`test-client.ts`、`remote-default-responses.ts`、`remote-proxies.ts`、`access.ts`、`context-menu.ts`）
- **为什么 0.2.2 这一套特别有启发**：
  - 本仓 `docs/testing.md` W1 曾记录「勿整包 import `client-runtime`（依赖 `@deepseek-ai/dsh-web-app` 且 `package.json` 的 `dependencies` 含 `vitest`）」，因此我们的 `dsh-client-bench-helpers.ts` 只手工挂载了 5 个核心原语（源码级，未走 `lib/client.js` 打包物）。
  - 但 0.2.2 的 `apps/web/tests/assembled-boot.ts` 展示了一条**极巧的中间层路径**：不启动真 Host、不启动 Chromium，直接在 **jsdom** 中用真实的 `AppWebEntry` + `orderByModuleGraph` + `bootInjections` 加载**构建后的 `lib/client.js` 产物**，底层挂载 `RemoteMock` + `remoteDefaultResponses`，并原生支持：
    - **全员激活硬断言**（`web boot: warning` 直接判红）；
    - **`reload(name)` / `unload(name)` 真实模块级 HMR 热重载测试**；
    - **`StaticRemoteAccess` / `staticAccessPlugin(allows)`**（测试只读/受限访问权下的 UI 降级，0.2.2 新增 `src/access.ts`）；
    - **`contextMenuHook(open)`**（0.2.2 新增，测上下文菜单手势与未 stub 激活即抛错）。
- **本仓适配策略**：不引入带 `vitest` 的 `vitest.ts` 壳，而是抽一层轻量 `node:test` 兼容的 `assembled-client-bench`（直接加载本包构建产物 `packages/deep-research-pack/lib/client.js` + `RemoteMock`），把「`lib/client.js` 打包后能否被真 `ModuleLoader` 加载、激活、HMR 重载、响应断连」的验证时间从真浏览器分钟级压到 **< 1 秒**。

#### 武器 5：`@deepseek-ai/dsh-llm-replay` 0.2.2 高级特性（P1-3）
- **真实源码锚点**：`vendor/dsh/packages/test-support/llm-replay/README.md` & `src/index.ts`（零 Vitest 依赖）。
- **本仓已用 vs 未用落差**：
  - 已用：`snapshot-replay.entry.mjs` 挂插件回放单会话；`agent-eval.spec.mjs` 调 `deriveReplayScript` 验证 1 条回放切片。
  - **尚未利用的高价值能力**：
    1. **`replay.override.json` 的 `{ patches: [{ at, entry }] }`**：无需整段重写录制日志，只精准替换第 N 次模型调用为 `throw`（支持 `accepted: true` 区分 pre-2xx vs post-2xx 失败）或 `hang` + `readyFile`（确定性取消屏障——外部驱动看到 `readyFile` 落盘后再发取消信号，零 sleep 测中途取消与恢复！）；
    2. **`{{fromRequest:<regex>}}` 动态模板替换**：从实时请求 JSON 里抽取动态值（如每次新生成的 `drt_<slug>` 或临时路径）回填进回放流，解决带随机路径的写文件工具难以回放的顽疾；
    3. **`childFiles`（`session.<ordinal>[.vN].jsonl`）多会话嵌套回放**：按 first-call 顺序自动把不同录制脚本绑定给 Lead 和各 Subagent 子会话，超出录制数量即 fail-loud——**天然适配 Deep Research 的 Lead → Scout / Analyst / Critic 委派链路**；
    4. **`ReplayHandle.assertConsumed()`**：在 teardown 强制校验全部录制脚本及游标均已消费，杜绝「半路早退/漏调模型却假绿」；
    5. **`systemPromptUpdate: 'in-history'`** 路由配置与 `paceMs` 真流式节奏回放（测前端流式渲染与取消竞态）。

---

### 2.3 端到端手段、浏览器工程与 UI 视觉评审（P0-2 / P1-5）

#### 武器 6：`watchConsole` 四重绊线 + `acknowledgeReloadConnectionLoss`（P0-2）
- **真实源码锚点**：`vendor/dsh/apps/web/tests/scaffold.ts:1789-1812` & `apps/web/tests/README.md:19`。
- **上游核心设计**：
  ```ts
  // 任何一条出现都判场景失败，防止「最终一致/自动重连/可选插件静默失活」掩盖真故障
  if (/connection lost|gap repair|discontinuous|web boot: warning/i.test(text)) warnings.push(text)
  ```
  同时对**有意触发的页面刷新**提供 `acknowledgeReloadConnectionLoss(tripwire, warningStart)`，精准只豁免刷新窗口的 `connection lost`，绝不放过 `gap repair` / `discontinuous` / `web boot: warning`。
- **本仓现状对比**：经核查 `checks/smoke/client-load.entry.mjs:296-297` 等 5 支浏览器冒烟，`test-lanes` 虽已机械强守 `pageerror`，但对 `console` 仅捕获 `msg.type() === 'error'`，**四条 `console.warn` 绊线全部空白**。由于 DSH 0.2.2 产品启动对非必需插件加载失败只打 `web boot: warning`，补齐这一绊线能立刻堵住客户端插件静默 `pending` 的假绿洞。

#### 武器 7：`pinBrowserClock` / `pinHostClock` 与 `scrollIntoView` 防脱挂辅助（P0-2）
- **真实源码锚点**：`vendor/dsh/apps/web/tests/support.ts:170-234`。
- **上游踩坑总结的极佳工程细节**：
  - `pinBrowserClock` 刻意**不用** Playwright 的 `page.clock`（在同时 mock Host `Date.now` 时，导航后 Playwright 会重放时间差产生负数延迟，被浏览器截断为 32 位整数变成几周超时导致所有定时器卡死！），而是用 `Proxy(NativeDate)` 只平移日历时间、保持真实 `setTimeout`/`rAF` 推进；
  - `scrollIntoView(locator)` 通过轮询 `element.isConnected` 解决虚拟列表/重渲染导致的 element detach 抖动。
- **本仓价值**：本仓已有 `local-date` 跨午夜事故历史（BUG-017/BUG-416），`client-load.entry.mjs` 与 `snapshot-replay.entry.mjs` 若引入 `pinBrowserClock`（约 15 行纯 JS）并清理 `client-load.entry.mjs:308,314` 等处的固定 `await wait(1_500)`，可同步提升稳定性与速度。

#### 武器 8：`docs/cookbook/reviewing-ui-design.md` + `docs/ui-design-review-cases.md` + `.agents/skills/record-browser-gif/`（0.2.2 全新，P1-5）
- **真实源码锚点**：
  - `vendor/dsh/docs/cookbook/reviewing-ui-design.md`（0.2.2 新增）
  - `vendor/dsh/docs/ui-design-review-cases.md`（0.2.2 新增）
  - `vendor/dsh/.agents/skills/dsh-client-ui-ux/SKILL.md` & `dsh-responsive-ui/SKILL.md` & `record-browser-gif/SKILL.md`
- **值得借鉴的方法论**：
  - 本仓已有强硬的自动化几何防线（UI/UX 防线 v3），但缺乏**结构化视觉评审规程**；
  - 上游 cookbook 明确了按视觉影响半径选最小评审范围、按「对齐与空间分组 → 密度 → 层级 → 复合状态（selected+hover / expanded+focus / busy+disabled）→ 组件选择 → 图标光学与几何」排序、把每条发现表述为**可观测的空间关系违规**而非泛泛的“间距不对”、并在 `.ui-review/` 保留同条件 before/after 配对图；
  - `record-browser-gif` 技能为驾驶舱交互大改交付人类验收提供现成的轻量化动图取证规范。

---

### 2.4 日志、启动诊断、会话查询与结构化取证（P1-1 / P1-4）

#### 武器 9：DSH 0.2.2 原生启动诊断快照与兼容性预检（P1-1）
- **真实源码锚点**：
  - `vendor/dsh/packages/boot/app-boot/src/startup-diagnostics.ts`（`captureStartupComposition(ctx)`）
  - `vendor/dsh/apps/cli/src/startup-diagnostics.ts`（`reportStartupFailure` → 自动写入 `$DSH_HOME/logs/startup-<timestamp>-<uuid>.log`，权限 `0600`）
  - `vendor/dsh/packages/boot/app-boot/src/compatibility-preflight.ts`（`prepareProfileEntries` 校验 `engines.dsh` 与清单格式，输出结构化 stderr 禁用原因）
- **核心价值**：
  - `captureStartupComposition` 在启动失败销毁前抓取最多 256 个插件行状态（未激活行排最前）和 256 条缺失服务观察——甚至能区分**「完全没人注册该服务」vs「有人注册但在 `other-scope`（Cordis 隔离域不可见）」**！
  - **对本仓立即可落点**：
    1. `probes/analyze/live-incident.mjs` 增读 `$DSH_HOME/logs/startup-*.log` 最新一条（若有）并做脱敏摘要——通道启动崩掉时，一屏直达根因；
    2. `checks/smoke/preset.e2e.mjs` / `lifecycle.entry.mjs` / `cold-start.entry.mjs` 失败时，自动打印关联的 `startup-*.log` 路径与未激活行列表，不再只给模糊超时。

#### 武器 10：原生会话查询、统计与可读导出原语（P1-4）
- **真实源码锚点**：
  - `vendor/dsh/packages/session-query/session-log-export/src/markdown.ts`（导出纯函数 `formatSessionMarkdown(events, sourcePath?)`，零 IO、不启 Cordis）
  - `vendor/dsh/packages/session-query/session-query/src/observation.ts`（`observeSession` / `inspectSession` / `traceSession` / `traceEvent`；带 LRU `stat`-revision 缓存与崩溃未闭合 turn 内存补齐 `interruptedTurnClosers`）
  - `vendor/dsh/packages/session/session-stats/`（全日志 8 指标：`turns`/`steps`/`llmMs`/`toolMs`/`ttftMs`/`ttftSteps`/`decodeMs`/`decodeTokens`，不受分页与 compaction 影响）
  - `vendor/dsh/packages/session/session-turn-outline/`（全会话 turn 边界、prompt/response 预览与精确回页 `seq`）
- **本仓借用策略（避免重写现有 13 支 `probes/analyze/`）**：
  - **低成本直用**：在 `probes/analyze/scene-capture.mjs` 或 `run-trajectory.mjs` 中直接调用无 IO 纯函数 `formatSessionMarkdown(events, sourcePath)`，把失败或验收会话一键转成结构化可读 Markdown（自动折叠工具调用进 `<details>`、过滤内部噪声、关闭未闭合代码块、不泄漏附件字节），极大方便人工复盘与贴进 bug 卡；
  - **Host 运行态收敛**：若驾驶舱或 Host 侧未来需要展示全会话耗时/步数统计或 turn 快速跳转，直接消费原生 `sessionStats` / `turnOutline` 投影，不要在 `packages/deep-research-pack` 里另写第二套 fold；
  - **离线读盘基座保持不动**：`checks/lib/shared/session-log.mjs`（纯 `node:zlib` 逐帧解 zstd、支持崩溃半截尾帧 `truncatedTail` 三态恢复）服务于无 Host 的离线 CLI 审计（`node-gate` / `verdict-audit` / `silent-zone-audit`），应继续保留，但可加一条契约测试用 `sessionFormatCatalog` 交叉校验其解码输出。

---

### 2.5 静态检测、打包校验与环境卫生（P0-4 / P1-5）

逐一对照 `vendor/dsh/scripts/` 中的检查脚本与本仓已有 L0/契约守卫，剔除已覆盖和 monorepo 专属项，筛选出 **5 项真正有增量价值的静态/环境机制**：

| 机制 | `vendor/dsh` 源锚点 | 本仓现状对比 | 增量价值与建议落点 |
|---|---|---|---|
| **代理环境变量清洗**（**P0-4**） | `scripts/test-proxy-environment.ts` | `checks/lib/shared/env.mjs` 仅清洗凭据变量，未洗 8 个 `*_PROXY` 变量，也未警示 `NODE_USE_ENV_PROXY` | 极高。在 `scrubbedEnv` 中增洗 8 个代理变量（保留显式白名单逃生口），防止开代理的开发机污染本地 loopback mock/web 测试 |
| **插件入口值导出 TypeChecker 校验** | `scripts/verify-plugin-entry-exports.ts`（**0.2.2 新增**） | `export-shape.spec.mjs` / `export-shape.vendor.spec.mjs` 已检查无 `export default` 与 `inject` 形态，但未阻断函数插件入口泄漏多余运行时值导出 | 高。可并入 `tests/checks/repo/semantic-guardrails.test.mjs`，确保 7 个插件入口除 `name`/`inject`/`Config`/`apply`（及明确豁免的纯导出）外不泄漏额外运行时值，防止跨文件静态 import 绕过 Loader |
| **插件入口禁顶层 `await`** | `scripts/verify-no-top-level-await.ts` | 尚未机械守卫 | 中。可并入 `semantic-guardrails.test.mjs`，避免 Host/Client 插件入口误写顶层 `await` 造成 Cordis 加载阻塞或经典脚本打包异常 |
| **`publint` + 浏览器格式白名单 + Rolldown 打包外部依赖核验** | `scripts/publint-browser-format.ts`、`scripts/browser-bundled-externals.ts` | `pack.e2e.mjs` + `pack-deps.mjs` 已有较强静态/产物检查，但未走 `publint` 验 npm 消费兼容（`exports`/`types`/条件导出），也未通过 Rolldown 解析核验浏览器包意外内联第三方库 | 中。可在 `checks/smoke/pack.e2e.mjs` 按需集成 `publint`（复刻 `isBrowserBundleFormatFalsePositive` 精准放行 `lib/client.js` classic-script），防止发包后被外部宿主拒载 |
| **`locale` 占位符一致性 & 不可见字符检查** | `scripts/verify-locale-metadata.ts`（**0.2.2 新增**）、`scripts/verify-client-ui-i18n.ts` | 本仓已有 `changing-ui-copy` 技能及双语测试，但 6 个 `locale-*` JSON 目录尚未统一检查 `{placeholder}` 参数匹配与零宽不可见字符 | 中低。无需新建门禁，直接扩展现有双语契约测试即可 |
| **CI 测试防抖动纪律** | `.agents/skills/dsh-ci-test-reliability/SKILL.md` | 本仓 `client-load.entry.mjs` 等脚本仍存在固定 `await wait(1_500)` / `wait(1_000)`，且端口分配采用静态独占端口 | 中。吸收其「状态同步替代 sleep」「Dispose to quiescence」「跨平台 mtime/Windows 句柄释放语义」用于渐进治理慢冒烟 |

> 注：关于 `scripts/verify-no-bare-dispatcher.ts`（禁止直接 `new undici.Agent()` 绕过 `@deepseek-ai/dsh-http-proxy`）：经实查 `packages/deep-research-pack/src/` 目前零 `undici` / `dispatcher` 调用，暂无需写门禁；但作为架构纪律值得记住——未来若扩展 `fetch-fallback` 自定义网络层，不得构造裸 undici dispatcher 绕过宿主代理。

---

## 3. 明确不建议引入或仅留观察的 DSH 手段

Owner 视角最关键的克制是**明确说「不做什么」**，避免把 DSH 66+ 包 monorepo 的重型基建错误移植到单插件仓：

1. **不引入 `@deepseek-ai/dsh-otel` / `dsh-session-telemetry-otel` / `dsh-product-telemetry-otel`**：
   - 原因：它们服务于集中式 OTLP collector 上报（内存队列、无本地落盘、best-effort、不含默认脱敏规则）。本仓是本地桌面研究插件，排障需要**本地确定性落盘证据**（`web.log` + `dev-blackbox` + `session.v4.jsonl.zstd` + `inspector`），接入 OTel 属于重基础设施负资产。
2. **不迁移测试 Runner 至 Vitest，不整包导入 `dsh-client-test-runtime` / `dsh-session-snapshot` 顶层入口**：
   - 原因：`client-runtime/package.json`（`dependencies` 含 `vitest`）与 `session-snapshot` 顶层入口都强耦合 Vitest 运行时。本仓基于 Node 24 原生 `node:test` + `tsx` 已稳定、极快且零外部 runner 维护税；坚持只直引零 Vitest 依赖的上游包（`tool-testkit`、`remote-mock`、`llm-replay`、`llm-mock-server`、`agent-loop-testkit`、`loader-smoke`、生产原语）或借鉴模式。
3. **不照搬 DSH 的 per-file 100% 覆盖率硬门禁及分区并发框架（`coverage-partitions` / `coverage-fork-diagnostics`）**：
   - 原因：本仓 `docs/testing.md` §2.6 已定案——`pnpm test:coverage:src` 作为**诊断雷达**而非百分比 KPI 红线，避免催生为凑行数而写的自引用脆弱测试；且本仓规模不需要 Vitest 多分区 fork 诊断。
4. **不复制 DSH 的文档/目录治理门禁集群（`verify-doc-*` / `verify-md-wrap` / `verify-mermaid` / `verify-config-source-ownership` 等）**：
   - 原因：v2 质量架构已明确**冻结新增纯文档/元数据 L0 门禁**，严控 `LOC(tests+checks)/LOC(src)`；本仓只吸收能直接拦住**运行时/打包/契约真缺陷**的少数编译器规则，并入已有 `semantic-guardrails.test.mjs` 或 `pack.e2e.mjs`。
5. **不整体引入 `benchmarks/` 性能/内存压测套件（`run-memory-pressure-bench` / `session-open` 等）**：
   - 原因：核心引擎与会话打开性能已由 DSH 上游自身门禁把守；本仓仅在未来大 run（如百节点 `plan-graph` 或超长 `findings.md` 渲染）出现真实性能瓶颈时，按需借鉴其「plain Node 非 tsx + 合成大数据 + 堆/耗时预算」单点压测范式。
6. **避坑记录：`vendor/dsh/packages/runtime-diagnostics/invariants` 已是空壳残留**：
   - 实查该目录仅剩历史 `node_modules`、无 `package.json` 与源码，切勿在后续设计中误判上游提供运行时不变量框架。

---

## 4. 建议的渐进式落地批次（仅供审阅，暂不立卡）

若 Repo Owner 认可上述判断，建议按 **3 个小而清的垂直切片** 推进（每个切片都能先红后绿、低维护税、不拉高测试代码膨胀比）：

- **Batch 1（修补 4 处已实证滞后/盲区 + 立即提效调试，全部 P0）**：
  1. `tests/pack/dsh-host-bench-helpers.ts` 线协议校验从 `session-format-v0-to-v1` 升至 `session-format-catalog` V4；
  2. `checks/lib/shared/env.mjs` 补 8 个 `*_PROXY` 变量清洗；
  3. 5 支浏览器冒烟统一接入 `watchConsole` 四重 `console.warn` 绊线（`web boot: warning` / `connection lost` / `gap repair` / `discontinuous`）+ `pinBrowserClock`；
  4. 开发通道 `tools/channel/` 增加 opt-in `--inspector` 开关，一键挂载 `@deepseek-ai/dsh-experimental-inspector-profile`（`inspector` + `session-inspector` + `client-ui-stats`），并在 `docs/guides/probe-playbook.md` 补齐开发态观测路由；
  5. 引入 `@deepseek-ai/dsh-tool-testkit`（零 Vitest 依赖）为 `guards/` + `method-library-tool` 建立毫秒级进程内真实 `ToolExecutionPipeline` 回归，评估下沉 `method-library-tool.e2e.mjs` 的纯逻辑用例。
- **Batch 2（诊断与回放能力跃升，P1 核心）**：
  1. `probes/analyze/live-incident.mjs` 与启停冒烟接入 `$DSH_HOME/logs/startup-*.log` 自动采集与脱敏摘要；
  2. 在 `tests/run/` / `checks/smoke/` 激活 `dsh-llm-replay` 的 `replay.override.json`（`patches` + `hang/readyFile` + `accepted: true`）、`{{fromRequest}}`、`childFiles` 与 `assertConsumed()`，把多角色委派与中断恢复下沉为 keyless 确定性回放；
  3. 在 `probes/analyze/scene-capture.mjs` / `run-trajectory.mjs` 接入 `dsh-session-log-export` 的纯函数 `formatSessionMarkdown`，输出可读失败复盘稿。
- **Batch 3（构建产物级客户端装配 + 精选静态护栏，P1 增强）**：
  1. 借鉴 `apps/web/tests/assembled-boot.ts` 搭建无 Vitest 的构建产物级 jsdom 装配测试，秒级验证 `lib/client.js` 加载/激活/HMR 重载；
  2. 将「插件入口多余运行时值导出」「禁入口顶层 `await`」并入 `semantic-guardrails.test.mjs`，在 `pack.e2e.mjs` 评估接入 `publint`（带 `isBrowserBundleFormatFalsePositive` 白名单）；
  3. 参照 `dsh-ci-test-reliability` 清理 `client-load.entry.mjs` 中的固定 `wait(1_500)` 并沉淀 UI 变更视觉评审要点。

---

## 5. 什么会改变以上结论

1. **若未来本仓决定统一迁移到 Vitest**（或 Node 侧与上游测试框架整合）：则 `dsh-client-test-runtime` 的整包 `createClientTest` 与 `dsh-session-snapshot` 的 `define*SnapshotSuite` 将直接可用，无需自行封装无 Vitest 适配层。
2. **若上游 DSH 后续版本将 `client-ui-stats` / `inspector` / `session-inspector` 移出 `experimental/` 并变更包名或配置契约**：需同步调整 dev `--inspector` overlay 指向（仍受 `bundle-composition.vendor.spec.mjs` 保护）。
3. **若本仓面向团队/企业部署需要集中观测多台机器的 Deep Research 运行质量**：届时 `@deepseek-ai/dsh-otel` + `dsh-session-telemetry`（配合自定义 `sessionTelemetry/record` 脱敏瀑布流）的结论将由「不借」转为「按需接入」。
4. **若 `dsh-tool-testkit` 或 `dsh-llm-replay` 在后续上游版本引入 `vitest` 强依赖**：则需回退为仅引用其无 runner 依赖的子模块或内部适配。
