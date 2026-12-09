---
topic: gate-network-benchmark
intent: 用 DSH FAQ 32 的「判定面 / 绕过经济学 / 入口焊死出口敞开」标尺校准本仓 L0 门禁与回归资产，判定可借鉴面与日常入口的真实成本。
---

# 门禁网络对标：FAQ 32 能借的比想象少，我们缺的是「分母」与「刻度」

> 材料性质：一次性对标调研（2026-12-09）。服务两个决定——① 还要不要往门禁网络里加东西；② 日常命令入口的成本是否该改。
> 对标对象：用户本机 `deepseek-harness/_faq_on_digested/32_quality-gates-limits-and-bypass/`（仓外语料，question / answer / 01–04 五篇 + figures）。
> 本仓基线：`96d9c99b`（release 0.4.1），工作树干净。

---

## 0. 结论

**三句话**

1. **FAQ 的诊断我们已经内化，多数轴比 DSH 主仓更严。** 按它自己的「入口焊死 / 出口敞开」标尺，DSH 主仓是 1,732 处抑制标记中 1,541 处零审计；本仓是 **7 处窄抑制、全部带理由、零文件级宽抑制**。这一轴不是「可以借鉴」，是「已经走过并被机械封死」。
2. **真正能借的只有 5 个缺口型动作 + 1 个效率型动作**，其中 3 个是零迁移的单文件量级（理由字段、规则集指纹、自证裁判棘轮）。FAQ 最重的三套「实战设计」（Diff 抑制审计器、空语料守卫封装、准入六问）里，第 1 套在我们这儿是空转（无存量可审），第 2 套是半成品（有 31 处机械断言、无系统判据），第 3 套已经制度化成四账五关。
3. **我们的真问题不是门禁思想，而是两本账没有刻度**：L0 门禁的 PASS 行只说「绿」，不说「看了多少对象」（DSH 盲区①在我们这里的等价物）；验证资产的 `cost` 字段 360 条**全是 `fast-inproc`**（等于没有成本刻度，无法回答「哪条资产在空转」）。

**一句话回答「效率对不对」**：**资产配比对的，入口是错的。** 快层为主、慢层卡预算、发现即下沉，这套是对的；但日常两条命令（`pnpm verify` + `pnpm test`）在本机实测 96–126 秒，其中**真正的检查与测试只占约 39 秒**——其余是 `pnpm` 在巨型 vendor workspace 上的固定起价（`pnpm --version` 单次 5.2 秒）。

**一句话回答用户原来的判断**：「靠 gate + regression test asset 加固」方向正确，但 FAQ 多给了一层——**门禁自己也要有 regression asset 来加固**。这一层我们有（`gates.e2e` 197 个注入案例 + `guard-red-record`），而且做得比 DSH 深（他们把「先红后绿」写成散文，我们写成了门禁）。所以下一步不该是「再加门禁」，而是**给已有门禁补观测面与成本账**。

---

## 1. FAQ 32 的可判定内核（压缩成能判我们的 6 条）

| # | 论题 | 它的判据 | 对本仓的适用性 |
|---|---|---|---|
| 1 | **判定面光谱**（十类，从词法到协议合规） | 每道门只保自己那一段；「全绿」不跨段担保 | 高——但我们的分类轴是**失败类 C1–C12**（先归类再选层），比它的**可判定性轴**更适合「选哪层测」。两轴正交，我们缺它的那一轴（见 §6.4） |
| 2 | **绕过经济学**：约束力 ≈ 修复成本 ÷ 绕过成本 | 分母逼近零时，规则语气无效 | 最高——**但我们的分母已经是「>0 且很贵」**：加一行抑制会同时撞上 `no-wide-suppress` 与 `--report-unused-disable-directives-severity=error` |
| 3 | **入口焊死 / 出口敞开** | 配置指纹 + 基线棘轮 vs 抑制零审计 | 入口**未焊死**（规则集无指纹，见 A1）；出口**已焊死**（见 §2） |
| 4 | **空跑门禁**（`0 aligned, exit=0`） | 扫描型检查必须先断言 `targets.length > 0` | 半内化（见 A3） |
| 5 | **跳过 = 失败**（`skipped` 与 `failed` 等价） | 聚合退出码口径 | **比它严**：`verify` 无 skip 概念，`test-lanes` 全 SKIP → exit 2，`run-silent` 把 `skipped/todo` 判红 |
| 6 | **异源裁判**（禁同生成器自产自销） | 变异测试 / 只读 expected / 人工抽检 | 部分内化：`workspace.expected` 只读 + `--why` 才可重写（这条我们照抄了）；但 48/360 资产是 self-referential 且无上限（见 A4） |

