---
topic: 四支柱根本改观路线、反虚荣北极星指标与 Design-Tree Frontier
intent: 给出不搞停产大重写的先减后加改观路线、可证伪的 6 项指标与待用户拍板的 5 道决策树问题
---

# 四支柱根本改观路线、反虚荣北极星与 Design-Tree Frontier

> 原则：不搞“停产大重写”，也不再堆第 69 道文档元门禁。先以 **4 根正交支柱 + 先减后加窄试点** 打破「治理自重反噬环」，用实测指标证伪改观是否真的发生。

---

## §1 四根正交支柱（建议顺序与交付形状）

### 支柱 1 · 硬功夫：深模块与公开 Seam 重塑

- **试点 1A（最高杠杆，直杀 12-27 Cluster A/B）**：将跨 `pack/src`、`checks/lib`、`mcp/src`、`client` 多头散落的两个最痛域收口为深模块 + 唯一公开 Seam，并用「Replace, Don't Layer」替换碎片内部测试、清理 `checks/lib/` 对应影子副本：
  1. `RunBundleIdentity & SessionBinding`：统一真实 bundle 识别（`question.md`/`run.md`、symlink、祖先 `drt_*`）、会话自有写绑定（排除 fork 继承与被拒写）；
  2. `DeliveryReadiness & VerdictGate`：统一 `final.md` vs `final/vN.md` 绑定核、门 C 真实校验核、跨轮 verdict cursor 核。
- **试点 1B（头号返工热点）**：对 `useStatusFeed.ts`（33/47 fix）与 `ResearchFinalTab.tsx` / `final-target.ts`（17/24 fix）跑一次真正的 `improve-codebase-architecture` 扫描；状态机或 UI 交互存疑处先用一次性 throwaway `prototype` 定型再动生产代码。
- **试点 1C（共享领域词表）**：将「零实现细节的领域模型词表」（如 `RunBundle`、`ReadinessBinding`、`ClaimVerdict` 的边界与不变量）与「DSH vendor 路径映射表」明确拆开，不再混在一份对照表中。

### 支柱 2 · 流程与下笔习惯：左端对齐 + 垂直切片 + 右端双轴隔离裁判

- **左端 1 页 Behavioral What Brief**（非平凡改动强制开工前齐备）：`Current -> Desired`、详尽失败路径 User Stories、具名 Schema 与硬不变量、预约定测试 Seam（附 1 行权衡：抓什么 / 漏什么 / 耗时）、显式 `Out of Scope`；拆票一律走切穿全层与全部消费者的**垂直 Tracer-Bullet 切片**（杜绝 12-26 式水平层分批）。
- **中段紧反馈**：排障先立 **2 秒必红反馈环**（Red-capable / Deterministic / Fast / Agent-runnable），再读码定位；在预约定公开 Seam 上做垂直红→绿 TDD；若架构上根本缺可观测 Seam，将「缺 Seam」本身作为架构发现上报。
- **右端物理隔离双轴审查**：
  - 独立建精简 `CODING_STANDARDS.md`（仅收工具无法替代的判断类规范，审查期按需读取，不进实现期常驻上下文）；
  - 将 `.agents/skills/reviewing-a-delivery/SKILL.md` 拆为并行 Fresh-Context 双代理：**Spec 轴**（逐条对 What/失败故事/全消费者）vs **Standards 轴**（`CODING_STANDARDS.md` + 12 Fowler 坏味道基线，跳过工具已查项），**两轴分栏呈现、严禁合并重排**。
- **环境复盘升级**：虫潮后按 Matt 式 `retro` 产出候选清单（附存量基线扫描），经人类勾选批准后落地并实跑 `Pass -> Fail -> Pass` 证咬合，不再静默加 hook 或堆散文。

### 支柱 3 · 智能体质量重塑：三层切分 + Layer-3 Eval 门 + 245 KB Prompt 减法

- **3A（先立真尺子）**：将 `tests/fixtures/agent-eval/cases.json` 中的 `cap-03..09` 迁出 `headroom`，围绕空白研究能力建具名 LLM Eval Seam（近侧确定性解析单测 + 远侧真模型行为评测）：
  - 首批聚焦 `AnalystEvidenceFidelity`（摘录忠实 / 防错实体 / 法定限定词）、`LeadSynthesisGrounding`（不越界 / 负全称反证 / 冲突并列）、`ReaderFinalFidelity`（压缩不失真）与扩容 `CriticVerification` 仓外盲集（打破 `J=1.0` 天花板）；
  - 同步落齐**一键全量回归命令**（整合分散的 8 支 `probes/behavior/*.ts`）、**显式人工抽验清单**（洞察力、论证深度、可读性）与**无 Key 硬阻塞规则**（缺凭据明确阻塞并交复跑命令，绝不用 Mock 顶替远侧证据）。
- **3B（再用确定性工具吞掉剩余易错记账）**：评估 `question.md §Decisions`、`run.md`、`review/claims.json`、`journal.md`、`protocol.json` 中最常出错的 2–3 个状态迁移，收口为类型化 Host 窄工具，并**同 diff 退役**对应脆正则守卫。
- **3C（凭尺子给 245 KB 运行态 Prompt 做减法）**：借助 `docs/guides/probe-playbook.md` 既有 C0/C1/C2 消融协议，逐段删除 `presets/` 与 `content/` 中的 `no-op`、粉红大象禁令与已被窄工具接管的过程散文，把上下文预算还给深度研究判断。

### 支柱 4 · 治理减负：打破自重反噬环

