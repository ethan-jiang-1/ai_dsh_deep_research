---
topic: 四波 UI/UX 改动引发连锁缺陷的纵向实证解剖（含质量架构 v2 后的 40 例逃逸）
intent: 基于 Nov 26–Dec 5 全量 git 提交与 230+ UI/UX 缺陷卡，定量还原四波爆雷曲线并深度拆解 Quality Architecture v2 落地后仍逃逸的 BUG-640..679 五大失效机理
---

# 四波 UI/UX 改动引发连锁缺陷的纵向实证解剖（2026-11-26 ~ 2026-12-05）

> 所有提交 SHA、代码行数、`BUG-*` 编号与文件定位均取自当前仓库 `git log`、[`_backlog/_archived/fixed_bugs/`](../../fixed_bugs/README.md) 与对应的实施 Note。

---

## 1. 纵向全景：10 天 4 大波 UI/UX 变动与 230+ 缺陷爆发曲线

从 2026-11-26 到 2026-12-05，驾驶舱（`src/client/` + `src/lib/`）经历了三轮重大特性重构 + 一轮质量架构升级（`cbaa7342`），紧接着在每次大改之后都出现了高度一致的**「大改合入 → 多波扫雷 → 次生回归」**现象：

| 波次 | 触发特性提交（client 侧净改动 / 总改动） | 紧随的集中修复波次 | 缺陷量与严重级 | 典型爆雷机制 |
|---|---|---|---|---|
| **Wave 1**（11-26 ~ 11-27） | `9a2ac088` DSH 原生能力一期升级（`src/client`: 62 文件 `+5,919 / -836`；总 122 文件 `+9,207 / -939`） | `7191bdb0`（15 项）+ `ef5aff1f`（7 项+435）+ `cc33e11d`（5 项） | **27 UI/UX 缺陷**（`BUG-436..462`，另有 `BUG-435`；2 P0 / 14 P1 / 12 P2，25 项在 client/lib） | 样式令牌、分屏遮挡/截断（`438/439/446/454/460/462`）、`HoverCard` 浅色黑底、调用序（先开终稿后切会话 `459`）、影子字段 `initialPrompt`（`451`） |
| **Wave 2**（11-28 ~ 11-29） | `55d8fa92` 二期升级 R0–R3（`src/client`: 46 文件 `+3,771 / -1,732`；总 141 文件 `+10,952 / -1,970`）+ `8a1eb76a` R4（`src/client`: `+444 / -235`） | `2f7a2f65`（`BUG-470..482` 13 项驾驶舱）+ `4f3ea2ea`（20 项 UI/UX/a11y/i18n 打磨）+ `e31a4b01`（`SidebarRightController` `this` 绑定） | **34+ UI/UX 缺陷**（`2f7a2f65` 27 卡中含 14 client/lib；另加 20 项集中打磨） | Wire `{patch}` 外壳脱节（`470`）、容器宽估算而非实测（`472/477/482`）、`exhaustive-deps` 把 `t` 放进 I/O `useEffect`（`476`）、方法库状态机死锁 |
| **Wave 3**（12-03 ~ 12-05 上午） | `2f11b1eb` 视觉简报/Deck/标题恢复（`src/client`: `+1,196 / -129`）+ `ec8e8462` 禁用 `ui-sidebar` 建研究侧栏薄壳（`src/client`: `+2,408 / -81`；两笔总计 `+9,252`） | `90ffac42`（6 项）+ `77511f1f`（`515..531`）+ `3c55da1a`（`532..556`）+ `36a46f7c`（`557..594`）+ `01630dc3`（`595..639`） | **131 项缺陷**（6 + 125 卡：2 P0 / 72 P1 / 50 P2，其中 **107 卡** 落在 client/lib） | 接管原生插件缺 Parity 清单（`515` P0 丢撤销/确认）、跨面板状态撕裂（`531/544/575/614/616`）、`BUG-613` 假 `layout.activePanelId`、打包依赖 P0（`608`）、修 A 引出 B 达 24 例 |
| **分水岭**（12-05 上午） | `cbaa7342` **质量架构 v2（M0–M4）上线**（92 文件 `+4,567 / -781`） | 落地 `dsh-seam.ts`、类型逃逸棘轮（`125→66`）、`pack-deps` 进 L0/CI、`dsh-client-bench-helpers.ts`、`tsconfig.tests-client.json`、4 套 `fast-check` 状态机、`cross-panel-state.ts`、`host-health` 重校 | — | 成功锁死数据契约、Stub 幻觉与结构兄弟漏洞，但**并未拦住 UI/UX 交互与物理层** |
| **Wave 4（Post-v2 试金石）**（12-05 下午） | `fac5c955`（`BUG-640..656`）+ `4fc8179d`（`BUG-657..679`） | 紧随 v2 之后开展的两轮深度 UI/UX 排查与跨端核查 | **40 个纯 UI/UX 缺陷**（`BUG-640..679`：**1 P0 + 39 P1**，40/40 全部命中 `src/client`/`src/lib`） | 跨入口守卫漏网、真 CSS 物理几何与正则假绿、`oxlint` 依赖陷阱、多宿主/多端能力差异、修 17 个又带出 7 个次生回归 |

