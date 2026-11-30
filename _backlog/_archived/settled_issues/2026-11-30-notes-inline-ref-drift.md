---
status: 已结
opened: 2026-11-30
---

# 推敲：notes 存量内联引用漂移——判据、核对表与体检执行者

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是 ｜ 结案：2026-11-30
> 去向：implemented — [Note 现在时段路径合同](../../../notes/implemented/process/2026-11-30-notes-present-tense-path-contract.md)；业务验收：用户（2026-11-30「按这个口径来做」）；技术验收：agent
> 前序：[notes 信噪比计划](2026-11-30-notes-signal-to-noise-program.md) 已结（C1–C6：第三态归零、收件单点化、`note-owner` 138→139 全绿、8 篇归档、153 篇封印）
> 借自：另一个仓的已结卡 `_backlog/_archive/settled_issues/261130-notes-signal-to-noise-remediation.md`（仓外文件，不链；只借方法，不借结论）

**问题与期望结果：** `notes/implemented/` 的决定段仍在用**内联代码**命名事实（路径、符号），而没有任何门禁读它们：`md-links` 只看 Markdown 链接语法；`doc-paths` / `count-free` / `doc-now-only` 把 `notes/` 整树豁免。于是一条已经写进宪章的义务——[implemented/AGENTS.md](../../../notes/implemented/AGENTS.md)「事实（路径、名称、默认值、机制）随实现同 diff 更新」——**没有执行者**。repository 已三次搬家（仓根 → `packages/deep-research-pack/`、`scripts/` → `checks/` + `tools/`、`dev/` → `tools/`），足迹留在 43 篇活跃 Note 的决定段里。

期望：判据先落到「现在时主张 vs 历史证据」这一条可分界上；按表把可机械映射的引用改准；**不为凑指标删决定**；最后由用户拍板要不要让这条判据常驻（门禁或节奏），而不是再引入一套靠人记得的体检。

## 当前情况：读数与缺口

只读体检（2026-11-30，139 篇活跃 `implemented`，`AGENTS.md` 不计；脚本在 `runtime/tmp/notes-audit/`，一次性、不提交，报告不是产物）：

| 口径 | 读数 | 说明 |
|---|---:|---|
| `## Decision` 节内联路径引用 | 226 | 只数反引号里带扩展名且含 `/` 的 token |
| ├ 可唯一映射到现行文件 | **75** | 其中 60 条命中 [test-path-redirects.json](../../../checks/test-path-redirects.json) 的权威搬家簿，15 条靠 basename 唯一映射 |
| ├ 多候选 | 6 | 同名文件多处，须逐条判 |
| ├ 不可解析 | 19 | 含产物相对路径、已删文件、示意写法 |
| ├ 行内带历史标记（原/旧/→/退役/迁） | 30 | 描述沿革，不算漂移 |
| └ 占位/示意（`*` `<` `{` `vN` 等） | 96 | 不是路径主张 |
| 受影响篇数（可映射 + 多候选） | **43 / 139** | 集中在 decision/reason 段，不散落在验证节 |
| `## Decision` 内未解析符号 | 5 篇 / 5 个 | 含 `installCoachComposerStyles`（`styles.ts` 已删） |
| 把 `doc-paths` 判据原样套到 notes | 511 条 | 其中 `## Decision` 121 条；其余 390 条在 Verification 等历史节——证明**不能靠扩大文件集**收口 |
| **S3a 后残余** | **1 + 3 + 4** | 1 可映射（「废除」宾语）/ 3 不可解析（命令片段、忽略规则、负知识）/ 4 符号（3 历史 + 1 已改述）；逐条判定见 §执行记录 |

漂移按族聚成同一种形状：

