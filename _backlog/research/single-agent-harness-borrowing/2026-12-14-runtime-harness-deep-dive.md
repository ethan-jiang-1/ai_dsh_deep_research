---
topic: single-agent-harness-borrowing
intent: 深度剖析系统二（插件运行态 Harness）的 R1–R6 改进方案：严守先吃干 vendor/dsh 原生组件与扩展点、零改动 vendor，再以极薄补位封死真实历史漏洞
---

# 系统二（插件运行态 Harness）深度借鉴：`R1–R6` 原生挖潜与极薄补位

> 本卷服务 `packages/deep-research-pack` 运行时（`研究报告 = harness(bundle)`），严格落实**DSH 原生优先**：先榨干 `vendor/dsh/`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）内建组件、配置项与公式扩展点，只在原生文档明示“不覆盖”的真空边界上增加极薄适配，绝不自建平替触发新的 Shadow 漂移。

---

## `R1 [P0]` 压缩断崖治理与 CJK 窗口适配（零自建压缩监听器）

### 1. 运行实证与问题本质
- 长程 Deep Research 单场动辄数十轮网页搜索与文献读取，压缩触发概率极高；
- 据 `ai_dev_harness_testing` `RE-12 Ch.02` 与 `MODEL.md`，摘要压缩最危险的退化并非“找不到上下文”，而是**宣告式约束在摘要后出现 `38–48pp` 遗忘跌落**，以及模型在压缩后丢失“当前 run 节点状态、已确认 HITL1 边界与禁越权前提”。

### 2. DSH 原生能力深挖（精确源码锚点）
1. **`ctx.systemPrompt.context({ required: true })` 原生自动重锚**（`vendor/dsh/docs/subsystems/system-prompt.md:78`）：
   - 官方文档明文写明：系统提示词组装会解析注册贡献，而 `agent-loop` 会在“内容变化**或压缩（compaction）移除了它**”时，**在保留的近期模型历史之后自动重新发出并向会话日志写入完整快照**；稳定阶段则完全不动前缀，KV Cache 零损失。
   - 本仓 [content/index.ts](../../../packages/deep-research-pack/src/content/index.ts) 与 [defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) 已使用该机制，只是尚未用它锚定**活跃 `drt_<slug>` 的关键运行态约束**。
2. **`dsh-compaction-basic` 的 CJK 偏差与配置调参**（`vendor/dsh/packages/compaction/compaction-basic/README.md:62-80, 117, 270`）：
   - `compaction-basic` 已随 `dsh-base` 默认挂载；其 Dev Note 第 270 行公开警示：**`token-meter` 的 4 chars/token 启发式估算会低估 CJK 中文文本与 JSON Schema 体积**。
   - 中文研究单字符约 `0.6–0.8` token（相当于 4 chars/token 估算值的 `2.5–3×`），若沿用默认 `thresholdRatio: 0.8`，实际窗口可能已近满载甚至先触发 `CONTEXT_WINDOW_EXCEEDED` 溢出；且 `BasicCompactionConfig` 原生提供 `modelPolicies`（按 `provider/model` 覆写 `thresholdRatio`、`headroomTokens`、`retainRatio`、`retainTokens`），同仓挂载的 `dsh-compaction-tool-result-pruner` 也支持配置 `thresholdChars`/`headChars`/`tailChars`。
3. **官方唯一子类钩子 `BasicCompactionEngine.summarize()`**（`vendor/dsh/packages/compaction/compaction-basic/src/index.ts:108-112` & `src/summarizer.ts:33`）：
   - 原生汇总器默认使用英文通用 `"AI coding assistant"` 汇总提示词；若仅凭 `required: true` 锚点 + 阈值下调仍发现中文论证限定词在压缩后损失，可在不碰锁与事务队列的前提下子类化 `summarize()`，注入深研领域保留指令（如“严禁丢失 `claims`/`verdicts`/限定词与未完成验证队列”）。

