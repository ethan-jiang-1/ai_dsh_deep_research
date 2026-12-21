---
topic: 2026-12-21 quality-at-commit：三轮 89 张 bug 之后，把质量移到提交时刻
intent: 用三轮探索数据、本仓既有防线与外部工程实践，找出比「再抓一轮」更高杠杆的测试资产 / 流程 / 门禁组合，并给出可落地的优先级
---

# Quality at Commit：三轮 89 张 bug 后的体系化建议

## 结论（先看这段）

1. 三轮（33 + 21 + 35 = **89 张**）的共同信号不是「测试不够多」——三轮都是在 397–403 个测试文件、3,000+ 测试、`verify` 全绿上找到的；而是**测试的 oracle 与发现时用的 oracle 不是同一个**。发现靠对抗性读合同 + 写最小 PoC，回归测试只钉住已经知道的实例。
2. 最大的结构债是「**修实例，不收口类**」：同一条语义有多个 reader，一次只修被点名的那一个；下一轮换个消费者又中。89 张里大量是前一轮的残余/回归（892→910/911/912/932/941；888→909→913/925；852→903→929/940；890/891→943）。
3. 因此最高杠杆不是再加 100 个测试，而是四件事：
   - **让重复规则写不出来**：单一 owner helper + 静态禁写（AST / oxlint / TypeChecker）+ branded types / exhaustive unions；
   - **让「类级变异体」和属性/模型测试进变更环**：拿历史 bug 的机制做永久 mutant，拿状态机做随机交错属性；
   - **把 gate 自己也当被测对象**：每个判断分支有负控，缺输入必红、空语料必红、自述不可信、gate 自身可被变异测试；
   - **改动面自动路由到 owner tests**，无主模块不可静默改，低覆盖模块在改动时被迫补课。
4. 先做 6 件一周内可交付的小事（§6），不要新增纯文档/元数据 L0 门禁，不要盲目抬覆盖率红线，不要把「再跑三轮」当长期计划。

## 1. 三轮数据（可复核）

| 轮 | 张数 | 严重级 | 来源 | 备注 |
|---|---|---|---|---|
| 第一轮（856–888） | 33 | P0×11 + P1×22 | contract 19 / audit 9 / toolchain 5 | 约 28 分钟；当时 397 文件 / 3,000+ 测试 / verify 全绿；runtime / e2e / gate 来源 0 |
| 第二轮（889–909） | 21 | P1×21 | contract 15 / audit 3 / toolchain 3 | 结果自述：命中集中在上一轮修复后的**同族相邻形态** |
| 第三轮（910–944） | 35 | P1×16 + P2×19 | contract 26 / audit 6 / toolchain 3 | 结果自述：最高产是上一轮**残余/回归** + **同一事实两份 reader 分叉** |

具体同族链（可从 `_backlog/_archived/fixed_bugs/` 与两轮结果文件核对）：

- markdown 围栏：BUG-892 → 910 / 911 / 912 / 932 / 941
- follow clean-end：BUG-888 → 909 → 913 / 925（909 的修复本身又引入 925）
- durable preset：BUG-876 / 890 / 891 → 943
- seeded fork：BUG-852 → 903 → 929 / 940
- doctor vs startup / vendor：BUG-882 → 918 / 919 / 920
- gap 卡计数：BUG-732 → 916
- `drt_*` 路径作用域：BUG-859 → 942
- `finalMissing` / 投影一致性：BUG-887 → 906；证据卡/审计多 reader 在第三轮集中暴露

另有两条常被低估的逃逸面：**低覆盖模块没有测试**（如第三轮前的 `doctor/cli.ts` 覆盖率 0，新增首个测试才暴露三处问题）与**配置/路由自身**（BUG-924：`checks/doc-budgets.json` 的 owner 没进 pre-commit 路由）。

## 2. 已有防线（不是从零开始）

本仓已经有相当完整的质量架构，不能假装没有：

- L0 `verify` 门禁 + `gates-cases` 负控 + `guard-red-record` 反证留证 + `guard-ledger` / `asset-ledger` 双向对账。
- `semantic-guardrails` 的 TypeChecker 规则、`type-escape-baseline` 棘轮、BOM / `.md` / 锁契约。
- 真 `vendor/dsh` 运行时夹具、`cross-surface-matrices`、`vendor seam parity`、4 套 `fast-check` 状态机属性 + 异步 PBT。
- 夜间 `checks/smoke/mutation.e2e.ts`：**32 个 curated in-memory mutants**，要求 100% 击杀；`tests/fixtures/asset-ledger` 有 **46 个 self-referential 预算**（精确上限，只降不升）。
- `change-scope-route`、`test-index`、`src-coverage` 雷达、`escape-rate-ledger`、`docs/testing.md` 的 L0–L4 五面 / 三环四账五关。

