---
topic: single-agent-harness-borrowing
intent: 综合 Testing 策略启发、DSH 原生深挖与 Git 历史缺陷考古三大输入，给出双系统基线实盘、DSH 原生优先三阶判据、R1–R6 与 D1–D6 统一映射矩阵及 Pilot 路线
---

# 单代理工程质量 Harness 双系统总控借鉴图谱（三源合一版）

> **核心裁决**：对照 `ai_dev_harness_testing`（@ `72271ad15c`）`single-agent-engineering`、本仓 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）与 Git `1,425` 提交 / `799` 归档缺陷史及 6 组只读实证实验（见 [2026-12-14-empirical-experiments-and-landing-plan.md](2026-12-14-empirical-experiments-and-landing-plan.md)），本仓早已走完“基础 lint / 账本 / AST 指纹 / 对抗校准”前半程，**不需要另起炉灶搞重型平台**。真正拉开差距的，是**先剔除重叠槽位与失真指标、修补 `pre-commit` 路由与已实证的存活盲区、把 DSH 原生能力吃干用尽**，再用零重包极薄补位精准狙击最近穿透高基线的 **`BUG-773..BUG-812` 五大逃逸机理**。

---

## 1. 双系统现行家底与客观差距（不虚设空白，不粉饰盲区）

### 1.1 已有高密度底座（2026-12-14 `v0.4.16` 实测）

| 系统维度 | 仓内已建成的硬机制 | 易被外部清单误判“缺失”、实际**已在位**的武器 |
|---|---|---|
| **系统一 · 生产态（开发 Harness）** | `48,938` 产品 LOC 配 **`135,504` LOC 测试与检查脚本**（`2.77×`）；`66` 道 L0 门禁 + `236` 注入自测案例；`375` 份资产账本 + `660` 条 `guard-ledger`；`18` 条 `ts.TypeChecker` 规则（[semantic-guardrails.test.ts](../../../../tests/checks/repo/semantic-guardrails.test.ts)）；双基线类型强转棘轮；分域 `pre-commit` 与双层 CI。 | - **`2026-12-09`（`dfae1dd2`）已落地入口/出口/刻度四件**（见 [gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)、[gate-observability](../../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) 与 [daily-entry-cost-caliber](../../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)）：`EXPECTED_LINT_RULE_FINGERPRINT`（[b-pack-lint.ts](../../../../checks/verify/gates/b-pack-lint.ts)）、[wide-suppress.ts](../../../../checks/lib/repo/wide-suppress.ts) 具名且必须 `-- <理由 ≥12 字>`（`MIN_SUPPRESS_REASON_CHARS = 12`）、[asset-ledger.test.ts](../../../../tests/checks/test-infra/asset-ledger.test.ts) `SELF_REFERENTIAL_BUDGET = 47` 双向精确棘轮、[escape-ledger.ts](../../../../checks/lib/repo/escape-ledger.ts) 45 天新鲜度校验、`e-workspace` 空语料/扫描分母、以及 `pnpm` vs 直调口径分层；<br>- **`fast-check` PBT 已进 10+ 状态机与契约测试**；<br>- **DSH `parsePatch` 差分 Oracle 已建首例**：[patch-targets-parity.vendor.spec.ts](../../../../tests/vendor/patch-targets-parity.vendor.spec.ts)（2026-12-13 起直调 `vendor/dsh` 解析器）；<br>- **`dsh-workspace-changes` 附带损伤 `Mb=0` 纯核已建**（[collateral-check.ts](../../../../checks/lib/probes/collateral-check.ts)）；<br>- **`24` 题真实 `drt_*` Critic 混淆矩阵 + `pi-ai` 异源评委**已建（[judge-calibration.ts](../../../../checks/lib/probes/judge-calibration.ts)）。 |
| **系统二 · 运行态（插件 Harness）** | `5` 角色 preset + `2` 非角色 worker；[cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) 单调关闭 `ui-sidebar` 等出厂面并保留 `workspace-write` / `fs-observation-policy`；[guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts) + [policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts) 实现 `ctx.tools.guard` + `tools/post-execute`；[fetch-fallback](../../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts) 两腿抓取；`checks/run-gates/` 节点与交付审计。 | - **DSH `systemPrompt.context()` 已在运行**：[content/index.ts](../../../../packages/deep-research-pack/src/content/index.ts) 与 [defaults/index.ts](../../../../packages/deep-research-pack/src/defaults/index.ts) 已用官方注入口（压缩后由 `RuntimeContextProjection` 自动重发）；<br>- **DSH 原生故障/重放套件已接通**：[stream-fault.e2e.ts](../../../../checks/smoke/stream-fault.e2e.ts)（`dsh-llm-mock-server`）、[crash-recovery-replay.spec.ts](../../../../tests/run/harness/crash-recovery-replay.spec.ts)（`dsh-llm-replay` + `dsh-agent-loop-testkit`）、[method-library-tool.e2e.ts](../../../../checks/smoke/method-library-tool.e2e.ts)（`dsh-token-meter` + `dsh-loader-smoke`）。 |

