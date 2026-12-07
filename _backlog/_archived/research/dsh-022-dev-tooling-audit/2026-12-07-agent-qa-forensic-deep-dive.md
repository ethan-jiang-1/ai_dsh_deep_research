---
topic: "Agent 质量把控与侦探式 QA 深挖：从真实逃逸反推 DSH 0.2.2 最优原生借鉴方案"
intent: "站在 Agent QA 与侦探质量保证专家视角，从本仓真实逃逸缺陷（BUG-680..702、L4 人工走查盲区、多角色长程 Agent 隐性退化）出发，深度反查 vendor/dsh（dsh-v0.2.2-rc.5）底层的 AgentLoop/Subagent/Workflow/Checkpoint/Web-E2E/Observability 源码，提炼出投资回报率最高的 7 根侦探级质量支柱与 Top 10 精选借鉴清单。"
---

# Agent 质量把控与侦探式 QA 深挖：DSH 0.2.2 最优原生借鉴方案

> 本篇是 [全景盘点（第一遍）](2026-12-07-dsh-022-dev-tooling-audit.md) 的加压深挖版。
> 第一遍回答「`vendor/dsh` 里有什么、哪些能用」；**本篇回答「站在 Agent 质量把控与侦探 QA 视角，从本仓真实被咬过的痛点出发，DSH 0.2.2 里真正能把隐蔽 Agent 缺陷和跨版本逃逸按死在摇篮里的最优武器到底是哪几把？」**
>
> 范围纪律：纯只读研究，不修改仓库内任何代码、测试、门禁、文档或 `vendor/dsh`。

---

## 0. 侦探第一课：先看“案发现场”——本仓最近真正漏掉了什么？

在挑工具前，先看本仓刚刚发生的真实逃逸证据（`docs/reference/escape-rate-ledger.md` 累计 477 张缺陷卡，以及升入 DSH 0.2.2 后密集暴露的 23 张新卡 `BUG-680..702`），可以清晰归出 **6 类高隐蔽逃逸面**——它们全部是普通单测和传统冒烟**天生看不见**的盲区：

| 逃逸面 | 本仓真实案发现场（已实证） | 为什么旧防线没拦住 |
|---|---|---|
| **M1. 静默插件失活与协议代次漂移** | `BUG-680`（headless fixture 漏 `sandbox-policy` 导致 22 条插件 `pending`）；`BUG-682`（`session-title-fallback` 泄漏 0.2.2 `time-context`）；`BUG-683`（`research-graph` 忽略 0.2.2 `task_owner_id`）；以及本仓 `dsh-host-bench-helpers.ts:20,35` 仍停在 V1 校验、`client-load.entry.mjs:297` 漏掉 `console.warn` | 宿主对非必需插件未激活只打 `web boot: warning`，不抛 `pageerror`；Host 夹具停在 V1 线协议 |
| **M2. 长程多步 Agent 的 KV-Cache 静默击穿与 Context 膨胀** | 本仓只有 `model-experience.e2e.mjs` 测**第 1 轮首请求** token 占比，**零断言**覆盖 step 1 → step 2 → turn 2 的前缀稳定性与真实 `cacheReadTokens > 0`；开发态看不到每步 cache 命中率与 tool-set/compaction 突变 | 首轮测不出跨步漂移；单步冷启动会被整场平均命中率掩盖 |
| **M3. 流式输出中刷新、断网重连与交互态竞态** | `BUG-699`（草稿预填丢换行、失败退出全屏）；`BUG-696/698/700/701`（触控/键盘焦点/快捷键/busy 行竞态）；`client-load.entry.mjs` 仍靠 `wait(1500)` 且从未测过**在飞流刷新 / WebSocket 掐断 3 次** | 静态快照与纯 `jsdom` 复现不了真实流式半成品状态、多路复用 WS 断连重同步与原生键盘焦点链 |
| **M4. 中断崩溃、未决工具调用与冷子会话恢复** | `docs/testing.md:89` 中 **L4 判据④「中断后从 run 工作区恢复」至今仍是人工走查**；`BUG-681`（单层 sessions 目录读取失效）；多角色中途崩掉后冷子会话发现与防盲目重试无自动化守卫 | 等待真实崩溃不可重复，只能靠人工手测 |
| **M5. Host 插件钩子折磨面（异常隔离 / mid-tool Abort / HMR 热卸载 / PTC 沙箱逃逸）** | 本仓有 7 个 Host 入口直接挂进 `tools.guard`、`tools/post-execute`、`session/event`、`systemPrompt.context`、`sessionProjections`，另有 `subagent`/`team`/`workflow-ptc`（`research-wave`），但 `fast-check` 目前只测了客户端 UI，Host 侧缺少「真实 `AgentLoop` 突发 × 中途取消 × 插件抛错 × 沙箱隔离」折磨测试 | 正常主路径绿不代表「`post-execute` 改写结果 + 同刻 abort/dispose」不破坏 `turn/start`↔`turn/end` 平衡 |
| **M6. 宿主 0.2.2 新壳面与跨语种暗坑** | `BUG-689`（0.2.2 新增 6 种语言打爆 `ContextMeter` 隐藏规则）；`BUG-692`（Electron macOS `app-region: drag` 吞掉引用浮层，**普通 Chromium CDP 点击根本测不出来！**）；`BUG-690/691/694/695/702` | 旧浏览器测试只跑 `zh`/`en`，且 CDP 模拟点击无法触发 Electron 原生窗口拖拽区吞点击 |