**但这些防线为什么没拦住 89 张？**

- 类级守卫往往只覆盖「被点名的那一个消费者」；新消费者、新字段、新投影面不会自动被旧守卫覆盖。
- 不少新测试是 self-referential（同模块内联样例自证），不会在实现和样例共享同一错误假设时变红。
- mutation 目录是手工策展的 32 条，没有从 89 张卡的失败机制自动长出来；也不在 PR/commit 环里。
- gate 自己的判断分支不一定有负控；「缺输入 / 空语料 / 自述」的 fail-open 在第三轮仍然反复出现（910–912、916、922–924、941）。
- 低覆盖模块没有 owner test；改动面路由本身也有漏（924）。

## 3. 五个仍然会「再长 bug」的机制

1. **同一事实、多份实现**：markdown 节、路径归一、`.md` 判定、gap 卡分类、bundle root、preset 解析、follow 消费……每多一个消费者就多一次分叉机会。
2. **形状不可表达约束**：`string` 无法区分 raw / masked、raw path / normalized path、header preset / current preset；`as` 和 `??` 把错误静默吞成默认值。
3. **happy-path 测试**：缺 / 空 / null / 重复 / 大小写 / Windows 分隔符 / 围栏 / 终止态 / 并发交错 / 迟到帧——发现时的 PoC 几乎全是这些，而回归测试多数是正常路径。
4. **judge 自述**：gate 相信被审对象写的 JSON、相信文件在场、相信 `counts`、相信 `markdown` 结构；自己不做独立 oracle。
5. **变更面不完整**：改了 A 不知道 B 是同一个事实的另一个读者；改了配置不知道哪个 gate 拥有它；没测试的模块没人负责。

## 4. 六个杠杆（按性价比排序）

### A. 单一 owner + 静态禁写（最便宜、最持久）

把「同一事实只有一个实现」从口头纪律变成编译/静态门禁：

- **语义 owner 表**（可做成一份 TS/JSON 注册表）：markdown 结构解析 → `maskMarkdownLines` 系；路径归一 → `normalizeGuardPath` / `finalPathOfWithin`；证据卡名 → `isEvidenceCardName`；gap 卡 → `isGapCardText`；bundle root → 唯一的 `bundleRootOf`；当前 preset → `effectivePresetOf`；follow 消费 → `followWithCleanEndRetry` / `historyEventsAfter`。
- **禁写规则**（oxlint `no-restricted-syntax` 或扩 `semantic-guardrails` 的 TS AST 规则）：
  - 源码中禁止在 `markdown-mask.ts` 之外直接写 `/^##/` + `split('\n')` 找节，必须走 masked helper；
  - 禁止裸 `follow(`（应走 retry/merge helper）；禁止裸 `.startsWith('drt_')`；禁止 `.endsWith('.md')` 与裸 `.md` 正则（已有部分规则，扩到引用解析）；
  - 禁止从 header 直接读 `agentPreset` 当当前值（应走 durable selected 的 helper）；
  - 禁止 `indexOf(marker)` 无 `-1` 守卫 / 禁止用 `slice(-1)` 做正文比较。
- **branded types**：`MaskedMarkdown`、`NormalizedPath`、`BundleRelPath`、`EvidenceCardName`、`CurrentPreset`。类型不允许把 raw string 传给结构 parser，漏 mask 会在 `tsc` 红而不是等下一轮探索。
- **exhaustive unions**：事件/状态/枚举一律 discriminated union + `assertNever`，新增 kind 时编译期逼你处理。

> 验收：在临时分支里加一个「新消费者用裸正则 / 裸 follow」→ 静态门禁红；不是靠新测试凑红。

### B. 类级变异体 + 属性/模型测试 + 差分 oracle

- **把 89 张卡压缩成「失败机制 mutant 库」**：例如「删掉 mask」「null guard 改回 `typeof === object`」「去重去掉」「只用 header preset」「重订 history 整组替换」「`indexOf` 不判 -1」等 10–20 个永久 mutant。用现有 `CURATED_MUTANTS` 机制（内存替换、不写盘）在 nightly 跑；选最便宜的 3–5 个进 PR/commit 环。一个 mutant 存活 = 该类守卫已经失效，比再写 10 个实例断言更早报警。
- **属性 / 模型测试扩面**：`fast-check` 已在本仓。优先补：
  - follow 帧序列状态机：history（hasMore true/false）→ event → clean end → 重订 → error / abort / dispose；断言「已累积事件不丢」「pending 不因重订翻转」「abort 不重订」；
  - 方法库操作队列 / defaults store：任意点击/编辑/保存/切换序列后，「用户选择不丢」「旧草稿不派发」「pending 不吞编辑」；
  - markdown / path / 文件名：幂等、roundtrip、`mask` 后不再有围栏标题、Windows/大小写/Unicode 归一后同判；
  - 计数守恒：evidence matrix 的 `cellCount ≤ validCards × topics` 等。
