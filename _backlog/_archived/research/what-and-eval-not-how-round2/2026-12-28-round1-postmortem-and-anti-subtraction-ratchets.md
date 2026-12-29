---
topic: 一轮采纳实效验尸（bee8ba38 + e210f35a）与仓内 8 重反减法机械锁解剖
intent: 用 HEAD e210f35a 一手实测证明一轮本身落入了自己诊断的「治理自重反噬环」，并定位阻碍「先减后加」的 8 重结构性机械锁与 Top-9 官僚返工热点
---

# 一轮采纳实效验尸（`bee8ba38` + `e210f35a`）与仓内 8 重反减法机械锁解剖

> 取证基线：HEAD `e210f35a`（2026-12-28，一轮两笔提交落地后），对照一轮起测基线 `9c98196a`（tag `0.4.27`）。以下全部数据均实测自当前工作树与 `git log`，不采信口头估计。

---

## §1 一轮 6 项北极星指标实测复盘（`9c98196a` → `e210f35a`）

一轮调研承诺「先减后加、打破治理自重反噬环」，但两笔交付（`bee8ba38` 136 文件 `+6,624/-911` + `e210f35a` 31 文件 `+592/-121`，合算 `git diff --shortstat 9c98196a..e210f35a` = **138 文件、`+7,134 / -950`**）交出的真实账单是**净增 `+6,184 LOC`**：

| 指标 | 一轮基线 `9c98196a` | 实测 `e210f35a` | 净变化 | 真实判定 |
|---|---:|---:|---:|---|
| 生产代码（`pack/src` + `mcp/src`） | 61,273 LOC | **62,750 LOC**（`pack/src` 54,971 / 236 文件 [`client` 26,518、`lib` 16,363、`guards` 2,022、`host` 1,190、根 10 文件 5,641] + `mcp/src` 7,779 / 17 文件） | `+1,477` | 变厚 |
| 验证与维护核心（`tests` + `mcp/tests` + `checks`） | 168,239 LOC | **171,367 LOC**（`tests` 108,367 / 430 + `mcp/tests` 5,059 / 5 + `checks` 57,941 / 245，其中 `checks/lib` 40,437 / 185） | **`+3,128`** | **绝对体量继续膨胀** |
| 自重比 `LOC(tests+mcp/tests+checks)/LOC(src)` | `2.75×` | **`2.73×`** | `-0.02×` | 原地踏步（分母涨了，并非分子瘦了） |
| `tests/` 公开 Seam import 占比（对 `pack/src`） | `20 / 600`（`3.3%`） | **`39 / 611`（`6.4%`）**；**`572 / 611`（`93.6%`）仍直插内部文件** | `+3.1 pp` | 微动，骨架仍锁死 |
| `readFileSync(pack/src)` 与 `stubAs` 假桩 | — | `readFileSync(pack/src)`：**16 文件 / 27 处**；`stubAs<T>(partial: Partial<T>): T` 复制粘贴在 **54 个测试文件 / 861 处调用** | 仍在 | 结构性未清 |
| 运行态 Prompts（`presets`+`content`+`workers`） | 244,820 B | **242,385 B**（45 份 `.md/.yml`，136,274 cp，115 处否定禁令） | **`-2,435 B`（`-0.99%`）** | 几乎零减重 |
| 治理上下文税 & L0 门禁数 | 根 `AGENTS.md` 10,151 B / `testing.md` 65,966 B / L0 `68` 道 | 根 `AGENTS.md` **10,235 B**（+ 10 份子树 `AGENTS.md` ~36 KB）/ `testing.md` **66,439 B** / `docs/` 共 **559,697 B** / `_backlog/methods/` **138,136 B** / `.agents/skills/` **80,663 B** / L0 **`68` 道** | **不降反升** | 支柱 4 **100% 延后** |

> **核心结论**：一轮精准诊断了病症，却在落地时再次触发同一台机器的惯性——写新文档、加新工具、加新测试、加新规则容易，删旧测试、拆反减法锁、合并旧门禁、砍旧散文寸步难行。

---

## §2 `e210f35a`（合入 43 分钟后的 31 文件回补）解剖