### 伴随的「测试体量反弹」警讯

质量架构 v2（[Note §Verification](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md)）设定的北极星之一是控制验证资产效率比 `LOC(tests+checks)/LOC(src)`，目标是 `≤ 2.0×`（v2 落地前 `88,082 / 40,288 = 2.19×`）。但在 Wave 4 两轮按 BUG 堆补回归后，当前仓内实测体量已进一步反弹：

- **产品代码**（`packages/deep-research-pack/src`，`.ts/.tsx/.css`）：`199` 文件 / **`41,163` 行**（其中 `src/client` `126` 文件 `26,233` 行、`src/lib` `54` 文件 `11,134` 行）；
- **测试与验证资产**（`tests/` `.mjs/.ts/.tsx` + `checks/` `.mjs/.ts/.tsx`）：`tests/` `353` 文件 `61,915` 行 + `checks/` `188` 文件 `34,330` 行 = **`96,245` 行**；
- **当前比例**：`96,245 / 41,163 = 2.34×`（单单 [`tests/cockpit/client/research-bugs-640-656.spec.mjs`](../../../../tests/cockpit/client/research-bugs-640-656.spec.mjs) `892` 行 + [`tests/cockpit/shared/research-bugs-657-679.spec.mjs`](../../../../tests/cockpit/shared/research-bugs-657-679.spec.mjs) `1,753` 行，两批就新增了 **`2,645` 行**按 BUG 编号排队的回归脚本）。

---

## 2. 关键试金石：质量架构 v2 已经解决了什么，为什么拦不住 `BUG-640..679`？

首先要客观肯定：**质量架构 v2 不是无效工程**。它精准治好了 `BUG-515..639` 中的一整个大类：
1. **数据结构与 Wire 契约失真**：`dsh-host-bench-helpers.ts` 接入 `session-format-v0-to-v1` 校验器与真 `SessionStore`，封死了 `BUG-599`、`BUG-631` 这类假协议事件与同步重入崩溃；
2. **宿主接口虚构字段**：`dsh-client-bench-helpers.ts` 接入真 `LayoutController`，使 `BUG-613`（虚构 `layout.activePanelId`）双边编译报错；
3. **打包依赖与结构兄弟漏网**：`pack-deps` 进 L0 与 Push CI 封死了 `BUG-608`；`semantic-guardrails.test.mjs` 的 `ts.TypeChecker` 规则让 BOM / `.md` 大小写 / 文件锁双实现实现了全仓清零。

**但 `BUG-640..679`（1 P0 + 39 P1）恰恰发生在 v2 没有触及的「另一半战场」**：
> **v2 解决的是「数据与接口形状是不是真的」；而 UI/UX 改版后爆发的大部分缺陷，本质是「多入口交互拓扑、真实浏览器 CSS 物理几何、多端宿主隐式分歧、以及 React 跨态扰动」是否守恒。**

在无类型或 JSDOM 环境里，「数据形状全对、TS 编译全绿、单元测试 2,500+ 全过」，依然可以在真 UI 上同时出现 **40 个 P0/P1 严重体验故障**。

---

## 3. Post-v2 40 例 UI/UX 缺陷（`BUG-640..679`）五大失效机理拆解

基于 [`2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md`](../../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md) 与 [`2026-12-05-cockpit-round2-23-bug-batch.md`](../../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md) 的已证根因，这 40 个缺陷可清晰归结为五大失效机理（部分缺陷跨两类机理）：

