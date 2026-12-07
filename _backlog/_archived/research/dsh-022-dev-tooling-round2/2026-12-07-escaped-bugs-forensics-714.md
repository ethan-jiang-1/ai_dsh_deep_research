---
topic: "全量 714 张归档历史缺陷（DSH 0.2.1 与 0.2.2）端到端逃逸解剖与第二轮补漏对账"
intent: "基于 _backlog/_archived/fixed_bugs/ 全量 714 张缺陷卡实盘统计，重点逐张解剖第一轮五件套落地后仍逃逸的 BUG-703..726 与 0.2.1 时代 E2E 专属逃逸簇，为第二轮六件套提供可回溯的缺陷证据底座。"
---

# 全量 714 张归档历史缺陷：端到端逃逸解剖与第二轮对账

> 本篇为 [第二轮主调研报告](2026-12-07-round2-gap-audit-and-shortlist.md) 的取证附卷。数据全部实盘提取自 `_backlog/_archived/fixed_bugs/BUG-*.md`、`docs/reference/escape-rate-ledger.md`、`_backlog/_archived/research/exploratory-bug-escape-postmortem/` 与 `ui-ux-change-bug-prevention/`、`notes/implemented/testing/` 及 `git` 历史，不猜测、不外推。

---

## §1 714 张归档缺陷全景分代账本

实盘扫描 `_backlog/_archived/fixed_bugs/BUG-*.md`：全仓累计已归档有效缺陷卡 **714 张**（编号 `BUG-001`..`BUG-726`，其中 12 个空号 `320–326, 330–332, 337, 339`），按 frontmatter `severity:` 统计为 **10 P0 / 246 P1 / 441 P2 / 17 早期未分级**：

| 时代与波次 | 卡号区间 | 卡数 | P0 / P1 / P2 / 未分级 | 主要来源与性质 |
|---|---|---|---|---|
| **DSH 0.2.1 时代合计** | `BUG-001..BUG-679` | **667** | **8 / 203 / 439 / 17** | 跨 Pilot A–D、run-gates 审计、UI/UX 第 1–4 波探险 |
| ├ 早期实跑与 Pilot A–B | `BUG-001..045` | 45 | 0 / 13 / 32 / 0 | 真实 run / 通道 / 探针操作故障 |
| ├ Pilot C–D 与门禁/解析清债 | `BUG-046..339` | 282 | 0 / 22 / 243 / 17 | 解析器、`run-gates`、`schema-scan`、`docs/verify` 债 |
| ├ P5 run、产物与方法库 | `BUG-340..435` | 96 | 1 / 18 / 77 / 0 | 真实尺寸 `run-context`、`method-library`、文件锁 |
| ├ UI 第 1–2 波 + 运行门/权限 | `BUG-436..514` | 79 | 4 / 44 / 31 / 0 | 生产者-消费者撕裂、HITL/静默区、`fetch-fallback` |
| ├ UI 第 3 波 + 12-03~05 探索 | `BUG-515..639` | 125 | 2 / 73 / 50 / 0 | 取代 `ui-sidebar`/简报/独立 HTML 简报与架构 v2 前夜 |
| └ 质量架构 v2 落地后 UI 第 4 波 | `BUG-640..679` | 40 | 1 / 39 / 0 / 0 | 100% 集中在客户端与共享折算，其中 7/23 为二次回归 |
| **DSH 0.2.2 时代合计** | `BUG-680..BUG-726` | **47** | **2 / 43 / 2 / 0** | `vendor/dsh` 升至 `dsh-v0.2.2-rc.5` 后的暴露 |
| ├ 第一轮改造前（R1–R2 探索） | `BUG-680..702` | 23 | 1 / 20 / 2 / 0 | `ed0c42b8` / `a945a905` / `9221d78f`（0.2.2 壳漂移初暴） |
| ├ **五件套落地后 · R3 探索** | `BUG-703..713` | **11** | **1 / 10 / 0 / 0** | `82c9241a`（`79494da0`+`ff65acae`+`60a73351` 之后） |
| └ **S1–S4 落地后 · R4 探索** | `BUG-714..726` | **13** | **0 / 13 / 0 / 0** | `e88ec035`（`6b5886b7` 之后） |