| 退役根 → 现行根 | 条数 | 例 |
|---|---:|---|
| `tests/checks/*` → `tests/checks/{repo,shared}/*` | 14 | `smoke-contract.test.mjs` → `tests/checks/shared/…` |
| `scripts/lib/*` → `checks/lib/*` | 13 | `protocol-core.mjs` → `checks/lib/gates/…` |
| `tests/pack/*` → `tests/pack/{contract,scripts}/*` 或 `tests/cockpit/*` | 8 | `content-disclosure.spec.mjs` → `tests/pack/contract/…` |
| `src/lib/*` → `packages/deep-research-pack/src/lib/*` | 6 | `run-context.ts` → `…/lib/run/run-context.ts` |
| `scripts/smoke/*` → `checks/smoke/*` | 5 | `client-load.entry.mjs` → `checks/smoke/…` |
| `dev/*` → `tools/{channel,build,record,release}/*` | 7 | `boot-run.sh` → `tools/channel/boot-run.sh` |
| 其余（`scripts/run-gates`、`scripts/dist`、`tests/run`、`tests/cockpit`） | 22 | 同型 |

**根因只有一句：容器搬来了，执行者没搬来。** 本仓的容器比对方多（六道 note 门禁 + 搬家簿 + owner 边 + 封印），缺的恰好是同一块：判据写好了，执行范围把它划了出去。对方用这句话解释自己的三怕；本仓的三道事实门禁对 `notes/` 的整树豁免就是同一个洞的本地形态。

## 借什么、不借什么

| 借鉴项 | 对方的做法 | 本仓用法 |
|---|---|---|
| **他证判据** | 准入门槛是「代码、测试、现有文档解释不了」，不是自证 | 漂移判据 = **在 tracked 树里能不能解析**（搬家簿优先，basename 兜底），不是「读起来像不像旧路径」 |
| **准入先行** | S1 判据先于 S5 重切：重切用的是判据 | S1 先定「现在时主张 / 历史证据 / 占位」三分，再动语料（S3）；否则会改出第三套 |
| **只读核对表先行** | S4 逐段核对表不预设结论，允许 AC 就地改写 | S2 只出表；S3 逐条判；**若大半是历史证据就改判本卡**，不硬凑批次 |
| **假设可被证伪** | 12 篇核对后推翻「需重切」的假设，AC-6 就地修订 | 本卡已预置反证点：读数 511 条里 390 条在历史节——不许把「扩大门禁」当结论 |
| **体检有执行者、报告不是产物** | 阶段收口触发、两种形态、干净也是结果 | S5 给触发点与执行者；S4 的常驻形态交用户拍板，不由 agent 自授 |
| **不借：篇数上限** | 对方 AC 要求活跃 ≤15 篇 | 本仓 `archiving-a-note` 明拒配额（按未来决策价值判）；不引入任何篇数指标 |
| **不借：重做准入** | 对方 S1 重写准入节 | 本仓收件三问已单点化（C2）并有 owner；重做 = 再造一个 home |

## 先决判断：为什么判据（S1）在改语料（S3）之前

1. **改语料要用判据。** 43 篇里每一条要么改成现行路径、要么标成历史、要么删句；三选一必须先用一条可复核的规则分开，否则同一句会被两个人改向两边。
2. **判据的边界已经现成。** [rule/surface Note](../../../notes/implemented/process/2026-11-30-notes-rule-surface-contract.md) 已写「Evidence 允许保留当时路径与计数」——历史证据节豁免不是新发明，是把已生效的边界翻译成可执行形式。
3. **成本不对称。** S1/S2 是读与算，S3 是全语料手术；先做便宜且解锁面大的。
4. **反方向已证伪。** 把 `doc-paths` 直接扩到 `notes/` 会一次报 511 条，其中 390 条是合法历史证据——这正是「先改语料再定判据」会制造的假红。

## 切片计划

### S1 判据：三分法（一次提交，只改文档）

- **现在时主张** = `## Decision` 段（含其后的 bespoke 决策节）里的内联路径/符号，必须能在 tracked 树解析（`git ls-files` + vendor 文件系统；搬家簿优先）。
- **历史证据** = `## Testing` / `## Verification` / `## Consequences` / `## Related` 各节，以及带历史标记（`原` `旧` `曾` `→` `不再` `已删` `退役` `改名` `迁`/`搬`）的行：按原样保留，不追改。
- **占位/示意** = 含 `*` `<` `>` `{` `}` `|` `~` `...` `vN` 或 `./` 相对说明符：不是路径主张，跳过。
- **符号真源** = `packages/` `checks/` `tests/` `tools/` `probes/` `docs/` `.agents/` `vendor/` 的标识符集合；`notes/` 与 `_backlog/` 不能自证。

