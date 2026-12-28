---
topic: 对照 06-what-and-eval-not-how 与 Matt Pocock Skills 的差距分析与吸收边界
intent: 将 06 核心方程双面映射到本仓开发面与运行态，逐维识别真缺口、严守既有红线并指名 3 处需复议的旧保守结论
---

# 对照 `06-what-and-eval-not-how` 与 Matt Pocock Skills 的差距分析与吸收边界

> 对照正本：`/Users/bowhead/mattpocock-skills/_for_coding_agents/06-what-and-eval-not-how/`（`INDEX.md`、`what-to-build.md`、`what-to-evaluate.md`、`what-to-evaluate-ai.md`、`cut-the-how.md`），辅以 `01`–`05` 与 `skills/engineering/*`、`skills/productivity/*` 原始技能本体。

---

## §1 核心方程映射本仓双面（不推倒重来）

`06` 提出的核心方程：

> **可靠系统 =（领域概念与 Schema + 公开 Seam 边界 + 硬不变量与不可糊弄的验收/Eval）+ AI 自治的局部实现与算法**

本仓特殊之处在于它**同时拥有两个 AI 系统**，两面都适用这条方程：

| 维度 | 开发面（Coding Agent 改本仓） | 运行态（Deep Research Agent 做研究） |
|---|---|---|
| 领域概念与 Schema | 零实现细节领域模型 + 跨树唯一的 `RunBundle` / `Readiness` / `Verdict` 类型 | 强 Schema 工件与确定性工具入参/出参，替代自由 Markdown 记账 |
| 公开 Seam 边界 | 深模块公开入口（测试只穿公开 Seam，不穿透 96.7% 内部文件） | SDK 风格具名 LLM 能力 Seam（`ScoutLeadDiscovery`、`AnalystEvidenceFidelity` 等） |
| 硬不变量与验收/Eval | 2 秒必红环 + 并行 Fresh-Context `Spec / Standards` 双轴审查 + 真入口冒烟 | 失败路径 1:1 活评测集 + 真模型一手回归（无 Key 硬阻塞）+ 人工抽验清单 |
| AI 自治的 How（放手区） | 局部算法、私有 helper 拆分、内部控制流（不再被 66 KB 流程书微观管理） | 研究检索策略、论证组织、洞察提炼（把 245 KB 过程散文的预算还给研究判断） |

**先肯定既有领先底座（绝不推倒重来）**：
1. DSH 原生测试武器库 W1–W5（真 `Context` / `SlotRegistry` / `LocaleRuntime` / `SessionStore` / `AgentLoop` / `dsh-llm-replay`）；
2. `Session Log ⟺ Bundle` 双源真相交叉审计（`checks/run-gates/`）；
3. `ts.TypeChecker` 类型逃逸逐 occurrence 账本（`checks/type-escape-baseline.json`）；
4. `micromark` 独立 token-stream oracle 与 CommonMark 蜕变测试；
5. `packages/deep-research-pack/src/guards/` 与窄 Host 工具方向（`method-library-tool`、`research-tools`、`review-readiness-tool`）；
6. `vendor/dsh/` 绝对只读纪律与双 home 隔离。

**核心转向**：不是再建一套重框架，而是把精力从「叠过程散文、元门禁和逐 BUG 内部测试」迁回到「**深模块公开 Seam + 双轴独立审查 + Layer-3 模型能力 Eval + 双向减法**」。

---

## §2 五个维度逐项差距分析

### 维度 A · `what-to-build`（+ `grilling` / `domain-modeling` / `to-spec` / `to-tickets` / `prototype`）

