---
topic: 跨插件服务化架构选型、双用户蓝图与 HITL 结构性防挂死设计
intent: 给出五种架构方案的决策矩阵、壳核分离双用户架构、针对 HITL1/HITL2 的防挂死与 caller_managed 机制、ai_dsh_deals 脱敏集成契约与试点路线（已按双路中立红队审计修正）
---

# 跨插件服务化架构选型、双用户蓝图与 HITL 结构性设计

> 前置事实与源码锚点见 [机制底账与双向耦合审计](2026-12-21-dsh-mechanisms-and-coupling-audit.md)；10 轮红蓝对抗与顶层 `mcp/` 布局见 [红蓝对抗与布局篇](2026-12-21-mcp-red-blue-hardening-and-layout.md)；零人工自动化测试见 [T0–T4 自动化测试架构](2026-12-21-zero-human-automated-testing-plan.md)；交互式图解见 [architecture-overview.html](architecture-overview.html)。

---

## 1. 核心结论（一句话与双层架构）

**结论：不要把现行全壳 `dsh-deep-research-pack` 硬塞进 `deals`，也不要拿 `dsh-acp` 当两个 DSH 插件之间的主通道；正确做法是先做「壳核分离（Core + Shell）」，再在统一内核之上同时服务两类用户：**

- **用户类型 1：人类用户（Orca 深度研究独立产品）**——保留现有完整 UI 驾驶舱、`default: lead`、自动开 Lead 会话、以及浏览器原生的 HITL1 / 计划确认 / HITL2 交互卡片，体验零退化。
- **用户类型 2：另一个 DSH 插件（以 `ai_dsh_deals` 为首）**——消费同一套深研内核（Lead → Scout / Analyst / Critic → 证据卡 → `readiness.json` → 终稿），但：
  1. **部署形态上**：首期主推 **方案 B2（根目录 `mcp/` 独立包 `dsh-deep-research-mcp`，底层通过轻量 stdio JSON-RPC 驱动 `dsh --profile deep-research-sdk`）** 实现零污染、强沙箱隔离快速打通；中长期单进程深度融合（含原生回调式 L1 与指挥舱 UI 内嵌）演进到 **方案 A（同进程 `deep-research-core` + Cordis Service `ctx.deepResearch` 启独立 Root Session）**；对外非 DSH 生态（Zed / Claude Code / Codex）按需包一层 **方案 C（ACP Adapter）**。
  2. **HITL 上（最核心设计）**：不在 Prompt 里赌「求模型别发 `ask_user_question`」，而是在 DSH 原生 **`user-questions/request` 瀑布（同进程） / `SdkUserQuestionBridge` `user-question/ask`（跨进程 SDK）** 这一机制级关口，装上 **`HitlResolver` 与四道防挂死保险丝**：
     - **MCP 协议（单向 Pull）下提供两态清晰契约**：**`auto`（L0 契约秒答）** 与 **`caller_managed`（拉模型挂起态 `waiting_caller_input` / `suspended_waiting_caller`）**——由消费方（如 `deals`）拉取 `pendingQuestion` 后**自行决定**查本地账本脱敏代答（业务等效 L1）还是问老板后回写（业务等效 L2），绝不虚构 MCP 不存在的反向 RPC 回调；
     - **挂起释放进程走 DSH 原生 `disposed` 收口**：超 `humanWaitTimeoutMs` 触发 `suspend` 时，先原子落盘 `job.json`（含 `sessionId`）再直接 `close()` 进程（走 `agent-loop` `disposed` 优雅收口且 `goal-round-driver` 仅 `disarm` 不续轮，**严禁**返回 `{ cancelled: true }` 放任 Lead 续步）；后续调 `research_answer` 经 `session/resume` 断点续跑！

---

## 2. 共同前置（Phase 0）：壳核分离与 `sdk-preset` 真实装配

