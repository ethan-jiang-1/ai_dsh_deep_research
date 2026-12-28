---
topic: 本仓真实盘面与 1,243+ 历史 BUG 的结构性验尸
intent: 用工作树与 Git 一手实测数据揭示四大结构病灶与「治理自重反噬环」，解释为何此前多轮局部吸收未根本止血
---

# 本仓真实盘面与 1,243+ 历史 BUG 的结构性验尸

> 取证基线：HEAD `9c98196a`（tag `0.4.27`，2026-12-28，工作树干净）。以下所有体量、提交、缺陷与引用统计均实测自当前工作树与 `git log`，不采信口头估算或二手摘要。

---

## §1 真实盘面仪表盘

### 1.1 生产面 vs 验证与维护面

| 层面 | 目录 | 文件数 | LOC / 字节 | 占比与观察 |
|---|---|---:|---:|---|
| 生产 TS/TSX | `packages/deep-research-pack/src/` | 235 | 53,523 LOC | `client/` 32,689 · `lib/` 15,961 · root 4,763 · `guards/` 2,104 |
| 生产 TS | `mcp/src/` | 17 | 7,750 LOC | 独立 source-only MCP 服务 |
| **生产代码合计** | `pack/src` + `mcp/src` | **252** | **61,273 LOC** | — |
| 运行态提示词与手册 | `presets/` + `content/` + `workers/` | 50 | 3,331 行 / **244,820 B** | 约 245 KB（`lead.patch.yml` 10,266 B · `manual.md` 14,061 B · Lead 技能群 ~100 KB） |
| 回归测试 | `tests/` | 424 | 105,846 LOC | 单体 `cockpit/client` 27,839 · `run/gates` 12,503 |
| MCP 测试 | `mcp/tests/` | 5 | 5,029 LOC | — |
| 裁决面 | `checks/` | 242 | **57,364 LOC** | 其中 `checks/lib/` 约 40k LOC（8 子域合计 40,001 LOC），几乎与 `pack/src` 1:1 |
| 证据面 | `probes/` | 26 | 6,121 LOC | 15 `analyze` + 8 `behavior` + 1 `browser` + 仪器/索引 |
| 运维面 | `tools/` | 39 | 7,219 LOC | 通道、构建、录制、清理、hooks |
| **验证与维护合计** | `tests` + `mcp/tests` + `checks` + `probes` + `tools` | **736** | **181,579 LOC** | **约 3.0× 生产代码**；`LOC(tests+mcp/tests+checks)/LOC(src) = 2.75` |

### 1.2 治理文档与上下文税

- **68 道 L0 门禁**（`docs/reference/gates-ledger.generated.md`）：
  - `a-docs.ts`（10）+ `c-notes.ts`（8）+ `d-vendor.ts`（8）+ `f-repo.ts`（15）+ `readme-shape` / `release-vocab`（2）= **43/68（63%）** 管文档、笔记、backlog、vendor 与元数据卫生；
  - 仅约 **25 道**直接触及插件包结构、源码静态纪律与客户端行为边界。
- **常驻预算文档**（`checks/doc-budgets.json` 登记的 13 份）：合计 **64,022 B**（根 `AGENTS.md` 10,151 B）。
- **核心合同与指南体积**：
  - `docs/testing.md`：**65,966 B**（397 行）
  - `docs/guides/run-ops.md`：**50,886 B**（446 行）
  - `docs/reference/discipline-matrix.md`：**47,990 B**（294 行）
  - `docs/guides/dev-loop.md`：**45,411 B**（297 行）
  - `docs/contracts/client-ui.md`：**43,002 B**（204 行）
- **方法与技能池**：
  - `_backlog/methods/`：11 文件 / **138,136 B**（仅 `class-level-guards.md` 单篇就 **64,185 B / 843 行**）
  - `.agents/skills/`：13 文件 / **87,425 B**（`reviewing-a-delivery/SKILL.md` **13,340 B / 152 行**）
- **决策记忆**：`notes/implemented/` 139 篇 / 10,293 行；`notes/rejected/` 12 篇 / 579 行。

### 1.3 缺陷总量与高频返工热点