**它的三个「实战设计」在本仓的映射**：

| FAQ 实战 | 我们的对应物 | 判定 |
|---|---|---|
| ① Diff 级抑制审计器（只卡增量） | `no-wide-suppress`（零容忍存量） | **更强，但也更粗**：没有「理由」这一道，且零容忍意味着没有 Diff 层可选（无存量可审） |
| ② 空语料守卫封装 | `checks/AGENTS.md` 散文纪律 + 31 处 `fail()` 级「防空语料」守卫 | **半成品**：纪律在对，机械面只有「各门自发」 |
| ③ 准入六问 / 阻塞权 / 退役 / 度量 | `docs/testing.md` §2.2 五关四账 + `registry.json` 的 `sunset` + `smoke-cost-budget` ratchet + `escape-ledger` | **已经比它完整**（它只有退役论证，我们有带分母的逃逸率台账） |

---

## 2. 逐轴对照：FAQ 基准 vs 本仓实测

| 轴 | DSH 主仓实测（FAQ 供稿） | 本仓实测（2026-12-09） | 判定 |
|---|---|---|---|
| 抑制标记总量 | 1,732 处（`v8 ignore` 1,070 / `oxlint-disable` 373 / `@ts-expect-error` 191 / `jscpd` 98） | **7 处** `oxlint-disable-next-line`，**全部**带 `-- <理由>`；`v8 ignore` / `jscpd` / `ts-ignore` / `ts-nocheck` **各 0** | 已内化（数量级差 2 个） |
| 文件级/宽抑制 | 允许（436 处块注释形态的杠杆效应） | **禁止**（`no-wide-suppress`：块级 `/* *-disable */`、`@ts-nocheck`、`@ts-ignore`、无规则名 next-line 全红） | 更严 |
| 抑制「理由」字段 | 零强制（`@ts-expect-error` 只查 10 字符长度） | **未强制**（只要求规则名；7 处现状 100% 合规 = 零迁移窗口） | **缺口 A2** |
| 失效抑制清理 | `reportUnusedDisableDirectives` 仍是 `warn` | lint 车道已 `--report-unused-disable-directives-severity=error`（`checks`/`tools`/`probes`/`tests`）；`packages/src` 归 `lint:type-aware` | 更严 |
| 规则集防篡改（入口） | `.oxlintrc.json` SHA-256 指纹钉死 89/88/84 三套规则 | **只查配置存在**；`gates.e2e` 有 `pack-lint-missing-config`（删文件才红），**改规则/降级不红** | **缺口 A1（最贵的一个洞）** |
| 存量债务棘轮 | `as unknown` AST 指纹棘轮（只减不增） | 两份基线：`checks/type-escape-baseline.json`（`src/` 非缝层）+ `checks/no-unknown-casts-baseline.json`（tests 树），同一指纹手法 | 已内化且扩到两棵树 |
| 自检案例（先红后绿） | `gates.e2e` 无对应物；靠散文纪律 | **197 个注入案例** + `NO_CASE_GATES` 反向对账 + `guard-red-record` 强制负例留证块 | 更严 |
| 跳过语义 | `skipped` 传染 → exit 1（`run-gates.ts`） | `verify` 无 skip；`run-lane` 全 SKIP → exit 2；`run-silent-core` 把 `skipped/todo` 判红 | 更严 |
| 覆盖率 | `packages/*/*/src` 逐文件 100%，空断言照过 | **故意不设硬红线**：`test:coverage:src` 是 per-file 雷达；变异测试同样未落地（我们换成了 judge 埋雷校准 + 门禁注入案例） | 主动不借（判断正确，见 §5） |
| 异源裁判 | `snapshots/` 的只读 `workspace.expected/`（唯一亮点） | 同款：`replay-workspace.ts` 独立 oracle，重写需 `--update-workspace-expected --why` | 已内化 |
| 自证闭环登记 | 无登记 | `asset-ledger` 自动推导 `oracleType`：canonical 183 / structured 89 / external 40 / **self-referential 48** | 有登记，**无预算**（缺口 A4） |
| 效力账本（哪道门拦过谁） | **完全缺失**（FAQ 盲区③） | `guard-ledger` 619 条：类 → 代表 BUG → 守卫路径 → `oracleType` → `redRecipe`；双向对账 + 悬空号判红 | 已内化 |
| 带分母的度量 | 无 | `escape-ledger`：477 张 BUG 卡 / 1,243 commits = 38.4%，按 P0/P1/P2 与四类归因桶拆解 | 有，**无新鲜度**（缺口 A5） |
| 退役机制 | 归档了一份 Knip 退役论证（人工） | `registry.json` 每条必填 `sunset` + `smoke-cost-budget` 数量 ratchet（ci ≤3 / nightly ≤13 / slow ≤15，只降不升） | 更严（但仅到慢资产；L0 门禁无退役面） |
| 空跑守卫 | **本仓最大盲区**（`verify-skill-invocation-metadata` 空跑半年） | 31 处 `fail()` 级断言 + 多处 `>= N` 下限 + `trackedFiles` 助手把「范围收窄成空集 = 红」做成四件套 | 半内化（缺系统判据，缺口 A3） |
| 成本账（④成本） | 只有「本地要快」的口号 | `registry.json` 有 `cost` 字段，但 **360 条进程内资产全标 `fast-inproc`**；命令入口成本无人测 | **缺口 B1** |