`bee8ba38` 提交于 `15:05:43`，仅 **43 分钟**后的 `15:48:49` 即触发 31 文件、`+592 / -121` 的修复提交 `e210f35a`。叠加 `bee8ba38` 提交信息自述的 6 处 red-first 缺陷，正好暴露一轮方法论在代码层没落透的原因：

### 2.1 `e210f35a` 紧急补漏的 6 类实证缺陷

1. **客户端冻结副本校验再次漏接**：`bee8ba38` 把 `resolveReadinessWithFinalBinding` 抽出来了，但客户端调用方（`brief-status.ts` 与 `useStatusFeed.ts`）仍只传 `readFinalBytes` 读取工作稿 `final.md`，漏验冻结副本 `final/v<finalRef>.md`——`e210f35a` 才改为统一的 `readBundleBytes`（见 `packages/deep-research-pack/src/lib/review/review-readiness.ts:624-690`）。
2. **继承前缀裁除仍是调用方自觉（opt-in）**：`checks/lib/shared/node-gate-session-gates.ts` 在交付与问答迭代路径上再次漏掉 `ownSessionEventsOf`，需 `e210f35a` 补传 header 并裁除 seeded/forked 前缀。
3. **窄 Host 工具边界仍靠各自手写**：`packages/deep-research-pack/src/evidence-tool.ts` 把 `SINGLE_LINE_CONTROL_RE` / `YAML_UNSAFE_SCALAR_HEAD_RE` 内联复制（`e210f35a` 才外提共用），`resolveFileUrlWithinCwd` 吞掉非 `ENOENT` 的 `realpathSync` 错误（`L113-120`），且未拦截损坏的 `topics.md`（重复 topic / 不可解析 `lenses` 行，`L298-303`）；`research-tools.ts` 同步补了 65 行加固。
4. **`useStatusFeed.ts` 残留重复 `resultCallIdOf`**：与 `journal-wire.ts#toolResultCallIdOf` 重复实现，`e210f35a` 才删掉局部副本。
5. **新评测核自身就有 Markdown 解析 bug**：`checks/lib/probes/producer-fidelity.ts:188-189` 用 `/^#{2,3}\s/` 扫描 `## 原文摘录` 小节导致 `###` 子标题误切出小节；`L413-430` 渲染盲审包硬编码三反引号围栏，被含代码块输出截断。
6. **冒烟测试硬编码第二事实源**：`checks/smoke/pack.e2e.ts` 写死 `typeSpecifiers.length === 12`，新增第 13 个公开类型入口后直接变红，`e210f35a` 才改为读取 `tests/fixtures/shipped/type-closure.json` 的真实长度。

### 2.2 `bee8ba38` 开发期自述的 6 处 red-first 缺陷

`protocol_commit` 与 `evidence_write_card` 编写时当场撞出：YAML 换行注入、`ownSessionEventsOf` + `Fetched ` 头对齐、本地日期 vs UTC 描述漂移、`approved → draft` 状态回退、多文件顺序写缺逆序回滚、`frontmatter.ts` 重复拆分。

### 2.3 根因诊断：为什么连「专门践行 `06`」的一轮都会反复撞同类错？

- **把机械不变量写成了散文 `RS6`**：`docs/contracts/review-standards.md` 的 RS6 写了 4 条非常好的 Host 工具铁律，但**它们只住在审查散文里**，没有收敛成共享的深模块 `HostToolBoundary`（`src/host/tool-tx.ts`）。每写一个新工具，模型就得靠记忆重抄一遍防注入、回滚与会话裁切。
- **`SessionJournal` 前缀裁切没有做成默认闭环**：只要底层仍允许调用方直接吃原始 `events[]` 数组，下一个新函数就一定会忘记传 `sessionHeader`。
- **136 文件的霰弹枪改动耗穿 Smart Zone**：同一提交横跨 pack / mcp / checks / smoke / probes / docs / notes / _backlog / _dist 9 个面，上下文被台账与生成物同步占满。

---

## §3 全历史 1,567 次提交的「官僚返工霸榜」铁证

按月统计全仓 `git log`（共 **1,567** 次提交）：