- **差分 oracle**：每个 gate 或 reader 尽量找一个独立 oracle（vendor 真函数 / 另一套简单实现 / 真实磁盘文件），而不是同模块内联样例。`self-referential` 预算 46 不应上调；新测试优先 external/canonical。

### C. Gate 完整性（「谁来验裁判」）

- 每个 gate 的**每个判断分支**至少一个负控；`gates-cases` 的 `CASES` 或 `NO_CASE_GATES` 不允许含糊。
- 三类必测：**缺输入**（missing/empty → 红，不是 warn/skip）、**空语料**（0 文件 → 红）、**自述不可信**（artifact 自己写的 `counts` / `protocol.gates` / `readiness` 不能决定结论）。
- 对 gate 做小型**变异测试**：删掉一个 `if`、把 `>=` 改 `>`、去掉 `mask`、把 `null` guard 去掉；如果 gate 仍绿，说明该分支没被负控。
- **元门禁**：一个测试审计所有 gate 的 case 覆盖（每个 gate 至少 N 个负控 / 分支覆盖表），新 gate 缺 case 直接红。

### D. 变更面路由 + 无主模块

- 用 AST/import 图生成 **source → owner tests / gates** 映射（`tests/INDEX.generated.md` 已有雏形）；pre-commit 只跑 owner tests + `verify` 相关门禁，但必须**完整**：`checks/*.json` → gate 的 owner 边也要枚举对账（BUG-924 类）。
- **无主模块**：改动没有 owner test 的源码文件 → 红，或要求 PR 显式写「为什么不需要测试」并登记为 debt。`doctor/cli.ts` 在第三轮前 0% 覆盖就是样本。
- 新代码变更行/分支覆盖率作为**诊断**（不是全仓百分比红线）；changed-line branch 未覆盖时给出提示或阻断（按风险分级）。

### E. 失败类台账 + DoD + 类清扫

- 在现有 `guard-ledger` / bug 卡的「牵出的失败类」上补一个小字段：**class**（如 `MD-MASK`、`DUAL-READER`、`ASYNC-TERMINAL`、`GATE-SELF-REPORT`、`SCOPE-KEY`、`PARSE-GAP`）。**同一 class 第 2 次出现必须做架构收口；第 3 次必须新增静态/门禁约束**，不再只修实例。
- 简短的 Definition of Done（放在 PR 模板/提交说明，不新增长文）：
  1. 新事实是否有 owner？复用它，别写第二份；
  2. 新 gate / predicate 是否有逐分支负控、缺输入红、自述不可信测试？
  3. 状态机 / 异步是否有终态矩阵（normal / clean end / error / abort / dispose / late frame）？
  4. 新边界 parser 是否加了 negative corpus + 差分 oracle？
  5. P0/P1 修复是否做了同类的消费者清扫（不是只改被点名那行）？
- 评审用「fresh context」只针对高风险面（gate、解析、路径、鉴权、状态机），不要所有 PR 一刀切。

### F. 度量（少而可行动）

- 只看能行动的四个：
  - 同类复发率（同 class 的卡数 / 总卡数）；
  - 新/改动代码的 mutation kill rate（先在 changed lines 上算）；
  - self-referential 资产数（只降不升，已有 46 预算）；
  - 逃逸密度（每千净增行的 P0/P1，已有 escape-rate ledger）。
- 不追：总测试数、全仓覆盖率百分比、门禁数量。

## 5. 外部实践与证据（只列读过的）

