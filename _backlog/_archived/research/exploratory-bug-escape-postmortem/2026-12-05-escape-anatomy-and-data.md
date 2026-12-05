---
topic: 近期探索性缺陷大面积逃逸的实证解剖与量化数据
intent: 用仓库真实提交、缺陷卡、台账与源码扫描数据还原 2026-12-03 至 2026-12-05 共 205 项逃逸缺陷的来源构成、热点分布与六条典型复发链
---

# 近期探索性缺陷大面积逃逸的实证解剖（2026-12-03 ~ 2026-12-05）

> 所有数字均取自 2026-12-05 本地仓库 `git log`、`_backlog/_archived/fixed_bugs/`（含工作树已暂存的 `BUG-595..639` 批）、`tests/fixtures/{asset,guard,escape}-ledger/ledger.json` 与源码静态扫描，每条样本均可回溯到具体 BUG ID、提交或源码行号。

---

## 1. 核心反常现象：2.19× 的测试检查体量，仍漏出 205 处真实缺陷

截至 2026-12-05，本仓的验证与测试资产已经达到极高密度：

| 代码域 | 文件数 | 代码行数（LOC） | 占比 / 备注 |
|---|---:|---:|---|
| **产品代码合计**（`packages/deep-research-pack/{src,scripts}`） | **196** | **40,288** | 基线 `1.00×` |
| └ `src/client`（`.ts/.tsx/.css`） | 116 | 24,651 | 占产品代码 **61.2%** |
| └ `src/lib`（`.ts` 纯核与折叠） | 54 | 11,013 | 占产品代码 27.3% |
| └ `src/` 其余 Host 侧（`index.ts` / `guards` / `defaults` / `startup` / `fetch-fallback`） | 18 | 3,714 | 占产品代码 9.2% |
| └ `scripts/`（`doctor.mjs` 等） | 8 | 910 | 占产品代码 2.3% |
| **测试与验证设施合计**（`tests/` + `checks/`） | **517** | **88,082** | **产品代码的 `2.19×`** |
| └ `tests/cockpit` | 99 | 22,144 | 客户端与纯核回归 |
| └ `tests/run` | 102 | 16,833 | run 门禁 / 通道 / harness |
| └ `tests/checks` | 77 | 8,773 | **测门禁与台账自身** |
| └ `tests/pack` | 43 | 6,376 | pack 契约 / guards / startup |
| └ `tests/contracts` + `tests/vendor` | 13 | 1,362 | 跨面合同与 vendor 兼容 |
| └ `checks/lib` | 136 | 22,092 | 验证/门禁/harness 支撑库 |
| └ `checks/smoke` | 27 | 6,327 | e2e / entry 冒烟壳 |
| └ `checks/verify` | 10 | 2,884 | 62 道 L0 结构门禁 |
| └ `checks/run-gates` | 10 | 1,291 | run bundle 生产审计门 |

此外，仓内还运行着 **62 道 L0 门禁**（`docs/reference/gates-ledger.generated.md`）、**328 份入账测试资产**（2,400+ 用例）、**492 条 `guard-ledger` 守卫**、`oxlint`、`tsc -b` 双半 `typecheck`、`checkJs` 棘轮、`semantic-guardrails` TypeChecker 门、`pre-commit` 分域路由，以及 `ci.yml` + `nightly.yml` 双层 CI。

**然而，带分母的月度缺陷逃逸表呈现出剧烈飙升：**

| 月份 | 提交数（分母） | 新增缺陷卡（分子） | 逃逸比（分子/分母） | P0 / P1 / P2 | 同期背景 |
|---|---:|---:|---:|---|---|
| 2026-09 | 197 | 0（台账按建档口径计 2） | ~1.0% | 0 / 1 / 1 | MS1 框架搭建期 |
| 2026-10 | 595 | 28（含早期卡 43） | 4.7%~7.2% | 0 / 7 / 21 | 首批完整 run 与驾驶舱初建 |
| 2026-11 | 471 | 434 | **92.1%** | 5 / 77 / 352 | Pilot A–D 集中探索 + 观察面审计清债 |
| **2026-12（仅前 5 天）** | **33** | **148**（另含 74 项未拆单卡的 `EXP` 与 6 项 `90ffac42`） | **448.5%**（仅计单卡） | **2 / 80 / 66** | 并行 SBTM 探索 + UI/UX 大改后连续 5 波深探 |