### 机理 A · 跨入口「协作式不变量」穿透（11 例）

当一个不变量要求「全仓所有入口都自觉先调用某道门禁/同一解算器」时，只要代码里还能直接调底层 API，每次新增 UI 入口、快捷键或被动 Effect 就会立刻穿透：

- **Hub 离场守卫 6 波穿透史（同一不变量连漏 9 次！）**：
  `BUG-524`（侧栏点行绕过）→ `BUG-532`（`session.new/fork` 快捷键绕过）→ `BUG-533`（`rename/archive` 绕过）→ `BUG-613`（`isPanelActive` 读错字段致守卫失灵）→ **`BUG-649`**（切工作区绕过）→ **`BUG-650`**（侧栏 `selectPanel` 与右栏 `openMember` 绕过）→ **`BUG-660`**（侧栏归档当前会话绕过）→ **`BUG-676`**（`workspace.add` 快捷键与「添加研究目录…」按钮绕过）→ **`BUG-677`**（修 `649` 时在点击与被动 `useEffect` 里各自调 `guardLeave`，导致点一次弹两次 `confirm`，且外部删目录自发弹确认）。
- **兄弟路径绕过同一共享规约**：
  - `revealStatusTab` 去重与防遮挡：`BUG-655`（HITL 触发重开第二份页签）→ `BUG-668`（`FinalToolbar`「分屏看状态」直调 `tab.actions.openTab` 再次绕过）；
  - 队员子会话 ID 解析：`BUG-653`（状态/顶栏/配置拿子会话裸 ID 调远端报错）→ `BUG-672`（`openFinal`/`openEvidence` 仍拿父 `leadSessionId` 当 `expectedSessionId` 导致 600ms 超时）；
  - 其他跨入口不一致：`BUG-648`（Hub 回退选会话漏排除 `method-coach-*`）、`BUG-664`（**P0**：`startResearch` 调到被自己 monkey-patch 过的 `uiWs.startSession` 引发无限递归崩栈）、`BUG-674`（v2 rerun 只在 `ResearchStatusTab` 掩盖旧交付，漏 `ResearchHeaderPill` 与 `pending-hitl2` 窗口）。

**深因**：`cross-panel-state.ts` 只收口了数据选择器，没有用**物理编译屏障**禁止业务组件直接调用 `layout.selectPanel`、`uiWorkspace.openSession`、`uiWorkspace.archiveSession`、`tab.actions.openTab`。

### 机理 B · 真实 CSS 几何 / 视口 / 遮挡 / 打印物理盲区（10 例）

`BUG-641, 642, 645, 657, 662, 667, 670, 671, 673, 678`（以及早期 Wave 1/2 的 `438, 439, 446, 454, 457, 460, 462, 472, 477, 482`）：

- **教科书级假绿案例：`BUG-642 → BUG-657`**：
  - `BUG-642` 为解决 390px 窄屏下 `HeroResearchOptions` 被右裁切，在 [`styles.ts`](../../../../packages/deep-research-pack/src/client/styles.ts) 写了 `:has(> [data-slot="..."])`，并在 [`research-bugs-640-656.spec.mjs`](../../../../tests/cockpit/client/research-bugs-640-656.spec.mjs)（`L63–L75`）里用 `readFileSync` 对 `styles.ts` 跑正则断言。
  - **测试全绿，真实浏览器 100% 失效（`BUG-657`）**：因为上游 `ConversationRoot` 实际 DOM 中在 `.heroWorkspaceRow` 与 `[data-slot]` 之间隔了一层包裹元素（必须 `:has(> * > [data-slot])`），且 `margin-left: 0` 在桌面破坏右对齐。**用字符串正则测 CSS 选择器，本质是拿作者的假设验证作者的假设**。