**完成判据：** 三分法逐条可判，三个真实样本给唯一答案（`scripts/smoke/client-load.entry.mjs` 旧路径 / 「原 `design/10-architecture.md`」历史提及 / `final/readable.md` 产物相对路径）。

### S2 机械体检（只读，已完成第一版）

对 139 篇逐篇出表：篇 / 行 / 节 / 旧 token / 判定档 / 现行目标 / 依据（搬家簿或 basename）。报告不提交，读数进本卡。

**完成判据：** 每一行有档位与依据；无遗漏（226 条 = 75 + 6 + 19 + 30 + 96）。

### S3 按表改语料

- **S3a（本卡执行）**：72 条唯一目标、非相对说明符、非 fixture 的引用改准（38 篇）；逐条以 `现行文件存在` 为验收，不用文件名相似度自证。
- **S3b**：6 条多候选逐条判（同族搬家 vs 同名不同物）；判定写进本卡。
- **S3c**：19 条不可解析逐条判（产物相对路径 / 已删文件 / 示意写法），该删句的删句、该标历史的标历史。
- **S3d**：5 个未解析符号逐条判（确认已改名 → 改准；确认仍在 → 修判据的符号真源）。

**完成判据：** 语料零可映射漂移；多候选/不可解析/符号各有判定行；不删任何独有理由。

### S4 常驻形态（**已定**，2026-11-30：用户要 owner 判断，不要候选菜单）

**决定：把 `doc-paths` 扩到 `notes/implemented` 的现在时段；历史节不读；判据先查搬家簿再查盘。** 不新立门禁、不立节奏动作。四条理由：

1. **判据的天然形状就是「按节」。** `doc-paths` 在 live 文档上已经在做同一件事——读散文/反引号里的路径并要求存在；notes 的唯一差异是还住着 Verification / Testing / Consequences 等历史证据节。正确动作 = 给现有门禁加「notes 现在时段」文件集 + 节过滤器，而不是再造一道只扫 Decision 的窄门禁。511 条反证读数已证：不带节过滤的扩面 = 假红雪崩。
2. **搬家簿已经是本仓的权威，门禁要先查它。** [test-path-redirects.json](../../../checks/test-path-redirects.json) 是三次搬家的权威记录，60/75 条漂移直接命中。`md-links` 为 Markdown 链接查簿，`doc-paths` 当前**不查**（直接 `existsForDoc`），所以反引号里的旧路径没有任何东西读。让 `doc-paths` 查簿 = 让「搬运路径重定向登记簿」这个名字兑现，同时把「搬家忘了登记簿」变成红灯。
3. **这是本仓已付过钱的机制形状。** `note-seal`（一次封存 + 门禁逐篇复算）与 `md-links` 查簿（先例）都是同一形状：**一次清账，门禁复算**；不是周期性人工体检。本卡沿用，不发明新形状。
4. **历史证据的边界要钉死在判据里，不靠人记。** [rule/surface Note](../../../notes/implemented/process/2026-11-30-notes-rule-surface-contract.md) 已写「Evidence 允许保留当时路径与计数」。门禁把它翻译成可执行形式：现在时段的引用**必须可解析（盘或簿）**；历史节的引用**不读**。证据不追改。

**完成判据：** ① `doc-paths` 节过滤器 + 查簿落地；② 现在时段 81 条候选按 S3 口径逐条改准（簿优先 → basename 唯一 → 人工判）；③ `gates.e2e` 先红后绿：向 fixture 的 Decision 段注入旧路径 → 红；还原 → 绿；④ 历史节注入同一旧路径 → 不红（证明节过滤器真的在工作）；⑤ 不做篇数裁剪。