> **关键判读（按 D61 分母纪律）**：12 月前 5 天 448.5% 的数字**不等于**「每提交引入 4.5 个 bug」。它由两个完全不同的机制叠加而成：**（A）高密度探索测试把过去数周静默潜伏的存量债一次性照了出来**；**（B）两个巨型 UI/UX 提交（`2f11b1eb` + `ec8e8462` 合计 +9,252 行）一次性撕开了大量未受契约保护的 DSH 接缝与交互状态空间**。

---

## 2. 六波探索时间线与变更体量对照（2026-12-03 ~ 2026-12-05）

| 日期 | 提交 / 批次 | 性质 | 改动体量（文件 / +行 / -行） | 缺陷数 | 严重级分布 | 说明 |
|---|---|---|---|---:|---|---|
| 12-03 | `0c317108` | **探索波 0（SBTM）** | 156 文件 / +2,700 / -636 | **74**（`EXP-001..074`） | 0 P0 / 43 P1 / 31 P2 | 2 轮 × 7 条无 Key 并行探索，扫高 churn 目录与盲区 |
| 12-03 | `2f11b1eb` | **特性大改 1** | **52 文件 / +2,944 / -213** | — | — | Visual Brief + HTML Slide Deck + Host 标题恢复 |
| 12-04 | `ec8e8462` | **特性大改 2** | **40 文件 / +6,308 / -117** | — | — | 禁 `ui-sidebar` 建研究侧栏薄壳、三段列表、首屏减负 |
| 12-04 | `90ffac42` | **UI 后探索波 1** | 11 文件 / +234 / -61 | **6**（未编号） | 侧栏 UX 即时修 | 紧接 `ec8e8462` 18 分钟后实机探索捕获 |
| 12-04 | `77511f1f` | **UI 后探索波 2** | 51 文件 / +3,965 / -377 | **17**（`BUG-515..531`） | **1 P0** / 9 P1 / 7 P2 | 归档四重断裂、StartCard/Hub 真值、键盘/IME/离页守卫 |
| 12-04 | `3c55da1a` | **UI 后探索波 3** | 79 文件 / +3,939 / -214 | **25**（`BUG-532..556`） | 0 P0 / 10 P1 / 15 P2 | 快捷键与预设隔离、Brief/Deck 双渲染、状态/方法库/冒烟 |
| 12-04 | `36a46f7c` | **UI 后探索波 4** | 118 文件 / +4,981 / -219 | **38**（`BUG-557..594`） | 0 P0 / 10 P1 / 28 P2 | 默认指令死锁、终稿雷达/回执假绿、Plan/Hub/Critic 守卫 |
| 12-05 | 工作树暂存批 | **UI 后探索波 5** | 暂存待提（含 45 卡） | **45**（`BUG-595..639`） | **1 P0** / **44 P1** / 0 P2 | 打包依赖闭包、方法库并发、Host 重入、纯折算、观测流、侧栏 |

**直观反差**：
1. 两个特性提交一次性合入 **+9,252 行**，随后 5 波探索修复（仅计已提交的 4 波，不含工作树第 5 波）就又写了 **+13,119 行**；
2. 令人警醒的**非收敛曲线**：按常识，修复完 Wave 1→2→3 缺陷数应当衰减，但实际数字反而一路爬升：**`6 → 17 → 25 → 38 → 45`**，且第 5 波（`BUG-595..639`）的 **P0+P1 占比高达 100%（1 P0 + 44 P1）**！

---

## 3. 为什么数字越修越多？精确来源拆解（打破单一归因）

按每个缺陷 `fix-evidence.changes` 触及的生产文件（排除 `tests/`、`_backlog/`、`notes/`、`docs/`、`locales/`），精确追溯 `BUG-515..639`（125 项）的代码引入源：