---

## §2 第一轮落地后仍然逃逸的 24 张卡（`BUG-703..BUG-726`）逐张解剖

> **读法说明**：第一轮「五件套」与 S1–S4 不是无效——`BUG-703 [P0]` 正是 Batch 1 新加的 WS 断连探针在 R3 首次于干净 HEAD 实跑时**直接抓红**的正面战果。但其余 **23 张 P1** 清晰暴露了第一轮未覆盖的结构性盲区。

### 2.1 Round 3（`BUG-703..713`，五件套落地后、`82c9241a` 收口）

| 卡号 | 级 | 所属子系统 | 怎么抓到的 | 根因 | 第一轮五件套为何没在探索前拦住 | 落地后永久守卫 |
|---|---|---|---|---|---|---|
| **BUG-703** | **P0** | `session-stream-store.ts`, `dsh-seam.ts`, `index.ts` | **`client-load.entry.mjs` WS 断连探针** + `explore-all.mjs` | 把 DSH 0.2.2 可重试载体错 `RemoteStreamCarrierError` 当致命错销毁全流，且未接 `connection/reset` | **正面战果**：Batch 1 加了 `verifyDropAndRecover` 但合入前未实跑；R3 一跑即红，立刻抓出 P0（同时说明单测缺载体恢复契约） | `tests/cockpit/client/session-stream-store.spec.mjs` + `client-load.entry.mjs` 实跑绿 |
| **BUG-704** | P1 | `sidebar-partition.ts`, `SidebarRowMenu.tsx` | 真 Chromium（2 个同名工作区） | 自写 `sidebar.workspaces` 只渲染 `ws.title`，漏掉 0.2.2 `ui-workspace` 同名后缀区分 | `assembled-client-boot` 只测自己插件；缺对被取代 `ui-workspace` 的对等测试 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-705** | P1 | `sidebar-partition.ts`, `locales/` | 真 Chromium（按 Session ID 前缀搜索） | `matchesQuery()` 只查 `title` 与 `slug`，漏掉 0.2.2 新增的 `item.id` 搜索 | 缺 `ui-workspace` 对等矩阵；`client-load` 未测侧栏搜索 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-706** | P1 | `SidebarBrowserSections.tsx`, `SidebarRowMenu.tsx` | 真 Chromium（右键会话行无反应） | 菜单 `open` 状态私藏在 `…` 按钮上；行缺 `onContextMenu` 与「复制 Session ID」 | 缺 `contextMenuHook` / `ui-workspace` 右键菜单对等检查 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-707** | P1 | `rightbar-nav.ts`, `ResearchStatusTab.tsx` | 真 Chromium（切到 `graph` 后按 `Meta+Shift+U`） | `revealStatusTab()` 只切页签没发 `{ view: 'overview' }`，把 HITL 横幅困死在图谱背后 | UI 扰动 P1–P5 未测内嵌子视图重入切换 | `tests/cockpit/client/research-bugs-640-656.spec.mjs` |
| **BUG-708** | P1 | `ResearchSidebarBrowser.tsx` | 真 Chromium（默认单工作区 home） | `showWorkspaceBar = items.length > 1` 把唯一挂载「添加工作区」的条整个藏没 | `client-load` 未在 1-工作区基线断言入口可达性 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-709** | P1 | `DefaultsButton.tsx` | 真 Chromium（写未知键锁配置） | `DefaultsPanel` 对 `unknownKeysPresent` 加锁，但 `DefaultsButton` 漏判 `warnings` 返回 `null` | 多消费者未共享同一「配置受阻」谓词 | `tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs` |
| **BUG-710** | P1 | `ResearchFinalTab.tsx`, `FinalToolbar.tsx` | 真 Chromium 375×812 + `SidebarRight` 源码对比 | 忽略 0.2.2 `<768px` `autoFullscreen`，手机宽下渲染死「分屏审查」与重复全屏钮 | `client-load` 未在 `<768px` 视口打开 `ResearchFinalTab` | `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` |
| **BUG-711** | P1 | `team-members.ts`, 3 个 UI 组件 | 0.2.2 能力核查 + 组件单测 | `useStatusFeed` 过滤了 `mode === 'external'` 子代理，但 3 个卡片按钮依然渲染并点死 | 无统一 `canOpenMemberSession` 谓词；能力矩阵未覆 `external` | `tests/cockpit/client/final-studio-r2.spec.mjs` & `status-feed-behavior.spec.mjs` |
| **BUG-712** | P1 | `prefill.ts` + Status/Graph/Evidence 3 页签 | `BUG-699` 同类兄弟扫尾 | `BUG-699` 只改了 `Final` 预填；3 个兄弟页签仍直调裸 `inputActions.insertText` 粘字 | `semantic-guardrails` 没给 `insertText` 设唯一咽喉函数 | `tests/cockpit/client/research-final/prefill.spec.mjs` |
| **BUG-713** | P1 | `ResearchSidebarShell.tsx`, `ResearchSidebarBrowser.tsx` | 0.2.2 侧栏对等检查 + `WheelEvent` | `ResearchSidebarShell` 硬编码 `NOOP_SECTION_SCROLLER`，废掉 0.2.2 滚轮交接 | `assembled-client-boot` 只查槽位注册不测 `hookContext` 滚轮交接 | `tests/cockpit/client/research-sidebar.spec.mjs` |