---

## 1. DSH 0.2.2 最值得「偷师」的 7 根侦探级质量支柱

带着上面 6 个案发现场，逐源码深挖 `vendor/dsh`（`dsh-v0.2.2-rc.5`）底层测试与工程基建后，以下是**真正高含金量、直击上述 6 类逃逸的 7 根支柱**：

---

### 支柱一：KV-Cache 前缀稳定性 × 模型体验三层验尸链（专杀 M2）

Deep Research 是典型长程多轮 Agent（一场 run 动辄 40–150 步），KV-Cache 一旦因某个插件在 step 之间悄悄改动 system prompt、runtime context 顺序或工具注册顺序而击穿，成本立刻放大 5–10× 且延迟暴涨——而所有功能测试依然全绿。

DSH 0.2.2 在底层建立了一套**教科书级的三层验尸链**：

1. **进程内无密钥层（毫秒级数学证明）**：
   - `vendor/dsh/packages/core/agent-loop/tests/request-reconstruction.spec.ts:69-74` 的 **`expectPrefixExtension(previous, current)`** 不变量：
     - 断言 `current.messages.slice(0, previous.messages.length)` 与 `previous.messages` **严格值相等**；
     - 断言 `current.tools` 与 `previous.tools` **严格相等**（配合 `tool-order.spec.ts` 证明无论工具插件按何种并发顺序注册，规范工具序恒定不变）；
     - 配合 `request-freeze.spec.ts` 通过 `ctx.on('llm/stream', (req, next) => ...)` 断言请求图被深度冻结（`deepFreeze`），历史消息不会被任何下游插件偷改。
   - 配合 `vendor/dsh/packages/context/harness-dev-context/README.md` 的**「value-free system prompt + runtime-context 承载动态值」**原则与 `docs/upgrade-guide/v0.2.2-rc.1/runtime-context-reminders/guide.md` 的 `<system-reminder>` 结构化 `source.sections` 规则，确保动态路径/端口/偏好变更永不重写 `system/message`。
2. **真模型生产可观测量层（防 mock 盲区）**：
   - `vendor/dsh/packages/core/agent-loop/tests/request-cache.e2e.ts:88-99`：在真 DeepSeek API 多步工具回合 + 续问回合中，直接读 `assistant/message` 事件上的生产遥测字段，断言 **`step 2` 起的每一次请求 `usage.cacheReadTokens > 0`**（明确说明：mock 只能证 append-extension，只有真 API 的 `prompt_cache_hit_tokens → cacheReadTokens` 才能证 provider 真正命中前缀缓存！）。
3. **开发态实时可视化剖析层（0.2.2 全新）**：
   - `vendor/dsh/packages/experimental/client-ui-stats/README.md`（由 `inspector-profile` 一键挂载）：在 Chat / Trajectory 旁新增 **Statistics 标签页**，展示每步 context 大小、`Show context delta`、**token-weighted cache hit rate**（防止单步冷启动被均值掩盖）、TTFT、model vs tool 耗时拆解，以及可展开的 `compaction` / `request/header` / `system/prompt` / `tool-set` / `llm/retry` / `assistant/attempt` / `context-refresh` 变更事件行。
4. **模型可见面设计硬标尺**：
   - `vendor/dsh/packages/preset/agent-preset/skills/dsh-doc/references/tool-design.md`（`agent-experience` 技能）的 5 条红线：**Delete obvious constraints / Describe behavior, not implementation / Put parameter rules on the parameter / Say each fact once / Measure the change（每次改工具定义前后对比首轮 prompt tokens）**。