无论下游选择跨进程 MCP 还是同进程依赖，`packages/deep-research-pack` 都必须先完成一次干净的职责分层（人类独立 Web 安装方式零变化）：

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                     Layer 2: Product Shell (独立产品壳)                    │
│  cordis.patch.yml (独立壳全量层) · src/client/ (Orca UI) · src/startup/   │
│  接管 ui-sidebar / 品牌 / 禁用 25 个开发者 UI / default: lead / 权限缩窄    │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ 叠加（仅人类独立 Web profile 启用）
┌───────────────────────────────▼──────────────────────────────────────────┐
│               Layer 1: Deep Research Core (无头研究能力内核)               │
│  presets/{lead,scout,analyst,critic} + workers/{worker,wave}             │
│  core.patch.yml  (无头核心 Host 行；不覆写全局 web、不含 UI/startup)       │
│  src/content/    (严格白名单：仅向盘上研究 preset 注入手册)                 │
│  src/guards/     (作用域短路：仅守研究 preset，零侵入 deals)               │
│  src/index.ts    (Host 标题兜底按研究 preset 过滤 + 再导出 classifyHitlCard)│
└──────────────────────────────────────────────────────────────────────────┘
```

**DSH 0.3.0-rc.4 实证下的 `sdk-preset` 精确装配法（经红队源码核验）**：
- `dsh plugin add dsh-deep-research-pack` 会把包写入 `dsh.profile.bundles` 并自动激活整个 Web `cordis.patch.yml`（在 `sdk-preset` 下产生 28+ 条 UI 跳过警告与 `research-startup` 缺 `sessionController` 的 `FIBER_PENDING`）；
- 反过来若完全不装进 `<profile>/node_modules/`，7 个 preset/worker 的 `createRequire(baseUrl).resolve('dsh-deep-research-pack/package.json')` 会直接 `MODULE_NOT_FOUND`；
- **唯一 100% 成立的装配法**：`deep-research-sdk` profile 的 `dsh.profile.bundles` **只保留官方 3 项** `["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-sdk-app", "@deepseek-ai/dsh-sdk-preset"]`；把 `dsh-deep-research-pack` 安装在 profile `dependencies`（落盘 `<profile>/node_modules/`）但**显式不加入 `dsh.profile.bundles`**（DSH `profile.ts:460-465` + `resolver.ts:535-542` 纳入 `localPackageNames` 原生解析）；启动时通过多 `--patch` 依次传入 `core.patch.yml` + 7 个 `presets/workers/*.patch.yml` + 一个 10 行的独立运行 overlay（设 `default: lead`、配 `web` 检索选择、并关闭 `sdk-app` 自带的 `skill-office` / `action-cards` / `creation-recommendations` / `plugin-recommendations`）。

---

## 3. 五种跨插件集成方案全景对比与决策矩阵

### 方案 A：同进程 · 壳核分离 + Cordis Service（`ctx.deepResearch` 启独立 Root Session，Phase 2 可选）

- **工作原理**：同一 DSH profile 同时装配 `@local/dsh-deals-butler` 与无头研究内核（`core.patch.yml` 不含 UI 壳、不覆写全局 `web`，需补独立 `./host` 导出以剥离 `dsh.client`）。服务通过 `ctx.provide('deepResearch', service)` 暴露接口，内部以 `ctx.agents.create(...)` 创建**独立 Root Session**（`origin !== 'subagent'`，指定独立 `cwd`、`lead` preset 与 `permissionPresets.set('workspace-write')`）。`deals-butler` 用 `ctx.inject(['deepResearch'])` 零 npm 依赖弱耦合接入，且可注册真正的内存级回调 `onProxyQuestion` 实现无缝 L1 代理。
- **优点**：零子进程开销、原生 UI 进度融合、支持真回调式 L1。
- **缺点**：两插件共享进程与部分 Host 行，需协调装配与发版；无法被其他非 DSH 客户端复用。

### 方案 B1：跨进程 · DSH 原生 `dsh-subagent-dsh-sdk`（极简无交互备选）

- **工作原理**：在 `deals` profile overlay 挂 DSH 官方 `@deepseek-ai/dsh-subagent-dsh-sdk` + 专用 `tool-subagent (toolName: deep_research, maxDepth: 'provider-managed')`。
- **优点**：几乎零自写服务代码，原生异步唤醒。
- **缺点**：不暴露 `onUserQuestion`（只能黑盒自动答）、无进度流、不能续聊、共享父 `cwd` 需额外路径守卫。

### 方案 B2：独立服务 · 根目录 `mcp/`（`dsh-deep-research-mcp`，首期主推）

- **工作原理**：在仓库根目录按 `checks/root-layout.json` 正式准入开辟 `mcp/`（独立可发布包 `dsh-deep-research-mcp`，协议层使用与 `vendor/dsh` lockfile 同源的 `@modelcontextprotocol/server@2.2.0` + `@modelcontextprotocol/node@2.0.0`），暴露 **4 个避开 `deals` 写动词黑名单的最小工具**（0 字节 `serverInfo.instructions` + 静态确定性 Schema）：
  - `research_inquire`（提交结构化脱敏 `ResearchBrief` + `clientRequestId` 幂等键 → 异步返 `runId`，可选 `waitSeconds ≤ 30`）
  - `research_status`（纯只读查阶段、wave 进度、证据数、终态或 `pendingQuestion`）
  - `research_answer`（discriminated union：答复 `waiting_caller_input` / `suspended_waiting_caller` 必填匹配 `questionId`；`decision: 'abort'` 无需 `questionId` 可中止任意非终态任务）
  - `research_report`（纯只读按节/限长拉取结构化 `brief.json`、摘要、证据卡、未核实缺口与 `readiness`）
  - 服务内部采用**一任务一隔离 SDK Worker 进程**（轻量 ~200 行零 `@deepseek-ai/dsh` 强依赖 stdio JSON-RPC 客户端，直接复用用户本机 `dsh`），驱动隔离 `deep-research-sdk` profile，在 `user-question/ask` 挂载 `HitlResolver`！
- **两种传输精准分工（经 `deals` 源码实证修正）**：
  - **stdio 模式（对接 `ai_dsh_deals` 唯一默认推荐）**：实查 `/Users/bowhead/ai_dsh_deals/packages/dsh-deals-butler/src/engine/guard-policy.ts:446,521` 对 `streamable-http` 强制 `https://` 拒绝明文 `http://127.0.0.1`；而 `transport: stdio` + `expandTemplates: true`（`${credential:DEEPSEEK_API_KEY}`）原生 100% 通过 `deals` 防火墙，且零端口、由 DSH 自动拉起保活！
  - **Streamable HTTP 模式（常驻多端共享）**：绑定 `127.0.0.1` + 高熵 Bearer Token（`0600`）+ `Origin` 校验，面向支持 loopback HTTP 的其他 DSH profile、Cursor、Antigravity 或外部编排器共享任务队列与历史研报。

### 方案 C：跨进程 · 标准 ACP Server（远期面向非 DSH 外部生态）

- 官方 `dsh-acp` 刻意不支持 `agentPresets` 与 `elicitation`。待 Phase 1 `ResearchService` 跑稳后，如需对接 Zed / Claude Code / Codex，在 `ResearchService` 外包一层薄 ACP Adapter 即可。

### 方案 E（明确否决）：直接 HTTP 调已启动的 `dsh --profile deep-research` Web 实例

- DSH Web Host 为 owner-only cookie/token + Host/Origin fence + Typert Gateway，无公开稳定机器间接口，明确否决。

### 决策矩阵

| 评估维度 | 方案 A：同进程 Cordis Service | 方案 B1：`dsh-subagent-dsh-sdk` | 方案 B2：独立 `mcp/` 服务（主推） | 方案 C：标准 ACP | 方案 E：调 Web |
|---|---|---|---|---|---|
| 进程与权限隔离（保 `deals` `read-only`） | 中（同进程切独立 Root） | 高（共用 `cwd` 需守卫） | **最高**（独立进程 + 独立目录） | 高 | 中 |
| HITL 掌控与防挂死 | **极强**（含真回调 L1） | 弱（仅黑盒自动答） | **极强**（`auto` + `caller_managed` + `disposed→resume`） | 极弱 | 极差 |
| 进度可见性与续跑 | **最高** | 低 | 高（`status` + `resumeSession`） | 低 | 差 |
| 对 `deals` 防火墙契合度 | 高（`ctx.inject` 零依赖） | 高（放行 1 工具） | **极高**（`stdio` 直插 `dsh-mcp-client`，4 工具全避写动词） | 中 | 冲突 |
| 多消费者复用 | 仅同 profile | 仅配置 SDK 的 profile | **全生态通吃** | 外部 ACP | 不可 |
| 推荐定位 | **Phase 2 单进程融合** | 极简跑批备选 | **Phase 1 首期主推** | Phase 3 开放壳 | **否决** |

---

## 4. 核心攻坚：HITL1 / HITL2 的结构性防挂死设计（经源码红队修正）

### 4.1 现状三个真实阻塞点

| 阻塞点 | 源码位置 | 插件调用模式下的致命风险 |
|---|---|---|
| **HITL1-A（立项三问）** | `presets/lead.patch.yml:17`（`mode: timed, timeout: 600`） | 无人答干等 10 分钟后转 pending |
| **HITL1-B（计划确认）** | `presets/lead.patch.yml:18` | 无人答不派发 Scout/Analyst |
| **HITL2（终稿审阅）** | `presets/lead.patch.yml:22,32`（**`timeout: -1` 永不超时**）+ `guards/policy.ts:686-700`（`validatePresentGuard` 硬要求 `readiness === PASS` + `§Decisions` HITL2 拍板） | **最高危死锁点**：无人答永久挂死；且 **`FAIL` 时不能靠回「定稿」强闯 `present`**（会被守卫硬拒）！ |

### 4.2 统一细粒度判型与两类运行模式

复用本仓单一正本 `packages/deep-research-pack/src/lib/events/research-projection.ts` 扩展导出的 `classifyHitlCard`（唯一枚举：**`hitl1_intake` | `hitl1_plan` | `hitl2_delivery` | `clarification`**），在 `user-question/ask` 拦截关口执行：

1. **模式 `auto`（L0 契约全自动 —— 0ms · 0 打扰 · 永不挂死）**：
   - `hitl1_intake`：用 `ResearchBrief` 预填字段映射选项；缺省取带 `(Recommended)` 首项；
   - `hitl1_plan`：读盘校核 `plan.md` 节点数/预算 ≤ 上限 → 秒回 `按计划开跑(Recommended)`；超预算且 `planRevisions < 1` → 回 `修订计划` + `custom: "按预算收窄至 ≤N 个子主题并直接重拟计划"`；
   - `hitl2_delivery`（拆弹 `timeout: -1`）：读盘校验 `review/readiness.json`：
     - **`PASS`** → 秒回 `定稿（按现稿交付）(Recommended)` → Lead 正常落 `§Decisions` + `final/v1.md` + 过 `validatePresentGuard` 交付；
     - **`FAIL` 且 `autoReruns < maxAutoReruns (1)`** → 回 `补研究` **且必须附带 `custom` 明确列出 `readiness.json` 缺口项并显式授权直接动手、跳过 `rerun-triage` 二次分诊追问**；
     - **`FAIL` 且已达上限** → **绝不回「定稿」撞死 `validatePresentGuard`**，而是由 `ResearchService` 主动收割盘上 `final/readable.md` / `final.md` + `review/readiness.json` 标记 `status: 'partial_unverified'` 并优雅 `close()` Worker！
   - `clarification`（意外追问）：有 `(Recommended)` 且策略允许 `fallback: 'recommended'` → 取推荐项并记 `auto_fallback` 审计标记；否则走 `caller_managed` 挂起。
2. **模式 `caller_managed`（拉模型挂起态 —— 同时支持消费插件代答与老板拍板）**：
   - 当遇到策略指定需调用方裁决的问题（或 `clarification` 无法自决）时，Server 将任务状态切为 `waiting_caller_input` 并暴露结构化 `pendingQuestion`；
   - **消费方（如 `deals`）通过 `research_status` 拉取问题后自主决定**：
     - 若本地商机元数据足以回答（业务等效 L1）：脱敏后直接调 `research_answer` 回写，零打扰老板；
     - 若需老板本人拍板（业务等效 L2）：在 `deals` 界面展示 1 问，老板确认后调 `research_answer` 回写；
   - **硬防挂死看门狗（`humanWaitTimeoutMs`）与 DSH 原生 `disposed → resumeSession` 闭环**：
     - 超过 `humanWaitTimeoutMs` 仍无回执，按策略二选一：
       - `fallback: 'recommended'`：自动取推荐项续跑；
       - `fallback: 'suspend'`：先将 `{ status: 'suspended_waiting_caller', sessionId, pendingQuestion }` 原子写盘到 `job.json`，然后**直接调 `harness.close()`**（源码实证：`sdk/server` → `agent-loop` `machine.cancel({ kind: 'disposed' })` 写入合法 `tool/result (ABORTED)` + `turn/end (disposed)` 并 flush，**零多余 LLM 调用**，且 `goal-round-driver` 仅 `disarm` 不续轮！**严禁**发 `{ cancelled: true }` 导致 Lead 同 turn 继续推理或触发 `goal` 续轮！）。几小时后调用方提交 `research_answer` 时，起新进程调 `session/resume` 恢复该 `sessionId`，送入结构化答复（要求补写 `§Decisions` 后从断点继续）。

### 4.3 四道硬保险丝
1. **机制级必截获 + 通用解析超时（`resolverTimeoutMs`）**：所有 `user-question/ask` 100% 进 `HitlResolver`，即使 L0 内部出错也受硬超时兜底，绝无悬空 Promise；
2. **自动修订与补跑上限**：`maxPlanRevisions: 1`、`maxAutoReruns: 1`，超上限直接收割 `partial_unverified` 关进程，杜绝循环；
3. **挂起看门狗**：`caller_managed` 强制 `humanWaitTimeoutMs`（降级 `recommended` 或 `disposed` 优雅休眠释放进程）；
4. **整单 Wall-Clock 总预算**：`maxWallClockMs`（如背调 15–20 分钟），拦截包括静默区自动补搜在内的任何超长运行，到期收割已有产物并关停 Worker。

---

## 5. 针对 `/Users/bowhead/ai_dsh_deals/` 的集成契约与安全边界

1. **四大高价值场景**：M2 客户/甲方外部背调（风险/诉讼/高管变动）、M5 竞品与公开中标价基准、V0.2 M3 标前红旗尽调、V0.3 M4 方案标准与参数核实。
2. **输入脱敏（出境最小化）**：`research_inquire` 强结构化字段（`topic` / `entities[]` / `questions[]` / `timeWindow` / `depth` / `lenses[]`）带字符上限，严禁携带内部报价底线、真实毛利与原始纪要。
3. **落盘物理隔离**：所有研究产物落在 `~/.dsh-deep-research-mcp/runs/<runId>/drt_<slug>/`，绝不进入 `deals-workspace/生意管家/`。
4. **证据口径同构映射**：Deep Research `supported` + `primary/secondary` → `deals`「已证实（附 URL 与摘录）」；`partially_supported` →「推断」；`unverifiable / unsupported` →「待核实（不编造）」。

---

## 6. 分阶段演进路线与 Triggers

| 阶段 | 目标 | 实施载体 |
|---|---|---|
| **Phase 0（前置解耦与 Pilot）** | 壳核分离白名单收口 + 导出 `core.patch.yml` & `classifyHitlCard` + 免 Key 真 `sdk-preset` 拆弹 HITL2 与 `disposed→resume` Pilot | [Phase 0 实施卡](../../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md) |
| **Phase 1（独立 MCP 服务与零人工测试台）** | 根目录正式准入 `mcp/`（`dsh-deep-research-mcp`）+ 4 工具契约 + `HitlResolver` + `mcp/sandbox/` 模拟器 + T0–T4 零人工自动化测试 | [Phase 1 实施卡](../../_archived/settled_issues/2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)（注：`ai_dsh_deals` 跨仓修改不在 Phase 1 范围，本仓提供 `deals-butler.overlay.yml` 与同源防火墙自动化验证） |
| **Phase 2（可选融合）** | 如需单进程融合 + 真回调式 L1 `onProxyQuestion` + 指挥舱 UI 进度内嵌，新增独立 `./host` 导出与 `ctx.provide('deepResearch')` | 待 Phase 1 实战反馈后按需立卡 |
| **Phase 3（可选对外生态）** | 面向 Zed / Claude Code / Codex 在 `ResearchService` 外包薄 ACP Adapter | 按需触发 |

**什么会改变结论（Triggers）**：① DSH 上游若让 `dsh-acp` 原生支持 `agentPresets` + `elicitation`；② `deals` 明确提出「必须单进程融合、不要第二进程与轮询」；③ 80% 业务调用为 < 60s 轻量核查（可加 `research-worker` 快速直跑通道）。