### 2.2 Round 4（`BUG-714..726`，S1–S4 落地后、`e88ec035` 收口）

| 卡号 | 级 | 所属子系统 | 怎么抓到的 | 根因 | 第一轮五件套 + S1–S4 为何没拦住 | 落地后永久守卫 |
|---|---|---|---|---|---|---|
| **BUG-714** | P1 | `useContainerWidth.ts`, `ResearchFinalTab.tsx` | 真 Chromium `1440×900` 分屏（Tour 2B） | **`BUG-710` 改 A 破 B**：用 `rootWidth < 768` 判紧凑态，导致 1440 分屏下 ~647px 右栏把「分屏审查」钮藏死 | `BUG-710` 单测只测手机/全屏，未测 `1440px` 分屏；`client-load` 未断言非全屏分屏按钮可见 | `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` |
| **BUG-715** | P1 | `rightbar-nav.ts`, `startup.ts` | 真 Chromium（Tour 2D：状态+终稿同栏点分屏） | `focusOrOpenStatusTab` 忽略 `preferNewPane` 早退，且未调 `sidebarRight.split()` 对抗上游同栏去重 | `assembled-client-boot` 用假 `sidebarRight` 桩，不仿真真 `ui-sidebar-right` 同栏去重 | `tests/cockpit/client/research-bugs-640-656.spec.mjs` |
| **BUG-716** | P1 | `rightbar-nav.ts`, 4 个右栏页签 | 真 Chromium DockKit 浮窗（Tour 2C） | 全屏判断没查 0.2.2 `tab.panel?.isFloating`，浮窗里点全屏反手劫持背后停靠栏全屏 | 能力矩阵与 `client-load` 均未建 DockKit `isFloating` 态 | `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` |
| **BUG-717** | P1 | `ResearchFinalTab.tsx`, `brief-status.ts` | 真 Chromium 多版本切 `v1↔v2`（Tour 2F） | 切版本触发重加载 `useEffect` 无条件重置 `view='reader'`，把用户从「核查/Claims」踢回正文 | 扰动 P2 只测全屏重挂未测版本切换；`client-load` 种子缺多版本切换 | `tests/cockpit/client/research-final/final-studio-sub.spec.mjs` |
| **BUG-718** | P1 | `SidebarBrowserSections.tsx`, `SidebarRowMenu.tsx` | 真 Chromium 右键 + 键盘 `ArrowDown`（Tour 2B） | **`BUG-706` 改半截**：丢了 `(clientX, clientY)`、`anchorPoint`、`contextual`、`autoFocus`，且归档行缺 `role="treeitem"` | `BUG-706` JSDOM 测试未检坐标与键盘焦点进菜单；无 A11y treeitem 巡检 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-719** | P1 | `research-shortcuts.ts`, `rightbar-nav.ts` | 真 Chromium 在工作台内按 `Meta+Shift+U/G` | DSH `ui-sidebar-right` 在打开全局 `main` 面板时清空 `mounted`，导致快捷键误判无活跃会话 | 能力矩阵 ① 只测 `panel-open` 下侧栏快捷键，未按真实 `mounted=undefined` 测 U/G | `tests/cockpit/client/research-commands-shortcuts.spec.mjs` & `browser-plugin.spec.mjs` |
| **BUG-720** | P1 | `ResearchSidebarShell.module.css` | 真 Chromium `390×844` 抽屉 + `auditDomGeometry` | `.newResearchShortcut` 占 38px + `100cqw` + 缺常驻 `overflow: hidden` 导致 38px 水平溢出 | **`client-load.entry.mjs` 已有 `auditDomGeometry`，但从未对 `390px` 侧栏抽屉跑过** | `tests/cockpit/client/research-sidebar.spec.mjs`（※退回 CSS 源码校验，未接入 `client-load`） |
| **BUG-721** | P1 | `keys.ts`, `research-sidebar-wiring.ts` | 0.2.2 上游 `ui-sidebar` 源码逐行对照 | **`BUG-688` 漏项**：漏接 `sidebar.panel.icon` factory 槽、`sidebar.session.action` HOC 槽与 `useRemoteAccess('session/create')` | 缺针对被取代插件的 `CLIENT_SLOT_API` 对等守卫及 `StaticRemoteAccess` 测试 | `tests/cockpit/client/research-sidebar.spec.mjs` |
| **BUG-722** | P1 | `research-commands.ts`, `locales/` | 真 Chromium（Tour 2E `/research-defaults`） | **`BUG-709` 漏掉的第三个兄弟**：斜杠命令忽略锁定态警告，直接抛英文原始 wire 错误 | 三处 defaults 消费端缺共享锁态契约；`client-load` 未测锁态下命令菜单 | `tests/cockpit/client/research-commands-shortcuts.spec.mjs` |
| **BUG-723** | P1 | `ResearchFinalTab.module.css`, `status.module.css` | 真 Chromium 对终稿/状态跑 `auditDomGeometry` | 3 处行内按钮裸 `padding: 0/1px` 无 `inline-flex`/`min-height`，仅 `16–17px < 18px` | **`client-load.entry.mjs` 已有 `auditDomGeometry`，但从未对终稿和状态页签跑过** | `tests/cockpit/client/research-final/final-studio-sub.spec.mjs`（※退回 CSS 源码校验，未接入 `client-load`） |
| **BUG-724** | P1 | `styles.ts` + 8 个 `.module.css` | 真 Chromium 明/暗双主题 Porter-Duff 对比度实测 | 8 个模块把 `--dsw-alias-label-caption` (`2.13`) / `success-primary` (`2.28`) / `warn-label` (`2.67–2.79`) 直接当白底文字色 | **`evaluateContrastIssues` 只跑在独立 HTML 简报 `@media print`，从未跑在活 DOM 明/暗主题** | `tests/cockpit/client/browser-plugin.spec.mjs`（※活 DOM 明/暗对比度未接入 `client-load`） |
| **BUG-725** | P1 | `coach.tsx`, `styles.ts` | 真 Chromium（Tour 2G）+ 上游源码核对 | **`BUG-692` 漏掉的兄弟 Portal**：`MethodCoachPortal` 漏 `data-window-drag-exclude=""`，样式漏隐 0.2.2 `[data-process-activity="context"]` | **`auditWindowDragRegions` 只在 `blank-hero` 跑，从未覆盖 Hub / Coach Portal / Final** | `tests/cockpit/client/method-library/coach-panel.spec.mjs` |
| **BUG-726** | P1 | `dsh-seam.ts`, `ResearchMilestoneCard.tsx` | `BUG-653/672` 同类兄弟扫尾 | `ResearchMilestoneCard` 把原始子代理 `props.sessionId` 传给 `openFinal` 而非父会话与 `expectedSessionId` | `semantic-guardrails` 未强约束 `openFinal`/`openEvidence` 必须经过 `useObservedSessionId` | `tests/cockpit/client/research-turn.spec.mjs` |