> **本仓最优落地**：
> - 在 `tests/pack/` 加一条轻量 keyless 契约测试：挂载本包 `content` + `defaults` + `guards` + `method-library-tool` + 真实 `AgentLoop`，跑 2-step 工具调用 + 第 2 轮续问，执行 `expectPrefixExtension` + 工具序确定性断言；
> - 在既有真模型冒烟 `l4-lite.e2e.mjs`（或多轮 `behavior/` 探针）顺手加 3 行断言：多步调用的 `assistant/message.data.usage.cacheReadTokens > 0`（零额外 API 调用成本！）；
> - 在开发通道加 opt-in `--inspector` 开关挂载 `inspector-profile`，长 run 排障直接看 `client-ui-stats`。

---

### 支柱二：确定性流中断屏障 × 真实 WebSocket 掐断注入 × 四重控制台绊线（专杀 M1 / M3）

传统 Web E2E 测流式和断连之所以要么测不到、要么疯狂抖动，是因为靠 `sleep` 猜时机。DSH 0.2.2 的 Web E2E 藏着**三招极其犀利的侦探手法**：

1. **`llm/stream` Prepend 确定性流冻结屏障**（`vendor/dsh/apps/web/tests/session-replay-reload.e2e.ts:20-60`）：
   - 利用 Cordis 瀑布流钩子 `ctx.on('llm/stream', async function* (_options, next) { ... }, { prepend: true })` + `Promise.withResolvers()`，在首个非空 `text-delta` 发出后**瞬间把真实回放流定格在半空**；
   - 此时浏览器正处于真实 `[data-streaming="true"]` 活流态，测试从容执行 `page.reload()`（或切换页签 / 点取消 / 切语言），验证页面重载后活流基线无缝恢复，再 `release.resolve()` 放行剩余流，验证终态与再次重载、切走重开全部一致——**全流程零 `sleep`、零 API Key**！
2. **Playwright `page.routeWebSocket('**/api/remote.mux')` 真实多路复用 WS 掐断**（`vendor/dsh/apps/web/tests/connection-recovery.e2e.ts:31-85`）：
   - 拦截真实 `remote.mux` WebSocket，解析 `open` / `item` 帧精确计数 `ready` 与 `session/follow` `snapshot`；
   - 连续 3 次主动 `close({ code: 1012 })` 掐断双端 socket，断言：
     - `readyFrames` 与 `sessionBaselines` 均自动递增重连；
     - DOM 根节点 `element.isConnected === true`（未整页重挂）、`framenavigated === 0`；
     - **输入框里未发送的草稿 `draft` 完好无损**、`pageErrors === []`！
3. **`watchConsole` 四重绊线 + `pinBrowserClock` 防 32-bit 定时器死锁**（`apps/web/tests/scaffold.ts:1789-1812` & `support.ts:170-207`）：
   - 拦截 `console` 里的 `/connection lost|gap repair|discontinuous|web boot: warning/i`——任何一次静默重连自愈、事件序号断层或可选插件启动失败都立刻判红（有意 `page.reload()` 时才用 `acknowledgeReloadConnectionLoss` 精准豁免该窗口的 `connection lost`，绝不豁免其余三类）；
   - `pinBrowserClock` 用 `Proxy(NativeDate)` 只固定日历时间、保留原生定时器与 `rAF`，**避开 Playwright `page.clock` 与 Host fake clock 混用导致的 32-bit 负延迟卡死坑**。

> **本仓最优落地**：
> - **立即**：把 `watchConsole` 四重绊线与 `pinBrowserClock` 封装进 `checks/lib/harness/playwright.mjs`，覆盖全部 5 支浏览器冒烟（立刻堵死 `client-load.entry.mjs:297` 漏掉 `console.warn` 的洞）；
> - **进阶**：在 `client-load.entry.mjs` 或独立薄装配用例中引入 `page.routeWebSocket('**/api/remote.mux')` 断连 1 次验证「断网重连不丢草稿、研究状态/图谱/终稿页签不卡死」，并用流冻结屏障测「流式输出中途切页签/刷新」。

---

### 支柱三：程序化崩溃现场播种 × `dsh-llm-replay` 精确故障外科手术（专杀 M4，消灭人工 L4 判据④）

