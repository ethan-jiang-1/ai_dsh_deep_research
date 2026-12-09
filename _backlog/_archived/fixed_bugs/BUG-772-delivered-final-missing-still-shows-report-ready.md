---
status: 已修
severity: P1
opened: 2026-12-09
---

# BUG-772：终稿文件已不在盘（bundle 被删/移走）的会话仍亮「报告已就绪」并占「研究报告」书架

> 严重级别：P1｜发现：2026-12-09｜状态：修复就绪 — 根因已证（交付只由 journal present 构成、无可用性验证）；推荐类修 = 把「终稿可用性」收敛成客户端单一事实（该行已被下行终态取代）
> 状态：已修 — 终稿可用性收敛成客户端单一事实（宿主 `workspaceFiles` 三值 available/missing/unknown），胶囊/书架/原生行菜单/首屏最近 Run/状态页同源消费（终稿页签共享同一读面，失败态给「回到会话」出口）；去向：none — 机械 + 契约修复（无持久决定需 Note）；审查：agent 自审 + 独立上下文 Evaluator 对抗复核（2026-12-09，findings 全部处置见文末「自审发现与处置」）（2026-12-09）

## 症状

用户 2026-12-09 15:39 现场：

- 会话「DeepSeek 与 OpenAI 上下文缓存对比研究」出现在左栏「研究报告」书架，行内时间「刚刚」；
- 顶栏胶囊绿点「报告已就绪」；
- 点开右栏「终稿」页签却是「读不到终稿文件（可能已被移动或归档）」。

用户原话：「这个没有终稿的，为什么要显示在这儿呢……应该还是研究中，或者是什么出问题的一个问题下」。

## 复现与证据

复现状态：稳定 — 真实会话 + 纯折算必现（无需真模型）
边界：② 行为

```sh
node --import tsx/esm --input-type=module -e "import { foldResearchRunEvents } from './packages/deep-research-pack/src/lib/events/research-projection.ts'; import { existsSync } from 'node:fs'; const t=1800000000000; const ev=[{type:'tool/call',time:t,data:{turn:1,name:'write',callId:'c1',arguments:{file_path:'drt_gone/question.md'}}},{type:'deliverables/presented',time:t+1,data:{turn:2,callId:'p1',files:[{path:'drt_gone/final/readable-v1.md'}]}}]; const p=foldResearchRunEvents(ev); console.log('projection',JSON.stringify(p),'fileExists',existsSync('drt_gone/final/readable-v1.md'));"
```

实测（2026-12-09）：输出 `phase=delivered` / `fileExists=false` —— 投影只记「present 过」，不验文件是否还在。

真实语料：会话 `session-cf03a459-8f7d-4561-8101-f64a3af5440b`（cwd = `research-workspace`，2014 事件）有 3 次 `deliverables/presented`（2026-11-10T16:46:11Z / 17:09:58Z / 17:10:19Z），目标分别为 `research-workspace/drt_api-context-caching-ds-openai/final/readable-v1.md` 与 `final/v1.md`；两条路径 `existsSync` 均为 false，全仓 `find -name drt_api-context-caching-ds-openai` 无目录（也不在 `_abandoned/`、`archive/`）。全量折叠仍是 `{"slug":"api-context-caching-ds-openai","phase":"delivered","deliveredPath":"drt_api-context-caching-ds-openai/final/readable-v1.md"}`。

唯一诚实面 = 终稿页签（`finalUnreadable`，`brief-status.ts:161` 的 `opened.reason === 'missing'`）。

## 分诊与授权

- 严重级：P1 — 观察面把「文件已不存在」显示成「已就绪」，用户按绿标去读/去转发会落空（点开才发现）；书架的可读承诺被破坏。不阻断研究本身，故非 P0。
- 表面 / 边界：client（`ResearchHeaderPill.tsx`、`ResearchSidebarBrowser.tsx` + `sidebar-partition.ts`、`ResearchFinalTab.tsx`、`useStatusFeed.ts`）/ ② 行为（真实会话 + 纯折算 + JSDOM）
- DSH 不变量：fail-loud（读不到不许说就绪）；One value states one fact（「交付过」≠「文件现在可用」）
- 触及面：none — 包内驾驶舱观察面，不涉入口链/门禁/文档合同
- 授权：自授权（P1 修理型修复）
- 批：none

## 根因（已证）