| 月份 | 总提交 | `fix` / 含 `BUG-` | 缺陷返工占比 | `feat` | `refactor` | `chore/docs/其他` |
|---|---:|---:|---:|---:|---:|---:|
| 2026-09 | 197 | 1 | 0.5% | 0 | 0 | 196 |
| 2026-10 | 595 | 175 | 29.4% | 53 | 35 | 332 |
| 2026-11 | 471 | 137 | 29.1% | 62 | 42 | 230 |
| 2026-12 | 303 | **137** | **`45.2%`** | 41 | **14** | 111 |

更刺眼的是**全历史 `fix` / `BUG-` 提交触碰频次 Top-9 文件**（仅计仍在盘上的文件）——**排名第 1 的真正产品源码只排到总榜第 9 名**：

| 排名 | `fix/BUG-` 提交数 | 文件 | 性质 |
|---:|---:|---|---|
| 1 | **216** | `_backlog/bugs/README.md` | 索引记账 |
| 2 | **145** | `_backlog/_archived/fixed_bugs/README.md` | 归档索引记账 |
| 3 | **110** | `tests/fixtures/guard-ledger/ledger.json`（**441,428 B**，1,088 条 BUG） | 守卫台账 |
| 4 | **92** | `tests/INDEX.generated.md` | 自动生成索引 |
| 5 | **77** | `tests/fixtures/asset-ledger/ledger.json`（**163,940 B**，420 份测试） | 测试资产台账 |
| 6 | **73** | `checks/README.md` | 裁决面索引 |
| 7 | **58** | `_backlog/issues/README.md` | issue 索引 |
| 8 | **48** | `_backlog/_archived/settled_issues/README.md` | 已结索引 |
| 9 | **35** | `packages/deep-research-pack/src/client/research-status/useStatusFeed.ts` | **#1 产品源码** |

**洞察**：本仓重构比例在 2026-12 已萎缩至 `14 / 303`（`4.6%`），而每修 1 个 bug 都要联动前 8 名记账面。这就是 Agent 反复离开 Smart Zone、只敢在原文件叠 `if` 补丁而非深化模块的真实物理重力。

---

## §4 阻碍「先减后加」的 8 重反减法机械锁（一轮只看见 1 把，漏掉 7 把）

一轮仅在 `_backlog/triggers.md` 登记了 `test-surface.test.ts:129-144` 一处；二轮深查发现，盘上实际上有 **8 重互相咬合的反减法锁**：