### 3. 本仓零改 vendor 方案
- **一级手段（零新基础设施）**：在 [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 为 `compaction-basic` 配置偏保守的中文 `modelPolicies`（同时调低 `compaction-tool-result-pruner` 的单工具结果保留预算，避免单条超长网页提前逼近压缩）；并在 Host 注册一条只读、极简（`≤ 450` tokens）且 `required: true`、`interpolate: false` 的 **`research:run-anchor`** context，**仅基于离散粗粒度状态**生成文本（当前绑定 `drt_<slug>`、`question` 判型、当前激活波次、`HITL1/HITL2` 阶段切换、是否已通过 `review/readiness`）。
- **二级升级开关**：仅当压测实证英文摘要指令仍造成高风险遗忘时，再启用极薄 `BasicCompactionEngine.summarize()` 子类插件替换汇总提示。

### 4. 先红后绿验收方案（Keyless）
- 借助 `vendor/dsh/packages/test-support/agent-loop-testkit` + `dsh-llm-replay` + `dsh-session-snapshot`（原生支持 `header.promptChanges` 检查）：构造越过压缩阈值并发生历史截断的无密钥会话场景——未挂 `research:run-anchor` 时压缩后新请求缺约束锚点（红）；挂载后无需自写事件监听器，日志在压缩边界后自动重现 `research:run-anchor` 且非阶段跃迁步前缀哈希不变（绿）。

### 5. 不适用红线
- **禁止**退回自建 `session/event` 压缩监听器 + `agent/pre-step` 手动插入系统消息（既破 DSH 前缀对齐又多出一份状态机）；
- **KV 前缀保鲜约束（极其关键）**：因为 `ctx.systemPrompt` 在内容变化时同样触发重发与持久化，`research:run-anchor` **严禁包含时间戳、文件字节数、行号或证据原文等高频易变字段**，只输出离散阶段锚点，否则每写一次盘都会击穿 KV 前缀缓存。

---

## `R2 [P0]` 单调写守卫完备化、路径真源对齐与交付新鲜度门

### 1. Git 历史实证与底层原因
- Git 第 5 代实案集中打穿写守卫：`BUG-773 [P0]`（`apply_patch` 首行空白绕过 3 项守卫）、`BUG-774`（`WRITE_TOOLS` & `tools/post-execute` 漏 `apply_patch`）、`BUG-775`（工作区配置守卫仅拦 Lead 写方法库、漏非 Lead 与 `research-defaults.json`）、`BUG-776`（`cwd` 迁入 `drt_<slug>/` 后 Critic/Method-Editor 相对路径守卫失灵）、`BUG-791 [P0]` & `BUG-792 [P0]`（`normalizeGuardPath` 缺 `~/` 展开且先 `posix.normalize` 再 `realpath` 导致 `symlink/../` 穿透全部只读守卫）、`BUG-805`（`hitlAskGate` 也漏了 `apply_patch`）。
- 仅靠 `tools/post-execute` 注入 `additionalContexts` 纠偏在架构上也不够硬——因为 `vendor/dsh/docs/tool-execution-pipeline.md:64` 明示 **PTC 内部子调用会省略 `additionalContexts`，只保留 `ctx.tools.guard` 的拒绝**！

### 2. DSH 原生能力与 `single-agent-engineering` 对照
- **DSH 原生面**：[guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 已利用单调 `ctx.tools.guard`（拒绝必中止执行）并开启 `dsh-fs-observation-policy`（防止并行队员盲写覆盖），但原生 `fs-observation-policy` 文档明示两处局限：**观测缓存不跨越会话冷恢复，且直接 `ctx.fs` 不发 `fs/observed`**；此外 `fs-patch` 解析规矩以 `vendor/dsh/packages/fs/fs-patch/src/parse.ts` 为正本，路径规范化以 `fs-local` 为正本。
- **外部启发（`RE-12 Ch.05` 不可绕过过程监控）**：四拦截点里唯一对模型和 PTC 均不可协商的是**同步工具执行前守卫**；交付前置门除了检查 `review/readiness.json` / `verdicts-rN` **在场与字段值**，还必须校对**时间戳 / 目标内容哈希新鲜度**（防止模型重写终稿却沿用上一轮已过时 `PASS` 回执偷跑 `present`）。

### 3. 本仓极薄补位方案
1. **单源动盘工具闭集**：在 `src/guards/` 定义唯一导出常量 `ALL_MUTATING_FS_TOOLS`（当前 `['write', 'edit', 'apply_patch']`），写目标抽取、写守卫与写后提示全部消费此集合（系统一 `D3` 以静态矩阵核对其完备性）。
2. **`present` 交付新鲜度与证据闭环校对**：在 `validatePresentGuard`（[policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts)）除校验 `final/vN`、`final/readable-vN`、`review/readiness.json (PASS)` 与 `§Decisions` 外，核验 `readiness` 记录的交付版本号/时间戳不早于当前 `final/vN`（或最新编辑记录），否则在 `ctx.tools.guard` 同步拒绝并附精确重审提示。
3. **跨恢复门态兜底**：因 `fs-observation-policy` 恢复后清空缓存，重要产物（`final/`、`review/readiness.json`）跨轮改写后的重审校对不可指望原生观察锁，由本包 `guards` 直接核盘上真实哈希与状态。

### 4. 先红后绿验收方案（Keyless）
- 复用 `dsh-tool-testkit` (`executeModelToolFixture`) 与 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts)：构造“改写了 `final/v2.md` 内容但未更新 `review/readiness.json` 直接调 `present`”的场景，以及通过 `apply_patch` 带空白/symlink 修改只读文件的调用 → `ctx.tools.guard` 返回 `PRESENT_PREREQ_UNMET` / `CRITIC_READONLY`（红）；补齐重审后放行（绿）。

### 5. 不适用红线
- 严禁依赖运行期 `tools/post-execute` `additionalContexts` 作为 Critic 只读或 `present` 门卡的唯一防线；PTC 子调用场景下 `additionalContexts` 根本不会送达模型。

---

## `R3 [P1]` 原生计量底座 + 非同参死循环与成本熔断

### 1. 运行问题与 `single-agent-engineering` 启发
- 研究角色在遇到网页被封、核心词检索无果或验证卡死时，常见退化形态不是“完全重复相同参数”，而是**微调查询词（`q1 → q2 → q3`）或反复微改失败格式连续空转 10+ 步**，以及 `research-wave` 扇出子任务遇下游挂死长期不收敛（`RE-21 Ch.06` 强调必须由**外置零 LLM 硬熔断器**斩断非同参连击与超预算）。

### 2. DSH 原生能力深挖（先消费原生，再看真空）
- **可直接消费的原生组件**：
  - `@deepseek-ai/dsh-token-meter`（`ctx.tokenMeter.measure(session)`、`contextPressure(session)`）；
  - `@deepseek-ai/dsh-session-stats`（持久化的 `turns` / `steps` / 工具累计耗时）；
  - `@deepseek-ai/dsh-session-checkpoint-policy`（确保崩后以 `TOOL_OUTCOME_UNKNOWN` 恢复，不误重放写操作）；
  - `@deepseek-ai/dsh-subagent`（完成通知已剥离全量子转录并支援 `Structured result`，天然压低 Orchestrator 上下文通胀）。
- **确认存在的三处原生真空**：
  1. `vendor/dsh/packages/guard/repeat-tool-reminder/src/index.ts` 只检查**参数规范化后完全一致**的连调且仅作非阻断劝说，遇到换词空搜完全放行；
  2. `agent-loop` 不提供按工具语义类别（如“连续无命中 `web_search`/`web_fetch`”或“同一工具连续出错 N 次”）的步数/失败熔断；
  3. `vendor/dsh/packages/workflow/workflow-ptc/README.md:156` 明示调用 PTC 时 `timeoutMs: null`，无总体 wall-clock 预算上限。

### 3. 本仓极薄补位方案
- 在 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 挂接 DSH 原生只读 `tools/result` 通知（维护轻量按 sessionId 隔离的状态桶）：
  - **两类计数熔断**：① 同一工具在未产生成果增量（或均返回空/错误）前提下连续调用 ≥ 阈值 `K1` 时，先在 `tools/post-execute` 提示收手或改换策略；达硬上限 `K2` 时由 `ctx.tools.guard` 单调拒绝并指令切换分支或向 Lead 报告 `UNVERIFIED`（绝不触发 `present`）；② 对只读检索/抓取结合 `ctx.tokenMeter.contextPressure(session)`（预扣 CJK 系数）在逼近高压区时提前拒绝无上限扩搜。
  - **Wave 耗时守卫**：在发起 `workflow` / `research-wave` 宿主调用处注入显式总体 `AbortSignal.timeout(maxWaveMs)`（依据 `workflow-ptc` README 声明 caller deadline 依然生效），防单个慢子流拖死整场。

### 4. 先红后绿验收方案（Keyless）
- 驱动真实 `guards` 钩子：连续喂入 4 组参数略微不同但均返回 0 条命中或 HTTP 403/500 的检索结果 → 第 `K1` 次透传提示、第 `K2` 次 `ctx.tools.guard` 返回结构化熔断 code（红）；换用新工具或产出落盘增量即清零计数器（绿）。

### 5. 不适用红线
- 严禁新增另一套 token 计数器替代 `ctx.tokenMeter`；也严禁对正常多波次（`plan.md` 显式立项的不同 topic/lens）的 `evidence` 写入误判为死循环——熔断只盯**无有效进展或高失败率连击**。

---

## `R4 [P1]` 抓取/外部边界伪绿识别与混沌韧性

### 1. Git 实案与运行边界缺陷
- Git 实案 `BUG-794 [P0]`：本地抓取失败后，`fetch-fallback` 仅靠静态 `WEB_BLOCKED_URL` 黑名单拦不住所有内网/回环/云元数据地址（如 `127.0.0.1`、`169.254.169.254`），一旦触发回退就会把敏感 URL 转发给外部 DeepSeek Fetch API（目前已用 `isFallbackSafePublicUrl` 补防，见 [policy.ts](../../../packages/deep-research-pack/src/fetch-fallback/policy.ts)）。
- 另一类常见运行态伪绿来自 `vendor/dsh/packages/web/web-fetch-http`：本地抓取遇到返回 **HTTP 200** 但正文实际是 Cloudflare JS 质询页、登录墙跳转或极短骨架页时，下游 Scout/Analyst 容易将其误当“网页可访问但无此数据”。

### 2. DSH 原生能力与 `single-agent-engineering` 对照
- `ctx.web.registerFetchProvider` 允许本包完全掌控 `deepseek-fallback-fetch` 两腿路由；
- 仓内已有 [fetch-fallback.e2e.ts](../../../checks/smoke/fetch-fallback.e2e.ts) 与 [stream-fault.e2e.ts](../../../checks/smoke/stream-fault.e2e.ts)（消费 DSH `dsh-llm-mock-server`），但后者目前仅覆盖了服务端 24 种预设故障里的 **`8/24`**（`malformed_event`/`malformed_json`/`rate_limit`/`server_error`/`partial_disconnect`/`stream_eof`/`context_overflow`/`max_tokens`），尚未覆盖 `stall`、`partial_eof`、`wrong_content_type`、`connection_reset`、`empty` 等其余故障形态，且两者均未全量覆盖 SSRF 重定向与 `200 OK` 空壳回退路径。
- 依据 `RE-21 Ch.03` 与 `RE-12 Ch.01`（协议契约 & 混沌注入）：必须识别“软失败 HTTP 200”并禁止静默吞错或匿名降级。

### 3. 本仓极薄补位方案
- 在 [policy.ts](../../../packages/deep-research-pack/src/fetch-fallback/policy.ts) 与 [orchestrate.ts](../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts) 补齐：
  1. **`200 OK` 反爬/登录墙/空壳启发式识别**：针对明确的特征（如仅包含 Turnstile/JS challenge、极端正文信噪比过低且无实文）按“本地读取失效”触发受控 API 救援；若 API 腿仍失败或因非公网被拦截，必须在工具返回头显式标注 `soft_blocked / empty_shell` 来源降级原因，严禁输出可被误读成“官网已确认无此信息”的正文。
  2. **扩充本地 loopback 混沌测试面**：把 `stream-fault.e2e.ts` 补齐 `dsh-llm-mock-server` 的主要故障谱（`stall`、`partial_eof`、`wrong_content_type`、`empty` 等），并在 `fetch-fallback.e2e.ts` 固定测试私有 IP 重定向拒回退。

### 4. 先红后绿验收方案（Keyless）
- 使用本地 HTTP 桩返回“HTTP 200 + `<title>Just a moment...</title>` JS 质询页”与“公网 302 跳转至 `169.254.169.254`”：旧 `policy` 误放行或转交 API 均须判红；补全后分别准确触发受控降级标识与硬拦截 `FallbackUnsafeUrlError`（绿）。

### 5. 不适用红线
- **严禁**把反爬识别做成重型 headless 浏览器抓拍或在运行中自动绕过验证码（违反规则红线且剧增延迟）；仅做零依赖纯响应形态判别与诚实 `unverifiable` 降级标注。

---

## `R5 [P1]` 动态 Skill / Prompt / Demo 加载前静态预检与跨面联动

### 1. Git 第 5 代实案证明的高频撞车点
在 `BUG-773..812` 中，居然有 **4 张 P1** 属于“静态配置/Skill/Demo 内容与代码验证器直接打架”：
- `BUG-779`：Goal A 改提示词要求 `quick_factual` 派工前输出 3 行可见回读，结果直接撞爆 `silent-zone-audit` 报 MAJOR（exit 1）；
- `BUG-782`：官方方法示范名 `投研尽调（示范）` 含中文全角括号，导致 `foldLibrary` 误拆且写库被 `ML_INVALID_NAME` 拒收；
- `BUG-784`：`research:defaults` 上下文向全部 preset 注入了 Lead 专属 HITL1 指令，污染 `method-editor` 与子代理上下文；
- `BUG-786`：Goal A 让 Lead 写 `library_fields_sha256: null`，结果 `protocol-audit` 在 `null` 时整段跳过方法库核对。

### 2. DSH 原生借鉴与 `single-agent-engineering` 启发
- 借鉴 `vendor/dsh/scripts/verify-skill-invocation-metadata.ts` 与本仓 [model-experience.e2e.ts](../../../checks/smoke/model-experience.e2e.ts)（复用真 Loader 捕获组装后首请求并计价 `toolTokens` / `manualTokens`），结合 `RE-12 Ch.07`（工件事先体检）与 `RE-12 Ch.06`（动态 Skill 回归与预算门）。

### 3. 本仓极薄补位方案（全在 Keyless 静检与真 Loader 冒烟层）
1. **Prompt 跨预设隔离校验**：在现有 [bundle-composition.vendor.spec.ts](../../../tests/vendor/bundle-composition.vendor.spec.ts) 或新增校验中，验证非 Lead preset（尤其 `method-editor`、`critic`、`research-worker`/`research-wave`）组装后的系统提示词**不含 Lead 独占控制指令（如 `HITL1`、`tool-goal` 操作词）**，直防 `BUG-784` 重演；
2. **内嵌示范资产过真解析器（Dogfooding）**：在 `checks/verify/gates/b-pack.ts` 对随包 `references/*.md` 与官方模板中的示例片段，直接喂入真实生产函数（如 `foldLibrary`、`splitFrontmatter`、方法命名校验）跑一遍（直杀 `BUG-782`）；
3. **`SKILL.md` Token 预算上限与禁用指令互斥查**：在 `b-pack.ts` 与 `model-experience.e2e.ts` 为每个角色总 `SKILL` 清单与单本手册设字节/Token 软硬预算，并对 Goal prompt 中的必选模板字段与 `silent-zone-audit` / `protocol-audit` 进行交叉语义对账（防 `BUG-779`/`786` 类规则自相矛盾）。

### 4. 先红后绿验收方案（Keyless）
- 注入一份名字带全角括号的示范方法 → L0 门禁即红；在非 Lead 组装结果里注入 `HITL1` 专属引导句 → 预设隔离测试红；把任意 `SKILL.md` 扩写超过阈值 → 预算门红。

---

## `R6 [P1]` 行为评测与 Critic 评委校准升级（复用 `dsh-workspace-changes` 与 `pi-ai`）

### 1. 现状盘点与缺口
- 本仓在 D61 已非常超前地建有：24 题真实历史切片 `critic-calibration`（[judge-calibration.ts](../../../checks/lib/probes/judge-calibration.ts) + [critic-calibration-probe.ts](../../../probes/behavior/critic-calibration-probe.ts)）、`agent-eval`（[agent-eval.spec.ts](../../../tests/run/probes/agent-eval.spec.ts)）以及消费 DSH `dsh-workspace-changes` 的 `Mb=0` 纯核 [collateral-check.ts](../../../checks/lib/probes/collateral-check.ts)。
- 但对比 `RE-11 Ch.02/03`、`RE-12 Ch.03/04` 与真实盘面，仍有三块低成本即可填平的裂缝：
  1. **`dsh-workspace-changes` 覆盖度仅 `1/7`**：7 支行为探针里仅 [wave-execution-probe.ts](../../../probes/behavior/wave-execution-probe.ts) 接入了 `collateral-check.ts`（`Mb=0` 检查工作区意外改动），`defaults` / `discipline` / `entry-chain` / `method-library` / `rerun-triage` 仍只验目标结论而未验“是否在目标目录外偷偷写坏文件”；
  2. **Critic 校准缺 Rubric 反转盲测与条件 NFR 门**：当前 24 题只看总体混淆矩阵与 ΔTPR/ΔTNR 防抵消；缺少将支持/驳回判据对调或扰动证据排序后重测 Critic 的**顺从/位置偏置检验**，也缺同基线相比“逐样本从 Pass 退化成 Fail（`Pass→Fail` 回归率）”的条件 NFR 拦截，且 24 题均在公开仓内易被开发模型“见过题”；
  3. **HITL 代答偏温顺**：[hitl-answer.ts](../../../tools/channel/hitl-answer.ts) 与行为探针在多轮里偏向配合式放行，缺“拒签回退”“中途缩小问题域”“否定推荐方案”三类对抗剧本（`RE-12 Ch.04`）。

### 2. 本仓极薄补位方案
- **全探针接入 `Mb=0`（纯静态复用 `dsh-workspace-changes`）**：让其余 6 支 `probes/behavior/` 统一挂载 `snapshotDirectoryHashes` + `extractWorkspaceChangePathsFromLog` + `runCollateralEvaluatorSelfCheck()`，发现越权落盘直接判失败；
- **`critic-calibration` 三增强**：① 增加一套独立仓外私密 Holdout 样本路由参数（仅升级模型时显式指向），与公开 24 题并排报分；② 在 `critic-calibration-probe.ts` 增加“Rubric 顺序/正反表述扰动”对照臂检验一致性；③ 增加对上次基线的逐题 `Pass→Fail` 条件负回归门槛（总分涨但已对题目倒退超过阈即警示/拦截）；
- **HITL 对抗剧本**：为 `hitl-answer.ts` 增加 2 个 opt-in 对抗测试场景（HITL1 拒选并改约束、HITL2 要求补一轮后放行），验证 `protocol.json`、`§Decisions` 与 `drt_` 状态机不崩。

### 3. 先红后绿验收方案
- 用 `collateral-check.ts` 对任意行为探针允许清单外篡改 1 个字节 → `Mb > 0` 立即红；向 `judge-calibration.ts` 喂入“旧版 PASS 新版 FAIL 的退化样本表” → 新增条件 NFR 门槛判红。
