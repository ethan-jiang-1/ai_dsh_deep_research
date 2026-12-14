---
topic: single-agent-harness-borrowing
intent: 综合 Testing 策略启发、DSH 原生深挖与 Git 历史缺陷考古三大输入，给出双系统基线实盘、DSH 原生优先三阶判据、R1–R6 与 D1–D6 统一映射矩阵及 Pilot 路线
---

# 单代理工程质量 Harness 双系统总控借鉴图谱（三源合一版）

> **核心裁决**：对照 `ai_dev_harness_testing`（@ `72271ad15c`）`single-agent-engineering`、本仓 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）与 Git `1,425` 提交 / `799` 归档缺陷史，本仓开发态早已走完“基础 lint / 账本 / AST 指纹 / 对抗校准”前半程，**不需要另起炉灶搞重型平台**。真正拉开差距的，是**先把 DSH 原生被闲置的组件与扩展点吃干用尽**，再用极薄补位精准狙击最近穿透高基线的 **`BUG-773..BUG-812` 五大逃逸机理**。

---

## 1. 双系统现行家底与客观差距（不虚设空白，不粉饰盲区）

### 1.1 已有高密度底座（2026-12-14 `v0.4.16` 实测）

| 系统维度 | 仓内已建成的硬机制 | 易被外部清单误判“缺失”、实际**已在位**的武器 |
|---|---|---|
| **系统一 · 生产态（开发 Harness）** | `48,938` 产品 LOC 配 **`135,504` LOC 测试与检查脚本**（`2.77×`）；`66` 道 L0 门禁 + `236` 注入自测案例；`375` 份资产账本 + `660` 条 `guard-ledger`；`18` 条 `ts.TypeChecker` 规则（[semantic-guardrails.test.ts](../../../tests/checks/repo/semantic-guardrails.test.ts)）；双基线类型强转棘轮；分域 `pre-commit` 与双层 CI。 | - **`2026-12-09`（`dfae1dd2`）已落地入口/出口/刻度四件**（见 [gate-entry-exit-scale](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)、[gate-observability](../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) 与 [daily-entry-cost-caliber](../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)）：`EXPECTED_LINT_RULE_FINGERPRINT`（[b-pack-lint.ts](../../../checks/verify/gates/b-pack-lint.ts)）、[wide-suppress.ts](../../../checks/lib/repo/wide-suppress.ts) 具名且必须 `-- <理由 ≥12 字>`（`MIN_SUPPRESS_REASON_CHARS = 12`）、[asset-ledger.test.ts](../../../tests/checks/test-infra/asset-ledger.test.ts) `SELF_REFERENTIAL_BUDGET = 47` 双向精确棘轮、[escape-ledger.ts](../../../checks/lib/repo/escape-ledger.ts) 45 天新鲜度校验、`e-workspace` 空语料/扫描分母、以及 `pnpm` vs 直调口径分层；<br>- **`fast-check` PBT 已进 10+ 状态机与契约测试**；<br>- **DSH `parsePatch` 差分 Oracle 已建首例**：[patch-targets-parity.vendor.spec.ts](../../../tests/vendor/patch-targets-parity.vendor.spec.ts)（2026-12-13 起直调 `vendor/dsh` 解析器）；<br>- **`dsh-workspace-changes` 附带损伤 `Mb=0` 纯核已建**（[collateral-check.ts](../../../checks/lib/probes/collateral-check.ts)）；<br>- **`24` 题真实 `drt_*` Critic 混淆矩阵 + `pi-ai` 异源评委**已建（[judge-calibration.ts](../../../checks/lib/probes/judge-calibration.ts)）。 |
| **系统二 · 运行态（插件 Harness）** | `5` 角色 preset + `2` 非角色 worker；[cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 单调关闭 `ui-sidebar` 等出厂面并保留 `workspace-write` / `fs-observation-policy`；[guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) + [policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 实现 `ctx.tools.guard` + `tools/post-execute`；[fetch-fallback](../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts) 两腿抓取；`checks/run-gates/` 节点与交付审计。 | - **DSH `systemPrompt.context({ required: true })` 已在运行**：[content/index.ts](../../../packages/deep-research-pack/src/content/index.ts) 与 [defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) 已用官方注入口；<br>- **DSH 原生故障/重放套件已接通**：[stream-fault.e2e.ts](../../../checks/smoke/stream-fault.e2e.ts)（`dsh-llm-mock-server`）、[crash-recovery-replay.spec.ts](../../../tests/run/harness/crash-recovery-replay.spec.ts)（`dsh-llm-replay` + `dsh-agent-loop-testkit`）、[model-experience.e2e.ts](../../../checks/smoke/model-experience.e2e.ts)（`dsh-token-meter` + `dsh-loader-smoke`）。 |

### 1.2 真实仍漏血的五个结构性缺口（全由 Git 与源码一手锚定）

对照详情见 [2026-12-14-git-bug-archaeology-and-dsh-native-audit.md](2026-12-14-git-bug-archaeology-and-dsh-native-audit.md)：
1. **Shadow 漂移仍高发（`BUG-773..812` 主因占 `30.0%`，含 `BUG-773/790/791/792/794[P0]`）**：除 `parsePatch` 外，路径 `~/` 与 `symlink/..`、`V4` 合成事件、SSRF 私网校对、运行时 preset 切换等均在适配层另起一份“以为等价”的实现而脱离 DSH 真源。
2. **跨面 / 兄弟面不对称遗漏（`25.0%`，`BUG-774/775/776/779/781/784/786/787/799/805`）**：增改工具（`apply_patch` / `lead_method_library_*`）或 Prompt（Goal A / `research:defaults`）时，只改了主消费者，兄弟守卫、ToolView 或 Run-Gate 当场断裂。
3. **门禁与审计器自身盲区/死代码（`25.0%`，`BUG-777/778/788/793[P0]/806/807/808/810/811/812`）**：`236` 个注入自测案例管不到自己没写到的分支（如 `BUG-811` `EF BF BD` 使非法 UTF-8 检查沦为死代码、`BUG-806/808` 跳过条件漏洞）。
4. **新异步组件缺状态机 PBT 强制接入（`12.5%`，`BUG-780/785/795/797/798`）+ 对抗输入盲区（`7.5%` 独立主因 `BUG-789[P0]/782/796`）**。
5. **运行态三处真真空 + 两项已建能力仅用出半程**：DSH 原生 `systemPrompt.context({ required: true })` 尚未接住**活跃 `drt_<slug>` 离散门态重锚**，且 `compaction-basic` 默认配置未对冲 CJK 4-chars/token 低估（`R1`）；`repeat-tool-reminder` 只做同参劝说且 `workflow-ptc` 无总耗时上限，缺非同参死循环熔断（`R3`）；`web-fetch-http` 机械放行 `200 OK` 空壳（`R4`）；另外 `collateral-check.ts` 对接原生 `dsh-workspace-changes` 目前只跑在 `1/7` 行为探针里（`R6`），而 [escape-rate-ledger.md](../../../docs/reference/escape-rate-ledger.md) 虽有 45 天新鲜度底线，但因缺 `docs:gen` 生成器且无月内脉冲可见性，12 月前半月 `320+` 新卡尚未同步呈现（`D5`）。

---

## 2. 统一指导原则：三源汇聚 × DSH 原生优先三阶判据

任何改进提案进入设计前，必须依次回答三阶拷问：
1. **第一阶 · 原生配置/开箱服务能不能直接解决？** 能通过 `cordis.patch.yml` 调参或直接注入 `ctx.systemPrompt` / `ctx.tokenMeter` / `ctx.workspaceChanges` / `dsh-session-snapshot` / `dsh-llm-replay` 解决的，**严禁另写代码模块**（避免制造新 Shadow）。
2. **第二阶 · 原生是否提供官方 SPI / 扩展点？** 若配置不够，优先挂在 `ctx.tools.guard`、`tools/result`、`ctx.web.registerFetchProvider`、`BasicCompactionEngine.summarize()` 等官方边界上，**严禁改 `vendor/dsh/` 或靠 LLM 概率审查替代确定性规则**（明确不采纳 `dsh-experimental-auto-review`）。
3. **第三阶 · 原生明确真空区，借用 `single-agent-engineering` 哪一把最小外科武器？** 仅当确认 `vendor/dsh/` 明示不提供时，从 `single-agent-engineering` 挑选**能直接命中第 5 代五大逃逸机理之一**且兼容仓内既有 ADR/预算约束的方案。

---

## 3. 双系统全量映射与 P0–P2 排序决策矩阵

### 3.1 系统二：插件运行态 Harness（`R1–R6`，深潜见 [2026-12-14-runtime-harness-deep-dive.md](2026-12-14-runtime-harness-deep-dive.md)）

| ID | 优先级 | 瞄准运行风险 / 实案 BUG | DSH 原生先挖尽什么？ | 原生真空与 `single-agent-engineering` 启发 | 极薄落地形态（零改 `vendor/`） |
|---|---|---|---|---|---|
| **`R1`** | **P0** | 压缩断崖失忆与中文规则提前撞窗（`DRT` 长程检索后规则退化） | ① `ctx.systemPrompt.context({ required: true })` **压缩清理后原生自动重发与落盘**；<br>② `compaction-basic` `modelPolicies` + `tool-result-pruner` 调优对冲 CJK 4 chars/token 低估；<br>③ 必要时走官方 `BasicCompactionEngine.summarize()` 唯一子类钩子。 | `RE-12 Ch.02` 压缩不变量探针与 3 句边界锚定；`dsh-agent-loop-testkit` + `dsh-llm-replay` + `dsh-session-snapshot`（`header.promptChanges`）做 keyless 压测。 | `src/content/` 或 `src/guards/` 新增 `research:run-anchor` `{ required: true }` + `cordis.patch.yml` CJK 压缩阈值微调；实证仍损再上薄 `summarize()` 子类。 |
| **`R2`** | **P0** | 单调守卫漏工具、路径绕过与交付新鲜度断裂（`BUG-773[P0]/774/775/776/791/792/804/805`） | `ctx.tools.guard`（同步单调） + `dsh-fs-observation-policy`（明示局限：跨恢复重置，且 PTC 剥离 `tools/post-execute` `additionalContexts`）。 | `RE-12 Ch.05` 不可绕过过程监控边界：禁止靠 `additionalContexts` 软劝代替硬阻断；写前校验状态产物新鲜度而非仅检查文件“存在”。 | `src/guards/` 收拢 `ALL_MUTATING_FS_TOOLS` 单源闭集；`present` 前增补 `readiness.json` / `verdicts-rN` 时序与产物完整性检查。 |
| **`R3`** | **P1** | 非同参死循环检索与 `workflow-ptc` 超时失控 | 复用 `ctx.tokenMeter`、`dsh-session-stats`、`dsh-session-checkpoint-policy`（崩后禁自动重放副作用）与 `dsh-subagent`（完成通知已省略全量转录）。 | `repeat-tool-reminder` 只抓同参劝说、`workflow-ptc` 明文 `timeoutMs: null`；借 `RE-21 Ch.06` 零 LLM 熔断器与 `RE-12 Ch.05`。 | `src/guards/` 借 `tools/result`（只读计数）× `ctx.tools.guard`（软警示→硬阻断）限非同参连续空搜/连败；`research-wave` 外层控时。 |
| **`R4`** | **P1** | 非公网 SSRF 外泄与 `200 OK` 登录墙/空壳误作有效证据（`BUG-794[P0]`） | 复用 `ctx.web.registerFetchProvider` 与原生 `dsh-llm-mock-server` / 本地 loopback。 | `web-fetch-http` 仅看连接/状态码；借 `RE-12 Ch.01` & `RE-21 Ch.03` 协议语义检查与假 `200` 识别。 | `src/fetch-fallback/policy.ts` 补 `200 OK` 空壳/验证码拦截识别并显式标来源降级头；扩充 `fetch-fallback.e2e.ts` 与 `stream-fault.e2e.ts` 混沌面。 |
| **`R5`** | **P1** | Skill/Prompt/Demo 与 Run-Gate/Parser 撞车（`BUG-779/782/784/786`） | 借鉴 `vendor/dsh/scripts/verify-skill-invocation-metadata.ts` 与 `model-experience.e2e.ts` (`loader-smoke`)。 | `RE-12 Ch.07` 加载前静态 Linter：Token 预算上限、多 preset 隔离、示范内容过真解析器。 | 扩展 [b-pack.ts](../../../checks/verify/gates/b-pack.ts) 与 `tests/vendor/`：`SKILL.md` 预算门、官方示范过真 `foldLibrary`、Prompt/Run-Gate 联动校验。 |
| **`R6`** | **P1** | 行为探针旁表损伤缺面、评委顺从偏置与弱 HITL 对抗（`eval-stats` / `critic-calibration` / `hitl-answer`） | 直接复用 `dsh-workspace-changes` + 已有 [collateral-check.ts](../../../checks/lib/probes/collateral-check.ts)（`Mb=0`）与 `dsh-llm-pi-ai` 异源评委路由。 | `RE-11 Ch.03` Rubric 反转与位置偏置盲测 + 条件 NFR（退化率）+ 仓外 Holdout；`RE-12 Ch.04` 拒签/中途改口用户压测。 | 7 支行为探针全量接入 `collateral-check`；[judge-calibration.ts](../../../checks/lib/probes/judge-calibration.ts) 补反转与 `Pass→Fail` 门；[hitl-answer.ts](../../../tools/channel/hitl-answer.ts) 加对抗剧本。 |

### 3.2 系统一：生产态开发 Harness（`D1–D6`，深潜见 [2026-12-14-dev-harness-deep-dive.md](2026-12-14-dev-harness-deep-dive.md)）

| ID | 优先级 | 瞄准 Git 逃逸机理 & 实案 BUG | DSH 原生 / 仓内已有基础 | 原生与现行缺口 + `single-agent-engineering` 启发 | 极薄落地形态 |
|---|---|---|---|---|---|
| **`D1`** | **P0** | **机理 ④（`25.0%`）**：门禁/守卫自身漏检与死代码（`BUG-777/788/793[P0]/806/807/808/810/811/812`） | `236` 个 `gates.e2e` 案例 + [semantic-guardrails.test.ts](../../../tests/checks/repo/semantic-guardrails.test.ts) 虚拟程序自证。 | 手写案例只测“想到的错”，测不到 `EF BF BD` 死代码分支或未测布尔条款；借 `RE-31 Ch.01` **Diff 增量变异测试**（仅限 15 个高杠杆裁判核，Nightly 执行）。 | 划定 ~15 个守卫/门禁核白名单（`guards/policy`、`fetch-fallback/policy`、`checks/lib/gates/*-core` 等），Diff 变更触发增量变异杀伤检。 |
| **`D2`** | **P0** | **机理 ①（`30.0%`）+ ③（`12.5%`）+ ⑤（`7.5%`）**：DSH 漂移、异步竞态与对抗输入（`BUG-773/780/782/789/790/791/792/794/795/796/797/798/800..804`） | [patch-targets-parity.vendor.spec.ts](../../../tests/vendor/patch-targets-parity.vendor.spec.ts) + `fast-check` + `dsh-tool-testkit` + `dsh-remote-mock` + `dsh-ci-test-reliability`。 | Shadow 实现长期未与 DSH 原生函数对拍；新 store 未强制走 `fast-check` + `dispose()` 静默断言；缺统一 XSS/SSRF/CJK 符号/`~/`/`symlink` 种子库（`RE-31 Ch.02/03/04`）。 | 补齐 **4 条 DSH 真源差分家族**（`fs-local`/V4 关系/`agent-preset/selected`/SSRF）；制定新 store/watcher 状态机 PBT + 静默销毁强制线；抽出共享对抗输入生成器 + XSS 静态规则。 |
| **`D3`** | **P0** | **机理 ②（`25.0%`）+ 代理穿透**：跨面兄弟遗漏与 preload 绕过（`BUG-774/775/776/781/784/787/799/805/810`） | `bundle-composition.vendor.spec.ts` + `vendor/dsh/scripts/verify-no-bare-dispatcher.ts` AST 守卫 + `verify-v3-event-vocabulary.ts`。 | 缺少“全写工具×全守卫消费面”“全角色预设×受保护文件”“自注册工具×ToolView/i18n”跨面完备表；socket preload 曾被大小写/`Request` 绕过。 | 在 `tests/pack/` 与 `checks/verify/` 建 **3 张机械完备矩阵**，并参考 `verify-no-bare-dispatcher.ts` 加固网络/proxy 边界语法级检查。 |
| **`D4`** | **P1** | **防作弊深化与三权盲态抽审**：同 PR 改生产码同时放松测试/门禁核、公开评测集过拟合（已落地之规则指纹/窄抑制理由/自证 47 棘轮不再重提） | [2026-12-09-gate-entry-exit-scale](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 已锁死 `.oxlintrc.json` 指纹、12 字抑制理由、`SELF_REFERENTIAL_BUDGET = 47`。 | 尚缺**三域同改（产品源码 + 裁判核/fixtures）高危标记**、**仓外私密 Holdout** 与 `RE-41 Ch.06` **盲态回译抽审流**（先只看卡判据+实跑证据再看源码 Diff）。 | CI/`pre-commit` 对同 PR 跨裁判域变更打高亮标；评审流明确盲态首判；`agent-eval` / `critic-calibration` 增仓外 Holdout 路由。 |
| **`D5`** | **P1** | **物理神谕反退化与逃逸台账生成器**：`BUG-720/723/724` 退回 CSS 正则 + `escape-rate-ledger.md` 无生成器及月内盲区 | `client-load.entry.ts`（`auditDomGeometry` / 拖拽区 / 对比度）+ [escape-ledger.ts](../../../checks/lib/repo/escape-ledger.ts)（已含 45 天新鲜度门）。 | 修 UI bug 退回源码字符串测试；[2026-12-09-gate-entry-exit-scale](../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 明示未将逃逸台账纳入 `docs:gen`，月内 320+ 卡要到跨月+45 天才现红。 | 物理 UI 缺陷禁仅以 CSS 字符串测试交卷；把 `escape-rate-ledger.md` 接入 `docs:gen` 同构自动渲染并增实时归档脉冲提示。 |
| **`D6`** | **P2** | **长程 `$0` Cut-Point 重放与 `verify` 分母扩面**：`e-workspace` 分母已落地，其余域未扩；多角色后期节点复现贵 | 原生 `dsh-llm-replay` (`patches`/`{{fromRequest}}`/`childFiles`) + `dsh-session-snapshot` + [2026-12-09-gate-observability-and-attribution](../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) `e-workspace` 样板。 | 长程 run 局部故障缺历史切点 `$0` 单步复现；`a-docs`/`b-pack`/`f-repo` 扫面门禁尚未统一打印对象分母与走 `corpus` 空集自测。 | 沉淀 2–3 套 `$0` Cut-Point 夹具；将 `e-workspace` 的「空语料案例 + 分母播报」模式逐步扩至 5–10 条核心扫描门。 |

---

## 4. 明确不采纳 / 延后清单与既有 ADR 守门（同样重要：防止过度工程）

遵循 `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/probes-and-gates-map.md` 第 5 问（“今天减掉什么反而让系统更稳？”）并严守仓内已裁决的 ADR 否决边界：

| 明确不采纳 / 不做的方向 | 否定依据（DSH 原生 / 仓内 ADR / 反虚荣尺） | 触发重开条件 |
|---|---|---|
| **1. 自建 `session/event` 压缩监听器 + `agent/pre-step` 状态注入** | DSH `ctx.systemPrompt.context({ required: true })`（`vendor/dsh/docs/subsystems/system-prompt.md:78`）已原生在压缩清除后自动重发并持久化快照，自写旁路既毁 KV 缓存又制造新 Shadow（机理 ①）。 | 仅当未来 `vendor/dsh` 取消 `required: true` 压缩后重发语义时。 |
| **2. 启用 `@deepseek-ai/dsh-experimental-auto-review`** | 本仓 `ctx.tools.guard` + `workspace-write` 沙箱是零 token、零延迟、确定性单调拦截；换成全权限模型审每次工具调用，安全边界会退化为概率博弈。 | 永不用于替掉确定性写守卫；仅可考察纯只读外部输出审查。 |
| **3. 引入外部重型 Eval 平台（Promptfoo/Ragas 等）或外部 OTel Tracing 平台** | 违反根 `AGENTS.md` 第 8 条；原生 `dsh-llm-replay`、`dsh-llm-mock-server`、`dsh-session-stats`、`dsh-otel`、`judge-calibration.ts` 已构成完整无外部重包底座。 | 当现有原生套件无法表达多维评测统计且明确获得人为扩包授权时。 |
| **4. 全仓 Stryker 变异测试或 `80%–100%` 行覆盖率硬红线** | 已被质量架构 v2 与 `gate-network-benchmark` §5 明确否决；全仓 `48,938` 产品 LOC（大量为 React UI）跑全量变异会让 CI 缓慢到被团队绕过（`D1` 只锁 **~15 个裁判核**）。 | 仅 `D1` 窄范围 Diff 变异在 Nightly 可接受；全仓红线维持不采纳。 |
| **5. 推翻 4 份 `notes/rejected/` 既有否决件** | [floor-gates 否决](../../../notes/rejected/process/2026-09-24-floor-gates.md)（禁用“来源数≥N”假门）、[gate-registry 否决](../../../notes/rejected/process/2026-10-23-gate-registry.md)（保留 6 分域架构）、[guard-ledger-mechanism-key 否决](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)、[workflow-adoption 否决](../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)（禁止 workflow 篡位主交互编排）。 | 严格按各自 Note 写明的重启条件触发，不在本研究内翻案。 |
| **6. 在本仓引入 Lean 4 / TLA+ 形式化证明或无人值守自动合并 GC 机器人** | 规模 ROI 严重失衡（`RE-41` 多用于高危并发协议与内核），与当前 30.0% DSH 差分漂移与 25.0% 跨面漏改主战场无关；自动改代码合并违反责任边界。 | 若未来独立开发分布式并发持久引擎时再另行评估。 |
| **7. 将无密钥 L0/spec 回归混入高成本真模型调用** | 严守 [testing.md](../../../docs/testing.md) 车道铁律：`pnpm verify` 与 `pnpm test` 必须零 API Key 稳定绿灯，真模型只允许住 `probes/behavior/`、`l4-lite.e2e` 与 `team-preflight.e2e`。 | 不设例外。 |

---

## 5. 三阶段 Pilot 落地路线与 `multi-agent-system` 衔接切口

### 5.1 分阶段落地与先红后绿总表

| 阶段 | 纳入动作 | 改动预算与位置 | 必须先观察到的“红灯配方” |
|---|---|---|---|
| **Phase 1（P0 · 止血当前 80% 最新穿透面）** | `R1`（`research:run-anchor` `{ required: true }` + CJK 阈值调优）、`R2`（`ALL_MUTATING_FS_TOOLS` + 新鲜度门）、`D2`（4 条 DSH 差分家族 + 异步 store PBT + 共享对抗种子）、`D3`（3 张跨面闭集矩阵 + `llm-socket-isolation` 加固）、`D1`（15 文件 Diff 变异 PoC） | 极小：`src/content` 或 `src/guards`、`cordis.patch.yml`、`tests/vendor/`、`tests/pack/`、`checks/scripts` Nightly | 触发 `dsh-agent-loop-testkit` 压缩后 `research:run-anchor` 缺失必红；在 `fs-local` 注入 `~/..` 或 symlink 逃逸必红；新增伪工具不在 `ALL_MUTATING_FS_TOOLS` 矩阵必红；向 `guards/policy.ts` 注入 `BUG-811` 式死分支变异体必被杀。 |
| **Phase 2（P1 · 封死博弈与退化通道）** | `R3`（非同参连败熔断 + `workflow-ptc` 超时控制）、`R4`（`200 OK` 空壳识别）、`R5`（Skill 预算与示范校验）、`R6`（全行为探针接 `dsh-workspace-changes` + 评委反转盲测 + HITL 对抗剧本）、`D4`（三域同改高亮告警 + 仓外 Holdout + 盲态初判）、`D5`（物理神谕反退化 + `escape-ledger` 接入 `docs:gen` 与月内脉冲） | 中等：`src/fetch-fallback/policy.ts`、`checks/verify/gates/`、`probes/behavior/`、`judge-calibration.ts`、`docs/reference/` | 同 PR 跨裁判域未高亮必红；`docs:gen` 改动 `escape-ledger.json` 后未重生成总表必红；行为探针改动允许集外文件 `Mb > 0` 必红；24 题 Rubric 反转若评委顺从翻转超阈必红。 |
| **Phase 3（P2 · 长效降本与防熵增）** | `D6`（`dsh-llm-replay` `$0` Cut-Point 夹具 + 非 `e-workspace` 扫描门分母与空语料自测扩面） | 轻量：`tests/fixtures/`、`checks/verify/`、`checks/lib/` | 受检扫描门语料目录收窄成空集或扫描数归零即红；Cut-Point 夹具注入已吞错/跳步流必红。 |

### 5.2 向多代理系统（`multi-agent-system`）交接的边界切口

本研究按授权停在单代理工程态与编排插件接口边界。以下明确属于 `ai_dev_harness_testing/40-for-coding-agents/multi-agent-system/` 的深水问题已保留清晰接口，留待下一轮多代理专篇承接：
1. **Lead ↔ Teammate ↔ Critic 跨角色防串通与交接契约**：当 Lead 把辩护散文塞进派工 brief 或 `team/task` 写偏时，如何用 DSH `agent-team` + `dsh-subagent`（`Structured result`）构建盲态隔离的写者-审查者信道；
2. **共享工作区并发冲突（超越 `dsh-fs-observation-policy`）**：`agent-team` 明确注明不提供 worktree 隔离且 bash 可绕过版本锁，多写者并行写同一 `drt_<slug>/` 时的文件所有权与合并协议；
3. **跨 Agent Trace 关联归因**：结合 `dsh-session-telemetry` 与子会话 `parentSessionId`，把多角色失败归因到具体节点而非倾倒全量百万 token 日志。