本仓 `docs/testing.md:89` 里最脆弱的一环是 **L4 判据④「中断后从 run 工作区恢复」长期依赖人工走查**。DSH 0.2.2 提供了**一整套零密钥、秒级可重复的崩溃与多角色回放外科工具**：

1. **`JsonlSessionPersistence` 程序化崩溃现场播种**：
   - `vendor/dsh/apps/cli/tests/profiles/headless/tests/semantic-checkpoint.expected.e2e.ts:39-101`：直接用真实 `JsonlSessionPersistence` 写盘造出一条「已发 `tool/call` 但没来得及写 `tool/result` 就崩溃」的断尾 V4 会话，再启动真实组装应用恢复续跑，断言系统注入 `TOOL_OUTCOME_UNKNOWN` 与 `"Do not retry blindly."`；
   - `vendor/dsh/apps/cli/tests/profiles/headless/tests/subagent-diagnostic.expected.e2e.ts:47-106`：直接写盘造出带 `subagent/catalog` 指向冷子会话的父日志，断言恢复后能正确发现 `[inactive]` 子会话而不会误判 `[corrupt]`；
   - 配套理解 `packages/session/session-checkpoint-policy/README.md`（模型请求前/顶层工具执行前/下一步开始前 fail-closed flush）。
2. **`dsh-llm-replay`（0.2.2 零 Vitest 依赖）五大外科手术特性**（`vendor/dsh/packages/test-support/llm-replay/src/index.ts`）：
   - `replay.override.json` 的 **`{ patches: [{ at, entry }] }`**（只精确替换第 N 步，保留其余整段录制）；
   - **`throw` + `accepted: true`**（精准区分 pre-2xx 与 post-2xx 失败提交点）；
   - **`hang` + `readyFile`**（确定性取消屏障：回放落盘 `readyFile` 后挂起，外部驱动收到文件信号立刻发 cancel，零 sleep 测中途取消）；
   - **`{{fromRequest:<regex>}}`**（从实时请求反抽随机 `drt_<slug>` 或临时路径回填进回放输出）；
   - **`childFiles` + `ReplayHandle.assertConsumed()`**（按 first-call 顺序自动绑定 Lead 与多路 Subagent 子会话脚本，并在结束时强制校验全部录制步均已消费，杜绝提前早退假绿）。

> **本仓最优落地**：
> - 用 `JsonlSessionPersistence` 播种 3 个经典 Deep Research 崩溃现场（① HITL1 挂起时通道重启；② Lead 已派发 Scout 写 `subagent/catalog` 后崩溃再续跑；③ `method-library-tool` / 写盘工具 `tool/call` 后未落 `tool/result` 崩溃恢复），配合 `dsh-llm-replay` 跑真实恢复断言——把 L4 判据④ 的核心机械恢复路径从人工走查下沉为 keyless 自动化回归。

---

### 支柱四：Host 插件契约折磨矩阵 × 多代理编排进程内直测（专杀 M5）

Deep Research 把大量核心纪律落在了 **Host 插件钩子与多代理编排** 上（`guards/` 的 `ctx.tools.guard` + `tools/post-execute`、`method-library-tool`、`fetch-fallback`、`session-title-fallback`、`researchRun` 投影、以及 `subagent` + `agent-team` + `workflow-ptc`）。DSH 0.2.2 给出了 4 套可以直接抄作业的**零 API Key 毫秒级折磨模式**：

1. **`@deepseek-ai/dsh-tool-testkit`（0.2.2 全新，零 Vitest 依赖）**（`vendor/dsh/packages/test-support/tool-testkit/src/index.ts`）：
   - `executeToolFixture`（直跑真实 `ToolExecutionPipeline`: `prepare → dispatch → complete`）+ `executeModelToolFixture`（直跑 `ctx.tools.execute` 选定执行器 + 坏 JSON 参数校验）；
   - 毫秒级进程内直测 `guards/` + `method-library-tool` + `fetch-fallback`，不必再动辄起 `loader-smoke` 子进程。
2. **`AgentLoop` 异常隔离与回合平衡折磨法**（`vendor/dsh/packages/core/agent-loop/tests/contract-regressions.spec.ts` + `properties.spec.ts`）：
   - 专查本仓 7 个 Host 插件挂到真实 `AgentLoop` 上时的 4 条生死线：
     1. 监听 `session/event` / `tools/post-execute` 抛异常是否被隔离、不破坏 `turn/start`↔`turn/end` 平衡；
     2. `guards` 的 `tools/post-execute` 改写工具输出后，`tool/result` 是否严格保留原 `call.id`；
     3. 在 `systemPrompt.context`（`content` / `defaults`）组装期间或 tool 执行中途触发 `cancel()` / `fiber.dispose()`（模拟 HMR 热重载）是否干净关闭 no-step turn 且零泄漏；
     4. 把 `fast-check` + `EchoAdapter` + `agent/status` 事件驱动（零 sleep）扩展到 Host 侧，随机突发注入用户消息/工具调用/取消，断言 `researchRun` 投影与 `session-title-fallback` 绝不卡死或错乱。