| `06` / Matt 要求 | 本仓现状 | 真缺口 |
|---|---|---|
| 设计树 `frontier` 追问，事实自查、决定归人 | `ask_question` 仅零散使用，无明确左端停手反推契约 | 收到过程指令或跨面需求时，未先清空设计树分支与预约定 Seam 就直接开写 |
| 零实现细节共享 `GLOSSARY.md` | `docs/reference/glossary.md`（49 行）是「本项目 ↔ DSH 官方 ↔ `vendor/dsh` 路径」对照表 | 混杂实现路径细节，缺少纯领域概念词表（如什么是一个合法的 `RunBundle`、`Readiness` 绑定对象到底是工作稿还是冻结副本） |
| Behavioral What：`Current -> Desired` + 详尽失败路径故事 + 公开 Schema 与硬不变量 + 预约定 Seam（附 1 行权衡）+ `Out of Scope` | issue 卡重背景论证与技术步骤；12-26 规划甚至细化到按文件 Batch 1–8 拆分 | 缺「失败路径 User Stories」显式清单（直致 `BUG-1238` 删选中版本死胡同、`BUG-1258` 非终稿打印空白漏出）；缺开工前锁定测试 Seam 及其权衡 |
| 垂直 Tracer-Bullet 切片（穿全层与全部消费者） | 12-26 采用水平层分批（先做工具，后续 Batch 再接 MCP / 客户端） | 窗口内产生 `BUG-1239 / 1248 / 1263 / 1264` 一批多消费者失配 |
| 复杂状态机/UI 先建一次性 Throwaway `prototype` | 有截图探针，少有定型前多变体/单文件状态机原型 | `useStatusFeed.ts`、`ResearchFinalTab.tsx` 直接上生产叠改数十轮 |

### 维度 B · 深模块与测试面（`02-deep-modules` + `codebase-design` + `improve-codebase-architecture` + `tdd`）

- **必须纠偏 12-26 的关键误判**：`2026-12-26-deep-modules-and-layout` 把 580 条内部穿透测试合理化为「文件导出就是这些纯模块的 interface」。对照 12-27 实证，这一判断站不住：
  - **The interface is the test surface**：测试穿过 580 条内部路径 + 45 处源码 `readFileSync`，重命名或合并内部模块即碎，等于用测试把浅模块水泥浇死。
  - **Replace, don't layer**：合深化深模块后应删掉冗余浅模块单测，而不是往 `tests/` 上继续叠 `BUG-NNN` 补丁用例。
- **本仓最痛的 3 组浅模块 / 多头消费簇**：
  1. **`RunBundleIdentity & SessionBinding`**（直杀 12-27 Cluster B 8 张卡 + 跨树 `drt_` 45/16/4 文件分散）：统一 bundle 真实性识别（含 `question.md`/`run.md`、symlink、`drt_*` 祖先目录）、当前会话自有写绑定（排除 fork 继承与被拒写）。
  2. **`DeliveryReadiness & VerdictGate`**（直杀 12-27 Cluster A 8 张卡 + 跨树 `readiness` 30/22/9、`verdict` 28/22/6）：统一「`final.md` 工作稿 vs `final/vN.md` 冻结稿」绑定核、门 C 真实校验核、跨轮 verdict cursor 核，让 `guards/`、`research-tools.ts`、`mcp/src/artifacts.ts`、`client/` 与 `checks/run-gates/` 全穿同一公开 Seam。
  3. **`useStatusFeed` / `ResearchFinalTab` / `final-target`**（历史头号返工热点：33/47 + 13/24[前身 24/37] + 17/24 fix）：存在重复的可用性/版本旗标与竞态逻辑，适合跑一次真正的 `improve-codebase-architecture` 扫描（必要时配 throwaway 状态机原型）。

### 维度 C · 紧反馈、双轴隔离审查与上下文分家（`what-to-evaluate` + `diagnosing-bugs` + `code-review` + `retro`）