### 2.3 R3 / R4 暴露的 6 个结构性漏洞簇与退化警报

从上面 24 张卡可精确归纳为 **6 个高浓缩结构簇**：
- **C1 · 被取代上游插件的对等漂移**（6 张：`704, 705, 706, 713, 718, 721`；全 0.2.2 共 12 张）；
- **C2 · 仓库已有物理神谕却作用域过窄**（4 张：`720, 723, 724, 725`）；
- **C3 · DSH 0.2.2 新运行态原语未入矩阵**（5 张：`703[P0], 710, 711, 715, 716`）；
- **C4 · 缺咽喉点导致「改了 A 漏了兄弟 B/C」**（5 张：`709, 712, 722, 725, 726`）；
- **C5 · 多模式导航/快捷键上下文/React 副作用状态陷阱**（5 张：`707, 708, 714, 717, 719`）；
- **C6 · 点状修补引发二阶返工链**（7 条链：`710→714`, `706→718`, `699→712`, `692→725`, `688→713/721`, `709→722`, `653/672→726`）。

**同时有 1 个明确的流程退化警报**：检查 `git show --stat 82c9241a` 与 `git show --stat e88ec035`，两次修复共计改动数千行，但对 `checks/smoke/client-load*`、`semantic-guardrails.test.mjs`、`ui-perturbation-contract.spec.mjs`、`host-capability-matrix.spec.mjs`、`assembled-client-boot.spec.mjs` 的修改全部为 **0 文件**；`BUG-720/723/724` 虽在卡内写了接入真浏览器物理门，落地时却退回成源码字符串单测。