3. **`ScriptedSubagentProvider`（100 行可控子代理替身）**（`vendor/dsh/packages/subagent/tool-subagent/tests/scripted-provider.ts`）：
   - 带 `onStart` 屏障、可控 `stopReason` / `structured` / `diagnostic` / `capabilities` / `abort`，可在进程内毫秒级压测 Lead 委派 Scout/Analyst/Critic 的 `agentPreset` 选择、深度限制、structured verdict 解析失败与并行取消竞态。
4. **PTC 沙箱防泄漏逃逸测试**（`vendor/dsh/packages/workflow/workflow-ptc/tests/egress.spec.ts`）：
   - 注入金丝雀环境变量 + 代理凭据，在真实 `PtcWorkflowEngine` 里执行 `globalThis.constructor.constructor('return process')().env`，断言返回 `{}`——直接可作为本仓 `research-wave` 执行器（`content/waves/lens-fanout.js`）的安全护城河验证模板。

---

### 支柱五：Electron 拖拽区几何神谕 × 8 语种全集 × 交互状态机观测器（专杀 M6）

回顾 `BUG-687..702` 那一波 0.2.2 升级后才浮出水面的 UI 逃逸，几乎**每一张都能在 DSH 0.2.2 的 Web E2E 里找到“天生克星”**：

1. **解决 `BUG-692`（普通 Chromium 点击测不出的 macOS `app-region: drag` 吞控件）**：
   - `vendor/dsh/apps/web/tests/window-drag-coverage.e2e.ts:1-45` 直接复用共享纯几何模型 **`@deepseek-ai/dsh-client-web/src/window-drag/regions.ts`** 的 `isDraggableAt` / `INTERACTIVE_SELECTOR`：在普通 Chromium 里把根节点标为 `darwin`，对顶栏与浮层（如 `ResearchHub` 顶栏、引用悬停 portal、全屏精读工具栏）的活 DOM 坐标逐点查询 `isDraggableAt(x, y)`，**数学级证明没有任何可交互控件被拖拽区吞噬**！
2. **解决 `BUG-689`（0.2.2 新增 6 种语言打爆隐藏规则）**：
   - `vendor/dsh/apps/web/tests/additional-locales.e2e.ts` + `scripts/shipped-locales.ts`（`SHIPPED_LOCALE_IDS` = 8 种出厂语言）+ `scripts/verify-locale-metadata.ts`：不再只测 `zh`/`en`，而是在契约层遍历上游真实 `SHIPPED_LOCALE_IDS`，验证所有宿主覆盖规则与 `locale-*` 占位符/不可见字符在 8 语种下均不崩溃、不泄漏原始中文/未翻译 key（同时防 `BUG-694`）。
3. **解决 `BUG-693/696/698/700/701`（交互态与热卸载逃逸）**：
   - `vendor/dsh/apps/web/tests/client-plugin-live.e2e.ts:47-100` 的**固定状态矩阵观测器**：`resting → dark → light → hover → pointer-left → click → Shift+Tab/Tab 键盘焦点 → menu-open → loader.dispose()` 活卸载；
   - `vendor/dsh/apps/web/tests/assembled-boot.ts` + `client-runtime/src/assembly/` 的**构建产物级 jsdom 整壳装配**（不启 Chromium、不迁 Vitest，用 `AppWebEntry` + `RemoteMock` 秒级加载真实 `lib/client.js`，覆盖全员激活 + `reload`/`unload` HMR + `StaticRemoteAccess` 只读态 + `contextMenuHook`）；
   - `vendor/dsh/docs/cookbook/reviewing-ui-design.md` + `ui-design-review-cases.md` + `record-browser-gif`：给重大 UI 迭代补齐结构化 Whole-page 视觉评审与动图交付标准。

---

### 支柱六：全链路运行时侦测与取证闭环（开发态 + 崩溃态 + 复盘态，专杀排障黑盒）