- **历史积累**：已归档/挂起缺陷总计 **1,243 张**（冷账本 `_backlog/_archived/ledger.json` 1,139 + 盘面 `fixed_bugs/` 91 + 盘面 `suspended_bugs/` 13，最新编号 `BUG-1268`）；累计 **201 张** issue、**86 个**研究题。
- **近期提交分布（2026-12 单月）**：共 **301 次**提交，其中 `fix` 占 **117 次（38.9%）**、`docs/chore/refactor/test` 占 **121 次（40.2%）**——近八成提交消耗在修 bug 与维护治理面上。
- **全历史 `fix` 返工热点**（`git log --name-only`，按提交主题匹配 `fix` 或 `BUG-`）：

| 文件 | `fix` 提交 / 总提交 | 返工比 | 现行数 / 导出数 |
|---|---:|---:|---|
| `src/client/research-status/useStatusFeed.ts` | 33 / 47 | 70.2% | 601 L / 2 导出 |
| `src/guards/policy.ts` | 20 / 34 | 58.8% | 1,313 L / 27 导出 |
| `src/lib/run/final-target.ts` | 17 / 24 | 70.8% | 774 L / 38 导出 |
| `src/lib/review/review-readiness.ts` | 16 / 24 | 66.7% | 705 L / 23 导出 |
| `src/lib/events/research-projection.ts` | 15 / 22 | 68.2% | 672 L / 18 导出 |
| `src/client/research-final/ResearchFinalTab.tsx` | 13 / 24 | 54.2% | 532 L（其前身删前亦有 **24 次 fix**） |
| `src/method-library-tool.ts` | 13 / 24 | 54.2% | 621 L / 5 导出 |
| `src/lib/shared/markdown-mask.ts` | 11 / 17 | 64.7% | 255 L |

（`useStatusFeed.ts`、`guards/policy.ts`、`final-target.ts`、`review-readiness.ts`、`research-projection.ts`、`ResearchFinalTab.tsx` 这 6 个文件，恰恰横跨状态投影、守卫边界、终稿目标与审查终局——说明反复补丁没有改变它们的结构性易错度。）

---

## §2 冒烟枪证：12-26 刚采纳 `02` 与 `pstack 05`，为何 24 小时后立刻漏出 29 个新 BUG？

### 2.1 最近 91 张已修卡（`BUG-1178`–`1268`）的产区真相

按缺陷文件名归域统计（严重度：P0 1 / P1 78 / P2 12）：

- **最大产区之一竟然是验证与工具链自身**：`checks-run-gates-and-verify` **17 张** + `tools-harness-infra` **17 张** = **34/91（37.4%）**。这套 57.4k LOC 的裁决与运维帝国，不仅昂贵，而且本身持续制造高危缺陷。
- 其余分布：`pack-guards-and-tools` 26 张、`mcp` 13 张、`pack-client-cockpit` 10 张、`parsers-markdown` 3 张、`other` 5 张。
- 发现来源：`contract` 37 / `gate` 20 / `audit` 15 / `toolchain` 11 / `e2e` 5 / `runtime` 3。

### 2.2 12-27 单轮 29 张卡（`BUG-1238`–`1266`）的精确解剖

12-26 刚按 `shape-data-and-evals-adoption` 交付 Batch 1–8，仅 24 小时后 `story-e2e-round2` 实跑就抓住 **29 张新卡（1 P0 / 19 P1 / 9 P2）**，其中约 **20 张**直接命中前一天刚交付的功能：

- **Cluster A · 多消费者判据漂移（8 张）**：`BUG-1239 / 1248 / 1250 / 1251 / 1253 / 1257 / 1263 / 1264`。
  - `bundle_freeze_delivery` 只调用低层 `validateReadableDocument` 就自称过门 C，漏掉真正 `readerGate` 的链接/证据引用/复发校验（`BUG-1248`）；
  - `review_record_verdicts` 没复用 `auditClaimVerdicts` 的跨轮 cursor、去重与 URL 复核规则，能写出不可覆写、立即 `not-verbatim` 的坏 `verdicts-r2.json`（`BUG-1250 / 1251 / 1253 / 1257`）；
  - `mcp/src/artifacts.ts` 对 v3 `readiness.json` 算哈希的对象是最新冻结 `final/vN.md`，而签发侧签的是 `final.md`，rerun 时假 `conflict`（`BUG-1263`）；
  - 驾驶舱 `useStatusFeed.ts` 与 `brief-status.ts` 只读声明不验 v3 哈希，Critic PASS 后改 1 字节仍显示假 PASS（`BUG-1264`）。
  - 同一概念至今在三棵树中散落（`rg -l` 实测文件数）：

