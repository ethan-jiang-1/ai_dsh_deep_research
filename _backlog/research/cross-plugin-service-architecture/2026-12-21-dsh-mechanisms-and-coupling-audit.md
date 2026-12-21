---
topic: DSH 0.3.0 跨插件服务化原语与双向耦合源码审计
intent: 基于 vendor/dsh、packages/deep-research-pack 与 /Users/bowhead/ai_dsh_deals/ 真实源码，建立跨插件调用机制底账与不可绕过的硬约束清单
---

# DSH 0.3.0 跨插件服务化原语与双向耦合审计

> 本文件只录**经真实源码核实的机制事实与耦合清单**，所有结论均有精确文件路径与行号锚点，不凭记忆猜测框架能力。
> 核验基线：`vendor/dsh`（tag `dsh-v0.3.0-rc.4` @ `22a53e17f6`）、本仓 `packages/deep-research-pack`（`0.4.21`）、消费者仓 `/Users/bowhead/ai_dsh_deals/packages/dsh-deals-butler`（`0.1.0`，同样锁定 `engines.dsh: "^0.3.0-rc.4"`）。

---

## 1. DSH 0.3.0-rc.4 真实存在的五条跨插件 / 跨进程原语

按「同进程 → 跨进程同源 → 跨进程开放协议」排序，DSH 原生已提供的全部候选通道如下：

| # | 原语 / 通道 | DSH 官方包与源码锚点 | 通信载体 | 是否支持 `agentPresets` | 是否转发 `ask_user_question` (HITL) | 生命周期与隔离 |
|---|---|---|---|---|---|---|
| 1 | **同进程 Cordis Service + 独立 Root Session** | `ctx.provide` / `ctx.inject` + `ctx.agents.create`（`vendor/dsh/packages/sdk/server/src/server.ts:737-772` 同源范式） | 同进程内存调用（零序列化、零外部 npm 依赖即可弱耦合） | **是**（显式调用 `agentPresets.mount(agentCtx, presetId)`） | **是**（Host 侧挂载 `ctx.on('user-questions/request')` 按 `ownsAgent` 精准截获，不干扰 Web UI 人类会话） | 同进程、独立 Session、独立 `cwd`、独立 `permissionPresets.set`、完整 Agent Teams |
| 2 | **同进程 In-Process Subagent** | `@deepseek-ai/dsh-subagent-spawn-in-process`（`vendor/dsh/packages/subagent/subagent-spawn-in-process/src/index.ts:33-42`）+ `dsh-tool-subagent` | 同进程子 Agent（`origin: 'subagent'`） | **是**（`agentPreset` + `allowedAgentPresets`） | **否（硬拒绝！）** `user-questions/src/index.ts:154-160` 显式拒绝 `origin === 'subagent'` | **受父会话强约束**（继承 `sandboxMode`、锁死 `approval: 'never'`、共享父 Team root 与 `maxDepth`） |
| 3 | **跨进程 DSH 原生 SDK（`sdk-preset`）** | `@deepseek-ai/dsh-sdk-jsonrpc-server`（`packages/sdk/server/src/server.ts`）+ `@deepseek-ai/dsh-sdk-client` + `bundle/sdk-preset` + `@deepseek-ai/dsh-subagent-dsh-sdk` | stdio newline-delimited JSON-RPC（独立 `dsh --profile sdk-preset` 子进程） | **是**（`server.ts:737-772` 自动按 `agent-preset-registry.default` 挂载预设，且支持 `session/resume` 恢复预设） | **是（原生一等支持！）** `sdk/server/src/user-questions.ts:20-53` 的 `SdkUserQuestionBridge` 拦截 `user-questions/request` 并双向转发 `user-question/ask`（`DeepSeekHarness` 的 `onUserQuestion` 回调） | 独立进程、独立 `DSH_HOME`、独立权限、`session/wait` 自动等完整子代理树收口、支持 `approval/request` 与 `session.event` 流式推送 |
| 4 | **跨进程标准 ACP（Agent Client Protocol v1）** | `@deepseek-ai/dsh-acp`（`packages/acp/acp/src/index.ts`、`src/session.ts`）+ `bundle/acp-app` + `@deepseek-ai/dsh-subagent-acp` | stdio JSON-RPC（标准 ACP v1） | **否（刻意不支持！）** `acp/src/index.ts:203` 明确注明 `No preset composition`；`acp/src/session.ts:118` 直接调 `ctx.agents.create` 不挂预设 | **否（硬省略！）** `acp/README.md:107` 明确声明 `elicitation`、`plans`、`commands`、`modes` 均不在 ACP v1 表面；`subagent-acp` 自动 `allow\|reject` 权限且只收最终文本 | 每 run 新进程、无 pooling、`subagent-acp` 拒绝 `agentPreset`/`agentOptions`/`outputSchema`/`depthLimit` |
| 5 | **外部 MCP 工具面** | `@deepseek-ai/dsh-mcp-client` / `@deepseek-ai/dsh-mcp-manager`（`vendor/dsh/packages/mcp/README.md`） | stdio 或 Streamable HTTP（MCP） | 取决于外部 MCP Server 内部实现（内部可驱动 `DeepSeekHarness`） | 需由外部 MCP Server 自己设计异步状态机与工具（如 `answer_research_question`） | **注意：DSH 只有 MCP Client，没有内置 MCP Server 包**；外部 Server 需本仓自建薄封装，支持常驻复用或 stdio 随宿主拉起 |