- **高频物理失效模式反复出现**：
  1. **flex/grid 收缩缺失压扁输入/裁切按钮**：`BUG-641`（`Menu` 包裹 `<span>` 缺 `min-width:0`）、`BUG-667`（`300px` 右栏下目标读者输入框被压成 `0–14px`）、`BUG-662`（矮/窄视口下 `MethodSummaryView` 把 `.coachHost` 压成 0 高度）；
  2. **容器折叠/滚动定位错位**：`BUG-645`（Windows 标题栏收起态固定定位漏迁，展开钮直接消失）、`BUG-670`（`FinalToc` 放在 `.body` 顶部，向下滚动后点击打开却展开在视口外）、`BUG-678`（`!wide` 折叠态卸载 `noticeBar`，既吞当刻提示又在展开后延迟回放）；
  3. **多模式覆盖与打印物理变量**：`BUG-673`（`<768px` 或全屏态 HITL 弹出的 `100vw` 右栏把问答卡完全盖死）、`BUG-671`（`deck-html.ts` `@media print` 未重覆深色变量，深色模式导出打印成白底浅字）。
- **执行断档**：仓内唯一启真 Chromium 的 [`client-load.entry.mjs`](../../../../checks/smoke/client-load.entry.mjs) 住在 [`nightly.yml`](../../../../.github/workflows/nightly.yml)，**不进 Push/PR CI**，且当前只测 `480px` 方法库横向溢出，未覆盖 `390px` 首屏、`300px` 右栏表单、短屏、命中遮挡（`elementFromPoint`）、`styles.ts` 选择器命中率与 `@media print`。

### 机理 C · 上游宿主隐式双轨与运行时能力矩阵分歧（8 例）

`BUG-643, 644, 646, 647, 653, 655, 665, 679`：

即使 [`dsh-seam.ts`](../../../../packages/deep-research-pack/src/client/dsh-seam.ts) 把 TS 类型接口对齐了，DSH 宿主在不同运行形态与平台下存在**7 维隐式能力矩阵**，静态类型完全看不见：
1. **Web vs Electron Desktop (`native`)**：`BUG-646`（桌面端 `native = true` 时原生菜单与快捷键直走 `ShortcutRegistry`，`observeFixedInput` 旁路永不触发）；
2. **OS 键盘/窗口差异**：`BUG-647`（macOS Web 按 `Option+Cmd+N` 报 `Dead` 键，`dom.ts` 只对 dispatch 通道豁免 `composing`，fixed 通道仍标 `composing: true`）；`BUG-645`（`[data-windows-titlebar]` 仅 Windows 桌面生效）；
3. **目录挑选能力差异**：`BUG-644`（`pickDirectory()` 仅 `native` 可用，`browse` 宿主抛错）→ 修出 `BUG-665`（包内自建 `DirectoryBrowseDialog` 初版漏渲染 `crumbs` 面包屑，被锁死在 `$HOME`）；
4. **多通道回漏与本地化管线顺序**：`BUG-643`（未消费的手势回漏给未校验 `blank` 的 `ui-workspace`）、`BUG-679`（`/research-defaults` 在 `baseFn` 按英文过滤后才本地化覆写显示名，导致中文搜不到）、`BUG-655`（`tabsIn` 读未挂载布局 vs `focus` 只作用于已挂载面）。

### 机理 D · React 生命周期与跨态扰动脆弱性（13 例）

`BUG-640, 651, 652, 654, 656, 658, 659, 661, 663, 666, 669, 675, 678`：

- **最具代表性的「工具规则诱发架构 Bug」——`oxlint` `react-hooks/exhaustive-deps` 陷阱（`BUG-658`，重演 `BUG-476`）**：
  [`.oxlintrc.json`](../../../../.oxlintrc.json) 开启了 `"react-hooks/exhaustive-deps": "error"`。开发或 AI 生成代码时为了过 lint，把随语言重分配的 `t`（locale translator）和回调放进发起网络流/会话挂载的 `useEffect` 依赖数组；结果用户**在方法库访谈进行中切换中英文时，流被销毁重启、Coach 宿主直接隐藏丢态**（`BUG-658`）。