### 1.2 真实仍漏血的五个结构性缺口（全由 Git 与源码一手锚定）

对照详情见 [2026-12-14-git-bug-archaeology-and-dsh-native-audit.md](2026-12-14-git-bug-archaeology-and-dsh-native-audit.md)：
1. **Shadow 漂移与工具分裂仍高发（`BUG-773..812` 主因占 `30.0%`，含 `BUG-773/790/791/792/794[P0]`）**：除 `parsePatch` 外，路径与 `cwd` 协同解析（Exp 4D 实测 symlink 工作区 `present` 误杀与旧 PASS 放行 `v2`）、运行时 preset 切换、以及 `WRITE_TOOLS` 幽灵 `'multiedit'`/`guards/index.ts` 未共用单源均存在漂移；同时 `tests/vendor/` 全跑仅 `5.01s` 却仍被隔在 `pnpm test` 之外。
2. **`pre-commit` 路由盲洞 + 跨面不对称（`25.0%` + Exp 2 实测 `49.6%` 测试永不触发）**：`change-scope-route.ts` 让 `186/375` 测试文件永不在 `pre-commit` 运行，回放 `BUG-773..812` 期 23 笔修补提交仅 `39.1%` 全命中（`5/23` 零命中）；同时缺跨面闭集矩阵，增改工具或 Prompt 仍易在兄弟端漏角。
3. **覆而不杀的变异盲区（`25.0%` + Exp 1 实测 `71.4%` 杀伤率）**：`91.75%` 行覆盖与 `236` 个门禁注入案例拦不住死分支与测试假断言（如 `verdict-audit.spec.ts:375` 标题写测 `bash` 实未传参、`fetch-fallback` 99.08% 行覆盖下仍漏 `172.16–31` 上界与 `nat64`、`guards/policy.ts:486` 死分支）。
4. **异步组件状态机 PBT 缺口达 `65.9%`（Exp 6A 实测 `27/41` 未接 `fast-check`）**：包含 `watch-method-mutations.ts`、`session-stream-store.ts`、`method-library-io.ts`、`startup/settings.ts` 等高危文件。
5. **运行态三处真真空 + Preset 隔离压缩缺失（Exp 3 + Exp 5 + v2 复审实测）**：升至 DSH 0.2.2 后因 `web-app` 在 Host 禁用 `compaction-*` 改为各 preset 隔离挂载，本包 7 个研究 preset/worker 当前尚未挂接 `compaction` 组；`token-meter` 低估本包中文文本 `1.49×–2.56×`；缺基于 `researchRun` 投影的离散 `research:run-anchor`；`repeat-tool-reminder` 只做同参劝说且 `workflow-ptc` 无总耗时上限（`R3`）；`web-fetch-http` 机械放行 `200 OK` 反爬/空壳（`R4`）；`collateral-check.ts` 仅接 `1/4` 种盘行为探针（`R6`）；同时 `CAP.nightly = 13/13` 被重叠 L2 安装与计价 smoke 占满，挤出 `channel-start`（且 `escape-rate-ledger.md` 仍缺 `docs:gen`）。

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
| **`R1`** | **P0** | 压缩断崖失忆、7 预设当前未挂自动压缩与中文规则提前撞窗 | ① 按 DSH 0.2.2 规范在各预设内挂隔离 `compaction` `cordis:group`（补 3 optional peers，`thresholdRatio: 0.6`，保持 pruner 原生默认 `8192/4096/1024`）；<br>② `RuntimeContextProjection` 原生在压缩后自动重发（不依赖 `required: true`）；<br>③ 离散 `research:run-anchor`（`required: true` + 非研究/未绑定返回 `''`）。 | `RE-12 Ch.02` 压缩不变量探针与离散锚定；`dsh-agent-loop-testkit` + `dsh-llm-replay` + `dsh-session-snapshot` 做 keyless 压测。 | 7 预设/Worker 补挂隔离 `compaction` 组 + `src/index.ts` 新增基于 `researchRun` 投影的 `research:run-anchor`（`content/` 保持无 `required`）。 |
| **`R2`** | **P0** | 单调守卫漏工具、路径绕过与交付新鲜度断裂（`BUG-773[P0]/774/775/776/791/792/804/805`） | `ctx.tools.guard`（同步单调） + `dsh-fs-observation-policy`（明示局限：跨恢复重置，且 PTC 剥离 `tools/post-execute` `additionalContexts`）。 | `RE-12 Ch.05` 不可绕过过程监控边界：禁止靠 `additionalContexts` 软劝代替硬阻断；写前校验 `claims.json#finalRef === versionNumber`（零破 `readiness.json` Schema）。 | `guards/index.ts` 消费 `WRITE_TOOLS` 超集；`guards/policy.ts` 修复物理 `cwd` 解析与 `claims.finalRef` 版本绑定。 |
| **`R3`** | **P1** | 非同参死循环检索与 `workflow-ptc` 超时失控 | 复用 `tools/execute`（`timeout-policy` 范式）、`tools/post-execute`、`agent/pre-step` 与 `dsh-subagent`。 | `repeat-tool-reminder` 只抓同参劝说、`workflow-ptc` 明文 `timeoutMs: null`；借 `RE-21 Ch.06` 零 LLM 熔断器与 `RE-12 Ch.05`。 | `src/guards/` 用 `WeakMap<Agent>` 追踪连败（跳过自身护栏错、成功/用户插话清零）与 `exec.name === 'workflow'` `tools/execute` `AbortSignal.timeout`。 |
| **`R4`** | **P1** | 非公网 SSRF 外泄与 `200 OK` 反爬/空壳误作有效证据（`BUG-794[P0]`） | 复用 `ctx.web.registerFetchProvider` 与原生 `dsh-llm-mock-server` / 本地 loopback。 | `web-fetch-http` 仅看连接/状态码；遇 `200 OK` 质询页只能 fail-loud 标 `soft_blocked` 拒信，绝不自动绕过反爬。 | `src/fetch-fallback/` 补 `200 OK` 反爬/空壳识别（`soft_blocked` 显式警告、禁调 API）；扩充 `stream-fault.e2e.ts` 故障谱。 |
| **`R5`** | **P1** | Skill/Prompt/Demo 与 Run-Gate/Parser 撞车（`BUG-779/782/784/786`） | 借鉴 `vendor/dsh/scripts/verify-skill-invocation-metadata.ts` 与 `method-library-tool.e2e.ts` (`loader-smoke`)。 | `RE-12 Ch.07` 加载前静态 Linter：Token 预算上限、多 preset 隔离、示范内容过真解析器。 | 扩展 [b-pack.ts](../../../../checks/verify/gates/b-pack.ts) 与 `tests/vendor/`：`preset-switch` 隔离、跨面完备矩阵与示范解析。 |
| **`R6`** | **P1** | 种盘行为探针旁表损伤缺面、评委顺从偏置与弱 HITL 对抗 | 直接复用 `dsh-workspace-changes` + 已有 [collateral-check.ts](../../../../checks/lib/probes/collateral-check.ts)（`Mb=0`）与 `dsh-llm-pi-ai` 异源评委路由。 | `RE-11 Ch.03` Rubric 反转与逐题 `Pass→Fail` 退化门槛 + 仓外 Holdout（只覆盖种盘的 4 支行为探针）。 | `rerun-triage`/`defaults`/`method-library` 3 支种盘探针补接 `collateral-check`；[judge-calibration.ts](../../../../checks/lib/probes/judge-calibration.ts) 补反转与 `Pass→Fail` 门。 |