DSH 0.2.2 已经把运行态排障链路打通成了「**活态观测 → 启崩快照 → 事后复盘**」三段，本仓只需轻接线即可直接获得 10 倍侦查效率：

1. **活态三合一观测**（`packages/experimental/inspector-profile`）：
   - **`client-ui-stats`**（Statistics 页签：KV-cache / TTFT / model vs tool / compaction / retry）
   - **`experimental-inspector`**（`Ctrl/Cmd+Shift+.` 内嵌 DevTools + Host `fetch`/SSE 捕获 + 非 CDP 程序化 API `ctx.inspector.cordis.getTree()` & `ctx.inspector.publish(topic, jsonPayload)`）
   - **`experimental-session-inspector`**（Raw Log + Chat Group + `elementsFromPoint` 十字准星点元素反查 Session Event）
   - 与本仓已有常驻脱敏黑匣子 `dev-tab-diag`（面向非开发者/事后取证）和 `llm-stream-tee.cjs`（面向无 GUI 原始字节落盘）严格互补。
2. **启崩瞬态快照**（`packages/boot/app-boot/src/startup-diagnostics.ts` + `apps/cli/src/startup-diagnostics.ts`）：
   - 启动失败自动写 `$DSH_HOME/logs/startup-<ts>-<uuid>.log`，`captureStartupComposition` 精准区分缺失服务的 `same-scope` vs `other-scope`（Cordis 隔离域错配）——让 `probes/analyze/live-incident.mjs` 与启停冒烟自动采集它，一屏定位 `BUG-680` 类 `pending` 事故。
3. **事后可读复盘导出**（`packages/session-query/session-log-export/src/markdown.ts`）：
   - 零 IO 纯函数 `formatSessionMarkdown(events, sourcePath?)` 直接把任意 V4 会话日志渲染成工具调用自动进 `<details>`、无附件字节泄漏的干净 Markdown 复盘稿，完美接入 `scene-capture.mjs` / `run-trajectory.mjs` / Bug 报告附证。
   - 同时让 `tests/pack/dsh-host-bench-helpers.ts` 从滞后的 V1 `session-format-v0-to-v1` 升级到 `packages/session/session-format-catalog`（V4 正本）。

---

### 支柱七：侦探级测试可靠性与反假绿心法（防抖动 + 防环境污染 + 防静态漏网）

这 4 项来自 `vendor/dsh` 踩过无数 CI 血坑后沉淀下来的硬规则，每一条都能显著降低本仓的误红与维护税：

1. **代理环境硬清洗**（`vendor/dsh/scripts/test-proxy-environment.ts`）：
   - DSH 0.2.2 接入 `@deepseek-ai/dsh-http-proxy` 后，开发机上的 Clash / Squid 环境变量（`HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY`/`NO_PROXY` 大小写共 8 个）会真实接管请求。本仓 `checks/lib/shared/env.mjs:11` 目前漏洗这 8 个变量，必须补齐（并提示 `NODE_USE_ENV_PROXY` 无法在进程启动后撤销）。
2. **「等待被观测状态，拒绝墙钟窗口；失败必须自带完整时间线」**（`vendor/dsh/.agents/notes/implemented/testing/2026-09-27-observation-waits-on-observed-state.md`）：
   - 绝不在测试开头设固定倒计时（如 `client-load.entry.mjs` 里的 `await wait(1_500)`），而是在被测状态交接点启动有界等待；
   - 超时或断言红时，**在失败消息里直接打出 per-step 状态转移时间线与宿主版本信息**（借鉴其 `onTestFailed` 打印 readiness timeline 的做法），做到「红一次就归因，绝不靠重跑碰运气」。
3. **CI 抖动 8 分类 × 5 级最小拓扑复现法**（`vendor/dsh/.agents/skills/dsh-ci-test-reliability/references/ci-flake-diagnosis.md`）：
   - 明确将任何非确定性失败分诊进 8 个互斥桶（Host 资源冲突 / 未达静默的 teardown / 进程全局污染 / 负载敏感同步 / 平台或入口差异 / 产品并发真缺陷 / 外部供应商抖动 / Runner 基础设施），并从「单进程 → 同进程并发 → 多进程并发 → 完整门禁 → 跨 Job 共享宿主机」逐级加压定位，**严禁靠加 timeout / 加 retry / 串行化全套测试 / 放宽断言掩盖问题**。