---

## §3 全仓 10 张历史 P0 与 0.2.2 初期 23 卡（`BUG-680..702`）规律对照

### 3.1 0.2.2 升级初期 23 卡（`BUG-680..BUG-702`：`1 P0 / 20 P1 / 2 P2`）
- **上游 0.2.2 契约/壳面漂移（11 张）**：`BUG-680`（headless 缺 `sandbox-policy` 致 22 插件 `pending`）、`BUG-682`（`session-title-fallback` 漏出 `time-context` 与多块代理消息）、`BUG-683`（`ResearchGraphTab` 漏读 `ownerId`/`member.running`）、`BUG-686`（CI 钉 Node 22 冲突 0.2.2 Node 24）、`BUG-687[P0]`（`/permission` 穿透暴露 `read-only` 预设）、`BUG-688`（侧栏缺 0.2.2 移动抽屉 parity）、`BUG-689`（6 新语种打爆 `ContextMeter` 隐藏规则）、`BUG-690`（`PixelWhale` 漏上空白首屏）、`BUG-691`（Hub 缺 `--dsh-frame-top-clearance`）、`BUG-692`（引用浮层缺 `data-window-drag-exclude`）、`BUG-693`（死 `/permission` 命令漏进 `/` 菜单）；
- **冒烟/探针/run-gate 自身陈旧（3 张）**：`BUG-681`（`silent-zone-core` 读单层 `--sessions` 目录失效）、`BUG-684`（`client-hitl.entry` 用旧选择器）、`BUG-685`（`cdp-probe` 漏 `await` 与折组）；
- **真 Chromium UI/UX 几何/触控/无障碍（9 张）**：`BUG-694`（英文化漏内置中文方法名）、`BUG-695`（移动端 defaults 594px 溢出）、`BUG-696`（触屏隐藏 `…` 菜单）、`BUG-697`（精读台死跳转按钮）、`BUG-698`（简报缺方向键翻页）、`BUG-699`（预填缺换行）、`BUG-700`（快捷键与返回对话被全屏卡死）、`BUG-701`（目录弹窗非法 ARIA 与无保护删忙行）、`BUG-702`（简报网格与长引用在窄屏溢出）。