---

## 3. 家底数字（可复算见 §8）

| 维度 | 实测 |
|---|---|
| L0 门禁 | 65 道（`context.gates`），分 6 个域文件；注册面对账 = `gate-ledger-sync` |
| 门禁自测 | 197 个注入案例；结构性不适门禁走 `NO_CASE_GATES` 反向对账 |
| 慢资产 | 30 条（`registry.json`）：`ci` 3 / `nightly` 13 / `dev-only` 14；`slow` 11 条（预算上限 15） |
| 进程内资产 | 360 条（spec 272 / checks 82 / vendor 6），逐条带 `cost` / `uniqueClaim` / `oracleType` / `sunset` |
| 用例数 | `pnpm test` 实测 2,340 + 387 条 |
| 验证资产体量比 | `LOC(tests+checks) / LOC(src)` = **3.22**（93,332 + 54,843 / 45,958） |
| 抑制面 | 源树窄抑制 7 处，全部具名 + 带理由；宽抑制 0 |
| 逃逸率台账 | 3 个月窗口，477 卡 / 1,243 commits = 38.4%；最新窗口 2026-11（距今日 30 天+） |
| 耗时（本机，见 §9 局限） | `node checks/verify/verify.ts` **6.5s** / `pnpm verify` **12.7–16.7s**<br>`vitest run --project spec` **17–21s**、`--project checks` **13–16s** / `pnpm test` **83–109s**<br>`pnpm --version` **5.2s**（= workspace 图加载的固定起价） |

**读法**：`pnpm test` 的两段 vitest 加起来 30–37 秒，但整条命令 83–109 秒。差额不能归给任何一条资产——它是**入口成本**。同理 `pnpm verify` 的 12.7 秒里 6.2 秒是 `pnpm` 起价。这对「资产效率」是个重要区分：**我们在审计错误的对象**。FAQ 的第 ④ 类成本账（本地环内延迟 / CI 增量 / 维护人时）只算到资产头上，从不分开记账「宿主成本」，于是「资产太慢」和「入口太慢」在两可之间永远分不清。

---

## 4. 六个缺口（按 价值 ÷ 成本 排序）

> 每条给：现状 → 为什么值得 → 最小落地 → 红配方（先红）→ 成本 / 风险。
> 「最小落地」只写形状，不写实现——落家序与门禁写法归 `writing-a-gate` 技能。

### A1 · Lint 规则集指纹（入口焊死）— 本次最贵的洞