4. **3 条低噪高杀伤编译器/发包静态守卫 + Prose 校准法**：
   - 并入既有 `tests/checks/repo/semantic-guardrails.test.mjs`（不另立膨胀门禁）：① `verify-plugin-entry-exports.ts`（函数插件入口禁泄漏多余运行时值导出）；② `verify-no-top-level-await.ts`（插件入口禁顶层 `await`）；
   - 并入既有 `checks/smoke/pack.e2e.mjs`：`publint` + `publint-browser-format.ts`（精准放行 `lib/client.js` classic-script 误报）；
   - 借鉴 `dsh-trim-cot-leakage` 技能的**「HEAD 单测一问 + 召回探针先拿已知正例与近邻负例校准再信」**，用于审计本仓模型可见 skills / manual / 提示词质量，防失效引用污染模型注意力。

---

## 2. 终极排序：黄金十条（Top 10 Highest-ROI Picks）

站在 **Agent QA 专家 + Repo Owner** 双重立场，综合「**逃逸杀伤力（能抓多隐蔽/多致命的缺陷） × 实施成本（低侵入、零 Vitest 绑定） × 长期维护税（不拉高 `LOC(tests+checks)/LOC(src)`）**」，给出最终精选的 Top 10 排行榜：

| 排名 | 借鉴项 | 归属支柱 | 对应逃逸面 | 零 Vitest 直用? | 预计改动量 | 杀伤力 / ROI 评语 |
|---|---|---|---|---|---|---|
| **#1** | **开发态 `--inspector` 挂载 `inspector-profile`（`client-ui-stats` + `inspector` + `session-inspector`）** | 支柱一 / 六 | M2 / M3 / 排障 | ✅ 原生插件包 | 极小（~30 行 overlay/开关） | **性价比之王**：30 行代码换回 KV-cache 监控、Host fetch SSE 抓包、Cordis 树、Raw Log 与页面元素十字准星反查 |
| **#2** | **浏览器 `watchConsole` 四重绊线 + `pinBrowserClock`** | 支柱二 | M1 / M3 | ✅ 纯逻辑（~40 行） | 极小 | **立刻堵真洞**：专杀 `client-load.entry.mjs:297` 漏掉 `web boot: warning` 与静默重连的假绿 |
| **#3** | **KV-Cache 双层断言（keyless `expectPrefixExtension` + 真模型 `cacheReadTokens > 0`）** | 支柱一 | M2 | ✅ 零 Vitest | 小（~80 行） | **Agent 专属核心 QA**：守住长程 Deep Research 的成本与延迟生命线，真模型档零额外调用费 |
| **#4** | **Host 夹具线协议升级 `session-format-catalog`（V4）+ `env.mjs` 清洗 8 个 `*_PROXY` 变量** | 支柱六 / 七 | M1 / 环境污染 | ✅ 零 Vitest | 极小（~35 行） | **立即可消两处已实证技术债**：消除 V1→V4 校验代差与开代理误伤本地 mock |
| **#5** | **直接复用 `dsh-tool-testkit`（0.2.2 新包）进程内直测 `guards/` + `method-library-tool` + `fetch-fallback`** | 支柱四 | M5 | ✅ 零 Vitest | 小（~100 行） | **最干净的下沉杠杆**：把真实 `ToolExecutionPipeline` 回归压进毫秒级 `pnpm test:spec` |
| **#6** | **`JsonlSessionPersistence` 崩溃现场播种 + `dsh-llm-replay`（`patches` / `hang+readyFile` / `childFiles` / `assertConsumed`）** | 支柱三 | M4 | ✅ 零 Vitest | 中（~180 行） | **消灭手工 L4 判据④**：把 mid-tool 崩溃、冷子会话发现、多角色委派与中途取消全部变成确定性 keyless 回归 |
| **#7** | **`live-incident.mjs` + 启停冒烟接入 `$DSH_HOME/logs/startup-*.log`（`captureStartupComposition`）** | 支柱六 | M1 / 排障 | ✅ 纯读盘 | 极小（~40 行） | **启崩定位提速 10×**：直接吐出缺失服务与 `other-scope` 隔离域真相 |
| **#8** | **`window-drag/regions.ts`（`isDraggableAt`）+ `SHIPPED_LOCALE_IDS`（8 语种）+ `routeWebSocket('**/api/remote.mux')` 3 次掐断测试** | 支柱二 / 五 | M3 / M6 | ✅ 纯函数 + Playwright | 中（~150 行） | **精准复仇 `BUG-689/692/699`**：补齐普通 CDP 测不出的拖拽吞点击、6 新语种和真实 WS 断连保草稿 |
| **#9** | **Host 侧 `AgentLoop` 折磨测试（异常隔离 / `post-execute` callId / mid-assembly dispose / `fast-check` + `ScriptedSubagentProvider`）** | 支柱四 | M5 | ✅ 借鉴模式（`node:test`） | 中（~200 行） | **补齐 Host 侧并发与生命周期盲区**：把客户端已有的 `fast-check` 纪律对称拉齐到 Host 7 入口与子代理编排 |
| **#10** | **构建产物级 jsdom 整壳装配（借鉴 `assembled-boot.ts`）+ `formatSessionMarkdown` + 3 条精选静态守卫（`entry-exports` / `no-top-level-await` / `publint`）** | 支柱五 / 六 / 七 | M1 / M6 / 发包 | ✅ 无 Vitest 封装 | 中 | **打包与复盘双闭环**：秒级验 `lib/client.js` 真实加载与 HMR、一键出可读复盘稿、发包前拦住外部宿主不兼容 |