### 3.2 全仓 10 张历史 P0 共同特征（全部绕过隔离单测，只在真实组装/实规模/实运行才爆）
1. **0.2.1 时代 8 张 P0**：`BUG-385` / `BUG-436`（`run-context` 40/80 行上限撞碎真实研究束）；`BUG-437` / `BUG-463`（生产侧与驾驶舱消费 `claims`/`verdicts-rN` 路径枚举及多批合并撕裂）；`BUG-470`（`/research-defaults set` 缺 `{"patch":...}`，双方各自 mock 永远绿）；`BUG-515`（侧栏归档活跃会话死空屏）；`BUG-608`（`package.json` 漏 `@deepseek-ai/dsh-client-ui-slots` 打包炸）；`BUG-664`（`startResearch` 触发真实 `uiWorkspace` wrapper 无限递归）；
2. **0.2.2 时代 2 张 P0**：`BUG-687`（真实宿主 `/permission` 共存穿透）；`BUG-703`（真实 `remote.mux` `1012` 断连杀死全流）。

---

## §4 0.2.1 时代 8 大 E2E 逃逸类在当前防线下的评级（还有哪些没抓牢？）

基于对 0.2.1 全量 `667` 张卡（含 **135** 张带 E2E/真运行/真浏览器/实通道发现线索的 P0/P1 卡）的系统梳理，截至第一轮结束，各类的真实防护评级如下：

| # | 历史 0.2.1 E2E 逃逸类 | 代表 BUG ID | 当前评级 | 为什么还没彻底抓牢（对应第二轮哪件解决） |
|---|---|---|---|---|
| **1** | **打包/V4 格式/启崩组成/`*_PROXY`/8 语种回退** | `BUG-599, 608[P0], 610, 631, 633, 634, 680, 689` | **已严防** | 已由 `pack.e2e` 进 Push CI + V4 `sessionFormatCatalog` + `host-tool-pipeline` + `SHIPPED_LOCALE_IDS` + `scrubbedEnv` 8 代理清洗 + `startup-*.log` 覆盖；仅剩 `publint`/`NodeNext`/可选 peer 静态边界与 `pluginInventory/list`（→ **件 ②④⑥**）。 |
| **2** | **被取代 DSH 插件对等与真宿主共存** | `BUG-470[P0], 515[P0], 664[P0], 687[P0], 688, 690, 693, 704..706, 713, 718, 721` | **仍薄弱（0.2.2 头号漏洞）** | 第一轮 `assembled-client-boot` 只挂孤立插件 + 手写假服务，看不到真 `webApp` 74 行与 `CLIENT_SLOT_API`（→ **件 ①** 彻底根治）。 |
| **3** | **真实浏览器物理几何、活 DOM 对比度、触控与拖拽区** | `BUG-438, 439, 642, 657, 670, 671, 692, 695, 696, 702, 720, 723, 724, 725` | **偏弱（神谕缩水未全扩面）** | 既有 `auditDomGeometry`/`evaluateContrastIssues`/`auditWindowDragRegions` 未覆盖抽屉/终稿/状态/活 DOM 光暗主题/Coach Portal；CSS 规则 80 处违规未守卫（→ **件 ②③**）。 |
| **4** | **跨调用点兄弟漏改与多态 React 扰动** | `BUG-562, 643, 647, 653, 672, 699, 707, 709, 712, 714..717, 719, 722, 726` | **部分防护** | `selectPanel`/`openTab`/`t`-in-effect 已零复发；但 `insertText`、`openFinal(childId)`、`defaults` 锁态、Hub 快捷键、版本切换仍漏（→ **件 ②③**）。 |
| **5** | **真规模多批研究束的生产者-消费者一致性** | `BUG-385[P0], 436[P0], 437[P0], 463[P0], 029, 038, 040, 046, 412, 414, 483..487, 511, 512` | **仍偏弱** | 单点解析器和 `run-accept` 各测各的短夹具，缺一份「200+ 行多轮多批金标准 bundle 同时穿过 `run-accept` + `run-context` + 全部驾驶舱 fold」的联动契约（→ **件 ⑤**）。 |
| **6** | **上游 SSE 畸形流风暴 & `fetch-fallback` 真实取消竞态** | `BUG-022, 023, 024, 488` | **偏弱（滞留 `dev-only`）** | `stream-fault.e2e.mjs`（只测 4/24 种行为）与 `fetch-fallback.e2e.mjs`（`BUG-488`）双双标为 `dev-only` 不进 CI/nightly；第一轮承诺的 `fetch-fallback` 也未进 `host-tool-pipeline.spec.mjs`（→ **件 ⑤⑥**）。 |
| **7** | **活通道/HITL 代答/`cdp-probe` 选择器随 UI 演化静默腐烂** | `BUG-004, 009, 014, 021, 505, 507, 536, 537, 609, 684, 685` | **未防（`dev-only` 易烂）** | `client-hitl.entry`/`cdp-ask.entry`/`product-boot.entry`/`channel-start.e2e` 全在 `dev-only`，UI 一改就掉；`crash-recovery-replay` 尚未覆盖真实 `SIGKILL` 断点与 `childFiles` 快照回放（→ **件 ③④⑤**）。 |
| **8** | **真模型静默区播报、`wait:-1`、`reader-final` 改口与 Team 协作漂移** | `BUG-005, 006, 465, 468, 491, 492, 498, 502, 504, 508` | **未完全封口** | 真模型 `l4-lite` / `team-preflight` 仅 `dev-only`；多角色协作与防静默区长期缺确定性无密钥回放护城河——用 `team-llm.mjs` + `mountScriptedProvider` + `guards` 结构化 `ToolGuardDenial.info` + `snapshot-replay` `childFiles` 可大幅把编排类先锁进 keyless 回归（→ **件 ⑤**）。 |