1. **排障先立 2 秒必红循环 + 「缺 Seam = 架构发现」**：在猜根因和读全仓代码之前，强制造出 red-capable、deterministic、fast、agent-runnable 的单命令红信号。`BUG-1262`（`pnpm dsh` 静默退出 0）和 `BUG-1150`（单进程测并发锁正则）都是缺乏真入口/真 Seam 反馈环的直接后果。
2. **双轴物理隔离 Fresh-Context 审查**：将现有 13.3 KB 的大杂烩 `reviewing-a-delivery/SKILL.md` 拆为并行、互不污染、**严禁合并重排**的两轴独立审查子代理：
   - **Spec 轴**：逐条核对 Behavioral What、失败路径故事与全消费者清单，查漏实现、范围蔓延与错实现（每条必引 Spec 原文）；
   - **Standards 轴**：对照独立精简的 `CODING_STANDARDS.md` + 12 条 Fowler 坏味道基线（`Mysterious Name`、`Duplicated Code`、`Feature Envy`、`Data Clumps`、`Primitive Obsession`、`Repeated Switches`、`Shotgun Surgery`、`Divergent Change`、`Speculative Generality`、`Message Chains`、`Middle Man`、`Refused Bequest`），跳过一切 oxlint/ts/verify 已机械查出的项。
3. **实现（高上下文压）vs 审查（低上下文压）分家**：实现阶段需要全力探索、写码和调试；判断型代码规范（例如「禁止为单个消费者新造平行判据函数」「共享 Seam 变更须同 diff 扫全消费者」）应迁入审查期按需加载的精简 `CODING_STANDARDS.md`，而不是继续塞进常驻 `AGENTS.md` / `dev-loop.md` / `testing.md`。

### 维度 D · 智能体质量重塑（`what-to-evaluate-ai` 核心增量）

这是本仓与 `06` 思想包落差最大、也是最能改变产品实感的一维。按确定性把 Deep Research 彻底切成三层：

| 层 | 范围 | 失稳源 | 应走验收门 | 本仓现状 |
|---|---|---|---|---|
| **Layer 1 确定性逻辑** | 工件解析、Schema、状态机、权限、跨进程锁、哈希绑定 | 代码改动 | 公开 Seam TDD + 静态检查 | 较强，但仍有部分 Markdown 状态机让 LLM 手写后再用巨型 regex policing |
| **Layer 2 编排接线** | DSH 槽位、preset/tool 注册、Team 派发、UI 呈现、HMR | 宿主升级、配置漂移 | W1–W5 原语、`preset.e2e`、`snapshot-replay`、`client-load` | 很强（但**绝不能拿它替模型智商背书**） |
| **Layer 3 模型行为** | 搜源判断、忠实摘录、反证查找、综合不越界、核查裁决、读者版压缩、方法提炼 | 提示词改动、模型换代、工具描述调整、上下文变动 | **自建行为评测门四件套** | **严重缺位**：`cap-03..10` 全部 `headroom`；仅 Critic 有 24 题饱和公开集（`J=1.0`） |

**补齐具名 LLM Eval Seam 与评测门四件套**（把「SDK 风格具名边界替代泛型 `callLLM`」迁移到研究角色能力）：
- 建议具名 Seam（近侧用确定性 stub 测输入/输出解析契约，远侧维护独立真模型行为评测集）：
  - `ScoutLeadDiscovery`（广度覆盖、信源分级、不漏明显反向方向）
  - `AnalystEvidenceFidelity`（对应 `cap-03` 摘录逐字忠实、`cap-04` 不错贴实体、不漏法定限定词 `cap-08`）
  - `LeadSynthesisGrounding`（对应 `cap-05` 不越界推论、`cap-06` 负全称反证、`cap-09` 样本限定与冲突并列）
  - `CriticVerification`（扩容仓外盲集打破 `J=1.0` 天花板，保留 `cap-07` 自相矛盾与 C 级单源拦截）
  - `ReaderFinalFidelity`（压缩成读者版后不失真、不丢关键限定词与反证）
  - `MethodEditorDistillation`（从 run 提炼的方法论不夹带单场偶发噪声）
- **四件套硬标准**：
  1. 活评测集与失败路径 User Stories 1:1 对应，前置通过阈值；真实线上/run 失误持续回流；
  2. 真模型一手证据 + **无凭据硬阻塞**（缺 `DEEPSEEK_API_KEY` 时明确报阻塞并交一条可复跑命令，绝不用 Mock 顶替远侧真模型证据）；
  3. 一条命令按 Seam 全量回归（整合现有 8 支分散 `probes/behavior/*.ts` 入口）；
  4. 三层验收门：**自动层**（确定性/Judge）+ **显式人工抽验清单**（研究洞察、论证深度、结构全对但不好读等）+ **真人用户终验**。