- **只降不升硬纪律**：`checks/`（57,364 LOC）与 L0 门禁（68 道，其中 43 道管元卫生）进入主动减法期。
- **四大瘦身靶点**：
  1. `docs/testing.md`（65,966 B）：压缩为精简现行合同，编年史与演变过程留归 `notes/`；
  2. `_backlog/methods/`（138,136 B，钉死 `fad9000`）：裁减冗余并消除与日常 `dev-loop.md` 的双重事实源；
  3. 68 道 L0 门禁盘点：合并或退役低信号/重复元门禁（严格走人类拍板与负控留存核对）；
  4. `checks/lib/`（约 40k LOC）：随着支柱 1 深化公开 Seam，删除对应影子解析与重复校验副本。
- **结构性指标收敛**：逐步压降 `LOC(tests+mcp/tests+checks)/LOC(src)`（从 `2.75×` 向下收敛）与内部穿透测试占比（从 `96.7%` 向下收敛）。

---

## §2 如何证伪“有没有真的改观”（6 项反虚荣北极星指标）

不数“又加了多少门禁/多少测试”，只盯这 6 个能被证伪的读数：

| # | 指标 | 当前实测基线（2026-12-28） | 改观方向 | 观测方式 |
|---|---|---|---|---|
| 1 | 特性合入后 48 小时逃逸缺陷数 | 12-26→12-27：约 20 张 / 8 批 | 趋近 0（带改动规模分母） | 探索与复盘建卡对照合入 commit |
| 2 | 单轮探索中多消费者漂移 / 重造轮子缺陷占比 | 12-27：16/29（55.2%，Cluster A+B） | 显著下降 | 缺陷卡根因聚类 |
| 3 | 公开 Seam 测试占比（相对内部文件直连） | 20 / 600（3.3% 公开 vs 96.7% 内部穿透） | 持续上升 | `tests/` import 静态扫描 |
| 4 | 验证与维护自重比 `LOC(tests+mcp/tests+checks)/LOC(src)` 与 `checks/` LOC | 2.75× / 57,364 LOC | 持续下降（只控不涨→主动降） | 目录 LOC 扫描 |
| 5 | Layer-3 模型能力评测覆盖率 | `cap-03..10` 为 0/8；仅 Critic 有 24 题饱和集 | 核心能力 Seam 全覆盖且带仓外盲集 | `agent-eval/cases.json` 与一键 Eval 命令输出 |
| 6 | 编码代理首改前常驻与必读上下文税 | 根 `AGENTS.md` 10.2 KB + `testing.md` 66.0 KB + `dev-loop.md` 45.4 KB | 持续下降 | `checks/doc-budgets.json` 与文件字节统计 |

---

## §3 待用户拍板的 Design-Tree Frontier（F1–F5）

按 `06-what-and-eval-not-how` 的 Step 0（事实已自查完毕，以下 5 项属方向与取舍决定，请逐题拍板或直接回复“按推荐”）：

1. **F1 · 治理减法授权**
   - 问题：是否把「削减治理自重（瘦身 `docs/testing.md`、退役低信号元门禁、清理 `checks/lib/` 影子逻辑与 138 KB `_backlog/methods/`）」列为与功能修复同等的一等目标？
   - **推荐：是**。若不给减法一等优先级，每次修复仍会继续往 57.4k LOC `checks/` 与常驻散文上叠砖，反噬环打不破。
2. **F2 · 实现 / 审查上下文分家与双轴审查**
   - 问题：是否正式落地精简 `CODING_STANDARDS.md` + 并行 Fresh-Context `Spec / Standards` 双轴审查（明确推翻 12-26 的保守否决）？
   - **推荐：是**。判断型规范离开实现期常驻上下文，审查期双轴独立报告可同时抓漏接消费者与坏味道。
3. **F3 · 硬功夫首批深化切口**
   - 选项：`A` 先收口跨树 `RunBundleIdentity` + `DeliveryReadiness/VerdictGate` 深模块；`B` 先攻坚 `useStatusFeed` + `ResearchFinalTab` 头号热点；`C` 先 A 后 B 串行。
   - **推荐：C（先 A 后 B 串行）**。A 直接命中 12-27 最多高危缺陷（16/29）且跨 4 个消费面，ROI 最高；B 紧随其后且可按需配合原型定型。
4. **F4 · 智能体质量 Layer-3 推进顺序**
   - 选项：`A` 先建 4 大空白研究能力的失败故事 Eval 尺子 + 人工抽验清单；`B` 先收口剩余易错状态工具并砍 245 KB Prompt；`C` 先立 A 尺子再执行 B 减法。
   - **推荐：C（先立 A 尺子再做 B 减法）**。没有 Layer-3 行为尺子盲砍 Prompt 无法区分“去噪”还是“退化”；先立尺子再瘦身可安全收敛（无 `DEEPSEEK_API_KEY` 时明确阻塞远侧实跑，不以 Mock 顶替）。
5. **F5 · 领域模型词表落点**
   - 问题：是否将零实现细节的领域模型词表与 `DSH` vendor 路径映射分离？
   - **推荐：拆为清晰双节（或独立 `docs/reference/domain-glossary.md` 并保留 `docs/reference/glossary.md` 原链接不破）**。既遵守零实现细节原则，又避免大范围改链触发治理噪音。

拍板后，按选定方向将对应切片 promote 为 `_backlog/issues/` 中的垂直 Tracer-Bullet 卡（每卡附 Behavioral What、失败路径、预约定 Seam 与 `Out of Scope`），逐张独立验收交付。