---

## §5 历史逃逸簇 → 第二轮「六件套」精准对账表

| 第二轮精选方案 | 精准命中的 0.2.2 逃逸簇（`BUG-703..726` / `680..702`） | 精准命中的 0.2.1 遗留骨头 | 当前源码实扫已抓到的现成靶子 |
|---|---|---|---|
| **件 ① 真宿主整壳 + `CLIENT_SLOT_API` 对等守卫** | **C1 + C3**：`687[P0], 688, 690, 693, 704, 705, 706, 713, 715, 716, 718, 721` | `470[P0], 515[P0], 664[P0]` | 取代 `ui-sidebar`/`ui-workspace` 对等缺失、假 `sidebarRight` 桩 |
| **件 ② CSS 设计系统 + i18n AST + 局域网/可选 peer/咽喉点** | **C2 + C4**：`689, 694, 696, 709, 712, 722, 725, 726` | `047, 439, 608[P0], 653, 672, 699` | **10 处** `crypto.randomUUID`、**80 处** CSS 违例、**31 处** i18n 扫描命中、**37 个** 无守卫 optional peer |
| **件 ③ 修补浏览器神谕半落地并扩面 4 条活 DOM 神谕** | **C2 + C3 + C5**：`703[P0], 707, 710, 714, 717, 719, 720, 723, 724, 725` | `439, 642, 657, 670, 671, 673` | 修复 `composer.fill` / 单点拖拽 / 固定 `wait(1500)` / 退回 CSS 正则单测的漏洞 |
| **件 ④ `pluginInventory/list` + `--dump-config-schema` + 启崩输出 + `session.export`** | `BUG-680` 类启崩 `pending`、`681`、长 run 现场定位 | `BUG-009, 536, 537` | 冒烟失败不打印 `startup-*.log`、缺活态 `pluginInventory/list` 探针 |
| **件 ⑤ 填实 Host/崩溃测试 + 无密钥 Team/Subagent + `HarnessError`** | `BUG-683, 711`、`682`、`research-wave` | **`385[P0], 436[P0], 437[P0], 463[P0], 488`**、`005, 006` | `host-tool-pipeline` Test ③ 空心跑、`fetch-fallback` 缺席、**16 处** 裸 Error 与无 code 守卫 |
| **件 ⑥ `publint` + `NodeNext` + `assertInstalledTree` + `verify-cordis-config` + `clearedProxyEnv()` + `stream-fault` 扩面** | 外部宿主消费风险、代理漂移 | `BUG-022, 023, 024, 488, 608[P0]` | 20/24 漏测 SSE 故障、`dev-only` 长期腐烂、代理变量两份事实源 |