### 维度 E · 双向 `Cut the How` 与环境复盘（`cut-the-how` + `writing-for-agents` + `retro` + `04-slicing-and-context`）

- **开发面减法**：
  - 逐句用 `no-op` 测试与环境缓存规则清理 `AGENTS.md`、`docs/testing.md`（66 KB 编年史）、`docs/guides/dev-loop.md`（45 KB）、`_backlog/methods/`（138 KB）；
  - 把每次虫潮后的动作从「再加 1 道文档元门禁 + 30 个逐 BUG 测试」改为 Matt 式 **`retro`**：先扫存量违规基线 → 按严重度列出环境候选交人类勾选批准 → 获批后实跑 `Pass -> Fail -> Pass` 证咬合，判断类规范落 `CODING_STANDARDS.md`。
- **运行态减法**：
  - 对 245 KB（50 文件）运行态提示词逐段执行 `no-op` 与粉红大象清理（借助现有 `docs/guides/probe-playbook.md` 的 C0/C1/C2 消融门防退化）；
  - 将仍靠散文反复叮嘱 LLM 的结构化记账动作逐步迁入 Layer-1 窄工具，把上下文注意力还给研究判断本身。

---

## §3 既有红线尊重与 3 处待复议旧保守结论

### 3.1 继续严守的既有红线（本次不挑战）

以下红线继续有效，任何后续落地卡不得越界（冻结/否决记录按规以反引号冷指针标示）：

- `vendor/dsh/` 绝对只读铁律（绝不本地改写或擅动钉版）；
- 不以 `workflow` 替代原生 Agent Teams 主编排（`notes/rejected/architecture/2026-09-30-workflow-adoption.md`）；
- 不新增数值 `floor-gates` 或 evidence `caliber` 机械门禁（`notes/rejected/process/2026-09-24-floor-gates.md`、`notes/rejected/process/2026-09-24-frontmatter-caliber-gate.md`）；
- 不引入 Promptfoo / DeepEval / Ragas 等重型平行 Eval 依赖树（`notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md`）；
- 不新建 `tasks.md` 第二计划源，也不建 `.claude/` 或 `CLAUDE.md`；
- 不把 L4 真模型评测塞进 required CI，也不设盲目代码覆盖率百分比硬红线（`notes/archived/testing/2026-12-05-quality-architecture-v2.md`）；
- 不改写 `guard-ledger` 主键或重构为声明式 gate-registry（`notes/rejected/process/2026-10-23-gate-registry.md`、`notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md`）。

### 3.2 已出现新反证、提请人类复议的 3 处既有保守结论

1. **12-26 对 `CODING_STANDARDS.md` 的否决与内部测试穿透合理化**（`_backlog/_archived/research/deep-modules-and-layout/2026-12-26-deep-modules-and-layout.md`）：24 小时后的 29 张缺陷卡（Cluster A/B 各 8 张）和 `tests/` 96.7% 内部 import 穿透 + `checks/`/`tools/` 37.4% 自产缺陷直接挑战了「现状无需结构与审查分家」的判断。
2. **`_backlog/methods/`（138 KB，钉死 `fad9000`）与日常开发环的隔离**：单向依赖律把 Matt Pocock 核心工程方法困在了「探索卡片时才按需看」的角落，日常改代码从 `dev-loop.md` 进场零触发，且基线已滞后本地最新 `06-what-and-eval-not-how`。
3. **`docs/testing.md`（66 KB）与 `checks/`（57.4k LOC / 68 道 L0 中 43 道管元卫生）的「仅冻结新增」策略**：`docs/testing.md` 已冻结新增纯文档门禁，但自重基线太高；需要从「冻结新增」升级为「**主动减法退役**」（合并/下放/删影子逻辑）。