| 概念 | `packages/deep-research-pack/src` | `checks/lib` | `mcp/src` |
|---|---:|---:|---:|
| `readiness` | 30 | 22 | 9 |
| `verdict` | 28 | 22 | 6 |
| `drt_`（slug / bundle 识别） | 45 | 16 | 4 |
| `markdown mask / fence` | 21 | 20 | 1 |
| `JSON.parse / parseStrictJson` | 24 | 51 | 6 |
| `frontmatter` | 5 | 13 | 0 |
| `lock / flock / atomic` | 4 | 4 | 0 |

- **Cluster B · bundle 身份重造轮子（8 张）**：`BUG-1240`–`1247`。
  - `guards/policy.ts` 的 `locateBundleForAskGuard` 仅凭 `DRT_SEGMENT_RE.test(basename(cwd))` 就把普通工作区根 `drt_projects/` 误认作 bundle（`BUG-1240`），仅在 `BUG-859` 修复祖先 `drt_*` 陷阱 **7 天后**就在新函数里原样重演。
  - 同组还有 symlink bundle 被剔除漏审（`BUG-1241`）、祖先 `drt_` 段抢 slug（`BUG-1242`）、fork 继承前缀误当写绑定（`BUG-1243`）、0 字节 `review.md` 算已审（`BUG-1244`）、被拒写也算绑定（`BUG-1247`）。根因不是粗心，而是仓库里不存在统一的深 `RunBundle` 身份与绑定模块。
- **真入口缺失（P0）**：`BUG-1262`。`pnpm dsh` 被改为动态 `import()` 转发 `vendor/dsh/apps/cli/src/bin.ts`，导致 `import.meta.main === false`，所有子命令静默 `exit 0` 无输出——改动时没有 2 秒真入口红环。
- **失败路径故事缺失**：`BUG-1238`（终稿删除当前选中版本后工具栏消失、落入死胡同）；`BUG-1258 / 1259`（非终稿页面打印全白，且 CSS 选择器命中已 hash 失效的死类名 `.tabBody`）。

### 2.3 上轮 `2026-12-26-deep-modules-and-layout` 为什么只改了 `AGENTS.md` 1 行？

回看 `_backlog/_archived/research/deep-modules-and-layout/2026-12-26-deep-modules-and-layout.md`，它把实质改革挡在了门外：

1. 将 `tests/` 中数百条直插 `pack/src` 内部文件的 import 合理化为「文件导出就是这些纯模块的 interface」，于是没有触发任何模块深化与公开 Seam 收口；
2. 以「实现/审查上下文压力分家是未在本仓实测的流程建议」否决了 `CODING_STANDARDS.md`，保留了「把全部规则堆在实现期常驻/必读文档里」的旧模式；
3. 只删掉根 `AGENTS.md` 第 25 行漏 4 项的手抄清单（省 78 B），代码结构与测试耦合度一寸未动。

结果就是 24 小时后新写代码继续复制低层判据、漏接消费者、重演 7 天前的老坑。

---

## §3 四大结构性病灶（精准对应根因四问）

### 3.1 硬功夫没做对：浅模块碎片 + 内部穿透耦合 + 叠层补丁测试

- `packages/deep-research-pack/src/lib/` 有 **70 文件 / 15,961 行 / 620 导出**（均值 **8.9 导出/文件**）；`domain.ts` 单文件 **1,120 行 / 71 导出**；`guards/policy.ts` **1,313 行 / 27 导出**。接口不是深而小，而是宽而碎。
- 测试与源码高度耦死：`tests/` 里 **600 条**指向 `packages/deep-research-pack/src/` 的 import 中，**580 条（96.7%）直插内部文件**，仅 **20 条（3.3%）** 走公开入口（`index` / `client/index` / `doctor/index` / `domain` / `guards/index`）；另有 **18 个测试文件 / 45 处** `readFileSync` 直读源码文本。
- 叠层修补痕迹遍布全仓：`BUG-NNN` 引用共 **6,129 处**（分布在 442 个 `tests+checks` 文件）与 **703 处**（分布在 172 个 `src` 文件）。测试保护的是历史 bug 的内部切片，不是公开 Seam 上的行为契约。

### 3.2 流程没做对：重治理散文替代左端对齐与右端双轴裁判