- **其他典型 React 交互扰动失效**：
  - **条件分支不同 `key` / 容器导致状态归零**：`BUG-656`（切换全屏时卸载重建 `BriefView`，丢失幻灯片模式与页码）；
  - **函数引用直传 `onClick` 泄露 `SyntheticEvent`**：`BUG-652`（`onClick={props.openStatus}` 把 `MouseEvent` 传进可选参数 `expectedSessionId`，类型若宽或组件 prop 透传时当场失灵）；
  - **异步操作态过宽锁死同组控件或永久锁死**：`BUG-666`（失焦写盘 `state.pending` 全局置灰，吞掉同面板紧邻的 Pill 点击）、`BUG-659`（`operationUnknown` 永久卡死全部 Hub 离场门控且无逃生解锁）；
  - **草稿/去重/目录跨动作脏态**：`BUG-640 → 669`（二次预填覆盖手写草稿；发送/清空后因状态未随草稿清空而永久显示「已填入」且点击失效）、`BUG-675`（失败的工具写入污染去重表，同回合重试成功被吞）、`BUG-661 / 663`（同 slug 活会话覆写归档卡；切工作区不清理旧目录）。

### 机理 E · 「修 A 引出 B」次生回归链（Wave 4B 中 7 / 23 = 30.4%！）

把 `BUG-640..656`（Wave 4A，17 卡）与 `BUG-657..679`（Wave 4B，23 卡）做因果对齐，**Wave 4B 有将近三分之一（7 项）是由 Wave 4A 的修法或同一轮局部补丁直接引爆的**：

| 前修卡（4A） | 前修动作 | 引出的次生缺陷（4B） | 为什么会引出 |
|---|---|---|---|
| `BUG-646` | Hook `uiWorkspace.startSession` 接管原生菜单 | **`BUG-664`（P0）** | `startResearch` 无工作区分支回调被自己 Hook 的 `uiWs.startSession(undefined)` → 无限递归栈溢出 |
| `BUG-642` | `styles.ts` 加 `:has(> [data-slot=...])` 补丁 | **`BUG-657`** | CSS 选择器与真实 DOM 层级差一层，正则测试绿但真实浏览无效，且 `margin-left:0` 误伤桌面端 |
| `BUG-644` | 自建 `DirectoryBrowseDialog` 补 `browse` 能力 | **`BUG-665`** | 漏接 DSH `crumbs` 导航，导致 `$HOME` 外不可达；首载异常卡在 Loading |
| `BUG-640` | 引入 `prefillActionOf` + `prefilledCopy` 状态 | **`BUG-669`** | 状态顺序把 `same-copy` 排在 `current === ''` 前且发送/清空后未复位，致按钮永久失灵 |
| `BUG-649` | 在侧栏工作区切换路径加 `guardLeave` | **`BUG-676 / 677`** | 漏掉兄弟入口 `workspace.add`（`676`）；且点击+被动 effect 双重调用 `guardLeave` 弹两次确认（`677`） |
| `BUG-655` | `revealStatusTab` 查 `tabsIn` 去重 | **`BUG-668 / 673`** | `FinalToolbar` 分屏按钮绕过直接调用 `openTab`（`668`）；自动展开右栏在窄屏/全屏反过来遮死问卡（`673`） |

---

## 4. 根本矛盾诊断：「按 BUG 号堆点状回归」已逼近边际拐点

对比两件事，就能看清当前策略的天花板：
1. `fac5c955` + `4fc8179d` 在 **已修卡的局部点位** 上非常严谨（每张卡都写了红证配方、补了 2,645 行 spec），但**依然在修完 17 张后当场又漏出 23 张**；
2. 原因不在工程师/Agent 不够努力，而在于**「按 BUG 编号往 `research-bugs-NNN-MMM.spec.mjs` 堆点状用例 + 用 `readFileSync` 正则测 CSS/源码文本」**存在三个天然死穴：
   - **只能防「昨天犯过的那一个具体写法」**，防不住兄弟组件、隔壁快捷键、不同视口/宿主模式下同一类物理或结构错误；
   - **制造「虚假安全感 + 高维护税」**：每次测试行数膨胀（`2.19× → 2.34×`），但真 DOM 几何、多端快捷键链路、跨入口不变量依然靠肉眼和事后探索去撞；
   - **修完 A 又在邻接点长出 B**：没有结构性禁绕过（Choke Point）和真实物理渲染巡检（Geometry Oracle），每次 UI 改动都是在盲区里走钢丝。

下一份材料 [2026-12-05-ui-ux-prevention-architecture-and-options.md](2026-12-05-ui-ux-prevention-architecture-and-options.md) 将逐层评估：**哪些问题该交给 Gate、哪些交给进程内契约测试、哪些必须交给真浏览器通用巡检、哪些只能靠架构减法与变更切片解决**。