| 批次 | ① 落于 UI/UX 新建文件（`2f11b1eb`/`ec8e8462`） | ② 落于 UI/UX 修改旧文件 | ③ 落于前波修复刚改过的文件（二次回归/剥洋葱） | ④ 落于 UI/UX 完全未碰的既有老模块（存量债） | 合计 |
|---|---:|---:|---:|---:|---:|
| B1（`BUG-515..531`） | 10 | 3 | 0 | 4 | 17 |
| B2（`BUG-532..556`） | 10 | 7 | 1 | 7 | 25 |
| B3（`BUG-557..594`） | 4 | 7 | 9 | 18 | 38 |
| B4（`BUG-595..639`） | 3 | 11 | 14 | 17 | 45 |
| **合计（125 项）** | **27（21.6%）** | **28（22.4%）** | **24（19.2%）** | **46（36.8%）** | **125** |

这个拆解直接推翻了两个浅层判断，并解释了「越探越多」的真正机理：

1. **B1/B2 主要是 UI/UX 大改的直接冲击波（30/42 = 71.4%）**：`ec8e8462` 与 `2f11b1eb` 新建或重改的文件立刻在实机与交互探索中集中爆雷（含 `90ffac42` 共 61/131 = 46.6% 属 UI/UX 直接辐射面）。
2. **B3/B4 暴露出两大隐藏大头：既有存量债（36.8%）+ 修复连锁/剥洋葱（19.2%）**：
   - 当探索范围从新侧栏向外扩到 `method-library`、`defaults`、`health.ts`、`plan-index.ts`、`claims-verdicts.ts`、`checks/lib/gates/*`、`pack-deps.mjs`、`doctor.mjs` 时，发现 **46 处从未被 UI/UX 碰过的老代码**在 2,400+ 绿灯测试下早已藏满真实缺陷；
   - 另有 **24 处**出现在前一波刚修过的文件里，其中既有**真实的修 A 引出 B**（典型如 `BUG-613`：`3c55da1a` 修 `BUG-532/533` 时新写的 `isPanelActive()` 读取了 `vendor/dsh` 中根本不存在的 `layout.activePanelId`），也有**单模块多轮剥洋葱**。

### 高频返修热点文件（`BUG-515..639` 被修改次数 Top 12，不含词典）

| 返修次数 | 生产源文件 | 涉及典型缺陷 | 共性特征 |
|---:|---|---|---|
| **12** | `src/client/research-sidebar-wiring.ts` | `BUG-515/519/526/529/530/532/533/544/551/562/613` 等 | 直接桥接 6+ DSH 客户端服务、大量 `as unknown as` 强转、接管原生快捷键与 `uiWorkspace` |
| **9** | `src/client/ResearchSidebarBrowser.tsx` | `BUG-515/517/518/520/521/525/528/531/547/614` 等 | 替换原生 `WorkspaceBrowser`、承载局部状态机与 Portal 生命期 |
| **8** | `src/client/SidebarBrowserSections.tsx` | `BUG-517/521/525/534/547` 等 | 行交互/A11y 树/焦点/键盘冒泡 |
| **8** | `src/client/ResearchFinalTab.tsx` | `BUG-543/546/563/604/607/626` 等 | 多产物（body/reader/brief/verdicts）并发加载、缓存与中止竞态 |
| **7** | `src/client/SidebarRowMenu.tsx` | `BUG-515/519/525/534` 等 | Portal 菜单、IME 组合态、错误可见性 |
| **6** | `src/client/StartCard.tsx` | `BUG-516/522/527/567/616` 等 | 消费未共享的会话/工作区/归档态、10 处类型强转 |
| **6** | `src/client/ResearchHubPanel.tsx` | `BUG-516/524/539/575/614/615` 等 | 跨工作区绑定、离页守卫、无主归档跳转 |
| **6** | `src/client/research-commands.ts` | `BUG-553/559/560/561/628/629` 等 | 与 Host `/research-defaults` 双端契约对齐、并发刷新 |
| **5** | `src/client/useSidebarSessionActions.ts` | `BUG-515/520/526/552` 等 | 破坏性动作确认、重入锁、展示态 vs 持久态 |
| **5** | `src/client/index.ts` | `BUG-524/544/575` 等 | 全局导航协调与服务接线，8 处 `as unknown as` |
| **5** | `src/lib/run/deck-html.ts` | `BUG-535/538/541/580/587` | 与 `BriefView` 双渲染器漂移、转义安全与钳制 |
| **5** | `src/client/MethodLibraryView.tsx` | `BUG-556/557/595/598/618` | 异步队列、教练会话断流与只读锁竞态 |