### 3.2 系统一：生产态开发 Harness（`D1–D6`，深潜见 [2026-12-14-dev-harness-deep-dive.md](2026-12-14-dev-harness-deep-dive.md)）

| ID | 优先级 | 瞄准 Git 逃逸机理 & 实案 BUG | DSH 原生 / 仓内已有基础 | 原生与现行缺口 + `single-agent-engineering` 启发 | 极薄落地形态 |
|---|---|---|---|---|---|
| **`D1`** | **P0** | **机理 ④（`25.0%`）**：门禁/守卫自身漏检与死代码（Exp 1 实测 8/28 变异存活，含 `verdict-audit.spec.ts:375` 假测 `bash`） | `236` 个 `gates.e2e` 案例 + [semantic-guardrails.test.ts](../../../../tests/checks/repo/semantic-guardrails.test.ts) + 原生 `Vitest 4` Vite 插件链 | 手写案例测不到死代码分支或未测布尔条款；Exp 1 已证实**无需引入 Stryker**，用内存 Vite 插件即可在中位 `677ms`/变异体下运行 Nightly 策展变异集（规避 `fetch-depth: 1` 空跑） | 在 `checks/` 落地零 Stryker Vitest 策展内存变异跑器（`checks/smoke/mutation.e2e.ts`，10–15 裁判核，Nightly 执行）并立即补杀 Exp 1 存活体 |
| **`D2`** | **P0** | **机理 ①（`30.0%`）+ ③（`12.5%`）+ ⑤（`7.5%`）**：DSH 漂移、异步竞态与对抗输入（`BUG-773/780/782/789/790/791/792/794/795/796/797/798/800..804`） | [patch-targets-parity.vendor.spec.ts](../../../../tests/vendor/patch-targets-parity.vendor.spec.ts) + `fast-check` + `dsh-tool-testkit` + `dsh-remote-mock` + `dsh-ci-test-reliability`。 | Shadow 实现长期未与 DSH 原生函数对拍；新 store 未强制走 `fast-check` + `dispose()` 静默断言；缺统一 XSS/SSRF/CJK 符号/`~/`/`symlink` 种子库（`RE-31 Ch.02/03/04`）。 | 补齐 **4 条 DSH 真源差分家族**（`fs-local`/V4 关系/`agent-preset/selected`/SSRF）；制定新 store/watcher 状态机 PBT + 静默销毁强制线；抽出共享对抗输入生成器 + XSS 静态规则。 |
| **`D3`** | **P0** | **机理 ②（`25.0%`）+ 代理穿透**：跨面兄弟遗漏与 preload 绕过（`BUG-774/775/776/781/784/787/799/805/810`） | `bundle-composition.vendor.spec.ts` + `vendor/dsh/scripts/verify-no-bare-dispatcher.ts` AST 守卫 + `verify-v3-event-vocabulary.ts`。 | 缺少“全写工具×全守卫消费面”“全角色预设×受保护文件”“自注册工具×ToolView/i18n”跨面完备表；socket preload 曾被大小写/`Request` 绕过。 | 在 `tests/pack/` 与 `checks/verify/` 建 **3 张机械完备矩阵**，并参考 `verify-no-bare-dispatcher.ts` 加固网络/proxy 边界语法级检查。 |
| **`D4`** | **P1** | **防作弊深化与三权盲态抽审**：同 PR 改生产码同时放松测试/门禁核、公开评测集过拟合（已落地之规则指纹/窄抑制理由/自证 47 棘轮不再重提） | [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 已锁死 `.oxlintrc.json` 指纹、12 字抑制理由、`SELF_REFERENTIAL_BUDGET = 47`。 | 尚缺**三域同改（产品源码 + 裁判核/fixtures）高危标记**、**仓外私密 Holdout** 与 `RE-41 Ch.06` **盲态回译抽审流**（先只看卡判据+实跑证据再看源码 Diff）。 | CI/`pre-commit` 对同 PR 跨裁判域变更打高亮标；评审流明确盲态首判；`agent-eval` / `critic-calibration` 增仓外 Holdout 路由。 |
| **`D5`** | **P1** | **物理神谕反退化与逃逸台账生成器**：`BUG-720/723/724` 退回 CSS 正则 + `escape-rate-ledger.md` 无生成器及月内盲区 | `client-load.entry.ts`（`auditDomGeometry` / 拖拽区 / 对比度）+ [escape-ledger.ts](../../../../checks/lib/repo/escape-ledger.ts)（已含 45 天新鲜度门）。 | 修 UI bug 退回源码字符串测试；[2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 明示未将逃逸台账纳入 `docs:gen`，月内 320+ 卡要到跨月+45 天才现红。 | 物理 UI 缺陷禁仅以 CSS 字符串测试交卷；把 `escape-rate-ledger.md` 接入 `docs:gen` 同构自动渲染并增实时归档脉冲提示。 |
| **`D6`** | **P2** | **长程 `$0` Cut-Point 重放与 `verify` 分母扩面**：`e-workspace` 分母已落地，其余域未扩；多角色后期节点复现贵 | 原生 `dsh-llm-replay` (`patches`/`{{fromRequest}}`/`childFiles`) + `dsh-session-snapshot` + [2026-12-09-gate-observability-and-attribution](../../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) `e-workspace` 样板。 | 长程 run 局部故障缺历史切点 `$0` 单步复现；`a-docs`/`b-pack`/`f-repo` 扫面门禁尚未统一打印对象分母与走 `corpus` 空集自测。 | 沉淀 2–3 套 `$0` Cut-Point 夹具；将 `e-workspace` 的「空语料案例 + 分母播报」模式逐步扩至 5–10 条核心扫描门。 |

---

## 4. 明确不采纳 / 延后清单与既有 ADR 守门（同样重要：防止过度工程）

遵循 `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/probes-and-gates-map.md` 第 5 问（“今天减掉什么反而让系统更稳？”）并严守仓内已裁决的 ADR 否决边界：

| 明确不采纳 / 不做的方向 | 否定依据（DSH 原生 / 仓内 ADR / 反虚荣尺） | 触发重开条件 |
|---|---|---|
| **1. 自建 `session/event` 压缩监听器 + `agent/pre-step` 状态注入** | DSH `ctx.systemPrompt.context({ required: true })`（`vendor/dsh/docs/subsystems/system-prompt.md:78`）已原生在压缩清除后自动重发并持久化快照，自写旁路既毁 KV 缓存又制造新 Shadow（机理 ①）。 | 仅当未来 `vendor/dsh` 取消 `required: true` 压缩后重发语义时。 |
| **2. 启用 `@deepseek-ai/dsh-experimental-auto-review`** | 本仓 `ctx.tools.guard` + `workspace-write` 沙箱是零 token、零延迟、确定性单调拦截；换成全权限模型审每次工具调用，安全边界会退化为概率博弈。 | 永不用于替掉确定性写守卫；仅可考察纯只读外部输出审查。 |
| **3. 引入外部重型 Eval 平台（Promptfoo/Ragas 等）或外部 OTel Tracing 平台** | 违反根 `AGENTS.md` 第 8 条；原生 `dsh-llm-replay`、`dsh-llm-mock-server`、`dsh-session-stats`、`dsh-otel`、`judge-calibration.ts` 已构成完整无外部重包底座。 | 当现有原生套件无法表达多维评测统计且明确获得人为扩包授权时。 |
| **4. 全仓 Stryker 变异测试或 `80%–100%` 行覆盖率硬红线** | 已被质量架构 v2 与 `gate-network-benchmark` §5 明确否决；全仓 `48,938` 产品 LOC（大量为 React UI）跑全量变异会让 CI 缓慢到被团队绕过（`D1` 只锁 **~15 个裁判核**）。 | 仅 `D1` 窄范围 Diff 变异在 Nightly 可接受；全仓红线维持不采纳。 |
| **5. 推翻 4 份 `notes/rejected/` 既有否决件** | [floor-gates 否决](../../../../notes/rejected/process/2026-09-24-floor-gates.md)（禁用“来源数≥N”假门）、[gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md)（保留 6 分域架构）、[guard-ledger-mechanism-key 否决](../../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)、[workflow-adoption 否决](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)（禁止 workflow 篡位主交互编排）。 | 严格按各自 Note 写明的重启条件触发，不在本研究内翻案。 |
| **6. 在本仓引入 Lean 4 / TLA+ 形式化证明或无人值守自动合并 GC 机器人** | 规模 ROI 严重失衡（`RE-41` 多用于高危并发协议与内核），与当前 30.0% DSH 差分漂移与 25.0% 跨面漏改主战场无关；自动改代码合并违反责任边界。 | 若未来独立开发分布式并发持久引擎时再另行评估。 |
| **7. 将无密钥 L0/spec 回归混入高成本真模型调用** | 严守 [testing.md](../../../../docs/testing.md) 车道铁律：`pnpm verify` 与 `pnpm test` 必须零 API Key 稳定绿灯，真模型只允许住 `probes/behavior/`、`l4-lite.e2e` 与 `team-preflight.e2e`。 | 不设例外。 |

---

## 5. 三阶段 Pilot 落地路线与 `multi-agent-system` 衔接切口

### 5.1 分阶段落地与先红后绿总表

> 更具体的「剔除 / 更新 / 补充」与 5 张候选 Issue 拆分见 [2026-12-14-empirical-experiments-and-landing-plan.md](2026-12-14-empirical-experiments-and-landing-plan.md) §3–§4；下表为按 P0–P2 整理的先红后绿总览：

| 阶段 | 纳入动作 | 改动预算与位置 | 必须先观察到的“红灯配方” |
|---|---|---|---|
| **Phase 1（P0 · 立即止血 × 减负路由）** | Issue 1–3：修 `HEAD` `validatePresentGuard` 两缺陷 + 补 `change-scope-route.ts` / 单进程 `test:vendor` 合流 + 补杀 Exp 1 存活体；Nightly 槽位合并（退役 `cold-start.entry`、`model-experience` 并入 `method-library-tool`、`gates-git-env` 并入 `gates.e2e`）与升格 `channel-start`；3 条 DSH 差分家族 + 3 张跨面矩阵 + XSS AST 守卫 + 零 Stryker Nightly 策展内存变异器 | `src/guards/policy.ts`、`change-scope-route.ts`、`checks/smoke/registry.json`、`tests/vendor/`、`tests/pack/`、`nightly.yml` | symlink 工作区 `guards/policy` 调 `present` 误杀与旧 `claims.finalRef: 1` 交 `v2` 必红；改 `guards/policy` 时 `pre-commit` 未命中 `tests/run/gates` 必红；Exp 1 7 个非等价存活变异体 `100%` 必被杀。 |
| **Phase 2（P0/P1 · 运行态原生挖潜 × 封死退化）** | Issue 4：按 DSH 0.2.2 规范补挂 7 预设/Worker 隔离 `compaction` 组（`thresholdRatio: 0.6`）+ 基于 `researchRun` 投影的离散 `research:run-anchor` + `guards/index.ts` `tools/execute` `workflow` 超时包装与防自锁连败熔断 + `fetch-fallback` `200 OK` 空壳仅 fail-loud 标 `soft_blocked` + `stream-fault.e2e` 扩面；`escape-rate-ledger.md` 纯函数接 `docs:gen` | `packages/deep-research-pack/{package.json,presets/,workers/,src/}`、`checks/smoke/stream-fault.e2e.ts`、`docs/reference/` | `preset.e2e` / `pack.e2e` / `RuntimeContextProjection` 验证重发与 KV 保真；`workflow` 挂死按超时熔断必红；`200 OK` 质询页触发 `soft_blocked` 且零调用 API；`docs:check` 对 `escape-ledger.json` 改动必红。 |
| **Phase 3（P1/P2 · 异步 PBT × 校准与 `$0` Cut-Point）** | Issue 5：5 个高危异步 Store `fast-check` + 静默销毁；3 支种盘行为探针补 `collateral-check`；`judge-calibration` 反转与 `Pass→Fail` 退化门 + `--holdout-dir`；2 组 `dsh-llm-replay` `$0` Cut-Point 夹具 | `tests/{cockpit,pack,vendor}/`、`probes/behavior/`、`checks/lib/probes/`、`tests/fixtures/cutpoint-replay/` | 异步 store `dispose()` 后吐晚到帧在 barrier 必红；种盘探针改允许外 1 字节 `Mb > 0` 必红；评委退化超阈必红；Cut-Point 夹具注入坏响应必红。 |

### 5.2 向多代理系统（`multi-agent-system`）交接的边界切口

本研究按授权停在单代理工程态与编排插件接口边界。以下明确属于 `ai_dev_harness_testing/40-for-coding-agents/multi-agent-system/` 的深水问题已保留清晰接口，留待下一轮多代理专篇承接：
1. **Lead ↔ Teammate ↔ Critic 跨角色防串通与交接契约**：当 Lead 把辩护散文塞进派工 brief 或 `team/task` 写偏时，如何用 DSH `agent-team` + `dsh-subagent`（`Structured result`）构建盲态隔离的写者-审查者信道；
2. **共享工作区并发冲突（超越 `dsh-fs-observation-policy`）**：`agent-team` 明确注明不提供 worktree 隔离且 bash 可绕过版本锁，多写者并行写同一 `drt_<slug>/` 时的文件所有权与合并协议；
3. **跨 Agent Trace 关联归因**：结合 `dsh-session-telemetry` 与子会话 `parentSessionId`，把多角色失败归因到具体节点而非倾倒全量百万 token 日志。