---

## 3. 仍然坚守的克制边界（不借清单再确认）

越是加压深挖，越要防「把上游整个 66 包 monorepo 的工具链搬进单插件仓」：

1. **绝不为了借用测试工具而把本仓迁移到 Vitest**：Top 10 中全部 10 项都已逐源码验证——要么本身**零 Vitest 依赖**（`inspector-profile`、`tool-testkit`、`llm-replay`、`session-format-catalog`、`session-log-export`、`window-drag/regions`、`remote-mock`、`llm-mock-server`、`agent-loop-testkit`、`loader-smoke`），要么只需几十行 `node:test` 借鉴其纯机制（`watchConsole`、`pinBrowserClock`、`routeWebSocket`、`expectPrefixExtension`、`ScriptedSubagentProvider`、`assembled-boot`）。
2. **不碰 `dsh-otel` / `session-telemetry-otel`**：本仓是单机研究插件，本地落盘证据远胜无落盘远程 OTLP。
3. **不搞 100% 逐文件覆盖率硬门禁与 monorepo 文档门禁群**：继续严守质量架构 v2 的 `LOC(tests+checks)/LOC(src)` 反膨胀北极星，所有新增静态守卫全部**并入**既有 `semantic-guardrails.test.mjs` / `pack.e2e.mjs`，不增新门禁数量；所有能用 `dsh-tool-testkit` / `assembled-boot` 下沉的慢用例，按宪章**下沉即退役**。
4. **不把 `inspector-profile` 或 `auto-review` 放进用户出厂默认包**：前者含未脱敏 fetch 捕获与本地 CDP 代码执行权（只允许开发通道 opt-in 本地 loopback）；后者额外消耗模型 token 且属实验包，不属于本插件默认面。

---

## 4. 建议的 2 阶段最小验证试点（待 Repo Owner 拍板立卡）

如果只选**性价比最炸裂、1–2 个工作切片就能见血效**的切入点，建议先跑以下两个最小试点，验证真实收益后再决定是否推进后续条目：

- **试点 A（半天级 · 立刻见效：Top #1 + #2 + #4 + #7）**
  - 开发通道加 `--inspector` 开关挂载 `inspector-profile`（立刻获得 `client-ui-stats` + DevTools + `session-inspector`）；
  - `playwright.mjs` 接入 `watchConsole` 四重绊线 + `pinBrowserClock`；
  - `dsh-host-bench-helpers.ts` 升 V4 `session-format-catalog` + `env.mjs` 洗 8 代理变量 + `live-incident.mjs` 采集 `startup-*.log`。
  - **预期收益**：零架构风险，当场补齐 4 个已实证盲区，并把长程 Deep Research 跑中的 KV-cache / context / fetch / DOM-to-Event 排障效率提升一个数量级。
- **试点 B（1 天级 · Agent 质量跃升：Top #3 + #5 + #6）**
  - 建一条 keyless `KV-cache 前缀稳定性 + ToolExecutionPipeline（dsh-tool-testkit）` 进程内回归，并在 `l4-lite.e2e.mjs` 补 3 行 `cacheReadTokens > 0` 断言；
  - 建一条基于 `JsonlSessionPersistence` 崩溃播种 + `dsh-llm-replay` 的 keyless 中断恢复回归（把 L4 判据④ 自动化）。
  - **预期收益**：真正打通「**Agent 自身质量（缓存/工具/恢复/多角色）**」而非仅仅测外壳 UI。