---

## 4. 最具解剖价值的六条典型逃逸与复发链

把 205 项缺陷连成因果链后，可以看到**同一批根本机理**反复穿透现有防线：

### 链 1：DSH 边界「代码强转 + 测试手造 Stub」共享幻觉链（全绿假象）
- **`BUG-613`（修前波引入的 P1）**：Batch 2 修 `BUG-532/533` 时在 `research-sidebar-wiring.ts` 写了 `(layout as { activePanelId?: string }).activePanelId`，并在 `research-sidebar.spec.mjs` 手写 mock `layout: { activePanelId: 'research-hub' }`。`pnpm typecheck` 绿、`pnpm test` 绿、`guard-ledger` 标为 `canonical`——但真实 `vendor/dsh` `ILayout` 根本没有 `activePanelId` 属性（正确路径是 `layout.panelInfo.getSnapshot().activePanelId`），生产运行 100% 失效。
- **`BUG-599`（三修未断根）**：`health.ts` 历经 `EXP-023`、`BUG-574` 两轮修复，到 `BUG-599` 才对照 `vendor/dsh/packages/session/session-format-v0-to-v1/src/payload-validation.ts` 发现它一直按手写扁平 mock 解析 `tool/result`，对规范嵌套 `message.content[0].{ type: 'tool-result', isError, content }` 与 `{ name, code }` 全部漏报。
- **`BUG-631` / `BUG-633` / `BUG-634`（Host 真运行时崩溃）**：`2f11b1eb` 上线活会话标题回退时配有 `host-session-titles.spec.mjs` 且全绿；但一挂上真实 `vendor/dsh` `SessionStore` + `SessionTitleService`，`turn/end` 内同步调 `sessionTitle.rename` 100% 触发 `Session.publicationEntry` 重入崩溃并误杀在途 LLM 命名。

### 链 2：P0 打包依赖逃逸链（门禁盲区 + CI 分层断档）
- **`BUG-608`（P0） + `BUG-610`（P1）**：`ec8e8462` 在 `research-sidebar-wiring.ts` 引入 `@deepseek-ai/dsh-client-ui-slots`，未同步更新 `package.json` 的 `peerDependencies` / `dsh.client.inject`。
  - 为什么 `pnpm typecheck` 绿？仓根 monorepo/tsconfig 解析了 `vendor/dsh` 包；
  - 为什么 `pnpm verify` 绿？`pack-manifest` 没跑 `packDepsIssues`，且 `packDepsIssues` 自身（`BUG-610`）漏扫 ESM `lib/*.js` 的静态 `import`；
  - 为什么 Push CI（`ci.yml`）绿？唯一能抓它的 `pack.e2e.mjs` 住在 `nightly.yml` 而不是 `ci.yml`！

### 链 3：接管原生插件缺 Parity 清单链（UI/UX 大爆雷核心）
- `ec8e8462` 禁用原生 `ui-sidebar` 并以 `priority: -1` 覆盖 `sidebar.workspaces`，直接导致原生 `ui-sidebar` + `WorkspaceBrowser` 隐式提供的 12+ 宿主契约一夜断裂：`BUG-515`（P0：无撤销 Toast、无已归档恢复抽屉、在途会话无「停止并归档」确认、归档当前会话陷死空屏并抛 `Session reference is released`）、`BUG-529`（`sidebar.panellist.actions` 声明未渲染）、`BUG-530/532/533`（快捷键同步抓拍/漏 `workspace.add`/绕过 Hub 守卫）、`BUG-517/519/525/534`（A11y `tree`/`treeitem`/键盘冒泡/IME Enter）、`BUG-545/551/562`（`agentPreset: 'lead'` 隔离丢失）。
- 复核原始实施卡 [`_backlog/_archived/settled_issues/2026-12-04-manager-research-sidebar-ux.md`](../../settled_issues/2026-12-04-manager-research-sidebar-ux.md) 可见：全卡只为纯函数 `sidebar-partition.ts` 写了 `## 判据形状`，对被替换的宿主交互面零 Parity 盘点。

