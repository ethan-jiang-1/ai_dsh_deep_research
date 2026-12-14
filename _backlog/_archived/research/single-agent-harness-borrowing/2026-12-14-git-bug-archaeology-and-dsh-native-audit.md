---
topic: single-agent-harness-borrowing
intent: 完成 Git 历史 799 张已归档缺陷卡（重点解剖最新 40 张后 v2/v3 穿透样本 BUG-773..812）与 vendor/dsh 原生能力的全盘审计，建立三元交叉选型底座
---

# Git 历史缺陷逃逸考古 × `vendor/dsh` 原生能力深挖总账

> 本卷同时承接**输入二（DSH 原生深挖）**与**输入三（Git 历史缺陷考古）**。所有数字与符号均在 `2026-12-14` 从本地 Git 历史（`1,425` 次提交）、`_backlog/_archived/ledger.json` + `_backlog/_archived/fixed_bugs/`（799 张已归档有效缺陷卡）以及钉版 `vendor/dsh/`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`，只读）源码一手实测提取。

---

## 第一部分（输入三）· Git 历史缺陷逃逸实证考古

### 1.1 五代缺陷逃逸全景（为什么 2.77× 验证密度下仍在漏？）

截至 `2026-12-14`（`v0.4.16`），本仓共有 **`1,425`** 次提交。产品代码（`packages/deep-research-pack/src` + `scripts`，含 `src/lib/`）合计 **`234` 文件 / `48,938` LOC**（`src/` `233` 文件 `48,933` LOC + `scripts/` `1` 文件 `5` LOC），而测试与验证设施（`tests/` `382` 文件 `85,441` LOC + `checks/` 含 `checks/lib/` `214` 文件 `50,063` LOC）达到 **`596` 文件 / `135,504` LOC（产品代码的 `2.77×`）**，并常态运行 **`66` 道 L0 门禁**（[context.ts](../../../../checks/verify/context.ts)）、**`236` 个门禁注入自测案例**（[gates-cases.ts](../../../../checks/lib/harness/gates-cases.ts)）、**`375` 份资产账本条目**（`194` canonical / `94` structured / `40` external / `47` self-referential，`SELF_REFERENTIAL_BUDGET = 47`）、**`660` 条 `guard-ledger`**、**`18` 条 `ts.TypeChecker` 领域规则**（[semantic-guardrails.test.ts](../../../../tests/checks/repo/semantic-guardrails.test.ts)）与 `oxlint` SHA-256 指纹。

然而回看 Git 历史与归档账本（`_backlog/_archived/ledger.json`：`epoch-001-2026-12-13` `699` 张 + `epoch-002-2026-12-14` `40` 张 + 树内归档 `60` 张 = **`799` 张已归档有效缺陷卡**，对应 `BUG-001..BUG-812`，另有 `12` 个历史空号与 `BUG-748` P2 挂起），逃逸呈清晰的五个演进代际：

| 代际与时间窗 | BUG 卡区间 | 规模与严重级 | 触发背景与核心教训 | 仓内一手归档依据（冷指针） |
|---|---|---|---|---|
| **第 1 代 · 框架初建** | `BUG-001..045` | `45`（0 P0 / 13 P1 / 32 P2） | 首批实跑、`hitl-answer` 阻塞、`run-gates` 与早期 `md-links` 盲区 | [escape-rate-ledger.md](../../../../docs/reference/escape-rate-ledger.md) |
| **第 2 代 · Pilot A–D 清债** | `BUG-046..490` | `~445`（含 432 张 11 月立卡；5 P0） | 解析边界、真规模 `run-context` 溢出（`BUG-385/436[P0]`）、D61 `R0–R4` 建立 | [agent-eval-and-harness-evolution](../../../../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md) |
| **第 3 代 · 12-03..05 UI/UX 大爆雷** | `BUG-515..679` + `EXP-001..074` | `205+` 项（含 `BUG-515/608/664[P0]`） | 两笔 `+9,252` 行 UI 大改撕开 6 条逃逸链（假 stub 幻觉 / 取代插件缺 parity / 跨面板共享态失主 / 同构兄妹未泛化 / 负载门致真实浏览器空跑），探索波呈现 `6→17→25→38→45` 非收敛；倒逼落地 **质量架构 v2 + UI/UX 防线 v3** | `_backlog/_archived/research/exploratory-bug-escape-postmortem/2026-12-05-escape-anatomy-and-data.md` · [质量架构 v2 Note](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) · [UI/UX v3 Note](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md) |
| **第 4 代 · DSH 0.2.2 升级与六件套** | `BUG-680..772` | `93`（含 `BUG-687/703[P0]`） | 升至 `dsh-v0.2.2-rc.5` 暴露 6 类结构簇 `C1–C6`（被取代 `ui-workspace` parity 漂移、`client-load` 已有物理神谕未扩面、点状修补二阶返工），落地 **0.2.2 第二轮六件套**与 12-09 门禁入口/出口收口 | `_backlog/_archived/research/dsh-022-dev-tooling-round2/2026-12-07-escaped-bugs-forensics-714.md` · [Round 2 Note](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md) · [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) |
| **第 5 代 · 后 v2/v3/lint 指纹强基线** | **`BUG-773..812`** | **`40`（`7 P0 + 33 P1`）** | 在 66 道 L0 门禁、v2/v3、0.2.2 六件套、`.oxlintrc.json` 指纹、`exactOptionalPropertyTypes` 与 `lint:type-aware` 全生效之后于 **`2026-12-13..14`** 集中穿透——**当前 Harness 现行真盲区的直接切片** | 提交区间 `6cf96da2..b6d0f480` 与 `_backlog/_archived/fixed_bugs/`（`BUG-773..BUG-812`） |

> **度量仪滞后实证**：`2026-12-09`（`dfae1dd2`）已为 [escape-ledger.ts](../../../../checks/lib/repo/escape-ledger.ts) 接入「最新月末起算 ≤ 45 天」新鲜度校验；由于 `2026-11-30 + 45 = 2027-01-14`，今天（`2026-12-14`）[escape-rate-ledger.md](../../../../docs/reference/escape-rate-ledger.md) 仍合法停在 `2026-11`（`477 / 1,243 = 38.4%`）。真正的剩余盲区是 [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) 末尾明示「未做」的两件事：**缺 `docs:gen` 生成器**，以及**月内前半月激增 320+ 张新卡时（`BUG-515..BUG-812`）仪表盘要到下月中旬才报警的月内观测延迟**。

### 1.2 第 4 代遗留的一个流程警报：修 Bug 时的“测试降级退化”

在 `_backlog/_archived/research/dsh-022-dev-tooling-round2/2026-12-07-escaped-bugs-forensics-714.md` §2.3 曾抓出过一个极危险的组织退化信号：
- `82c9241a`（R3）与 `e88ec035`（R4）集中修复 `24` 张缺陷时，对 `checks/smoke/client-load.entry.ts`、`semantic-guardrails.test.ts`、`ui-perturbation-contract`、`host-capability-matrix` 与 `assembled-client-boot` 的改动全部为 **`0` 文件**；
- `BUG-720/723/724` 原要求接入真 Chromium 物理神谕（`auditDomGeometry` / 活 DOM 对比度），实际落地时却退化成在 `.spec.ts` 里匹配 CSS 源码字符串。

这条规律解释了为什么**哪怕历史复盘写得很透彻，过几天同类结构问题仍会用新马甲穿回来**——因为修复提交倾向于走“局部最小改法”，不愿触动跨面神谕与重装配矩阵。

### 1.3 第 5 代实案深剖：后 v2/v3 仍穿透的 `BUG-773..BUG-812`（40 张：7 P0 + 33 P1）

将 `2026-12-13..14` 集中修收的 `40` 张最新高危缺陷（`BUG-773`..`BUG-812`：7 个 P0 `BUG-773, 789, 790, 791, 792, 793, 794` + 33 个 P1）按**第一致因（互斥归类，40/40 无遗漏）**拆分，全部落入以下**五大结构性逃逸机理**：

| 逃逸机理 | 主因计数（占比） | 对应精确 BUG ID 列表（含严重级与核心症状） | 当时现行防线为何全绿放行？ |
|---|---|---|---|
| **机理 ① · Shadow-Implementation 与 `vendor/dsh` 真源差分漂移** | **12 / 40（30.0%）** *(含 `BUG-774` 跨面共 13)* | `BUG-773 [P0]`（`apply_patch` 首行空白绕过 3 项写守卫）· `BUG-783`（`method-library-tool` 硬注入 `sessionProjections` 致 headless 死锁）· `BUG-790 [P0]`（`appendFallbackSessionTitle` 违背 V4 `assertReleasedV4Relationships`）· `BUG-791 [P0]`（未像 DSH `fs-local` 展开 `~/`）· `BUG-792 [P0]`（先 `posix.normalize` 再 `realpath` 致 `symlink/../` 穿透写守卫）· `BUG-794 [P0]`（`fetch-fallback` 仅靠 `WEB_BLOCKED_URL` 将私网 URL 外泄 DeepSeek Fetch API）· `BUG-800`（合成事件缺字段破 V4）· `BUG-801`（忽略 `agent-preset/selected` 切换）· `BUG-802`（`startup/boot` env 覆盖写坏 `settings.json` 且漏 `~/`）· `BUG-803`（`health.ts` 清空中断错 & `research-turn` 漏认 V4 `tool/result` 失败/删除）· `BUG-804`（跨 bundle `apply_patch` 与 `parsePatch` 前导空白剪枝失配）· `BUG-809`（`existsSync` 放行悬空 symlink & `doctor` `.env` 假绿） | 在 `src/guards/policy.ts`、`src/session-title-fallback.ts`、`src/fetch-fallback/policy.ts` 等自研适配层手抄了“以为与 DSH 等价”的正则、路径解析或事件合成，**但未与 `vendor/dsh` 真函数/Schema 做差分对拍**（直至于 `2026-12-13` 修复后才补出 `patch-targets-parity.vendor.spec.ts`）。 |
| **机理 ② · 跨面 / 兄弟面不对称遗漏（改 A 漏 B）** | **10 / 40（25.0%）** | `BUG-774`（`WRITE_TOOLS` 与 `tools/post-execute` 漏 `apply_patch`）· `BUG-775`（工作区配置裸写守卫仅拦 Lead 写方法库、漏非 Lead 与 `research-defaults.json`）· `BUG-776`（`cwd` 进 `drt_<slug>/` 后 Critic/Method-Editor 相对路径守卫失效）· `BUG-779`（Goal A prompt 回读指令直撞 `silent-zone-audit` 报 MAJOR）· `BUG-781`（Lead 改方法库默认后 `defaultsStore` 未订阅刷新）· `BUG-784`（`research:defaults` 把 Lead HITL1 漏进所有预设）· `BUG-786`（Goal A 允许 `library_fields_sha256: null`，直使 `protocol-audit` 整段跳过校验）· `BUG-787`（新 `lead_method_library_*` 工具缺客户端 ToolView 与英文 i18n）· `BUG-799`（`research-final` 漏 `brief*.json` 且 `deliveryFromReceipt` 不核跨 bundle 归属）· `BUG-805`（`hitlAskGate` 同漏 `apply_patch` + 跨会话劫持、`auditCriticalCount` 拒点号 slug） | 仓库已有 `ALL_ROLE_SKILLS` 级别的零星断言，却**缺少“全动盘工具闭集 × 全守卫消费面”“全角色预设 × 受保护文件/上下文”“全工具注册 × 客户端 ToolView/Prompt/Run-Gate 联动”的系统性完备矩阵**，导致每次增工具或改 Goal prompt 必定在兄弟消费端漏掉一角。 |
| **机理 ③ · 新异步存储 / 流 / 锁生命周期竞态** | **5 / 40（12.5%）** | `BUG-780`（`method-library-tool` 解锁落盘后才回读校验且无回滚，报错仍写坏盘）· `BUG-785`（`defaults/context.ts` 冲突静默忽略、坏 JSON 误清库默认、缓存键缺 inode）· `BUG-795`（`watchMethodLibraryMutations` 跳全量 `history` 且流结束不清理 `followed` 致永久失明）· `BUG-797`（`client/defaults/store` 并发刷新卡死 `pending: true`、`loading` 丢写、`dispose()` 泄漏）· `BUG-798`（`SessionStreamStore` abort/dispose 后吐滞留帧且正常结束漏解绑监听） | 仓内已引入 `fast-check` 状态机 PBT（如 `cross-panel-state-machine.spec.ts`、`method-library-state-machine.spec.ts`），但**新写的异步 store / stream watcher / 文件事务并未被强制要求通过同等状态机属性测试与 `dispose()` 静默期校验**。 |
| **机理 ④ · 门禁 / 守卫 / 审计器 / Harness 自身盲区与死代码** | **10 / 40（25.0%）** *(跨 `BUG-786/805` 共 12)* | `BUG-777`（`BUG-\d{3}` 硬编码三位坏掉 1000+）· `BUG-778`（冷归档指针核号不核 slug）· `BUG-788`（缺 Chromium 误报 exit 1 而非 exit 2）· `BUG-793 [P0]`（`staged-change-pairing` 剥 `GIT_INDEX_FILE` 致临时索引假绿）· `BUG-806`（`protocol-audit` 缺 `method` 崩溃、篡改 `fields` 跳过、放行空 `quality`）· `BUG-807`（`schema-scan` 误杀已交付 `quick_factual`、`splitFrontmatter` 丢列表）· `BUG-808`（`verdict-audit` 放行纯引用 claim、非 `critic` 自审、`final-missing` 误跳过）· `BUG-810`（`llm-socket-isolation.cjs` 漏 `Request`、小写 `post` 与带空格路径）· `BUG-811`（`md-utf8-newline` 以 `EF BF BD` 字面量前置致非法 UTF-8 检查成**死代码** + `pin-agreement` 坏在 `GIT_DIR`）· `BUG-812`（`playwright.ts` 裸 `ENOTDIR`、冷账本未哈希 epoch 注入、`guard-red-record` 正则前缀撞号） | `gates.e2e` 的 `236` 个注入案例只能检验“作者写测时想到的错误输入”；对于**死代码守卫（如 `BUG-811` 恒跳过分支）、未测的 `&&`/`\|\|` 分支（`BUG-806/808`）、以及 `checks/` 核心门禁与 preload 自身漏洞**，仓内既无增量变异测试（Mutation），也欠环境语义测试。 |
| **机理 ⑤ · 对抗输入 / 安全与编码边缘（独立主因 + 横切）** | **3 / 40（7.5%）独立** *(横切 `11+` 张)* | 独立主因：`BUG-789 [P0]`（`ResearchFinalTab` 同源 `blob:` + 无 `noopener` `window.open` → Stored XSS 与 Reverse Tabnabbing）· `BUG-782`（全角括号 `（示范）` 击穿 `foldLibrary` 与写库正则）· `BUG-796`（`indexOf('drt_')` 遇父目录含 `drt_` 时互关终稿页签）。横切同源：`BUG-773/776/791/792/794/805/809/810/811` | 手写例证偏好干净 ASCII、无 symlink、无内网 IP、无恶意 HTML、路径仅有一段 `drt_` 的快乐样本，缺乏**可复用的对抗输入生成器**（含 SSRF/XSS/全角字符/symlink/带空格 cwd/坏 UTF-8 字节）与静态安全扫描。 |

### 1.4 由 Git 历史提炼的四条「反虚荣选型过滤尺」

面对 `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering` 中的各种 Harness 手段，必须过本仓历史逃逸检验的四道过滤尺：
1. **能否打中第 5 代五大真实逃逸机理之一？** 打中机理 ①–⑤（尤其造成最近 **7 个 P0** 的 `BUG-773/789/790/791/792/793/794` 或占比 `25%–30%` 的孪生错与门禁盲区）优先；仅仅锦上添花或解决本仓已被 `.oxlintrc.json` 指纹/`no-wide-suppress` 理由门封死的旧病（如“再加一层基础 lint”）直接淘汰。
2. **是否先耗尽了 `vendor/dsh` 原生能力？** 若 DSH 已原生提供同款机制（如 `ctx.systemPrompt.context({ required: true })`、`dsh-workspace-changes`、`dsh-token-meter`、`dsh-llm-replay`），自写第二份就是制造新的机理 ①「影子实现漂移源」。
3. **是否只增加局部“点状示例测”，还是能跨文件泛化？** 第 3/4/5 代反复证明“修一个加两条断言”只会导致同构兄妹 48 小时内复发（`BUG-699→712`、`BUG-774→805`）。方案必须沉淀为**差分家族 / AST 完备矩阵 / 增量 Diff 变异**等类级防线。
4. **维护税与 CI/Commit 延迟是否会倒逼绕过？** `gate-network-benchmark` §3 与 [2026-12-09-daily-entry-cost-caliber](../../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md) 已实测 `pnpm` 单次起价即 `5–8s`、全仓已有 `2.77×` 验证代码。严禁把全仓 Stryker 或需要 API key 的重型 Eval 塞入每次 push。

---

## 第二部分（输入二）· `vendor/dsh/` 原生能力深挖总账

> 以下全部事实均按只读核对自 `vendor/dsh/`（`dsh-v0.2.2-rc.5` @ `9c2670d3bc`）。先看原生有什么、怎么配、有什么明文写死的限制，再决定本仓哪里需要极薄扩展。

### 2.1 运行态原生组件四档审计（System 2 底盘）

| 归档档位 | `vendor/dsh` 原生包 / 机制与权威锚点 | 原生到底做了什么 + 已知文档局限 | 本仓现状与深度利用结论 |
|---|---|---|---|
| **① 原生开箱 / 调配置即可吃满** | **`ctx.systemPrompt.context({ required: true })`**<br>`vendor/dsh/docs/subsystems/system-prompt.md:78` | 当 `required: true`（或内容变化）且**压缩清除了模型历史中的旧段**时，`agent-loop` **自动在保留历史之后重新发出并持久化完整上下文快照**；稳定区间零重发、零破坏 KV 前缀缓存。 | **重大纠偏**：`src/content/index.ts` 与 `src/defaults/index.ts` 已在用该 API；`R1` 压缩后运行态状态（`drt_<slug>/protocol.json`、`question.md`、关键 `review/` 门态）**直接注册 `research:run-anchor` `{ required: true, interpolate: false }` 即可复用原生重发机制**，无需自建 `session/event` 压缩监听与 `agent/pre-step` 旁路！ |
| **① 原生开箱 / 调配置即可吃满** | **`dsh-compaction-basic` + `dsh-compaction-tool-result-pruner`**<br>`vendor/dsh/packages/compaction/compaction-basic/README.md:62-80,270`<br>`vendor/dsh/packages/compaction/compaction-tool-result-pruner/README.md` | 挂载于 `dsh-base`；前者支持 `thresholdRatio` 与按 `provider/model` 分档的 `modelPolicies`；后者支持 `thresholdChars/headChars/tailChars` 先修剪超长工具结果再汇总。<br>**官方 Dev Note L270 明示局限**：`token-meter` 按 **4 chars/token** 粗估，会**系统性低估中文（CJK）文本与 JSON Schema token 数**。 | **零代码调参空间**：本仓中文研究场景若沿用出厂 `thresholdRatio: 0.8`，实际输入密度早已逼近窗口才触发甚至先撞 `CONTEXT_WINDOW_EXCEEDED`。在 `cordis.patch.yml` 用 `modelPolicies` 下调中文默认模型 `thresholdRatio` 并配置 `tool-result-pruner` 阈值，零代码直接缓解断崖。 |
| **① 原生开箱 / 调配置即可吃满** | **`dsh-workspace-changes`**<br>`vendor/dsh/packages/deliverables/workspace-changes/README.md` | 已随 `web-app` 挂载；在每轮顶层 turn 前后不触碰仓库 `.git` 即快照 `write`/`edit`/`apply_patch` 目标并写入 `workspace/changes` 事件，提供 `ctx.workspaceChanges.summary()/diff()`。 | **本仓已接一半**：`checks/lib/probes/collateral-check.ts` 已实现 `dsh-workspace-changes` 对账与 `runCollateralEvaluatorSelfCheck()`，但**目前仅 `wave-execution-probe`（1/7 行为探针）与 `eval-stats.spec` 消费**。直接复用接入全部行为探针即可，零新造引擎。 |
| **① 原生开箱 / 调配置即可吃满** | **`dsh-token-meter` + `dsh-session-stats`**<br>`vendor/dsh/packages/llm/token-meter/README.md`<br>`vendor/dsh/packages/session/session-stats/README.md` | 前者提供 `ctx.tokenMeter.measure(session)`、`contextPressure(session)`；后者提供跨分页、跨压缩的不可变全日志计数（`turns`、`steps`、`llmMs`、`toolMs`、`ttftMs`、`decodeTokens`）。 | **已有真实复用样板**：`first-attempt.spec.ts` 与 `model-experience.e2e.ts` 已接入；运行态预算预警与遥测读取直接消费 `ctx.tokenMeter`（同时牢记其 CJK 4-chars/token 偏差）。 |
| **① 原生开箱 / 调配置即可吃满** | **`dsh-fs-observation-policy` + `dsh-spill-policy` + `dsh-session-checkpoint-policy` + `dsh-tool-call-timeout-policy`**<br>`vendor/dsh/docs/tool-execution-pipeline.md`<br>`vendor/dsh/packages/spill/spill-policy/README.md`<br>`vendor/dsh/packages/session/session-checkpoint-policy/README.md`<br>`vendor/dsh/packages/guard/timeout-policy/README.md` | - `fs-observation-policy` 显式启用防盲写（局限：跨恢复失忆，直调 `ctx.fs` 不发事件）；<br>- `spill-policy`（`maxInlineTokens: 12500`）写盘溢流并交 `read`/`grep` 取回；<br>- `session-checkpoint-policy` 崩后标 `TOOL_OUTCOME_UNKNOWN`（**永不自动重放有副作用工具**）；<br>- `timeout-policy` 仅守声明了 `timeoutMs` 的协作工具。 | **已知真空清晰可见**：① 未声明 `timeoutMs` 的工具与 `workflow-ptc` 本身无总时长上限；② `fs-observation` 在会话恢复后重置，对 `review/` 交付链路不够硬。 |
| **① 原生开箱 / 调配置即可吃满** | **`dsh-subagent` + `dsh-agent-team` + `dsh-otel` / `dsh-session-telemetry`**<br>`vendor/dsh/packages/subagent/subagent/README.md:196`<br>`vendor/dsh/packages/team/agent-team/README.md`<br>`vendor/dsh/docs/subsystems/otel.md` | - `dsh-subagent` 支持 `Structured result`、默认 `maxDepth: 1` / `maxActiveSubagents: 8`，且**向父代理发送完成通知时已自动剥离全量对话/工具输出/推理细节**（天然抑制 *Orchestrator's Tax*）；局限：容量限单进程、不限累计 token。<br>- `agent-team` 提供 CAS 任务板与非阻塞 `writeScopes` 冲突告警；局限：bash/外部写穿透。<br>- `otel` / `session-telemetry` 提供脱敏日志队列与 OTel 导出。 | 本仓已在 `team-assembly`、Scout/Analyst 委派与 `research-wave` 上利用子代理与 Team；应明确放弃外部重型 Trace SDK，若需生产遥测只按 `dsh-otel` / `session-telemetry` 口径输出。 |
| **② 原生提供官方扩展点（薄封装）** | **`BasicCompactionEngine.summarize()`**<br>`vendor/dsh/packages/compaction/compaction-basic/src/index.ts:108-112`<br>`.../src/summarizer.ts:33` | 当系统提示模板仍使用英文通用 `"AI coding assistant"` 汇总指令且实测损及中文研究约束保持时，官方在 `BasicCompactionEngine` 上保留了**唯一公开子类扩展点 `summarize()`**，锁/修剪/token-meter 交易骨架全由基类承担。 | 若经 ① 的 `required: true` + `modelPolicies` 实测仍不足以保持复杂中文结论修饰词与决策台账，再用极薄子类补全研究领域摘要提示，零重写压缩事务。 |
| **② 原生提供官方扩展点（薄封装）** | **6 阶段工具流水线 + `ctx.tools.guard` + `tools/result` + `ctx.web.registerFetchProvider`**<br>`vendor/dsh/docs/tool-execution-pipeline.md:1-66` | - `ctx.tools.guard` 是同步单调拒绝点；<br>- `tools/post-execute` 可注 `additionalContexts`，**但文档 L64 明示 PTC 内部子调用省略 `additionalContexts`**！<br>- `tools/result` 为同步只读冻结通知；`ctx.web` 支持单 provider 注册。 | **关键边界洞察**：`src/guards/index.ts` 已占领 `ctx.tools.guard` 与 `tools/post-execute`，但**任何不可协商约束（包括 `BUG-774/805` 的 `apply_patch` 与非同参连败熔断）必须以 `ctx.tools.guard` 硬拒绝实现，不可依赖被 PTC 剥离的 `additionalContexts`**。`fetch-fallback/index.ts` 继续承接 `200 OK` 空壳/SSRF 防护。 |
| **③ 原生明确不覆盖（真真空需自建）** | **`dsh-repeat-tool-reminder`**（`vendor/dsh/packages/guard/repeat-tool-reminder/src/index.ts`）· **`agent-loop`** · **`workflow-ptc`**（`README.md:156`） · **`web-fetch-http`** | 1. `repeat-tool-reminder` **仅对规范化参数完全一致的调用发非阻断提醒**，不拦“微调 query 的死循环检索”；<br>2. `agent-loop` 无累计步数/跨轮失败硬熔断；<br>3. `workflow-ptc` 显式设 `timeoutMs: null`（无整段运行耗时上限）；<br>4. `web-fetch-http` 仅按 HTTP 状态与 `fetch` 连通性判断，放行 `200 OK` 登录墙/JS 壳。 | 这 4 块是**无法靠调 DSH 配置解决的真真空**——构成本研究 `R2/R3/R4` 极薄自研代码（集中收口于 `src/guards/` 与 `src/fetch-fallback/`）的全部正当性来源。 |
| **④ 原生存在但明确不采纳** | **`@deepseek-ai/dsh-experimental-auto-review`**<br>`vendor/dsh/packages/experimental/auto-review/README.md` | 在 `tools/pre-execute` 用当前模型带全宿权限做每调用 LLM 审查。 | **反退化不采纳**：本仓确定性 `ctx.tools.guard` + OS `workspace-write` 沙箱既零额外 token、又零误判漂移，退用大模型审权限反而把确定性防线降维为概率口令。 |

### 2.2 开发态原生测试套件与门禁脚本总账（System 1 底盘）

1. **8 大原生测试套件（`vendor/dsh/packages/test-support/*`）**：
   - **已充分活用（4 套）**：`llm-replay` + `agent-loop-testkit`（`crash-recovery-replay.spec.ts` 用过）、`llm-mock-server`（`stream-fault.e2e.ts` 用过，已覆 `8/24` 种服务端行为）、`loader-smoke`（`loader-smoke.support.ts` / `model-experience.e2e.ts` 复用真 Loader 装配）、`session-snapshot` 的规范化哲学（`checks/lib/shared/replay-project.ts` + `--update-workspace-expected --why` 异源思想）。
   - **有高价值能力尚待深挖（4 处）**：
     - `dsh-session-snapshot` 原生支持 `header.promptChanges`（验证压缩重锚或 `system/message` 动态追加）、`pinsChildSystemPrompts` 与 `childFiles`（无密钥验证子代理多文件协同）；
     - `dsh-tool-testkit`（`defineContentToolFixture` / `executeModelToolFixture`）：可零 AgentLoop 直接把真实解析器与 `src/guards/` 执行管线在 JSON 参数入口处批量灌入对抗测试集；
     - `dsh-client-runtime` + `dsh-remote-mock`：`tests/cockpit/` 应按真 `webApp` roster 组装全客户端并在 `dispose()` 调 `mock.assertNoUnmatched()` 与 `RemoteError` `code` 判别，避免再现手工假 `layout` / `sidebarRight` stub 幻觉。

2. **`vendor/dsh/scripts/` 高价值可吸收门禁模式与 `dsh-ci-test-reliability` 技能**：
   - `verify-no-bare-dispatcher.ts`：用 TypeScript AST（防解构/重命名/动态 `import('undici')`）禁止绕过全局代理 `dispatcher`——与本仓 `BUG-810`（`llm-socket-isolation.cjs` 被标准 `Request`/小写方法/含空格路径绕过）同源，可直接借鉴其**语法感知级边界守卫**而非正则匹配；
   - `verify-config-source-ownership.ts` & `verify-cordis-config.ts`：单行与动态 `!!js` 表达式静检；
   - `verify-v3-event-vocabulary.ts`：V4 事件载荷词表守卫（对应 `BUG-790/800/803` 的合成事件与 wire 解码漂移）；
   - `verify-skill-invocation-metadata.ts`：防静默空跑与 Skill 元数据越界；
   - `test-proxy-environment.ts` / `test-non-loopback-address.ts` + `dsh-ci-test-reliability` SKILL：明确要求异步状态测试使用栅栏（barrier）制造真实竞态重叠、注入代理/环境后 `try/finally` 恢复、**必须等待 `dispose()` 至静默期（quiescence）后断言无晚到泄漏**（直击 `BUG-797/798`）。

### 2.3 「Git 五大逃逸机理 × DSH 原生能力 × `single-agent-engineering` 启发」三元交叉矩阵

| Git 第 5 代真实逃逸机理 | DSH 原生能先吃掉哪一部分？（Native-First） | `single-agent-engineering` 启发补上哪一层增量？ |
|---|---|---|
| **① Shadow 漂移** (`30%`, `BUG-773/790/791/792/794/804`) | `vendor/dsh` 源码自身即权威函数库（`parsePatch` / `assertReleasedV4Relationships` / `fs-local`）；`ctx.systemPrompt.context({ required: true })` 替代自研压缩记忆；`dsh-tool-testkit` + `dsh-session-snapshot` 提供真实装配面。 | **`RE-31 Ch.02` 差分与蜕变 Oracle + `RE-01` 单一事实源**：把已跑通的 `patch-targets-parity.vendor.spec.ts` 扩成 **4 条 DSH 真源差分家族**；严格禁止与 `vendor/dsh` 同语义的二次手抄（`D2` / `R2` / `R4`）。 |
| **② 跨面/兄弟面遗漏** (`25%`, `BUG-774/775/779/784/786/787/799/805`) | `applyEntryPatches`、`verify-skill-invocation-metadata`、`verify-config-source-ownership`、`bundle-composition.vendor.spec.ts`。 | **`RE-12 Ch.07` 工件预检 + `RE-02 Ch.02` 十类判定面全表矩阵**：为动盘工具闭集、受保护文件×7 预设/worker、工具×ToolView/i18n 与 Prompt↔RunGate 建跨面完备性矩阵门（`D3` / `R5`）。 |
| **③ 异步存储/流/锁竞态** (`12.5%`, `BUG-780/785/795/797/798`) | `dsh-ci-test-reliability`（barrier 重叠 + 静默期销毁 + 环境恢复）+ `dsh-remote-mock` (`streams.fail` / `assertNoUnmatched`) + `dsh-fs-observation-policy`。 | **`RE-31 Ch.03` 状态机 PBT 强制线 + 原子写入-校验事务**：要求所有新 store/watcher 必须入驻 `fast-check` 随机交错状态机并过 `dispose()` 静默断言（`D2`）。 |
| **④ 门禁/审计器死代码与假绿** (`25%`, `BUG-777/788/793/806/807/808/810/811/812`) | `verify-no-bare-dispatcher.ts` AST 范式 + `dsh-agent-loop-testkit` / `dsh-llm-mock-server` 全故障矩阵。 | **`RE-31 Ch.01` Diff 增量变异 + `RE-02 Ch.03/04` 绕过经济学 + `RE-11 Ch.03` Judge 反偏置校准**：对 15 个高杠杆守卫/门禁核运行增量变异检验（专杀 `BUG-811` 类死代码与 `BUG-806/808` 漏检分支）+ `judge-calibration` 反转盲测（`D1` / `D4` / `R6`）。 |
| **⑤ 对抗输入/安全边缘** (`BUG-789/782/796` 等跨 12 卡) | `dsh-workspace-changes`（`Mb=0` 物理附带损伤）+ `dsh-llm-replay` + `dsh-sandbox`（`workspace-write` 边界）。 | **`RE-31 Ch.03/04` 共享对抗语料（Fuzz 种子）+ 安全契约规则**：抽象全仓复用的恶意/边界生成器（XSS HTML / 内网 SSRF / symlink / `~/` / 全角符号 / 带点含 `drt_` 路径）并补 `window.open` / `blob:` 静态守卫（`D2` / `R4`）。 |
