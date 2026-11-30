---
status: 等人拍板
opened: 2026-11-30
---

# 推敲：notes 存量内联引用漂移——判据、核对表与体检执行者

> 立卡：2026-11-30 ｜ 状态：等人拍板 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 前序：[notes 信噪比计划](../_archived/settled_issues/2026-11-30-notes-signal-to-noise-program.md) 已结（C1–C6：第三态归零、收件单点化、`note-owner` 138→139 全绿、8 篇归档、153 篇封印）
> 借自：另一个仓的已结卡 `_backlog/_archive/settled_issues/261130-notes-signal-to-noise-remediation.md`（仓外文件，不链；只借方法，不借结论）

**问题与期望结果：** `notes/implemented/` 的决定段仍在用**内联代码**命名事实（路径、符号），而没有任何门禁读它们：`md-links` 只看 Markdown 链接语法；`doc-paths` / `count-free` / `doc-now-only` 把 `notes/` 整树豁免。于是一条已经写进宪章的义务——[implemented/AGENTS.md](../../notes/implemented/AGENTS.md)「事实（路径、名称、默认值、机制）随实现同 diff 更新」——**没有执行者**。repository 已三次搬家（仓根 → `packages/deep-research-pack/`、`scripts/` → `checks/` + `tools/`、`dev/` → `tools/`），足迹留在 43 篇活跃 Note 的决定段里。

期望：判据先落到「现在时主张 vs 历史证据」这一条可分界上；按表把可机械映射的引用改准；**不为凑指标删决定**；最后由用户拍板要不要让这条判据常驻（门禁或节奏），而不是再引入一套靠人记得的体检。

## 当前情况：读数与缺口

只读体检（2026-11-30，139 篇活跃 `implemented`，`AGENTS.md` 不计；脚本在 `runtime/tmp/notes-audit/`，一次性、不提交，报告不是产物）：

| 口径 | 读数 | 说明 |
|---|---:|---|
| `## Decision` 节内联路径引用 | 226 | 只数反引号里带扩展名且含 `/` 的 token |
| ├ 可唯一映射到现行文件 | **75** | 其中 60 条命中 [test-path-redirects.json](../../checks/test-path-redirects.json) 的权威搬家簿，15 条靠 basename 唯一映射 |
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
2. **判据的边界已经现成。** [rule/surface Note](../../notes/implemented/process/2026-11-30-notes-rule-surface-contract.md) 已写「Evidence 允许保留当时路径与计数」——历史证据节豁免不是新发明，是把已生效的边界翻译成可执行形式。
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

### S4 常驻形态（**等人拍板**，触面 = 门禁与验收合同）

三个候选，按代价排序：

1. **不加门禁**：把 S2 脚本作为阶段收口动作，报告贴卡。最省，但执行者仍是人。
2. **新增 `note-refs`（窄门禁）**：只扫 `implemented` 的决策段，判据 = S1，红证据 = 本次 72 条。**推荐**——判据已固定、红 corpus 现成、误报面由三分法兜住。
3. **扩 `doc-paths`**：把 notes 加进文件集并加节过滤器。改动落在共享门禁上，且要教会它「节语义」，代价最大；否决。

**完成判据：** 用户拍板；若选 2，先红后绿 + `gates.e2e` 案例；若选 1，触发点写进 [triggers.md](../triggers.md)。

### S5 节奏与执行者（与 S4 二选一，不重复）

现状触发器 = [triggers.md](../triggers.md)「notes implemented 只进不出 / 机制名检索命中多篇互相矛盾的旧决定时做批量体检」——它是**人类观察**，没有执行者。S5 把它改成可判定的触发：每次批量搬家/rename、每次 pin bump、每次阶段收口后跑一次 S2；报告结论只有四种（保留 / 改准 / 标历史 / 删句），空表也是结论。

**完成判据：** 触发条件具体可见、可复跑；不再依赖「记得去查」。

## 验收标准

1. 三分法在三个真实样本上给唯一答案；S2 表覆盖 226 条、无遗漏。
2. S3a 的 72 条全部改成现行文件（逐条验存在），38 篇的 diff 与本卡清单逐条对账。
3. S3b/S3c/S3d 每条有判定行；不删任何独有理由、备选或后果。
4. 不做篇数裁剪：139 篇不减（S4/S5 不产生归档指标）。
5. S4 由用户拍板；若加门禁，先红后绿 + `gates.e2e` 案例 + `pnpm verify && pnpm test` 绿；不加则 triggers 有可判触发。
6. 报告与 `git diff --name-status` 对账；卡在结局时补执行记录。

## 风险与仍未取

- **最大风险是「改出第三套」**：把历史句也改成现行路径，等于篡改证据。缓解 = S3b/S3c 逐条读句，不用批量替换处理任何带「原/曾/→」标记的行。
- **basename 映射会撞名**：`final.md`、`oracle.json`、`index.d.ts` 一族已现形；这些一律进 S3b 人工判，不进 S3a 批次。
- **门禁可能咬住合法的历史件**：S4 方案 2 的豁免面（历史标记 + 占位 + 相对说明符）仍是启发式；若首轮出现假红，回退到方案 1，不改判据迁就语料。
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

## 下一步

S3 已全部判完（S3a 改 72 条、S3b/S3c/S3d 逐条判，零未判）。**卡停在 S4：** 三个常驻候选（不加门禁 / 窄门禁 `note-refs` / 扩 `doc-paths`）连同本次 72 条红证据交用户拍板；S5 的触发点按拍板结果写进 [triggers.md](../triggers.md)，不再留「靠人记得」的体检。
