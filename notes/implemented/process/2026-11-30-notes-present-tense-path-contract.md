# Agent Note: Agent Note 的现在时段是路径合同——历史证据节不读，搬家簿对反引号路径同样兑现

Status: implemented

## Problem

[implemented/AGENTS.md](../AGENTS.md) 早已写明「事实（路径、名称、默认值、机制）随实现同 diff 更新」，
但这条义务没有执行者：`md-links` 只读 Markdown 链接语法，`doc-paths` / `count-free` / `doc-now-only`
把 `notes/` 整树豁免——理由是「notes 是历史层」。于是决定段里用反引号写的事实无人把守。
仓里三次搬家（仓根 → `packages/deep-research-pack/`、`scripts/` → `checks/` + `tools/`、`dev/` → `tools/`）
留下足迹：2026-11-30 体检实测 139 篇活跃 Note 的现在时段有 173 条路径引用落在盘外，
其中 90 条能直接对上 [test-path-redirects.json](../../../checks/test-path-redirects.json) 的搬家簿——
也就是说**簿知道答案，只是没人拿簿去读反引号**。同一根因的另一个切面：两个已退役入口
（`data.entry` 并入 `lifecycle.entry`、`profile-concurrency.entry` 退役）簿里都没登记，
「搬家簿」这个名字只对 Markdown 链接兑现，对反引号路径一直是空头承诺。

## Decision

**Note 的现在时段是路径合同。** `doc-paths` 对 `notes/implemented/**/*.md` 的现在时段生效：
Problem、Decision、bespoke 决策节、Consequences、残余风险——这些节陈述的是「现在是什么」，
与 live 文档同一语法，同受判据。每条内联路径（反引号 / 散文 / 表格 / 围栏路径清单 / HTML href）
必须能在**盘面 ∪ 搬家簿终点**解析：先查盘（仓根 / 文档目录 / vendor / 补扩展名），再沿簿到终点。
搬家未登记与引用失效是同一条红灯，不另立信号。

**历史证据节不读。** `Alternatives considered` / `Testing` / `Verification` / `Deferred` / `Related`
与带日期或记录性质的自定义节（「复核轮（2026-09-25）」「实施记录」）里的路径是当时跑过的证据，
按原样保留——owner 是 [rule/surface Note](../../archived/process/2026-11-30-notes-rule-surface-contract.md) 的
「Evidence 允许保留当时路径与计数」，本决定只把它翻译成可执行形式（`presentTenseLines`）。
证据不追改；围栏内伪装的 `## Verification` 标题不翻转历史态。

**两条原理性放行，各有 owner，不加第三条。** ① 历史节不读（上述）。② 负知识句的宾语不判：
「废除 / 删除 / 已不存在 / 反例 / → 红」这类句子里，路径就是「不在」这件事本身，改准等于篡改负知识。
其余看似例外的形态都归到一条判法：**「文件主张」必须带扩展名**——裸目录、`…` 省略路径、运行区/工作区
前缀、无扩展名且父目录在的 token（DSH 事件名 `tools/post-execute`、门禁边界 `checks/dev`）
都不是文件主张，不进判据；无扩展名且父目录不在且不在簿，照红。

**搬家簿补登与扫描面同 diff。** 退役入口有承接者的登记（`data.entry` → `lifecycle.entry`），
没有承接者的不登记（`profile-concurrency.entry` 由负知识句放行）。簿只对「真有落点」的搬家兑现，
不伪造落点。

## Alternatives considered

- **新立窄门禁 `note-refs`，只扫 Decision 节**：第一轮的做法。输在两点：只扫 Decision 漏掉 Problem 与
  Consequences（它们同样是现在时主张，实测 Consequences 50 条 > Decision 15 条）；且新门禁是「再搬来一个容器」，
  而洞的本质是已有容器（`doc-paths`）的扫描面把 notes 划了出去。
- **扩 `doc-paths` 到 notes 但不带节过滤器**：实测一次报 511 条，其中 390 条在历史节——假红雪崩，
  会逼出「先改历史证据迁就门禁」的反向篡改。