> **另查证并排除的路径**：DSH Web Host（`vendor/dsh/packages/api/gateway/`、`packages/api/remote-access/README.md`）面向浏览器 owner-only token/cookie + Host/Origin fence + Typert Gateway，不是机器对机器服务 API；不能通过「调另一个已打开的 DSH Web 端口」稳定消费深研服务。

---

## 2. 四道「不读源码必踩的硬红线」

### 红线 1：直接把现行 `lead` 当作 `deals` 的 In-Process `subagent` 必然四连炸

如果我们天真地在 `deals` preset 里加一条 `tool-subagent`（`provider: spawn, agentPreset: lead`），会同时撞碎四条硬机制：

1. **沙箱继承掐死写盘**：`ai_dsh_deals` 独立壳将默认权限锁死在 `read-only`（`/Users/bowhead/ai_dsh_deals/tools/harness.patch.yml:62-75`）。而 DSH 的 `child-agent.ts:244-275` 在派生 in-process 子代理时，会同步捕获父会话的 `sandboxMode` 覆盖并把子代理的 `approvalPolicy` 钉死为 `'never'`，同时注入 `SUBAGENT_DELEGATION_CONTEXT`（`child-agent.ts:161-166`："your permission scope was fixed when you were started and cannot be widened"）。结果：Deep Research 的 Lead 根本无法创建或写入 `drt_<slug>/`。
2. **`ask_user_question` 被 DSH 内核直接拒绝**：`vendor/dsh/packages/interaction/user-questions/src/index.ts:154-160` 的 `assertLiveRoot(agent)` 硬校验：只要 `agent.session.header.origin === 'subagent'`，直接抛出 `DELEGATED_CALLER`（`"human interaction is unavailable while the calling agent is owned by another live agent"`）。Lead 一执行 HITL1 就会立刻报错失败。
3. **Agent Teams 与递归深度断裂**：`vendor/dsh/packages/team/agent-team/src/index.ts:82,95` 规定 Team 模式与共享任务板归属 subagent tree 的 **root Session**；本包 `packages/deep-research-pack/src/index.ts:696` 也显式跳过 `origin === 'subagent'`。因此作为 `deals` 子代理的 `lead` 无法自动开启 Team 模式，也受父代理的 `maxDepth` 预算钳制（而 Lead 内部本身需要 `maxDepth: 2` 来驱动 `scout`/`analyst`/`critic` 再派生 `research-worker`）。
4. **本包自己的 `artifact-owner` 守卫反杀**：`packages/deep-research-pack/src/guards/index.ts:390` 定义 `const isTopLevelLead = id.preset === 'lead' && !id.isSubagent && !isCritic`。一旦 `lead` 处于 `isSubagent === true`，本包守卫会直接拒绝它写入 `final/vN.md`、`final/readable-vN.md` 和 `review/verdicts-rN.json`！