### S5 节奏与执行者（已定：并入 S4，不另立）

执行者 = 门禁本身。搬家簿在每次 `git mv` 时同 diff 登记；门禁红 = 搬家未登记或现在时段引用失效，两者同一条红灯，不再依赖「记得去查」。[triggers.md](../../triggers.md) 那行「notes implemented 只进不出」保留为语义体检触发（归档判断仍是人判），路径事实不再归它管。

## 验收标准

1. **语料先行**：现在时段（`Problem` / `Decision` / bespoke 决策节 / `Consequences` / 残余风险）81 条候选逐条改准或判定豁免；改准目标必须在 tracked 树或搬家簿终 点；历史节零改动；不删任何独有理由。
2. **门禁扩面**：`doc-paths` 对 `notes/implemented/**/*.md` 的现在时段生效，判据 = 现行盘面 ∪ `checks/test-path-redirects.json` 解析终点；历史节（`Alternatives considered` / `Testing` / `Verification` / `Deferred` / `Related` 与带日期证据节）不读；`notes/archived/` 不读（冻结层）。
3. **先红后绿（双向）**：`gates.e2e --gate=doc-paths` 新增两案例——① 向 fixture 的 Decision 段注入不在盘、不在簿的路径 → 红；② 向 Verification 段注入同一路径 → 不红（节过滤器真在工作）；既有 doc-paths 案例全绿。
4. **防空语料**：notes 现在时段扫到的路径 token 低于下限 → 红（范围被收窄即红）。
5. **收尾**：`pnpm verify && pnpm test` 绿；`docs:gen` 刷台账；Note 与卡关闭同变更；卡执行记录与 `git diff --name-status` 对账。
6. **不做篇数裁剪**：139 篇不减。

### 第二轮补判（2026-11-30，按现在时段口径重扫）

第一轮只扫了 `## Decision`，漏了 `## Problem` 与 `## Consequences`——它们同样是现在时主张（Problem 陈述现状，Consequences 陈述代价）。按「排除 Alternatives / Testing / Verification / Deferred / Related 与带日期证据节」口径重扫：**142 条在范围内，81 条为漂移候选**（Decision 15 / Consequences 50 / Problem 6 / 残余风险 8），族与第一轮同型（`scripts/lib` 7、`tests/checks` 6、`dev/research.overlay.yml` 5、`docs/guides` 5、`src/lib` 4、`tests/pack` 4）。这 81 条归 S4 ② 一并改准，不另开 S3。

## 判据形状

- **权威事实**：`git ls-files`（tracked 集）∪ `vendor/dsh/` 文件系统 ∪ `checks/test-path-redirects.json` 的解析终点（`resolveRedirect`，沿链到终点）。
- **读取方**：`checks/lib/repo/doc-surface.mjs` 的 `scanDocument`（路径 token）；新增节过滤 = 对 notes 文件只保留现在时段的行号集合，再喂给同一个 token 流。
- **坏输入**：现在时段 token 在盘上、在 vendor、在簿终点三处都落空 → 红，报 `文件:行 路径 x 不存在（notes 现在时段是路径合同；历史节不读）`。
- **旧形态**：现在时段 81 条在扩面前清零，不设 grandfather；历史节的旧路径不追改、不登记。
- **反证**：`gates.e2e` 两案例（Decision 注入红 / Verification 注入不红）+ 零注入对照组。
- **歧义即红**：簿里 `from` 已在盘上 / `to` 不在盘上 → 既有 `redirect-ledger` 门禁已红，本门禁只消费不重判。

## 风险与仍未取