1. **投影只认事件，不验盘**：`phaseOf` 只要有 `deliveredPath` 就是 `delivered`（`research-projection.ts:138-144`）；`deliveredPath` 由 `deliverables/presented` 置位后永不因文件消失而清除。
2. **胶囊短路了存在性**：`delivery = latestFinalDeliveryForSlug(events, cwd, slug)` 非空即走绿标分支（`ResearchHeaderPill.tsx:146-172`）；磁盘回执扫描只在 `delivery === null` 时才做（`:113-116`），于是 journal present 在场时**根本不读盘**。
3. **书架只看相位**：`classifySidebarSession` 只看 `proj.phase === 'delivered'` 归书架（`sidebar-partition.ts:111-113`），点击 `openSessionFinal` 直开终稿页签（`ResearchSidebarBrowser.tsx:263`）。
4. **终稿页签的事实没有回流**：`loadFinalBundleArtifacts` 失败 → `finalUnreadable`（`research-final/brief-status.ts:161`），只落在该页签内部，胶囊/书架无从得知。
5. **既有修复只覆盖回执路径**：BUG-582（回执损坏假绿）/ BUG-600（悬空回执假绿）把「回执声明的文件必须真实存在」补进了胶囊，但**只对有 `delivered.json` 回执的路径生效**；本场没有回执，走的正是未验的 journal present 路径。

## 牵出的失败类

- 同机制第 3 次（BUG-582 回执损坏假绿；BUG-600 悬空回执假绿）｜处置：**类修** — 把「交付」证据（journal present / `delivered.json` / 盘上文件）收敛成一个**可用性已验证**的事实：`available` / `missing` / `unknown`；胶囊、书架、状态页、终稿页签同源消费，不允许每个面各自只读事件或只读回执。

## 修法（推荐 A，含落地分层）

**A. 客户端统一「终稿可用性」事实（新增纯模块 `src/client/contract/final-availability.ts`）**

1. `probeFinalAvailability(runSource, slug, deliveredPath)`：`openRun` 打开 bundle → 列 `final/` 目录 → 名字命中 = `available`；bundle/文件缺席 = `missing`；读取抛错/超时 = `unknown`（fail-soft：读失败绝不冒充 missing）。只列目录、不读正文。
2. 结果按 `sessionId:slug:deliveredPath:session.updatedAt` 缓存 + TTL；只对 delivered 行探测，并发上限 2–3；会话更新/新 present 时失效。
3. **胶囊**：`delivery` 非空时探测；`missing` → warning 点 + 文案「终稿缺失」，点击进状态页（不进坏页签）；`available` 才绿；`unknown` 保持现状（不新增假绿）。
4. **书架**：`partitionSidebarSessions` 增可选 `finalAvailability` 输入；`missing` 的行**不进「研究报告」**——落「其他对话」并带警示标（若该会话同时在跑/重跑中，按 BUG-771 的 `reopenedAt` 先归「进行中」）；点击该行进会话（附 toast「终稿文件缺失，已打开会话」），不再直开终稿页签。
5. **状态页**：`useStatusFeed` 的 delivered 焦点在 `missing` 时挂横幅；终稿页签保留 `finalUnreadable` 并补「回到会话」入口。
6. **i18n**：`pillFinalMissing` / `pillHoverFinalMissing` / `sidebarNoteFinalMissing` / `finalMissingBanner`（zh+en 同变更，走 `changing-ui-copy`）。

**B. 只修交互路径**（胶囊 + 点击前校验，书架不验）——低成本，但书架继续撒谎，不推荐。
**C. 交付即验**（present 时写回执、之后依赖回执）——只能兜「回执声明的文件不在」，兜不住「交付后被删」，不推荐。

风险与代价：N 行探测的 I/O 与延迟（目录列举 + 缓存 + 并发上限兜底）；「读失败」与「真缺失」必须分开（fail-soft）；书架新增分组/标识会动驾驶舱合同（须补 `docs/contracts/client-ui.md` 与 locale 守卫）。

## 落地分层（owner 决定，2026-12-09）

推荐 A 的方向保留（客户端单一事实 + 同源消费），落地时按 DSH 原生面收口，卡内三处细节做了调整：

