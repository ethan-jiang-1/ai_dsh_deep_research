---
status: 已结
opened: 2026-12-04
---

# 推敲：ADR 脉络、全仓统一找法与防漂移闭环（兼容 `vendor/dsh` 原生 SSOT）

> 立卡：2026-12-04 ｜ 状态：已结（2026-12-04，Slice 1–3 全量落地，待用户最终业务签收） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [ADR 脉络、全仓统一找法与 DSH 原生 SSOT Note](../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)（业务验收：用户）

**问题与期望结果：** 当前仓库的长期技术决策脉络存在四重结构性缺口：① [docs/decisions.md](../../../docs/decisions.md) 已达 17,877 / 20,480 B（87.3%），按单调增长表加固定 20 KB 死顶必然反复撞墙，且仅链接 38/127 篇活跃 `implemented` Note 与 1/10 篇 `rejected` Note；② `notes/rejected/` 无入链门禁（4/10 在 `docs/` 零链接，已发生 [2026-09-30-workflow-adoption.md](../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md) 与 [D45](../../../docs/decisions.md#d45) 实质脱节）；③ 根 [AGENTS.md](../../../AGENTS.md) 将 `notes/` 排除在默认搜索外且缺少 `.rgignore` 隔离 `notes/archived/`，全仓缺少一套一致、显眼的 **ADR 标准找法协议**；④ `_backlog/methods/issue-to-note.md` 在卡片于 backlog 内消化（`不做` / `并入已有` / `以后做` / 伴生否决路线）时，未能稳定把有防复犯价值的否决结论吐出到 `notes/rejected/` 或 owning Note，导致负知识沉死在 `_backlog/_archived/`。期望在不破坏 Single Source of Truth（SSOT）、完全兼容 `vendor/dsh` 原生哲学的前提下，用机械门禁 + 合同原地挂链 + 全仓统一找法协议 + backlog 负知识吐出闭环一次治本。

**当前情况：** Slice 1–3 已按验收标准全部落地并沉淀实现 Note [2026-12-04-adr-lineage-dsh-native-ssot.md](../../../notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md)（与 D56 Note 互链）：实际清偿 `note-owner` 检出的全部 6 篇零活 `docs/` 入链否决件（立卡前口径 4/10 仅统计完全无入链，含 2 篇仅连非锚点页共 6 篇），`2026-09-30-workflow-adoption.md` 收窄至主通道编排否决并与 D45 互链（同时更新 `wave-execution-lens-fanout.md` 挂点事实对齐 D47）；将此前 `docs/` 零链接的 13 篇与仅连术语表的 1 篇 `implemented/{architecture,feature}` 核心 Note 全部挂入活合同（35/35 覆盖率 100%）；[docs/README.md](../../../docs/README.md) 压至 5% 预算余量内并完成全仓 8 类入口统一 ADR 三步找法；两轮独立上下文对抗复核检出的全部阻塞与隐患（`docs-consistency` 区段切片防空转、`backlog-liveness.mjs`/`staged-change-pairing.mjs` 升级多目标 `dispositionTargetsOf` 防前置反引号/`#fragment`/伴生否决漏检、`change-scope-route.mjs` 补 `.rgignore` 与 `docs/decisions.md` pre-commit 路由、`workflow-adoption.md` 补齐 `Analyst`、`notes/README.md` 与 `notes/proposed/AGENTS.md` 对齐 `rejected/` 入链要求）均已先红后绿修闭。两轮前期调研见归档目录 [adr-lineage-and-disclosure](../research/adr-lineage-and-disclosure/README.md)。

**未决问题：** 无技术阻塞；真模型探针 `probes/behavior/entry-chain-probe.mjs` 已实跑（会话 `session-ac9b7cbf-a04e-45fc-be5f-9a6e4270e866`），模型在 Q1/Q2/Q3 三问均准确召回语义，仅因探针词面预过滤正则对同义词判红（exit 1），原文留档于 `runtime/smoke-workspace/`，另由独立子代理完成冷启动四入口 ADR 走读复核。

**下一步：** 本卡已同变更归档；交由用户作最终业务验收。

---

## 已知与未决

### 已核验的真实机制事实与上游对齐基线

1. **历史 ADR 与否决边界核对**：
   - 受影响合同与制度：[docs/decisions.md](../../../docs/decisions.md)（[D56](../../../docs/decisions.md#d56) 纯路由化、[D59](../../../docs/decisions.md#d59) 16 文件骨架与最大 2 层深度）、[docs/AGENTS.md](../../../docs/AGENTS.md)、[notes/AGENTS.md](../../../notes/AGENTS.md)、[notes/README.md](../../../notes/README.md)、[docs/policy.md](../../../docs/policy.md)；
   - 关联历史 Note：[2026-11-14-decisions-routing-ledger.md](../../../notes/implemented/process/2026-11-14-decisions-routing-ledger.md)（D56）、[2026-11-27-docs-standard-alignment.md](../../../notes/implemented/process/2026-11-27-docs-standard-alignment.md)（D59）；
   - 上游 `vendor/dsh` 原生基线（`dsh-v0.2.1-rc.5` @ `b830ec950f`，只读权威）：
     - `vendor/dsh/.agents/notes/` 是唯一 ADR 正本（无 `docs/decisions.md`）；
     - `vendor/dsh/AGENTS.md`、`docs/architecture.md`、`docs/subsystems/*.md`、`docs/defensive-patterns/*.md` 原地直链 owning Note；
     - `vendor/dsh/.agents/notes/archived/process/2026-07-19-remove-generated-agent-note-index.md` 明确删除生成式 Note 索引；`2026-06-20-agent-note-classification.md` 否决文件内分类标签；
     - `vendor/dsh/.agents/notes/archived/process/2026-07-04-doc-tiers-and-budgets.md` 明确预算只锁常驻入口，不锁生长型参考面；
     - `vendor/dsh/.agents/notes/implemented/process/2026-07-26-frozen-agent-note-archive.md` + `vendor/dsh/.rgignore`（屏蔽 `/.agents/notes/archived/`）：核心负知识永不按年龄归档，默认搜索只扫活跃 Note。
2. **本仓兼容约束**：
   - 全仓共有 247 处指向 `docs/decisions.md#dN` 的引用（`docs/` 82、`_backlog/` 87、`notes/` 65、`checks/tests/` 4、其余 9）；保留 `<a id="dN"></a>` 在 `docs/decisions.md` 即可零断链；
   - `notes/archived/`（176 篇）已做 sha256 封印（`note-seal`），永不编辑；
   - `docs/decisions.md` 不在 `checks/doc-budgets.json`，其 20 KB 硬顶仅在 [decisions-now.test.mjs](../../../tests/checks/repo/decisions-now.test.mjs)。

### 排除项（本卡不做）

- 不改 `vendor/dsh/` 任何文件（D10）；
- 不修改任何 `notes/archived/` 封印件（`note-seal`）；
- **不新建**平行的 `docs/decisions/<domain>.md` 目录、**不引入**自定义 `Domain:` Note 头部字段、**不新建**生成式 `notes/INDEX.md`（避免 SSOT 双源冲突与上游背离；仅当严准入后 `docs/decisions.md` 仍突破 ~100 条宪法 D 号 / 32 KB 预警线时再重议分域拆文件）。

---

## 方案与取舍

### 核心架构定案：严格 SSOT 三层边界 + 全仓统一 ADR 找法

1. **三层唯一家（零双源）**：
   - **`docs/{architecture,testing,policy}.md` + `docs/contracts/*.md` + 核心 `docs/guides/*.md`**：现行合同/指南 + **域级入口**——原地用极短链接指针挂靠本域核心 `notes/implemented/` 与**全部活跃 `notes/rejected/`**（绝不复述推理正文）。
   - **`notes/{proposed,implemented,rejected}/<class>/*.md`**：**唯一 ADR 正本**（选型理由、`## Alternatives considered`、重启条件、验证实录）；沿用上游 4 行头与树形结构零偏离。
   - **`docs/decisions.md`**：降维为**按 6 域分节的跨切面宪法短锚表**（保留全部 `D1–D65` 锚点零断链；**新决策默认只写 Note + 挂靠合同页，不再新开 D 号**，仅跨多域、需短码高频引用的顶层宪法约束才开新 D 号）。
2. **全仓统一「ADR 三步标准找法协议」**（必须让整个 repo 全部 8 类入口说同一套话）：
   - **① 先读受影响域的合同页**（`docs/contracts/*.md` / `architecture.md` / `testing.md` / `policy.md`），顺手看清该域核心 `implemented/` 与全部 `rejected/` 禁区（免猜关键词，免疫词汇漂移）；
   - **② 扫 `docs/decisions.md` 对应领域小节 + 扫 `notes/rejected/` 目录树**（仅 ~9–10 篇，3 秒全览防撞全局禁区）；
   - **③ 默认范围搜活跃 `notes/`**（仓根 `.rgignore` 自动排除 `/notes/archived/`，历史考古才显式搜 `notes/archived/`）。
3. **`_backlog/methods/issue-to-note.md` 负知识（`rejected`）吐出闭环**：
   - 任何卡在 `_backlog/` 消化关闭前必过「负知识吐出检视」：
     - `不做` 且具防复犯价值 → 必须吐出 `notes/rejected/<class>/YYYY-MM-DD-<topic>.md`（含原方案 / 否决理由 / 重启条件）并**同变更挂入所属活 `docs/` 合同页**；
     - `并入已有` / `以后做` 若实证否决了诱人错路 → 不默认吞进 `none` 沉死归档卡，必须回写进既有 owner Note 的 `## Alternatives considered` 或吐出独立 `notes/rejected/<class>/...` 并挂入所属活 `docs/` 合同页；
     - `现在做` 除把常规备选写入主线 `implemented` Note 的 `## Alternatives considered` 外，对推敲中同时否决的**独立成题、易被单独重提路线**支持拆分吐出伴生 `notes/rejected/<class>/...` 并挂入对应合同页；
     - 同步修正 `issue-to-note.md` 中缺 `<class>/` 段的过时路径示例；`backlog-liveness` 已支持 `并入已有` 卡声明 `> 去向：rejected — [...]` 且由 `staged-change-pairing` 自动校验同暂存提交，无需新增状态字段。

### 三切片推进计划（每片独立先红后绿、独立可提交全绿）

- **Slice 1（地基、`rejected/` 零孤岛闭环与 `decisions.md` 6 域重构）**：
  1. 仓根新增 `.rgignore`（屏蔽 `/notes/archived/`，对齐 `vendor/dsh/.rgignore`）；
  2. 扩展 [c-notes.mjs](../../../checks/verify/gates/c-notes.mjs) 的 `note-owner` 门禁对称覆盖 `notes/rejected/`（强制每篇活跃 `rejected/` 拥有至少一条来自活 `docs/` 的入链）：先在未补链态证红 + 补单测与 `gates.e2e` 负控，再同切片清偿 `2026-09-30-workflow-adoption.md` vs `D45` 并将全部活跃 `notes/rejected/` 挂回对应活 `docs/` 合同页转绿；
  3. 重构 [decisions-now.test.mjs](../../../tests/checks/repo/decisions-now.test.mjs)（支持 `## 已定` 下按 `### <领域>` 多表汇总解析、保留单行字数 ≤100/≤120 与活载体及 D 号连续校验、彻底移除固定 `20 KB` 总字节死顶并更新变异矩阵）+ 原位将 `docs/decisions.md` 按 **6 个领域小节**重排（`总架构与 seam` / `角色与方法论` / `运行态、数据与交付` / `研究驾驶舱` / `验证与评测` / `工程治理与文档`）、清理页首过时 `16KB` 字样并写入 ADR 找法与新 D 号严准入声明 + 在 `_backlog/triggers.md` 登记 `>32 KB`（~100 条活跃宪法 D 号）分域拆分重议触发。
- **Slice 2（全仓 8 处入口统一 ADR 找法、核心 `implemented` 挂链与 `docs-consistency` 守卫）**：
  1. 将 18 篇此前漏出 `docs/` 的 `implemented/{architecture,feature}` 核心 Note 挂回所属 `docs/contracts/*.md` / `architecture.md` / `testing.md` / `policy.md`；逐条核对 9 条仅链 `notes/archived/` 的 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`），确保其仍在生效的核心边界已落在活合同页；
  2. 同步更新根 `AGENTS.md`（搜索范围纳入 `notes/` + ADR 三步找法，≤16 KB）、`docs/README.md`（30 秒表增 ADR 找法行 + 文档地图明示 `notes/`，≤8,192 B）、`docs/AGENTS.md`（明示合同挂链 `implemented`/`rejected` 指针与 D 号准入）、`docs/guides/dev-loop.md`、`docs/policy.md` / `docs/reference/discipline-matrix.md`（核对表述一致）、`_backlog/AGENTS.md` 与 `notes/AGENTS.md`（§取代检查扩至 `rejected/` 复活核销与 `decisions.md`）；
  3. 在 [docs-consistency.test.mjs](../../../tests/checks/repo/docs-consistency.test.mjs) 落地全仓 ADR 找法与 `.rgignore` 防回归守卫（先红后绿）。
- **Slice 3（`_backlog` 推敲与 `issue-to-note` 负知识吐出闭环 + 技能校准 + 毕业 Note）**：
  1. 同步更新 `_backlog/issues/README.md`（开卡骨架增「历史 ADR 与否决核对」提示）、`_backlog/methods/requirements-elicitation.md`（修正第 61 行直指合同页/`decisions.md`/`notes/rejected/`）、`_backlog/methods/requirements-synthesis.md`（对比方案前核对 `rejected/` 重启条件）、`_backlog/methods/issue-to-note.md`（落地四出口负知识 / `rejected` 吐出与合同挂链规则 + `<class>/` 路径修正）；
  2. 同步更新 `.agents/skills/reviewing-a-delivery/SKILL.md`（交付自审补 `rejected/` 边界与重启条件核对）、`.agents/skills/archiving-a-note/SKILL.md`（对齐上游：仍被活跃 D 号/合同页/负知识引用的 Note 不论年龄一律留活跃）；
  3. 交付 `notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md`（互链 D56 Note），同变更归档本卡与调研目录。

### 取舍记录

- **舍弃「新建 `docs/decisions/<domain>.md` 子目录 + 文件内 `Domain:` 头 + 生成式索引」**：与 `vendor/dsh` 原生哲学三处正面冲突（上游已亲手删除生成式 Note 索引并否决文件内分类标签），且在 `docs/contracts/` 与 `notes/` 之间夹出第三层平行域目录造成 SSOT 冲突与三方同步债。
- **舍弃「继续给 `docs/decisions.md` 机械提顶（20 KB → 32 KB → 48 KB）」**：不改变滥发 D 号与平铺流水账，治标不治本。
- **舍弃「直接删除 `docs/decisions.md`」**：破坏全仓 247 处 `#dN` 引用与既有高频短码沟通习惯。

---

## 判据形状

本卡调整/新增三处机械判据，按 D51/D52 逐条锚定：

1. **`note-owner` 扩展至 `notes/rejected/`（`checks/verify/gates/c-notes.mjs`）**
   - **权威事实**：`walkNoteTree(notes)` 返回的 `lifecycle === 'rejected'` 活跃文件集合 + `git ls-files '*.md'` 下活 `docs/`（`docs/architecture.md`、`docs/testing.md`、`docs/policy.md`、`docs/decisions.md`、`docs/contracts/*.md`、`docs/guides/*.md`）围栏/行内代码外的相对 Markdown 链接。
   - **读取方**：L0 verify 门禁 `note-owner`。
   - **坏输入**：
     - 某活跃 `notes/rejected/<class>/*.md` 在上述活 `docs/` 集合中入链数为 `0`（仅 Note 自己出链、或仅被另一篇 Note / `_backlog/` 链接均不算）→ **红**；
     - `notes/rejected/` 目录下出现非法文件或被跳过扫描 → 由 `note-tree` 既有防空/闭集守卫判 **红**；
     - 活 `docs/` 链接了已删除的 `notes/rejected/` 文件 → 由 `md-links` 判 **红**（反向闭环）。
   - **旧形态**：原 `note-owner` 仅扫 `lifecycle === 'implemented'`；本卡保留 `implemented` 既有语义不变，对称新增 `rejected` 活 `docs/` 入链断言，不留旧豁免开关。
   - **反证**：`tests/checks/repo/` 纯函数单测覆盖「0 入链 / 仅自身出链 / 仅 `_backlog/` 链 / 合法 `docs/contracts/` 入链」四态 + `gates.e2e` 注入无入链 `notes/rejected/` 病例先红后绿。

2. **`decisions-now` 多域分表与单行密度判据（`tests/checks/repo/decisions-now.test.mjs`）**
   - **权威事实**：`docs/decisions.md` 的 `## 已定`（支持其下多个 `### <领域>` 子节各自一个 GFM 表）与 `## 已退役` 表 + 盘上文件与入库边界谓词。
   - **读取方**：`validateDecisionsLedger(text, { exists, isTracked })`。
   - **坏输入**：任一子表列数 ≠ 3 / 缺锚点 / D 号重复或缺号 / `max < MIN_LAST_D` / 单行决定 >100 字或路由 >120 字 / 仅链冻结层或不存在文件 / 已定表含日期修订或退役词 / `## 已定` 含引用块横幅 / 表内空行 / 退役行缺 `#dN` 取代者或文件链接 → 全 **红**；彻底移除硬编码 `20 KB` 全文件总字节失败分支（单行密度硬门防膨胀，`>32 KB` 分域拆分重议条件登记至 `_backlog/triggers.md`）。
   - **旧形态**：旧 `tableOf` 仅认 `## 已定` 下唯一连续表且硬卡 `20 KB`；重构后一次性替换，不留双轨兼容分支。
   - **反证**：同文件变异矩阵覆盖多域分表合法基线 + 跨表重号/缺号/孤立管道行/超单行字数/无活载体/缺退役取代者全部判 **红**，且确认合法多表长文件不再因固定 20 KB 总字节误红。

3. **全仓 ADR 找法与 `.rgignore` 守卫（`tests/checks/repo/docs-consistency.test.mjs`）**
   - **权威事实**：仓根 `.rgignore`、`AGENTS.md`、`docs/README.md`、`docs/decisions.md`、`_backlog/AGENTS.md`、`notes/AGENTS.md`。
   - **读取方**：`tests/checks/repo/docs-consistency.test.mjs`（keyless `pnpm test:checks`）。
   - **坏输入**：`.rgignore` 缺席或未排除 `/notes/archived/`；根 `AGENTS.md` 搜索面未含 `notes/`；上述任一入口缺失 ADR / `notes/rejected/` 找法指针 → **红**。
   - **旧形态**：无此守卫，纯靠人工记忆。
   - **反证**：注入缺失 `.rgignore` 或删去任一入口找法行先红后绿（留负例留证块）。

---

## 验收标准

### Slice 1（地基、`rejected/` 零孤岛闭环与 `decisions.md` 6 域重构）

1. 仓根 `.rgignore` 存在且排除 `/notes/archived/`，验证默认 `rg` 扫得到活跃 `notes/{implemented,rejected}/` 且不混入 `notes/archived/`。
2. `note-owner` 扩展覆盖 `notes/rejected/`（必须有活 `docs/` 入链）：未补链前真实咬红现存 4 篇孤立否决件，且注入无入链否决件时 `node checks/smoke/gates.e2e.mjs --gate=note-owner` 真红；同切片清偿 `2026-09-30-workflow-adoption.md` vs `D45` 并将全部活跃 `notes/rejected/` 挂回所属活 `docs/` 合同页后转绿。
3. `decisions-now.test.mjs` 重构完成且全部变异矩阵用例全绿（支持多域分表、单行密度铁律、移除 20 KB 总字节死顶）；`docs/decisions.md` 原位按 6 域分节、页首载明 ADR 找法与新 D 号严准入声明，全仓 247 处 `[D#]` 引用零断裂（`doc-drefs`、`md-anchors`、`install-copies`、`doc-counts`、`entry-chain` 全绿）；`_backlog/triggers.md` 已登记 `>32 KB` 分域拆分重议触发项。

### Slice 2（全仓 8 处入口统一 ADR 找法、核心 `implemented` 挂链与 `docs-consistency` 守卫）

4. 18 篇此前漏出 `docs/` 的 `implemented/{architecture,feature}` 核心 Note 均挂回对应活合同页；9 条仅链 `notes/archived/` 的 D 号（`D4, D9, D14, D15, D17, D21, D22, D23, D27`）核心边界经逐条核验已在活合同面清晰表达。
5. 根 `AGENTS.md`、`docs/README.md`、`docs/AGENTS.md`、`docs/guides/dev-loop.md`、`docs/policy.md` / `docs/reference/discipline-matrix.md`、`_backlog/AGENTS.md`、`notes/AGENTS.md` 均清晰一致地陈述「ADR 三步找法协议」（`notes/AGENTS.md` 含 `rejected/` 复活核销闭环），且全部常驻文档通过 `doc-budgets` 预算门禁（`docs/README.md` ≤ 8,192 B、根 `AGENTS.md` ≤ 16,384 B）。
6. `docs-consistency.test.mjs` 新增全仓 ADR 找法与 `.rgignore` 守卫且经注入回归验证先红后绿。

### Slice 3（`_backlog` 推敲与 `issue-to-note` 负知识吐出闭环 + 技能校准 + 收尾）

7. `_backlog/issues/README.md`、`_backlog/methods/{requirements-elicitation,requirements-synthesis,issue-to-note}.md`、`.agents/skills/{reviewing-a-delivery,archiving-a-note}/SKILL.md` 全部完成更新，其中 `issue-to-note.md` 明确写入「`不做` / `并入已有` / `以后做` / 伴生否决」四类场景的 `rejected` 负知识吐出与合同挂链规则，并修完 `<class>/` 路径示例。
8. 全仓冷启动找法验收（交付自审走读或 `entry-chain` 类检视）：一个零上下文读者从根 `AGENTS.md`、`docs/README.md`、`_backlog/AGENTS.md` 或 `notes/AGENTS.md` 任意入口出发，均可在 ≤ 2 跳内明确知道如何查找任意子系统的“选了什么 + 为何不选别的 + 重启条件”，无需猜关键词。
9. `pnpm verify`（含 `docs:check`、`note-owner`、`doc-budgets`、`doc-drefs`、`md-links`、`md-anchors`、`backlog-liveness`、`archived-note-pointer`）与 `pnpm test` 全量通过（0 fail、0 skipped）。

---

## 关闭条件

- Slice 1–3 全部按验收标准通过并通过 [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md) 跨面语义自审（本卡触及入口链、门禁合同与文档合同，按 `_backlog/AGENTS.md` 必做语义自审并请用户验收）；
- 落成实现 Note `notes/implemented/process/2026-12-04-adr-lineage-dsh-native-ssot.md`（与 [2026-11-14-decisions-routing-ledger.md](../../../notes/implemented/process/2026-11-14-decisions-routing-ledger.md) 互链，记录本决定、为何否决平行 `docs/decisions/` 子目录与生成索引、以及 `>32 KB` / ~100 条宪法 D 号分域拆分的重议条件）；
- 同变更将本卡归档至 `_backlog/_archived/settled_issues/` 并将调研目录 [adr-lineage-and-disclosure](../research/adr-lineage-and-disclosure/README.md) 归档至 `_backlog/_archived/research/`。