- **最大风险是「改出第三套」**：把历史句也改成现行路径，等于篡改证据。缓解 = S3b/S3c 逐条读句，不用批量替换处理任何带「原/曾/→」标记的行。
- **basename 映射会撞名**：`final.md`、`oracle.json`、`index.d.ts` 一族已现形；这些一律进 S3b 人工判，不进 S3a 批次。
- **节过滤器是启发式**：历史节按闭集标题识别；一篇 Note 若把证据写在 bespoke 标题下（如「复核轮（2026-09-25）」），靠「带日期」兜底。首轮扩面若出现假红，先看是标题闭集漏项还是语料真的漂移——不改判据迁就语料，只按真实形态补闭集。
- **仍未取**：S2 脚本不提交，意味着下一个人要重写；这是「报告不是产物」的代价，S4 若选 1，须在触发点里写清复跑方式。

## 执行记录

### S2 第一版（2026-11-30，只读）

- 139 篇 → 226 条 Decision 内联路径引用；75 可映射 / 6 多候选 / 19 不可解析 / 30 历史标记 / 96 占位；43 篇受影响。
- 交叉校验：100 条待判里 63 条命中 `checks/test-path-redirects.json`（权威搬家簿），其余走 basename 唯一映射；5 个未解析符号。
- 反证读数：`doc-paths` 判据原样套 notes = 511 条（Decision 121 + 历史节 390）——扩大文件集不是答案。

### S3a（2026-11-30，已执行）

- **72 条 / 38 篇改准**（唯一目标、非相对说明符、非 fixture）：`tests/checks/*` → `tests/checks/{repo,shared,harness,test-infra}/*`、`scripts/lib/*` → `checks/lib/*`、`tests/pack/*` → `tests/pack/{contract,scripts}/*`、`src/lib/*` → `packages/deep-research-pack/src/lib/*`、`scripts/smoke/*` → `checks/smoke/*`、`dev/*` → `tools/{channel,build,record,release}/*`。
- 逐条以「现行文件在 tracked 树」为验收（75 条目标全部先验存在再写）；`node …` 命令前缀保留，只改路径段。
- 复跑：`mappable 75 → 1`（残留 1 条是「废除 …」句的宾语，归历史）；`git diff --stat` = 38 files / 59+59 行。

### S3b 多候选（6 条全部判为豁免，不改）

| 行 | 判定 |
|---|---|
| `../final.md` / `../findings.md` / `../review.md`（reader-final） | run bundle 内相对地址，不是仓内路径 → 豁免 |
| `research-workspace/AGENTS.md`（rerun-version-face） | 运行区工作区文件，不在 tracked 树 → 豁免 |
| `@deepseek-ai/dsh/package.json`（deploy-truth） | 已安装外部包的解析锚 → 豁免 |
| `lib/session-replay.mjs`（session-replay） | 旧 shorthand；S3a 外单独改准为 `checks/lib/analyze/session-replay.mjs` |

### S3c 不可解析（19 条 → 3 条残留，其余按豁免/历史）

| 行 | 判定 |
|---|---|
| `mv final/final.md final.md`（schema-debt） | 命令片段（含空格），不是路径主张 → 豁免 |
| `.claude/settings.local.json`（git-boundary） | 忽略规则宾语，该文件按纪律要求不存在 → 豁免 |
| `final/readable.md` ×3、`request/header.*` ×2、`*.d.ts` 相对 import ×2、`workspace/seed.json`、`runtime/…client-load-latest.json` | 产物/运行区/包内相对写法 → 豁免 |
| `tests/fixtures/markdown-oracle/oracle.json`、`dev/record-markdown-oracle.mjs` | 「废除 …」的宾语 = 负知识，保留 |
| `tests/pack/handbook-surface.mjs`、`template-files.mjs` | 已拆成 `*-helpers.mjs`，改准（同 S3b 尾项） |
| `docs/guides/62-…` / `66-…`、`checks/smoke/cockpit-truth.entry.mjs` | 搬家簿有权威条目，改准 |
| `…/scripts/preflight.mjs`、`…/scripts/scaffold.mjs` | **已判**：D40 S3 删除 launcher/scaffold；`--install-only` 现住 `doctor.mjs`。改指 doctor、删 scaffold 转发句（`project-navigability` §BUG-011） |

### S3d 符号（5 条 → 判 4 留 1 改）