- **现状**：`pack-lint` 只判两件事——配置文件**存在**、`node_modules/oxlint` 在场。`.oxlintrc.staged.json` 用 `extends` 指向主文件，所以规则集是单一源：顶层 9 条 + 4 个 overrides（`src` 面 92 条 / 维护脚本面 92 条 / tests 追加 10 条 / client 追加 1 条），severity 分布 173 error / 31 off。**把任意一条 `error` 降成 `warn`、或删掉一整条规则，`pnpm verify` 与 `pnpm lint` 都不会红**——oxlint 只会少报，而少报在本仓看不见（抑制是零存量的，所以也没有「被吞掉的告警数」这种替代读数）。
- **为什么值得**：这是 FAQ 唯一一处「入口焊死」而**我们没焊**的地方。它保护的不是某条规则，而是**整个 L0 网络的证明力天花板**：规则集被悄悄放宽后，65 道门禁仍然全绿，而它们此前拦下的那类缺陷会静默回流。且 `guard-ledger` 里大量条目的 `oracleType` 是 `structured`/`canonical`，其中相当一部分的最终裁判就是 oxlint 规则。
- **最小落地**：一道门禁，读配置 → 规范化（overrides 按 `files` 排序、规则名排序、severity 归一成 `0/1/2`、剔 `off`）→ sha256 → 与常量比。DSH 的 `lint-rule-fingerprint` 就是这十几行。指纹常量同 diff 与配置一起改，并在门禁头注写明「改指纹 = 改规则集 = 需在交付里说明」。
- **红配方**：① 把任一 `error` 改 `warn` → 必红；② 删一条规则 → 必红；③ 新增一条规则 → 必红（同时刷新常量）。三条都进 `gates.e2e` 的 `CASES`。
- **成本**：约 80 行（纯函数 + 门禁 + 3 案例），零运行时间。**风险**：会新增一个「改配置要改两处」的摩擦点——但那正是准入点，与 `docs:gen` 的形态同构。

### A2 · 抑制理由强制（出口）— 性价比最高

- **现状**：`no-wide-suppress` 拦「文件级 / 无规则名」，**不拦「无理由」**。全仓 7 处窄抑制 100% 写了 `-- <理由>`，那是人的惯性，不是机制。`reportUnusedDisableDirectives: error` 治的是「没用到的 disable」，与「没理由的 disable」是两个正交面。
- **为什么值得**：这是 FAQ「五条抑制账本规则」里我们唯一没做的一条，也是**把 Agent 的绕过成本从「1 秒」抬到「必须写清为什么」**的唯一廉价手段。零存量意味着：**今天做，迁移量为零**；再晚做，存量就开始积累（存量越多，将来加这条越可能被「历史包袱」挡回去）。
- **最小落地**：`matchWideSuppressLine` 加第三判——剥掉规则名后必须匹配 `-- <非空理由，≥ 12 字>`。理由不判真伪（判不了），只判「有没有、够不够长」。
- **红配方**：① 在 7 处里任删 `-- …` → 必红；② 补一条无理由的窄抑制进 `tests/checks/repo/wide-suppress.test.ts` 的用例表 → 必红。
- **成本**：约 10 行 + 2 个测试用例。**风险**：极低。注意别把 `--` 当成分隔符的通用形态去误咬 `a -- b` 这种合法代码（只作用于 `*-disable` 行）。

### A3 · 分母可见（空语料守卫的系统化）— 唯一需要设计取舍的

- **现状**：纪律在（`checks/AGENTS.md`「一个静默变成空集的检查等于没有」），执行靠各门自发：`fail()` 侧 31 处「防空语料」守卫（分布在五个域，`e-workspace` 域 **0**）；`tests/checks` 侧有 `>= N` 下限。但 **verify 的 PASS 行走廊只有门禁名**，没有「我看过多少对象」；也没有「每道扫描型门禁都必须有下限」的机械判据。这正是 DSH 盲区①的**同型风险**（DSH 是零覆盖、我们是低覆盖或范围悄悄收窄）。
- **为什么值得**：`e-workspace` 的 6 道门禁零下限断言，而它管的正是运行区与产物面（最容易因为 `.gitignore` 变化或 fresh clone 变成空集的地方）。这不是假设——`trackedFiles` 助手的头注就记着「静默跳过曾让误入库漏检到目录迁移才现形」。
- **最小落地，两个方案**：
  - **薄版**：verify 汇总为每道门禁打印 `PASS <gate> · <对象数>`（对象计数由门禁自报，无自报则打 `?`），并在交付前要求「无分母的绿灯必须显式说明」。改动面 = 65 处各补一行自报，成本中、机械判据弱（自报值本身可信度不高）。
  - **验收版**：`gates.e2e` 增设案例类「清空语料 → 必红」，由门禁自带声明（`corpus: [...]`），只对声明了的门禁受检。改动面 = 声明面 + 5–10 个案例，成本中、机械判据强。