| # | 位置与体量 | 机械强制内容 | 为何锁死 Deep Modules / Replace-Don't-Layer / Cut-the-How | 解锁路径 |
|---|---|---|---|---|
| 1 | `tests/checks/test-infra/test-surface.test.ts:96-144` | 强制 `checks/lib` ≥40 模块、`pack/src/lib` ≥20 纯件各自被至少 1 份测试**直接 import** | 与同文件 `L183-229` 的传递静态可达性守卫**功能重复**，却阻止合并浅模块后经公开入口测深模块并删除内部直测 | 删除 `L96-144` 逐文件直引条款，保留 `L183-229` 传递可达性 |
| 2 | `tests/checks/test-infra/client-surface.test.ts:71-95` | 强制 `src/client/**/*.ts` ≥30 模块、`covered >= 20` 个 `.ts` 被测试**直接 import**（未登记白名单即红） | **一轮完全漏看**；把 `src/client` 的内部纯辅助件水泥浇死，合并状态机或删除浅 helper 即爆红 | 与 #1 同步退役，归并进传递可达性与公开组件/Seam 契约测试 |
| 3 | `tests/fixtures/guard-ledger/ledger.json`（**441,428 B**，1,088 BUG）+ `tests/checks/test-infra/guard-ledger.test.ts:121-236` + L0 门禁 `guard-red-record` | 强制 `tests/` 标题含 `BUG-nnn`（≥191）必须同 diff 入账、逐卡绑定 `guard` 文件路径、且 `oracleType` 与 `asset-ledger` 精确一致 | **直接阻止 Replace, Don't Layer**：你想深化模块、用 1 份公开 Seam 契约测试替换 8 份历史逐 BUG 浅单测时，删旧测试会炸断上百条 `BUG-nnn` 台账绑定 | 冻结历史 `guard-ledger` 为只读冷快照（移出 push 阻塞），不再要求新测试在标题里背 `BUG-nnn` |
| 4 | `tests/fixtures/asset-ledger/ledger.json`（**163,940 B**，420 资产）+ `tests/checks/test-infra/asset-ledger.test.ts:38-178` | `paths >= 150` 防空下限；`CANONICAL_LIBS` 硬编码内部路径（如 `src/client/research-graph/state-note.ts`、`src/lib/run/brief-fold.ts`）；`SELF_REFERENTIAL_BUDGET = 38` 要求精确相等（降了也红） | 每次合并/重命名/删浅测试都必须重生成 164 KB 账本并手调 `SELF_REFERENTIAL_BUDGET` 与 `CANONICAL_LIBS` | 停止维护逐文件 AST 分类台账；改用轻量的「入口边界 + 传递可达性」双约束 |
| 5 | `tests/checks/shared/skill-golden.test.ts:24-34` + `tests/fixtures/skill-golden/manifest.json`（4,769 B） | 对随包 `presets/*/skills` **以及仓内开发技能 `.agents/skills/`** 的正文做逐字节 SHA-256 锁定 | 每次做 `writing-for-agents` no-op 剪枝或瘦身文档，都触发哈希爆红与额外重录流程；开发技能本身不进运行包 | 将 `.agents/skills/` 移出金标准哈希锁，仅保留运行态随包技能（或仅锁 frontmatter/工具触发契约） |
| 6 | `checks/lib/repo/`（**35 文件 / 8,688 LOC**，全 `checks/lib` 最大子域）+ `checks/lib/harness/gates-cases.ts`（**1,755 LOC，全仓单文件最大！**）+ 43/68 元卫生 L0 门禁 + 失修的 `docs/reference/escape-rate-ledger.md` | 仅 `backlog-gc-core.ts`（914 L）+ `backlog-archive-ledger.ts`（800 L）就达 1,714 LOC；`escape-rate-ledger.md` 停在 `2026-11`（累计仅记 `477/1,243`，缺 `766` 张含整个 `2026-12` 月）却仍被 `escape-ledger.test.ts` 与 `docs-reference-fresh` 锁死 | 维护治理引擎本身已成为全仓最大的代码与缺陷来源（见材料 2 §1），而失修台账仍在消耗门禁与刷新成本 | 随 Wave 1 合并/退役 Tier-C 门禁，压缩 `checks/lib/repo/` 与 `gates-cases.ts`，修真或退役失修逃逸账 |
| 7 | **`stubAs` 类型洗白瘟疫**：`54` 个测试文件复制 `function stubAs<T>(partial: Partial<T>): T`，共 **`861` 处调用** | 绕开 `semantic-guardrails` 对 `as any` 的封禁，在测试里手搓残缺的伪 Host / Client / DSH 对象 | 上游 DSH 类型变更时这些残缺桩依然「编译通过 + 绿灯」，运行时却崩溃；正是 `tests/cockpit/client/` 脆而不真的元凶 | 建 3 个类型安全的规范测试台（typed builders）并禁新增复制 `stubAs` |
| 8 | **双 OS 治理叠层与地质沉积（Sediment）**：`docs/testing.md`（66,439 B）堆叠 11 层历史章节（`§2.1..2.11`）+ `_backlog/methods/`（138,136 B，含 64,185 B `class-level-guards.md` 与 6 份钉死旧基线 `fad9000` 的 Matt 包装） | 与用户本机全局安装的 27 个活 Matt Pocock 技能（`~/.gemini/config/skills/`）形成两套平行治理 OS；一轮又把 `06` 术语**追加嫁接**进 44.8 KB 的 `dev-loop.md` 与 `reviewing-a-delivery` | 典型的 Matt Pocock **Sediment**——“加规则安全、删规则危险”，越叠注意力越稀释 | 按材料 4 §1 划分双 OS 边界，把 `docs/testing.md` 与 `_backlog/methods/` 砍回现行极简态 |

---

## §5 结论：不先破这 8 把锁，第二轮、第三轮仍会复演 `+6,184 LOC`

这正是二轮与一轮最本质的区别：**不是再去补一篇更漂亮的 `review-standards.md`，而是先动手拆掉阻挡减法与深化的 8 重机械锁（Wave 0），然后兑现一轮逃避的净负 LOC 大减重（Wave 1），再做真正的深模块与诚实 AI Eval（Wave 2–3）。**