> **推论**：无论同进程还是跨进程，Deep Research 的 `lead` **必须以独立 Root Session（`origin !== 'subagent'`）身份运行**，绝不能作为 `deals` 的普通 in-process subagent 运行。

### 红线 2：DSH `dsh-acp` 不能直接承载多角色 Preset 体系

- `vendor/dsh/packages/acp/acp/src/index.ts:203` 原文注释：`No preset composition: the ACP bundle keeps the model-facing rows in ...`。
- `vendor/dsh/packages/acp/acp/src/session.ts:118` 中 `AcpSession.create` 调用 `ctx.agents.create` 时只执行 `installModelSelection` 和 `mountAcpMcpServers`，**不调用 `agentPresets.mount`**。
- 同时 `dsh-subagent-acp`（`vendor/dsh/packages/subagent/subagent-acp/README.md:30,159-163`）不声明任何启动期可选能力（拒绝 `agentPreset`/`agentOptions`/`outputSchema`/`depthLimit`），权限提示一律自动 `allow|reject`，不暴露任何 elicitation/HITL、中间进度流或工具事件，只收集最终 `agent_message_chunk`。
- **结论**：ACP 适合作为「面向非 DSH 外部客户端（Zed / Claude Code / Codex / 外部编排器）的开放适配层」，但把它直接当作两个 DSH 插件之间的主通道，会白白丢掉 DSH 已经做好的 `sdk-preset`、`SdkUserQuestionBridge`、`session/wait` 与结构化事件流。

### 红线 3：DSH 不会自动传递激活「依赖 bundle」

- 核验 `vendor/dsh/packages/boot/app-boot/src/profile.ts:799-820` 与 `src/profile-plugins.ts:98-130`：profile 加载的 bundle 集合严格来自 `<profile>/package.json` 的显式有序列表 `dsh.profile.bundles`。
- 如果 bundle B（`dsh-deals-butler`）仅在自己的 `package.json` 里把 bundle A（`dsh-deep-research-pack`）写进 `dependencies`，DSH **不会**自动把 A 的 `dsh.bundle.patch` 合并进 profile（它只作为普通 npm 模块可被 `import`，且 `app-boot` 只对 `dsh.profile.bundles` 中列出的包执行 `bundlePatchPaths` 与 `bundlePlugins` 绑定）。
- 因此同进程共享时，必须通过以下两种方式之一显式装配：
  1. Profile 同时安装并激活两个 bundle（`dsh.profile.bundles: [..., 'dsh-deep-research-core', '@local/dsh-deals-butler']`），并由 `dsh-deals-butler` 通过 Cordis `ctx.inject(['deepResearch'])` 弱耦合消费；或
  2. `dsh-deals-butler` 的 `tools/harness.ts` setup 流程一并安装两个 bundle（对用户仍是一条 `pnpm harness setup` 命令）。

### 红线 4：`ai_dsh_deals` 消费者侧的五条硬边界（不可妥协）

通读 `/Users/bowhead/ai_dsh_deals/` 的 `AGENTS.md`、`docs/product/PRODUCT.md`、`docs/design/ARCHITECTURE.md`、`packages/dsh-deals-butler/src/engine/guard-policy.ts` 后，确认消费侧有五条铁律：