- **不改门禁，写成阶段收口动作（节奏）**：执行者仍是人，「记得去查」正是本仓要退出的形态；
  对方仓的已结卡把这条列为根因（容器搬来了，执行者没搬来）。
- **在 `doc-surface.mjs` 的 `cleanPath` 里统一加词法放行**：会把 live 文档面也放宽（`tools/post-execute`
  在 live 文档里该不该红是另一个问题），牵动 `doc-surface-shapes.test.mjs` 三向对账；
  本决定的范围只是 notes 现在时段，放行留在 notes 子块、按原理分两条，不动共享扫描器。
- **放行规则随红 corpus 逐条加词**：施工中连续三次加词（NEGATION 加「registry 红」、退役根加「无扩展名放行」、
  再加「父目录存在放行」）后停手——再往下就是「把 18 条红一条条放掉」的清单，不是规则。
  收口为两条原理 + 一条文件主张判法。

## Consequences

- **所得**：决定段的内联事实有了执行者；搬家簿对反引号路径兑现；搬家忘了登记簿与引用失效同一条红灯；
  历史证据的边界从散文变成 `presentTenseLines` 的边界测试（纳入/排除形态各一条）。
- **代价**：`doc-paths` 多一个 585 条 token 的扫描面（65 条经簿解析），每次 `pnpm verify` 多跑一段；
  写 Note 时现在时段的路径必须是真路径，不能再写「当时的位置」——要写当时位置就写进历史节或加「原」标历史。
- **节过滤器是启发式**：历史节按闭集标题 + 带日期识别。一篇 Note 若把证据写在无日期的 bespoke 标题下，
  会被当现在时段判——此时应改标题让它落入闭集或带日期，不改门禁迁就语料。
- **残余**：符号（非路径的 camelCase/PascalCase 名）仍不在判据内——第一轮体检有 5 个未解析符号，
  逐条判后 3 个是负知识、2 个已改述；符号漂移目前归人工体检，没有机械面。
  现在时段里 **shell 围栏内的纯路径行**也不读（`presentTenseLines` 跳过围栏行）：2026-11-30 语料实测 0 条，
  是理论边界不是现存漂移；出现真实的该形态引用时再并入，不为它预设判据。

## Verification

- 门禁读数：`node checks/verify/verify.ts --only doc-paths` → 全绿；
  `notes 现在时段 585 条路径 token 经盘面/搬家簿解析（65 条经簿）`。
- 先红后绿：`node checks/smoke/gates.e2e.ts --gate=doc-paths` → 11 个注入案例全部被点名报红，
  含新增两条（`doc-paths-note-present-tense`、`doc-paths-note-retired-unregistered`）；还原后全绿。
  施工中抓到自指教训：注入句含「退役」会被负知识放行——案例注释已记，避免再犯。
- 边界形态：`tests/checks/shared/doc-surface-shapes.test.ts` 新增 `presentTenseLines` 测试——
  五个闭集节 + 带日期节 + 记录节逐条排除，围栏内伪装标题不翻转历史态，围栏后正文继续在读。
- 语料清账：173 条现在时段引用逐条判——90 条经簿解析（不改）、约 60 条改准、其余按裸目录 /
  运行区 / 负知识 / 无扩展名放行；搬家簿补登 `data.entry` 两条；历史节零改动。
- `pnpm verify && pnpm test` 全绿；台账经 `pnpm docs:gen` 刷新。

## Related

- Owner: `checks/verify/gates/a-docs.ts`（`doc-paths` 的 notes 子块）· [doc-surface.mjs](../../../checks/lib/repo/doc-surface.ts)（`presentTenseLines`）
- 来源卡：notes-inline-ref-drift（`_backlog/_archived/settled_issues/2026-11-30-notes-inline-ref-drift.md`）；
  方法借鉴 = 另一仓的已结卡（只借「判据先行 / 核对表 / 假设可被证伪 / 体检要有执行者」，不借结论）。
- 规则边界 owner：[rule/surface Note](../../archived/process/2026-11-30-notes-rule-surface-contract.md)（四存储、Evidence 保留当时路径）。