1. **探测走 DSH 原生读面，不新造路由**：`probeFinalAvailability(RunSource, deliveredPath)` 复用 `openRun`（D28 位置规则：根 → `archive/` → `_abandoned/`）+ `RunView.version`，其底层就是宿主 `ctx.workspaceFiles`（浏览器侧 `remote.workspaceFiles`）——与 DSH 自己打开 presented 文件所用的权威面同源（`/api/present.open` → `workspaceFiles.stat` → 404 = 文件不可用）。**不是**「列 `final/` 目录再比名字」：一次 stat 即可，也不把「目录里别的终稿」冒充成记录点名的那份。
2. **事实只住一处**：`src/client/contract/final-availability-store.ts`（TTL 60s、在飞去重、并发上限 3、`dispose` 可撤回），`apply.ts` 单点装配；事件投影保持纯 fold，不掺盘面——Host 投影「唯一权威输入 = 已提交会话日志」的合同不被破坏。
3. **缓存键 = `sessionId + deliveredPath`（卡里的 `session.updatedAt` 未采纳）**：`updatedAt` 随任何会话活动变化，进键等于「每聊一句就重探一次」，把观测成本绑到无关事件上；保鲜由 TTL + 状态页/终稿页的「重新检查」（`refresh`）负责。
4. **降级面比卡里多一处**：除书架与胶囊，原生会话行（`sidebar.session.row.leading` / `.hover`）、「…」菜单的「打开研究终稿」与首屏「最近 Run」续接条也消费同一事实（缺盘 → 警示点、菜单项/「打开终稿」不再提供，点击进会话），否则同一会话在不同渲染面下自相矛盾；终稿缺失而降级到「其他对话」的研究行**不进「7 天旧对话整理」**（归档是另一个决定，得由用户显式做）。
5. **不做的**：工作台 `RunsView` 的档案状态与「打开终稿」入口本就由盘面 catalog（`listRuns` + 盘上 `final/` 条目）派生，bundle 不在盘即不列出，无需二次校验；`pending` / `unknown` 一律保持现状（读不到答案 ≠ 缺失，一次通道抖动不许把好报告从书架摘下来）。

## 修复判据

1. delivered 且 bundle/终稿不在盘 → 胶囊不再绿：「终稿缺失」+ warning 点，点击进状态页（不是坏掉的终稿页签）；
2. 同会话不再占「研究报告」书架（落「其他对话」带警示标，或会话在跑时归「进行中」）；点击进会话而非直开坏页签；
3. 负控：终稿在场 → 仍绿「报告已就绪」、点击直开终稿；读失败/超时 → `unknown`，不得报「缺失」，也不得新增假绿；
4. 邻接变体：bundle 整体移入 `_abandoned/`/`archive/`（present 路径带前缀）与单个文件被删两种形态同判据；
5. 守卫：availability 纯函数矩阵（available/missing/unknown × 事件形态）+ 胶囊与书架行各一例 JSDOM；红先绿后。

## 修复关联

- 落地：2026-12-09 同变更（见下节 `## 修复落地`）；改动了 `sidebar-partition` 的入参与书架分组语义，同变更更新 [docs/contracts/client-ui.md §2.1](../../../docs/contracts/client-ui.md)（终稿可用性单一事实条款 + 组件表）与 zh/en 双语（`pillFinalMissing` / `pillHoverFinalMissing` / `sidebarNoteFinalMissing` / `statusFocusFinalMissing` / `statusFinalMissingBanner` / `statusFinalMissingRecheck`，复用既有 `finalBackToChat`）。
- 去向：`none` — 机械 + 契约修复（探测三值语义已写进 client-ui 合同，无新的持久架构决定需要 RFC/Note）。
- 类修核查：BUG-582（回执损坏假绿）/ BUG-600（悬空回执假绿）/ BUG-772（journal present 假绿）= 同一失败类的三种证据源，本次把「交付证据」统一到一条**已验证可用性**的事实上；后续新增任何「报告可用」承诺面必须先消费该事实（client-ui 合同已要求）。

## 修复落地（2026-12-09）

判据逐条取证（keyless，`pnpm test` + `pnpm verify` 全绿）：

1. 胶囊：`tests/cockpit/client/research-bugs-772.spec.ts` 第 1 例 —— 记录在、终稿不在盘 → 「终稿缺失」+ `data-state="warning"` + 点击 `openStatus`，`openFinal` 零调用；
2. 书架：同件第 4 例 —— 该行不在 `[data-sidebar-section="delivered"]`，在「其他对话」里带 `data-research-final="missing"` 警示点，点击 `openSession`（不是 `openSessionFinal`）；首屏「最近 Run」条同判据（`data-recent-final="missing"` + 「终稿缺失」+ 点击进会话）由同件第 6 例钉住；
3. 负控：同件第 2/3/5 例 —— 终稿在场仍「报告已就绪」且直达终稿；读面失败（`unreadable`）不报缺失且不改变既有交互；同分区 pure 矩阵（`tests/cockpit/lib/workspace/sidebar-partition.spec.ts`）钉住 available/pending/unknown 保持书架；
4. 邻接变体：`tests/cockpit/lib/run/final-availability.spec.ts` 用**真实临时目录**取证 —— bundle 整体 `rename` 进 `archive/` 仍 available；单个记录文件被删（同 bundle 其它终稿仍在）判 missing；`_abandoned/` 前缀不豁免在场检查；
5. 守卫矩阵：`probeFinalAvailability` 9 例（available × 根位置/记录自带 `archive/` 前缀/bundle 移动后回找；missing × 目标被删/整包不在/`_abandoned` 前缀；unknown × 抛错·权限·非终稿族）+ `finalAvailabilityKeyOf` 1 例；store 10 例（在飞去重、排队去重、TTL、`refresh` 不打回 pending、并发上限、超时落 `unknown` 且 abort 在飞读面并归还槽位、**已落定结论不被 `unknown` 翻回**、fail-soft、dispose、React 订阅落定通知）。