1. **账本只读铁律**：`deals` preset 不挂写文件与 bash 工具，独立壳 `tools/harness.patch.yml:62-75` 钉死 `permission.defaultPreset: read-only`；本地唯一写入只有 `deals_snapshot` → `<dataDir>/快照/`。接入 Deep Research **绝不能**放宽 `deals` 会话对 `<dataDir>/生意管家/` L0/L1 原始业务数据的写权限。
2. **双层默认拒绝防火墙**：`guard-policy.ts:6-46` 通过 `ctx.tools.restrict` 仅暴露 `PRESET_BUILTIN_ALLOWLIST`（15 个白名单工具）+ 受审 MCP 工具，且同步 `ctx.tools.guard` 对任何含写动作动词的工具名（`WRITE_VERB_LIST` 含 `create`/`run`/`submit`/`dispatch`/`trigger`/`write`/`post` 等 60+ 动词！）与未通过 `toolCatalogHashes` 哈希校验的 MCP 工具默认拒绝；其 `tools/export-overlay.ts` 生成 `@deepseek-ai/dsh-mcp-client` 行时强制 `maxInstructionBytes: 1`（阻断远端 `serverInfo.instructions` 提示注入）。
3. **运行时零外部 npm 依赖**：`ai_dsh_deals/AGENTS.md` 硬约束 4 规定 Host 侧只用 Node 内置模块/相对导入，不引入第三方 npm 包。这意味着 `deals` 侧要么通过 **Cordis `ctx.inject(...)` 弱耦合**消费同进程服务，要么通过 **DSH 官方插件行**（`dsh-subagent-dsh-sdk` 或 `dsh-mcp-client`）接入，而无需把 `@deepseek-ai/dsh-sdk-client` 或 `@modelcontextprotocol/sdk` 打进 `dsh-deals-butler` 依赖树。
4. **独立壳与共享壳分离范式**：`deals` 自己已经把「纯能力包」(`packages/dsh-deals-butler/cordis.patch.yml`，仅 9 行，不改 default preset、不关 UI) 与「独立产品壳」(`tools/harness.patch.yml`，接管 `default: deals`、关闭 8 个开发者 UI 行、锁 `read-only`) 拆开了；而本仓目前尚未拆开。
5. **证据溯源与数据保密同频**：`deals` 的核心卖点是「每条判断带出处与置信度，不知道就写待核实」——这与 Deep Research 的八字段证据卡 + Critic `readiness` + `UNVERIFIED` 第三态天然同构；但 `deals` 的本地经营数据（报价底线、真实毛利、客户合同金额、内部纪要）属于商业机密，**发往外网搜索的输入必须经脱敏/最小化裁剪**，绝不能把整份 `deals-workspace/` 交给深研外发。

---

## 3. `packages/deep-research-pack` 现状的 5 处「全壳独占耦合」审计

如果今天直接把现行 `dsh-deep-research-pack` 和 `@local/dsh-deals-butler` 装进同一个 DSH profile，以下 5 处代码/配置会立即造成冲突或静默污染：