### 链 4：跨面板共享状态缺单一 Owner 链（4 波反复撕裂）
- **`selectedWorkspacePath` 4 波 5 修**：局部留在 `ResearchSidebarBrowser` → `BUG-531`（删目录残留幽灵路径）→ `BUG-544`（点新研究忽略选中工作区）→ `BUG-575`（Hub 忽略选中工作区）→ `BUG-614`（删工作区锁死 Hub）→ `BUG-616`（`StartCard` 首次 `inject` 冻结 `null` 跨区泄漏）。
- **Hub 离页守卫 4 波 4 修**：`BUG-524`（侧栏点行绕过）→ `BUG-532`（`session.new`/`fork` 绕过）→ `BUG-533`（`rename`/`archive` 静默吞键）→ `BUG-613`（`isPanelActive` 读错字段致全部快捷键守卫全线失效）。
- **交付态真源 2 波 5 修**：`runs-catalog`、`ResearchHeaderPill`、`useStatusFeed`、`research-turn` 各自判断交付状态 → `BUG-573`、`BUG-582`、`BUG-600`、`BUG-601`、`BUG-621`。

### 链 5：「单模块类级守卫」拦不住兄弟文件同构复发链（48 小时内连环重演）
- **UTF-8 BOM 剥离**：12-03 `EXP-024`（`method-library-write`）+ `EXP-049`（`protocol-audit`）已修并入账 → 48 小时后 12-05 `BUG-605` 在 `artifact-read.ts` / `brief-schema.ts` 重演。
- **`.MD` 大小写敏感**：12-03 `EXP-019`（`guards/policy` + `final-target`）已修 → 12-04 `BUG-586`（`citation-linkify`）重演 → 12-05 `BUG-606`（`artifactPolicyOf` + `CitationHoverLayer`）与 `BUG-611`（`schema-scan` + `evidence-audit`）再次重演。
- **文件锁陈旧接管 TOCTOU 竞态**：12-03 `EXP-055`（`checks/lib/harness/run-lock.mjs`）已修 → 48 小时后 12-05 `BUG-617` 在 `packages/deep-research-pack/src/lib/method-library/method-library-io.ts` 原样重演。
- **工件 `unreadable`/损坏被静默掩盖为 `pending`/`absent`/正常**：`BUG-546`（`BriefView`）→ `BUG-566`（`QualityRadar`）→ `BUG-578`（`ClaimsAuditView`）→ `BUG-590`（`ResearchStatusTab`）→ 24 小时后 `BUG-603`（`useStatusFeed`）、`BUG-604`（`ResearchFinalTab`）、`BUG-623`（`useConfigFeed`）继续重演。

### 链 6：真浏览器与冒烟防线「名存实亡」链
- `client-load.entry.mjs` 调用 `classifyHostHealth`（`checks/lib/harness/host-health.mjs:16-19`）设定 `maxLoadPerCpu: 1.5`。在常规开发机并行桌面/IDE 环境下（实测 `load/cpu = 2.83`），它在 B2、B4 两轮大修复收尾时均触发 `exit 2 NOT-RUN`，而在 `0c317108` 与 B3 根本未跑——等于整个 3 天高危 UI 变动期，本地真浏览器装配门几乎**没有提供有效拦网**。
- `product-boot.entry.mjs`、`cockpit-locale.entry.mjs` 与 `channel-start.e2e.mjs` 均处于 `dev-only`（既不进 Push CI 也不进 Nightly），`ec8e8462` 改版后直接失修变红却无人发现，直到后续探索才立卡 `BUG-536`、`BUG-537`、`BUG-609`。