- 治理规则极重，但 **Matt Pocock 的核心工程纪律被困在 `_backlog/methods/`**（11 文件 / 138,136 B，钉死旧基线 `fad9000`），受 `docs/policy.md` 单向依赖律隔离，日常从 `docs/guides/dev-loop.md` 进场几乎零触发。
- 右端审查 `.agents/skills/reviewing-a-delivery/SKILL.md`（13,340 B）把机械卫生、Note 生命周期、生成物同步与语义判断混成一锅，没有物理隔离的 **Spec 轴 vs Standards 轴** Fresh-Context 双代理并行审查，导致一轴掩盖另一轴（例如 12-27 漏掉消费者漂移与坏味道）。
- `docs/reference/glossary.md`（49 行）本质是「本项目 ↔ DSH 官方 ↔ `vendor/dsh` 路径」对照表，混杂实现路径细节，不是 Matt 所说的**零实现细节领域模型词表**（`GLOSSARY.md`）。

### 3.3 下笔改代码思路没做对：水平技术层分批 + 绕 Seam 事后补测

- 12-26 的 `shape-data-and-evals-adoption` 采用 Batch 1–8 的水平技术层切法（先做 `readiness` 工具，再做守卫，再做双窄工具，最后才碰驾驶舱与 MCP 消费者），直接导致上线窗口内 `mcp`、`client`、`guards`、`research-tools` 互相脱节。
- 排障和改功能缺乏「先立 2 秒必红反馈环 + 公开 Seam 上垂直 Tracer-Bullet 切片」的硬纪律，往往在已有漏洞接缝上再叠一个 `if` 分支（如 `BUG-1240` 在 `guards/policy.ts` 新写 `locateBundleForAskGuard`），而不是停手先深化接缝。

### 3.4 智能体质量思路根本没想对：用 245 KB 散文管格式，真能力评测几乎为零

- **运行态提示词过度过程化**：`presets/` + `content/` + `workers/` 共 50 文件 / **244,820 B**（`manual.md` 14.1 KB、`lead.patch.yml` 10.3 KB、Lead 技能群 ~100 KB），大量篇幅手把手教 LLM 格式化 Markdown 状态机与抄字段；随后再用 1,313 行 `guards/policy.ts` 和跨 21 文件的 Markdown mask 解析器在运行期抓 LLM 格式错——把确定性问题做成概率题，再用巨型正则警察兜底，自身就产出一大批解析边界 BUG。
- **Layer 3 模型行为评测严重错位**：
  - `tests/fixtures/agent-eval/cases.json` 取自 75 场真实历史 run（观测到 `findings` 格式错 66/75、证据字段错 60/75、URL 审计错 60/75、缺读者版 28/75、多轮打回 20/75），但入库的 **24 条**样本中：**14 条是 `in_process` 确定性单测**、仅 **2 条**接在真模型探针上，而真正代表研究核心能力的 **`cap-03..10`（8/10 条能力题）全部标为 `headroom`（零真模型运行）**。
  - 8 支 `probes/behavior/*.ts` 除 `critic-calibration-probe.ts`（仅 24 题公开开发集且实测已达天花板 `J=1.0`）外，其余 7 支多测路径可发现性、规则口令或单步接线；**Scout 搜源质量、Analyst 忠实摘录与防错实体、Lead 综合不越界与反证、Reader Final 忠实度、Method Editor 提炼质量全部为零行为评测覆盖**。

---

## §4 元陷阱：治理自重反噬环

真正让本仓反复陷入「越修越累、越守越漏」的不是某一个 bug，而是下面这个正反馈闭环：

```mermaid
flowchart LR
  A["缺陷波次爆发 (1,243 张)"] --> B["追加门禁 / 规则散文 / 浅 helper / 逐 BUG 内部测试"]
  B --> C["上下文税飙升 (docs 66KB + prompts 245KB) + 96.7% 测试锁死内部实现"]
  C --> D["Agent 不敢重构深模块，只在原文件叠 if 补丁"]
  D --> E["同一语义多份实现 + 多消费者漂移 + 57k checks 自产 BUG"]
  E --> A
```

只要不打破这个环——不削减 `checks/` 与常驻散文自重、不把测试收回到公开 Seam、不用真正的 Layer-3 Eval 替换形式化检查——下一次探索仍会稳定挖出下一批 20–30 个缺陷。