- **我倾向**：先做验收版的**窄口径**——只覆盖 5 道高价值扫描门（`doc-paths` / `probe-registry` / `call-surface` / `no-wide-suppress` / `backlog-liveness`），其余挂观察；同时把「报告里出现无分母绿灯 = 交付不合格」写成 `reviewing-a-delivery` 的一句追问（零成本、纯纪律）。
- **红配方**：对受检门禁，把其语料目录改成不存在的路径 → 该门禁必须红；不红即「空跑」，登记为待补。
- **风险**：方案越通用越容易变成新框架（见 §6.1 的 registry 否决），所以**宁窄勿宽**。

### A4 · 自证裁判棘轮（异源裁判）

- **现状**：`asset-ledger` 按 import 闭包自动推导 `oracleType`，48/360（13.3%）是 `self-referential`。`guard-ledger` 侧已经给了紧约束（self-referential 守卫必须 `provisional` + 必须带 `trigger`），但 `asset-ledger` 侧的 48 条**无上限、无 sunset 强制**。
- **为什么值得**：FAQ 最硬的一条原理是「必须靠异源裁判打破同源自证」。我们把它做成了一个**标签**，但没做成**预算**。48 条不是问题，48 条在半年后变成 148 条才是问题——那时「全绿」的证明力已经被悄悄稀释，而没有任何东西会红。
- **最小落地**：`asset-ledger.test` 加一条 ratchet：`self-referential` 计数 ≤ 当前值（只降不升）；新增必须要么 canonical 化（指明替代的外源），要么在台账 `note` 里写明理由。
- **红配方**：把一个现有 spec 改成只引用同模块内联样例 → 推导翻档 → 计数 +1 → 必红。
- **成本**：约 15 行。**风险**：别把它做成「必须 canonical」——`smoke-only` 与纯派生逻辑本来就没有外源，一刀切会逼人编造 canonical 路径（那才是真正的自欺）。

### A5 · 逃逸率台账新鲜度（度量）

- **现状**：台账校验查「单调递增 / 分母为正整数 / 拆解桶求和 = 分子 / 样本卡在场」，**不查新鲜度**。最新窗口 2026-11，距今 30 天+，而台账自己写着「后续每月末续记」。
- **为什么值得**：无分母的统计会骗人，**过期的分母同样会**——一张半年前的台账会被读成「当前逃逸率」。这是「账本」类资产唯一会静默腐烂的方式（内容不腐，时效腐）。
- **最小落地**：`validateEscapeLedger` 增加可选 `now` 注入（默认 `new Date()`），判据「自最新窗口月末起算 ≤ 45 天」。45 天而不是 31 天：月中写半月窗口是合法形态，给一个月的补记余量又不至于让它烂到季度。
- **红配方**：把最后一月改成两月前 → 红。注入 `now` 让测试不依赖真实时钟。
- **成本**：约 12 行。**风险**：会周期性变红（每月一次）——那正是它的作用；文案要给出「补记入口」避免变成噪音。

### B1 · 日常命令入口（效率）— 不是门禁，但比任何一条门禁便宜

- **现状**：本机 `pnpm --version` 单次 5.2 秒（vendor workspace 的 workspace 图加载）；`pnpm verify` 12.7–16.7 秒 vs 直调 `node checks/verify/verify.ts` 6.5 秒；`pnpm test` 83–109 秒，而它的两段 vitest 直接调用只需 30–37 秒——且 `pnpm test` 内部是 `test → test:spec → vitest` 两层嵌套，起价翻倍。
- **为什么值得**：这是 FAQ 第 ④ 类成本账（「没有成本账，门禁早晚因太慢被整体绕过」）在本仓的**真实落点**，而且它影响的是**每轮收尾**（`pnpm test` 是「日常 commit 链」）。一个防守型团队最容易犯的错就是把「慢」归因给测试量，然后去删测试——真正该删的是入口税。
- **最小落地**：`docs/guides/dev-loop.md` 与 `docs/testing.md` §L0 的「最小真检查」给出**等价直调形式**并注明分工：`pnpm` = CI 口径（与 `ci.yml` 逐字一致），直调 = 日常口径。pre-commit 已经是直调（`node checks/verify/verify.ts` + `node tools/test/run-silent.ts`），所以这纯粹是**文档没跟上钩子的实践**。
- **判据**：把实测两个数写进 §L0（**带数字的命令成本是唯一不会腐烂的形式**；纯形容词「秒级」必腐——见 §6.2）。
- **成本**：两处文档 + 一次测量。**风险**：两套入口会漂移。缓解：dev-loop 里把「CI 口径 = pnpm，日常口径 = 直调，两者必须同步改」写成一句，并在 CI 注释指向 dev-loop。