自审发现与处置（独立上下文 Evaluator，2026-12-09）：

- **反向撒谎路径（已修）**：`missing` 落定后，下一次 TTL 重探若命中一次 `unreadable` 会被写成 `unknown`，而消费面只在 `=== 'missing'` 时降级 → 仪表从警示翻回假绿。修法：store 的落定规则改为「已落定的 `missing`/`available` 不被 `unknown` 覆盖（只刷新保鲜时刻）」，并补「missing → 抖动 → 仍 missing → 文件真回来 → available」守卫。
- **漏一个承诺面（已修）**：首屏「最近 Run」续接条同判据（绿点 + 「打开终稿」），已消费同一事实并补 JSDOM 例；回合尾 `ResearchMilestoneCard` 的「打开终稿」**显式豁免**——它是那一回合的历史记录卡，点击落到带「回到会话」的诚实失败态（合同已写明终稿页签不是该事实的消费者）。
- **成本与有界性（已修）**：`ensure` 新增排队去重（并发满时同一事实不叠第二条探测）；单条探测加超时（缺省 10s，超时 = `unknown` + `abort` 在飞读面 + 归还并发槽），对应卡内「超时 → unknown」判据；超时后会主动取消那次 `workspaceFiles` 请求，不在挂死通道上累积被放弃的 RPC。
- **文案与措辞（已修）**：状态页横幅原先断言「已移至『其他对话』」（归档/重跑会话并不如此）→ 改成永远为真的「不再计入『研究报告』」；新增中性键 `sidebarPhaseFinalMissing` 供标记/悬停使用（不把「点击进入会话」念给不可点的属性）；`client-ui.md` 把终稿页签从「消费面」清单里撤出并补「行菜单/最近 Run」。
- **守卫咬合力（如实记）**：JSDOM 6 例里真正在旧实现上会红的是胶囊例与书架例（与红证「2 failed」一致）；其余是负控/邻接（设计上在旧实现亦绿）。

红证（两处独立注入，均还原）：

- 把 store 的探测结论恒定成 `available`（= 回到「有 present 就亮绿」的旧实现）→ 胶囊例 + 书架例 + 首屏最近 Run 例红（`Tests 3 failed | 3 passed (6)`，exit 1）；
- 把 `stat` 的 `unreadable` 改判成 `missing` → unknown 负控例红（`Tests 1 failed | 5 passed (6)`，exit 1，读失败被说成「文件没了」= 另一头撒谎）；
- 把分区的 `finalAvailability === 'missing'` 分支与旧对话整理豁免一起删掉 → 分区例红（`Tests 1 failed | 7 passed (8)`，exit 1）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-availability.ts",
    "packages/deep-research-pack/src/lib/faces.json",
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/contract/final-availability-store.ts",
    "packages/deep-research-pack/src/client/contract/status-types.ts",
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.module.css",
    "packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/sidebar/ResearchSessionRow.tsx",
    "packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/StatusRecoveryBanners.tsx",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/apply.ts",
    "packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/lib/run/final-availability.spec.ts",
    "tests/cockpit/client/final-availability-store.spec.ts",
    "tests/cockpit/client/research-bugs-772.spec.ts",
    "tests/cockpit/lib/workspace/sidebar-partition.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/INDEX.generated.md",
    "docs/contracts/client-ui.md",
    "docs/reference/cockpit-registry.generated.md",
    "_dist/安装手册.md"
  ],
  "red": {
    "command": "pnpm exec vitest run --project spec tests/cockpit/client/research-bugs-772.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1) | Tests 3 failed | 3 passed (6) —— 探测结论恒为 available（= 回到「有 present 就亮绿」的旧实现）：× 胶囊：终稿文件已不在盘 → 「终稿缺失」+ 警示点，点击进状态页而非坏页签 / × 书架：终稿缺失的行退出「研究报告」，落「其他对话」带警示标，点击进会话 / × 首屏最近 Run 条：终稿缺失的行不提供「打开终稿」，点击进会话"
  },
  "green": {
    "command": "pnpm exec vitest run --project spec tests/cockpit/client/research-bugs-772.spec.ts",
    "exit": 0,
    "output": "Test Files 1 passed (1) | Tests 6 passed (6)"
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-772.spec.ts"
  }
}
```