| # | 文件与位置 | 现行行为（假设本包独占整个 profile） | 共住 / 嵌入时的具体破坏 | 解耦改法 |
|---|---|---|---|---|
| 1 | `packages/deep-research-pack/cordis.patch.yml`（全文件） | 直接禁用 25 个出厂 UI 行、禁用 `ui-sidebar` 并由 `research-client` 接管侧栏与品牌、把 `agent-preset-registry.default` 改为 `lead`、替换 `permission` 删除 `read-only` 仅留 `workspace-write`、强制改写全局 `web` 行 | 直接摧毁 `deals` 的老板指挥舱、侧栏入口、`default: deals` 入口与 `read-only` 权限档位 | **壳核分离**：把 UI 禁用、`research-client`、`research-startup`、`default: lead`、`permission` 缩窄抽到「产品壳层（shell）」；内核层（core）只注册 presets/workers + 可选服务行 |
| 2 | `packages/deep-research-pack/src/content/manual-filter.ts:23-26` | `shouldInjectManual(preset)` 采用**黑名单**（仅排除 `method-editor`），对未知 preset 返回 `true`（默认注入整份研究手册） | 同 profile 下的 `deals` 会话每轮都会被注入数千字 Deep Research 研究手册与 `drt_<slug>/` 规范，严重污染老板对话上下文并触发规则打架 | **改为严格白名单**：只对本包实际注册的研究 presets/workers（盘上 `presets/` + `workers/` 去掉 `method-editor`）注入手册；任何外部 preset（如 `deals`、`standard`）一律返回空串 |
| 3 | `packages/deep-research-pack/src/guards/index.ts:310-415` | 在 Host 平面注册全局 `ctx.tools.guard`、`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`agent/pre-step`，未先按研究 preset 白名单短路 | `failureStreak` 熔断、`sandbox-escalation`、对 `method-library.md` / `drt_*` 路径校验与 `post-execute` 扫描都会跑在 `deals` 会话的每一次工具调用上（甚至误判 `deals` 自己的 `present` 或写动作） | **研究作用域前置短路**：在 guard / pre-execute / post-execute / execute 入口判断 `isResearchCaller(id)`（仅研究 presets/workers 生效），非研究会话零开销直接 `return undefined / next()` |
| 4 | `packages/deep-research-pack/src/index.ts:200-350, 730-790` | `reconcileColdSessions` 扫描全 profile 所有根会话并尝试对无标题会话补写深研风格兜底标题；`turn/end` 监听器也无 preset 过滤 | 会接管并改写 `deals` 老板会话的冷/热标题，且无谓扫描非深研会话日志 | 仅处理 `agentPreset` 属于本包研究角色集的会话，其他 preset 会话完全跳过 |
| 5 | `packages/deep-research-pack/src/startup/index.ts` & `presets/lead.patch.yml:17-32` | `startup` 强依赖 `sessionController` 并在启动时自动建一条 Lead 会话；`lead` persona 写死「HITL1 零例外」与「HITL2 必须显式 `timeout: -1`」 | 在 headless / `sdk-preset` / `deals` 共住环境下：`startup` 干扰默认首屏或挂起；无人值守调用 `lead` 时 HITL2 `timeout: -1` 会**永久挂死** | `startup` 归入产品壳层（core 不加载）；HITL 交由 DSH 原生 `user-questions/request` 拦截层（`HitlResolver`）结构性接管，并可演进 `research-autonomous` 轻量模式（详见架构篇） |

---

## 4. 小结：为什么这件事「有清晰的结构性解法」

源码审计给出了三个定心丸：

1. **DSH 原生已经替我们修好了最难的那座桥**：`sdk-preset` + `SdkUserQuestionBridge`（`user-question/ask`）+ `session/wait`（自动等完 Scout/Analyst/Critic 全树）+ `ctx.on('user-questions/request')` 瀑布。我们**不需要**去改 `vendor/dsh`，也**不需要**靠祈祷 Prompt 听话来赌 HITL 不卡死。
2. **冲突根因非常干净**：90% 的冲突不是来自研究内核（Lead/Scout/Analyst/Critic/证据卡/Critic 核验），而是来自「产品外壳（UI/startup/default preset/黑名单注入）」与「研究能力内核」尚未分层。
3. **同一套研究内核完全可以同时服务两类用户**：人类继续用 Orca 完整驾驶舱与原生 HITL 卡片；另一个 DSH 插件（`ai_dsh_deals`）通过壳核分离后的 **SDK / MCP / Cordis Service** 消费同一套深研内核，并通过结构化的 **`HitlResolver` 三级漏斗**彻底消除「挂着等 human」的隐患。具体方案对比与 HITL 设计见 [架构方案与 HITL 设计](2026-12-21-architecture-options-and-hitl-design.md)。