---

## 5. 明确不借（以及为什么不是懒）

| 不借 | 理由 |
|---|---|
| **全量 descriptor registry** | 已有否决件（[gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md)）：按域拆文件 + `--only` + `--gate/--case` + 生成式台账已吃掉痛点；重写 65 道门禁的框架税与漏报风险不对称。**本次数据触发了它的复活条件但不指向它**——见 §6.1 |
| **Diff 级抑制审计器** | 零存量 → 装了空转。这是 FAQ 最漂亮的一段代码，但它解决的是 DSH 的 1,541 处缺口；我们的缺口在别处（理由字段，A2） |
| **覆盖率百分比硬红线** | 我们已按「质量架构 v2」明确否决（per-file 雷达 + 不设盲目百分比），理由与 FAQ 一致（空断言能刷满）。这次没有理由推翻 |
| **变异测试（Stryker）** | 成本高、与现有 197 个门禁注入案例 + judge 埋雷校准在两个窄面重复。若将来 A4 的 self-referential 棘轮顶不住，变异测试是它的**升级说辞**，届时再评估 |
| **双语配对 / 多包发布 / 双端编译面的大仓拓扑** | FAQ 自己划的边界：「值得移植的是准入自证、入口指纹、Diff 抑制审计与独立裁判」——前 1、2、4 我们已在内化或本次补上，第 3 不需要 |
| **Docker 跨平台复现** | 已实测不忠实（`checks/AGENTS.md` 记了三类失真），与本文无关 |

---

## 6. 与既有决策的张力（诚实记账）

### 6.1 gate-registry 否决件的复活条件已被「宿主成本」撞到

那份否决件写的复活条件之一是「暖跑全量 `pnpm verify` 超过 5 秒」。实测：直调 **6.5 秒**、`pnpm verify` **12.7 秒**——**字面成立**。但根因不是门禁结构（仍按 6 域拆分、`--only` 仍生效、65 道门禁的对象数没有暴涨），而是 **pnpm 在巨型 vendor workspace 上的固定起价**（`pnpm --version` 就 5.2 秒）。

**处置建议**：不要因为「6.5 > 5」就去重写注册面。正确动作是**先把宿主成本与门禁成本分开记账**（B1 + 一个按域计时的小实验）。如果分开后「门禁自身」仍超 5 秒（例如 `b-pack` 域 3.35 秒里大部分是 oxlint 起价，那也属于宿主成本），再讨论是否需要更激进的执行模型。**复活条件的措辞本身也该修**——它把两个可分离的成本合并成了一个判据，这是典型的「替身指标缝隙」。

### 6.2 文档写「秒级」，事实是 30–109 秒

`docs/testing.md` §2.1 的回归环出口写着「0/1；秒级」。实测 vitest 两段 30–37 秒、`pnpm test` 83–109 秒。差一个数量级。两种改法都合法（改数、或改入口让数变小），但不能留着——**一句过时的性能承诺会直接摧毁准入谈判**（「你看文档说秒级」），比任何门禁都更容易被绕过。

### 6.3 「资产很硬」与 11 月 95.8% 逃逸率并存

逃逸率台账最新窗口：2026-11 有 432 张 BUG 卡 / 451 commits = **95.8%**（P0 5 / P1 77 / P2 350；归因桶 boundary 176 / parser 185 / sync 66 / mock 5）。台账 note 把它解释为「集中清债的记账口径」，这个解释可能成立。

但**没有人做过「该月逃逸类型 × 守卫覆盖」的对照**，而这正是本文唯一真正值得追的问题：如果那 176 条 `runtime-boundary-gap` 里有相当比例本来该被某道门拦住，那结论不是「资产效率对不对」，而是**「门禁没接上」**——那就该按失败类补，而不是按本文 §4 补元门禁。**在做这个对照之前，§4 的六条都属于「防未来」，不属于「修过去」。**

### 6.4 我们缺 FAQ 的「可判定性轴」

我们的失败类 C1–C12 回答「这是什么病、最低在哪一层能看见」；FAQ 的十阶回答「这件事机器算不算得死」。两者正交且在「选层」时都会用到：C 类告诉我们**去哪层**，可判定性告诉我们**那层能不能给结论**。例如 C1（静默接受）在纯函数层可判定 = 强结论；而「Prompt 写得好不好」无论哪层都不可判定 = 只能换裁判。