| 符号 | 判定 |
|---|---|
| `sourceHashes`（data-plane） | 「原计划 … 复核发现」= 输掉的方案 → 保留 |
| `installCoachComposerStyles`（native-upgrade） | 「删除 … hack」的宾语 = 删除动作证据 → 保留 |
| `systemTextOf`（snapshots-adoption） | 「由单点 `systemTextOf` 改为 …」= 沿革 → 保留 |
| `FinalContent`（observation-artifact-truth） | 现行代码无此类型；改为「终稿正文/阅读面（`reader`/`audit`）由 `readArtifact` 构造」 |
| `SOURCE_DATE_EPOCH`（plugin-lifecycle） | `market.mjs` 现为 staged 零条目、不再计算 `publishTimestamp`；删去该从句，改述 staged 事实 |

### 判据在施工中补的两条（写回 S1）

1. **历史标记面比预想宽**：除「原/旧/→/退役」外，「原计划」「由 … 改为」「废除/删除/移除 + 宾语」都属历史或负知识，不追改。
2. **豁免面是形状而非路径**：`./` `../`、`final/` `workspace/` `request/` `runtime/` `research-workspace/`、`@scope/`、`*.d.ts`、含空格的命令行、以及 gitignore 规则宾语——它们不是「仓内路径主张」，不该进可解析判据。

### S4 落地（2026-11-30）

- **门禁扩面**：`doc-paths` 新增 notes 现在时段子块；判据住 [`checks/lib/repo/note-paths.mjs`](../../../checks/lib/repo/note-paths.mjs)（`notePathProblems`），节过滤器 `presentTenseLines` 住 [`doc-surface.mjs`](../../../checks/lib/repo/doc-surface.mjs)；`a-docs.mjs` 只留文件集与防空语料（549 行，不超 550 上限）。live 文档与 notes 共用同一个盘面解析器 `pathExistsForDoc`（去重，不是压行）。
- **两条原理性放行**：① 历史证据节不读（owner = rule/surface Note）；② 负知识句宾语不判。「文件主张」判法 = 带扩展名；无扩展名 token 只要求父目录在。施工中曾连续三次加放行词迁就红，停手收口为上述形态——记为对方卡「改出第三套」警告的本仓实例。
- **语料**：用门禁自己的 `scanDocument` 重量 = 173 条（51 篇），比第一轮自写脚本的 81 条多一倍——口径对齐后承认第一轮是窄的。逐条判：90 条经簿解析不改；约 60 条改准（Problem / Consequences 里的 `dev/*`、`scripts/*`、`docs/design/*`、`tests/INDEX`、`docs/guides/68` 等）；其余按裸目录 / 运行区 / 负知识 / 无扩展名放行；`docs/design/30` 改指现行 `docs/contracts/roles.md`。历史节零改动。
- **搬家簿补登**：`scripts/smoke/data.entry.mjs` 与 `checks/smoke/data.entry.mjs` → `lifecycle.entry.mjs`（a8f051a8 吸收）；`profile-concurrency.entry` 无承接者不登记，由负知识句放行。
- **先红后绿**：`gates.e2e --gate=doc-paths` 11 个注入案例全红→全绿，含新增 `doc-paths-note-present-tense`、`doc-paths-note-retired-unregistered`；抓到自指教训——注入句含「退役」会被负知识放行，案例注释已记。`presentTenseLines` 边界测试 5/5（纳入/排除形态各一条，围栏内伪装标题不翻转历史态）。
- **旧 Note 同 diff 更新**：rule/surface Note 四存储表补 `doc-paths`；`implemented/AGENTS.md` 事实同步条款补机械执行者链。
- **读数**：`notes 现在时段 588 条路径 token 经盘面/搬家簿解析（65 条经簿）`。

### 未做（如实）

- 符号（非路径 camelCase/PascalCase）漂移仍无机械面——第一轮 5 个逐条判后 3 个负知识、2 个已改述，留人工体检。
- 对方卡的「篇数上限」不借；139→140 篇不减。

## 下一步

无。卡归档；残余在 Note §Consequences §残余。