- **Google Mutation Testing**（Testing Blog, 2021）：在 diff 上做增量 mutation、每行最多一个 mutant、把「不产生有用测试目标」的 mutant 过滤掉，强调开发者本地工作流与 productive mutant 比例（[testing.googleblog.com/2021/04/mutation-testing.html](https://testing.googleblog.com/2021/04/mutation-testing.html)）。TSE 2022 的 *Practical Mutation Testing at Scale: A view from Google* 报告增量 + 抑制规则把 productive mutant 从 15% 提到 89%（[IEEE TSE](https://www.computer.org/csdl/journal/ts/2022/10/09524503/1wpqGmxSESI)）。
- **Architecture fitness functions**：Martin Fowler 的 *Foreword to Building Evolutionary Architectures* 与 *Governing data products using fitness functions* 把「架构特征」变成自动化、可执行的治理检查（[evo-arch-forward](https://martinfowler.com/articles/evo-arch-forward.html)、[fitness-functions-data-products](https://martinfowler.com/articles/fitness-functions-data-products.html)）。
- **Spotify RapidCheck / property-based testing**：用生成器 + 性质替代手写样例，是「输入空间枚举」的工业实践（[engineering.atspotify.com/2015/06/rapid-check](https://engineering.atspotify.com/2015/06/rapid-check)）。
- **AWS Systems Correctness Practices**（CACM 2025）：在关键服务上用形式/半形式方法与可执行模型，不是对所有代码一刀切（[dl.acm.org/doi/10.1145/3729175](https://dl.acm.org/doi/10.1145/3729175)）。
- **DORA 2024**：change failure rate 与 rework rate 的稳定性度量；关注「改了之后要返工多少」，而不是测试数量（[DORA report](https://dora.dev/research/2024/dora-report/)）。
- 本仓 classics 手册 RE-31 / RE-51 的对应结论：变异/差分/属性/特征测试、测试即数据、三域保护、runner 反证——本建议不新造理论，只把它们落到「commit 时刻」。

## 6. 建议先做的 6 件事（一周内可验证）

1. **静态禁写第一批**：扩 `semantic-guardrails`（或 oxlint）：markdown 节解析只走 mask helper；`follow(` 只走 retry/merge helper；`startsWith('drt_')` 只走 `DRT_DIR_RE`；`.md` 大小写判定只走 `hasMdExtension` / `isEvidenceCardName`；`indexOf` 锚点必须判 `-1`。验收：临时注入一个新消费者 → 门禁红。
2. **消费者闭包测试**：对 4 个最高频事实（mask / follow / bundle root / evidence card）自动枚举 import 图消费者，新增未分类消费者 → 红；已有消费者逐个确认「已接入 helper + 有 owner test」。
3. **类级 mutant 库**：从 89 张卡抽 10–15 个永久 mutant 进 `CURATED_MUTANTS`（先挑 3 个最便宜的进 PR 环），nightly 100% 击杀；每个 mutant 对应一个失败类，不按 BUG 号堆测试。
4. **Gate 负控补全 + 元门禁**：每个 gate 的每个判断分支有 `gates-cases` 负控；缺输入/空语料/自述不可信必红；加一个「gate case 覆盖」自检。
5. **状态机 PBT 扩面**：follow 帧序列 + 方法库队列 + defaults store 三套模型/属性测试（可先用现有 `fast-check` + 现有 fixture），断言不变量而不是固定输出。
6. **变更面路由与无主模块**：修 `checks/*.json` owner 边并补对账；生成 source → owner tests 清单；无 owner test 的改动必须显式登记理由（先 warn，再收紧）。

## 7. 不建议做

- 不做全仓覆盖率百分比硬红线（已有否决件）；覆盖率高不等于 oracle 强。
- 不把「再来三轮探索」当长期质量计划；探索应作为**发现雷达**，每轮必须产出 class-level 资产，而不是只产卡。
- 不再往 AGENTS.md / 文档里堆「请写高质量测试」的散文；能被机械判的进静态规则/测试，不能的用短 checklist。
- 不新增纯文档/元数据 L0 门禁（repo 已有 freeze 纪律），不扩大慢 E2E。
- 不盲目增加测试数；`self-referential` 预算不上调。

## 8. 相关本仓证据

- [docs/testing.md](../../../docs/testing.md) · [质量架构 v2](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) · [classics 预防资产](../../../notes/implemented/testing/2026-12-20-classics-prevention-assets.md)
- 第一轮复盘：`_backlog/_archived/research/classics-batch-retro/2026-12-20-classics-batch-retro.md`
- 第二轮结果：[classics-round2](../../_archived/research/classics-round2/README.md)；第三轮结果：[classics-round3](../../_archived/research/classics-round3/README.md)
- 89 张卡：`_backlog/_archived/fixed_bugs/`（热窗）+ `_backlog/_archived/ledger.json`（冷归档）
- 现有变异目录：`checks/lib/test-infra/mutation-core.ts`（32 个 curated mutants）与 `checks/smoke/mutation.e2e.ts`
- 现有 `self-referential` 预算：`tests/checks/test-infra/asset-ledger.test.ts`