现状是这条轴**隐性存在**（`docs/testing.md` 里有「判不了就标未覆盖」「换裁判」的语句），但没有一张表。**建议不新增文档**，而是在下次改 §2.1 的 C 类表时加一列「可判定性（可算死 / 采样代理 / 只能换裁判）」——一行成本，堵住「以为机械绿等于语义绿」。

---

## 7. 建议的决定（供拍板）

| # | 决定 | 我的建议 | 理由 |
|---|---|---|---|
| 1 | A1 规则集指纹 + A2 理由强制 是否直接进 L0 | **建议直接做**，合并为一个变更 | 零迁移、单文件、纯增益；且 A2 越晚做越贵（存量会涨） |
| 2 | A3 空语料守卫选薄版还是验收版 | **建议验收版窄口径**（5 道高价值门 + 报告纪律一句） | 薄版改动 65 处且自报值不可信；验收版机械判据强且窄 |
| 3 | A4 / A5 是否立卡 | 建议立两张 P2 卡 | 两者都是「防止静默腐烂」，不是当前红 |
| 4 | B1 是否改命令入口口径 | **建议改**（文档 + 一次测量），不动脚本 | 纯收益、零风险；且这是「慢」的真实归因 |
| 5 | §6.3 的「11 月逃逸 × 守卫覆盖」对照是否单独立题 | **建议单独立**，优先级高于 1–4 | 它是唯一可能推翻本文优先级排序的证据 |
| 6 | §6.1 复活条件的措辞是否修 | 建议随 B1 同变更修 | 合并判据会持续误触发 |

---

## 8. 复算命令

```sh
# 门禁与案例规模
grep -c "'" checks/verify/context.ts                  # 只是提示：正本读 context.gates
node -e "const p=require('./package.json');console.log(p.scripts.verify)"   # verify 入口
node checks/verify/verify.ts | tail -5               # 全绿行
grep -c "id: '" checks/lib/harness/gates-cases.ts     # 注入案例数

# 抑制面
git grep -n -E 'oxlint-disable|v8 ignore|jscpd:ignore|@ts-(ignore|nocheck|expect-error)' -- '*.ts' '*.tsx' '*.mjs'

# 规则集
node -e "const c=require('./.oxlintrc.json');console.log(Object.keys(c.rules).length, c.overrides.map(o=>[o.files,Object.keys(o.rules).length]))"

# 资产账
node -e "const l=require('./tests/fixtures/asset-ledger/ledger.json');const t={};for(const a of l.assets)t[a.oracleType]=(t[a.oracleType]||0)+1;console.log(l.assets.length,t)"
node -e "const l=require('./tests/fixtures/guard-ledger/ledger.json');console.log(l.bugs.length)"

# 体量比
git ls-files 'packages/deep-research-pack/src/**' | xargs wc -l | tail -1
git ls-files 'tests/**' 'checks/**' | xargs wc -l | tail -1

# 入口成本（同机同会话对比，绝对值不可当基线）
/usr/bin/time -p pnpm --version
/usr/bin/time -p pnpm verify                     # 对比 node checks/verify/verify.ts
/usr/bin/time -p ./node_modules/.bin/vitest run --project spec
/usr/bin/time -p ./node_modules/.bin/vitest run --project checks
/usr/bin/time -p pnpm test
```

---

## 9. 局限与本材料的适用边界

1. **计时是本机 + 沙箱会话内测的**（文件沙箱可能放大进程启动期的 fs 开销）。**可比的是同机同会话的相对差**（pnpm 对直调、冷对暖），绝对值不能当 CI 基线。§4 B1 落文档时必须**在无沙箱环境复测一次**再写数。
2. **FAQ 的 1,732 / 1,541 / 82 个 `verify-*` 等数字是 DSH 主仓某一 commit 的快照**，未在本仓复算（不同仓、不可比）。本文只在自己的仓里复算自己的数。
3. **§4 的六条都是「防未来」**。在 §6.3 的对照做完之前，不能声称「补完这六条资产效率就对了」。
4. **本文不构成实施授权**：A1–A5 / B1 都还是候选，落卡与定性归 `_backlog`，写门禁的判据归 `writing-a-gate`。
