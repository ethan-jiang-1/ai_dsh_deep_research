---
topic: UI/UX 变动防爆雷的长期手段评估：五层能力边界、备选否决与高杠杆组合方案
intent: 实事求是界定 Gate、进程内测试、真浏览器巡检、架构收口与变更机制各自能防与防不住的范围，提出不推高维护税的六项高杠杆举措与待拍板取舍
---

# UI/UX 变动防爆雷的长期手段评估与组合方案

> 前置实证底座：[2026-12-05-ui-ux-four-wave-forensics.md](2026-12-05-ui-ux-four-wave-forensics.md)。
> 核心问题：**既然「靠大量单测 + 事后探索补洞」会把测试比推到 `2.34×` 却仍让 UI/UX 每次大改漏出几十个 bug，今后到底什么手段最恰当、收益最高、且不制造新的维护负担？**

---

## 1. 先画诚实边界：五类手段各自能防什么、天生防不住什么

不要指望单一门禁或单一测试层解决全部 UI/UX 问题。必须先按**物理可观测性**划清每一层的真实能力边界：

| 手段层 | 它能确定性拦住什么（高收益区） | 它**天生看不见**什么（硬盲区） | 在本仓的正确角色 |
|---|---|---|---|
| **① 静态 / 编译器 Gate**（`ts.TypeChecker` / `oxlint` / `verify`） | 绕过物理门面（直接调 `layout.selectPanel` / `tab.actions.openTab` / `uiWorkspace.archiveSession`）、`t` 进 I/O `useEffect` 依赖、`onClick={带非事件参数}`、类型逃逸、依赖缺失 | 真实 CSS 计算结果、DOM 包裹层级、React 条件分支挂载时机、Electron 原生菜单分发、业务语义正确性 | **「不准走后门」的结构铁丝网**（全仓零死角，跑在 `pre-commit` / Push CI） |
| **② 进程内不变量与扰动测试**（`pnpm test`，Node + JSDOM + 真 DSH 原语） | 跨面板共享态收敛、预填三态机、异步锁/重试/取消竞态、语言切换不断流/不丢草稿、Host 能力矩阵（`web/desktop × macos/windows × browse/native`）分诊、Hook 包装器防重入 | 真实浏览器 CSS 布局（flex 收缩、换行、`scrollWidth`、视口裁切、`@media print`、`elementFromPoint` 遮挡）、真实 `:has()` 命中上游 DOM | **「跨态扰动 + 多端逻辑矩阵」的毫秒级主力验真面** |
| **③ 真浏览器通用物理不变量巡检**（Chromium，复用 `client-load.entry`） | 横向溢出/右裁切、元素压扁（`rect < minSize`）、遮挡不可点（`elementFromPoint` 命中失败）、折叠/滚后弹出物在视口外、`light/dark/print` 对比度事故、**`styles.ts` 注入选择器 0 命中** | Electron 桌面端 `native: true` 主进程行为、产品审美/信息密度合理性、未被驱动交互到的冷门子状态 | **「唯一能看穿真实 CSS 与上游 DOM 结构」的物理雷达**（需对 UI PR 自动运行，而非只在半夜跑） |
| **④ 架构收口与接缝减法**（唯一门面 / 少替换原生面 / 抽纯） | 消除「每次新增入口就要记得手动加守卫」的协作负担；把 12 次返修的 `research-sidebar-wiring` 式高危接缝压薄、能用槽位不替换 | 新增独立功能的领域边缘逻辑错误 | **从源头减少「长出 bug 的表面积」**（最高杠杆但需克制设计） |
| **⑤ 变更切片与合入前对抗探索**（`dev-loop` / `reviewing-a-delivery`） | 大改拆薄片降低爆炸半径；合入前用独立视角撞出未知领域交互语义 bug（约 10–15% 无法靠通用不变量预判的语义残余） | 无法取代回归自动化（人工探索是一次性的，需把共性不变量沉淀到 ①②③） | **最后一道「防未知语义盲区」的保险丝** |

---

## 2. 四条诱人但应明确否决的错路

在选定方案前，先排除四个看似省事、实则已经被仓库历史或工业实践证伪的方案：

| 错路 | 为什么诱人 | 为什么必须否决 |
|---|---|---|
| **错路 1：继续堆 `research-bugs-NNN-MMM.spec.mjs` + CSS 源码正则** | 每修一批 BUG 顺手写 20 条点状正则/用例，当批即绿好交差 | `BUG-642 → 657` 实证正则测 `styles.ts` 是假绿；两批即膨胀 `2,645` 行把总比推至 `2.34×`，且只防旧写法不防新入口 |
| **错路 2：引入像素截图比对（Visual Snapshot Diff）** | 号称「截图一对比，UI 任何变动都能抓到」 | 对抗字体抗锯齿、滚动条、动态文案极脆弱；**分不清「有意改版」和「元素被挤出屏幕」**，最终沦为无脑 `--update-snapshots` |
| **错路 3：为每个 UI 特性写独立 Playwright E2E 脚本或引入 Storybook/Cypress** | 想用全真端到端覆盖所有按钮点击 | 直接违反 D60 宪章与 `smoke-cost-budget`（slow≤11）；`product-boot` / `cockpit-locale` 已证明冷门慢脚本在 `dev-only` 下必然失修腐烂 |
| **错路 4：继续加文档 Checklists 或纯元数据 L0 门禁** | 想通过写「改 UI 必查 10 条」的散文规矩约束 Agent | 质量架构 v2 已冻结纯文档/元数据门禁；[owner-strategic-shift](../exploratory-bug-escape-postmortem/2026-12-05-owner-strategic-shift.md) 已证在 `+6,000` 行生成态下，散文自律必然失效 |

---

## 3. 推荐组合方案：六项高杠杆、低维护税防线（按 ROI 排序）

原则：**不新增任何慢速测试框架、不新增多余 E2E 脚本、不增加日常散文官僚税**，把力气精确砸在 `BUG-640..679` 暴露出的四个结构断层上：

### 举措 1（架构 + 编译器 Gate）· 物理唯一门面禁绕过 + React/Hook 语义禁令

利用仓内已经在 `pre-commit` 与 CI 上运行的 [`semantic-guardrails.test.mjs`](../../../../tests/checks/repo/semantic-guardrails.test.mjs)（真 `ts.TypeChecker`）与单一防腐缝模式（曾经把 `RunView.read` 散落调用清零），新增 **3 条低误报编译器硬门禁** + **1 项门面收口**：

1. **高危导航/破坏性操作「唯一门面禁绕过」**：
   - 将以下直接调用收口为**仅允许唯一受审协调器调用**，业务组件与局部 wiring 一律编译级禁止直调：
     - `layout.selectPanel(...)` → 仅 `rightbar-nav.ts`（走 `canLeaveActivePanel` 统一门控）
     - `uiWorkspace.openSession(...)` / `uiWorkspace.archiveSession(...)` / `uiWorkspace.openDirectoryPicker(...)` → 仅 `rightbar-nav.ts` / `useSidebarSessionActions.ts` / `dsh-seam.ts`
     - `tab.actions.openTab(...)` / `sidebarRight.openTab(...)` → 仅 `rightbar-nav.ts` / `startup.ts`（强制走统一去重与防遮挡门控）
   - **收益**：`BUG-524→532→533→613→649→650→660→668→676` 跨越 6 轮的「新加入口忘加离场守卫/去重」从此**在物理上无法写出**。
2. **拆开「主动操作守卫」与「被动状态和解」**：
   - 如 `BUG-677` 所示，点击触发与外部删目录 `useEffect` 不得共用带 `window.confirm` 的回调；协调器只暴露「用户意图的带守卫动作」与「纯数据对账动作」两类显式 API。
3. **中和 `oxlint` `exhaustive-deps` 副作用陷阱（`BUG-476 / 658`）**：
   - 在 `src/client/` 提供极薄的 `useLatestRef` / 稳定回调桥，并在 `semantic-guardrails` 检查：**包含流订阅 / RPC / 计时器 / 会话挂载的 `useEffect` 依赖数组中禁止直接出现本地化函数 `t`**（强迫把 `t` 与展示回调通过 ref 持有，切语言永不重连流或隐藏视图）。
4. **事件处理器参数签名防错绑（`BUG-652`）**：
   - 检查 JSX `onClick={fn}`：若 `fn` 首参为非 `Event` 类型（如 `sessionId?: string`），`semantic-guardrails` 直接报错，防止把 React `SyntheticEvent` 传成业务 ID。

### 举措 2（复用既有 Chromium，0 新增慢脚本）· 通用物理几何不变量巡检 + UI PR 条件触发

**不新建任何 E2E 文件**，直接在现有 [`client-load.entry.mjs`](../../../../checks/smoke/client-load.entry.mjs) 的单次浏览器生命周期内，嵌入一个**与具体业务无关的通用巡检函数 `auditViewportGeometry(page, contextLabel)`**，覆盖固定小矩阵（`1280×720` 桌面、`390×844` 窄屏、`1024×600` 矮屏、`light/dark` 与导出 HTML `@media print`）：

| 通用物理不变量 | 检查什么（无需为每个组件手写断言） | 专杀哪类 BUG |
|---|---|---|
| **I1 · 无意外横向溢出与右缘裁切** | 可见主容器与按钮/表单组满足 `el.scrollWidth <= el.clientWidth + 1` 且交互元素 `rect.right <= container.right + 1`（排除明确允许横滚的区域） | `BUG-438, 446, 460, 641, 642, 657` |
| **I2 · 交互元素可用尺寸与可点击可达性（Hit-Test）** | 面板内可见 `button / input / textarea / [role="tab"] / [role="menuitem"] / [role="treeitem"]` 满足最小可用尺寸（如 input 宽 ≥ 48px、可点控件高 ≥ 20px），且 `document.elementFromPoint(cx, cy)` 命中的是自身或后代（未被遮罩/全屏右栏挡死） | `BUG-645`（Windows 标题栏展开钮消失）、`BUG-662`（Coach 压成 0 高度）、`BUG-667`（300px 右栏输入框 0–14px）、`BUG-673`（100vw 右栏盖死问卡） |
| **I3 · 弹层 / 目录开启后视口可见性** | 触发 `<Menu>`、目录抽屉、Popover 后，目标元素 `boundingBox` 必须与当前视口相交（非展开在 `scrollTop=0` 视口外或下边界外被裁） | `BUG-454, 670` |
| **I4 · 光暗与 `@media print` 对比度底线** | 关键文本与背景在 `light`、`dark` 及 Playwright `emulateMedia({ media: 'print' })` 下的有效可读对比度（杜绝白底浅字/浅色黑底） | `BUG-439, 671` |
| **I5 · `styles.ts` 宿主样式注入「活 DOM 命中率门」** | 从 [`styles.ts`](../../../../packages/deep-research-pack/src/client/styles.ts) 导出它注入的每一条跨宿主覆盖选择器（如 `:has(> * > [data-slot="..."])`），在对应页面状态下实测 `document.querySelectorAll(sel).length >= 1`——**0 命中即红**！ | **`BUG-642 → 657`**（上游 DOM 多包一层立刻被抓，彻底终结「正则表达式测 CSS」假绿） |

- **CI 触发时机升级（关键）**：目前 `client-load.entry.mjs` 只在半夜 `nightly.yml` 跑。建议在 `.github/workflows/ci.yml` 增加一个 **`paths` 条件触发的 `client-ui-geometry` job**（仅当改动触及 `packages/deep-research-pack/src/client/**`、`packages/deep-research-pack/src/lib/**` 或 `checks/smoke/client-load*` 时触发，`--seed tests/fixtures/client-load-home`）。非 UI 改动 0 耗时；**任何 UI/UX 改动合入前必过真浏览器物理不变量**。

### 举措 3（进程内秒级 `pnpm test`）· 跨面板永恒扰动契约 + 宿主能力矩阵

把分散在几十个文件里的点状测试，升级为**两套参数化契约套件**（跑在 `dsh-client-bench-helpers.ts` 上，秒级全过）：

1. **「驾驶舱面板五大永恒扰动」参数化套件**：
   把每个已注册面板/页签（Sidebar / StartCard / Hub / MethodLibrary / Status / Final / Graph / Config / Defaults）放进统一列表，对每个面板自动施加 5 种扰动：
   - **P1 途中切语言（`zh ↔ en`）**：组件树不卸载、流/订阅不重置、进行中草稿与访谈状态保留（专抓 `BUG-658 / 476`）；
   - **P2 途中切形态（窄/折叠 ↔ 宽/展开、分屏 ↔ 全屏）**：本地模式/页码保留（`BUG-656`），折叠态错误/提示仍可感知且不延迟回放幽灵提示（`BUG-678`）；
   - **P3 非破坏性草稿预填状态机**：覆盖 `空白 → 预填 → 相同再点 → 手改 → 发送/清空 → 再预填` 完整环（`BUG-640 / 669`）；
   - **P4 异步保存与异常解锁**：失焦保存不禁用兄弟控件（`BUG-666`）、进入未知/失败态必须有明确解锁或重试逃生口（`BUG-659 / 665`）；
   - **P5 切会话/切工作区/删除工作区**：旧缓存/旧目录/旧轮询立刻失效，不串台、不死锁（`BUG-663 / 614 / 616`）。
2. **「7 维宿主能力矩阵」测试（接入真 DSH `ShortcutRegistry` / `LayoutController` 约束）**：
   系统化枚举 `{web, desktop-native} × {macos, windows} × {native-picker, browse-only} × {blank, active-lead, subagent, panel-open}` 的交错，锁定快捷键消费/不漏传（`BUG-643 / 646 / 647`）、目录浏览器回退/面包屑（`BUG-644 / 665`）、子会话 parentSessionId 解析（`BUG-653 / 672`）。

### 举措 4（架构减法）· 高危接缝登记表（Seam Hazard Register）与按点回迁

`BUG-515..679` 证明，**高危缺陷高度集中在少数几个「逆向接管 DSH 原生能力」的接缝上**。应对这三个已知高危接缝建立显式登记表与硬约束：
1. [`styles.ts`](../../../../packages/deep-research-pack/src/client/styles.ts) 的跨宿主 `:has()` 覆盖补丁（耦合上游 DOM 结构）；
2. [`session-start-ownership.ts`](../../../../packages/deep-research-pack/src/client/session-start-ownership.ts) 对 `uiWorkspace.startSession` 的运行时包裹（耦合重入风险 `BUG-664`）；
3. [`research-sidebar-wiring.ts`](../../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts) 的 `observeFixedInput` 全局键盘截获（耦合 OS/Electron 双轨 `BUG-643/646/647`）。

- **硬约束**：① 禁止新增第 4 类同级逆向接缝除非经专门评审；② 任何运行时函数包装（如 `session-start-ownership`）**强制配对可重入与原始句柄隔离测试**；③ 上游 DSH 一旦开放对应扩展点（已跟踪在 [`docs/guides/dsh-showcase.md`](../../../../docs/guides/dsh-showcase.md) / [`client-ui.md §6`](../../../../docs/contracts/client-ui.md)），优先删除接缝回迁原生组合。

### 举措 5（开发闭环微调）· 切片上限 + 「几何类修法禁免真浏览器」

只在 [`docs/guides/dev-loop.md`](../../../../docs/guides/dev-loop.md) 与 [`reviewing-a-delivery`](../../../../.agents/skills/reviewing-a-delivery/SKILL.md) 调整两条高杠杆规则（不加审批流程）：
1. **UI/UX 大改垂直切片上限**：禁止再次一次性合入 `+3,000 ~ +6,000` 行「外壳 + 数据 + 多面板交互」大杂烩；拆成「壳层与样式补丁 → 跨面板状态与命令 → 高级视图」可逐片过 Chromium 几何巡检的小 PR；
2. **禁止「源码正则伪几何验收」**：凡修复布局、裁切、溢出、遮挡、全屏/窄屏/打印等 CSS 物理问题，**严禁仅靠 `readFileSync` 正则断言结案**（`BUG-642` 的教训）；必须经真 Chromium 几何巡检或明确标为未验阻塞，不得带着「已补正则测试」的错觉归档。

### 举措 6（资产代谢）· 停建 `research-bugs-NNN-MMM.spec.mjs`，把总量压回 `≤ 2.0×`

- 停止新建按 BUG 编号串联的巨石测试文件（如 `research-bugs-640-656.spec.mjs` 892 行、`research-bugs-657-679.spec.mjs` 1,753 行）；
- 新增 UI 缺陷一律合入举措 2（通用几何巡检 / 选择器命中率）或举措 3（永恒扰动契约 / 能力矩阵）；
- 同步对存量纯 CSS 正则断言和重复点状用例做减法合并，把 `LOC(tests+checks)/LOC(src)` 从当前 **`2.34×`** 拉回 **`≤ 2.0×`**。

---

## 4. 实证回放估算：六项举措对 `BUG-640..679`（40 例）的拦截能力

拿质量架构 v2 后仍然漏出的全部 40 个 UI/UX 缺陷逐一对照，检验这套方案的真实覆盖率与诚实残余：

| 拦截防线 | 预计可自动拦截的 `BUG-640..679` 案例 | 数量 |
|---|---|---:|
| **举措 1 · 编译器门面禁绕过 + `useEffect` / `onClick` 规则**（`semantic-guardrails` / L0） | `649, 650, 652, 658, 660, 668, 676, 677`（以及结构上逼出 `655` 收口） | **8–9 例**（20–23%） |
| **举措 2 · 真浏览器通用物理几何 + `styles.ts` 命中率巡检**（UI PR 条件跑 Chromium） | `641, 642, 645, 657, 662, 667, 670, 671, 673`（加折叠态可见性含 `678`） | **10 例**（25%） |
| **举措 3 + 4 · 永恒扰动契约 + 宿主能力矩阵 + 包裹重入测试**（`pnpm test` 秒级） | `640, 643, 644, 646, 647, 653, 654, 656, 659, 663, 664(P0), 666, 669, 672` | **14 例**（35%） |
| **诚实残余 · 通用不变量仍无法事先猜到的领域/新功能边界**（须靠举措 5 合入前薄片独立对抗探索 + 具体域语义测试） | `648`（Hub 选会话排 `method-coach`）、`651`（复合子节点 `@W3.1.1` 解算）、`661`（归档卡不覆写 `hitl_pending`）、`665`（自建目录弹窗缺面包屑）、`674`（v2 rerun 胶囊态）、`675`（失败写入去重表）、`679`（`/` 菜单过滤与本地化序） | **7 例**（17.5%） |

> **关键结论**：没有任何自动化 Gate 或通用测试能 100% 消灭所有 UI/UX bug（残余约 ~15–20% 仍依赖领域状态测试与合入前独立对抗探索）。但这六项组合一旦落地，**原本占 80%+（33/40）的结构绕过、CSS 几何失效、多端能力分歧、React 切语言/切态崩坏和修 A 引出 B，都能在合并前自动红灯拦住**，探索性测试才能从「每次扫出 40 个低级雷」解放为「专打 15% 深水区语义盲区」。

---

## 5. 最小 Pilot 验证计划与可证伪退出判据

不搞全面大动干戈，先用 **1 个短实施周期（2 个小步）** 实证可行性：

1. **Pilot A（半天）· 编译器门面试跑**：在 `semantic-guardrails.test.mjs` 新增两条规则——① 禁止业务模块直接调 `layout.selectPanel` / `tab.actions.openTab`；② 禁止在含异步订阅的 `useEffect` 依赖数组传入 `t` 或未稳定回调。分别用 git 临时回放 `BUG-650 / 668 / 658` 验证毫秒级报红且现有仓库 0 误报。
2. **Pilot B（1 天）· `styles.ts` 活命中率 + 通用几何巡检**：在 `client-load.entry.mjs` 挂入 `auditViewportGeometry`（覆盖 `390×844` 与 `300px` 右栏）及 `styles.ts` 选择器命中率检查，临时回退 `BUG-657 / 662 / 667 / 671` 验证全部自动报红，还原后全绿且单次运行总耗时增量 `< 15s`。

### 什么会改变上述结论（可证伪边界）

1. 若 `auditViewportGeometry` 在 Linux CI 无头 Chromium 上出现不可控渲染波动（非产品缺陷的误红率 `> 5%`）：收窄到确定性指标（`scrollWidth > clientWidth`、`elementFromPoint` 遮挡、`styles.ts` 命中率、计算对比度），剔除像素容差敏感断言；
2. 若 `semantic-guardrails` 对 `useEffect` 的 `t` 检查产生大量合法场景误报：改用「仅对注册了 `subscribe` / `follow` / `fetch` / `setTimeout` 的 effect 报警」或提供显式注解豁免；
3. 若条件触发的 `client-ui-geometry` PR job 因耗时/不稳定拖慢 UI 开发节奏：保留 `styles.ts` 命中率与核心视口矩阵在 `< 90s` 内完成，其余深度矩阵留 Nightly。

---

## 6. 待与用户共议拍板的 4 个关键取舍

1. **真浏览器门禁是否前移到 UI PR（Push CI）？**
   建议：`.github/workflows/ci.yml` 增加仅对 `src/client/**` / `src/lib/**` 改动触发的 `client-ui-geometry` job（约 2–4 分钟，非 UI 改动 0 耗时），把真浏览器从「半夜事后看」变成「合入前硬拦截」。
2. **是否同意用 `semantic-guardrails` 对高危 UI 操作实施「唯一门面禁绕过」？**
   代价是业务代码不能图省事随手调 `layout.selectPanel` / `tab.actions.openTab` / `uiWorkspace.archiveSession`，必须统一过协调器；收益是彻底终结 6 波离场守卫漏网。
3. **是否把「禁止仅用 `readFileSync` 正则测 CSS 修复布局问题」写入交付铁律？**
   防止再次出现 `BUG-642` 测试全绿而真实界面 100% 失效（`BUG-657`）的假绿。
4. **是否立刻叫停新建 `research-bugs-NNN-MMM.spec.mjs` 堆叠文件，启动向「永恒扰动契约 + 几何巡检」的收口合并？**
   控制测试资产不再继续突破 `2.34×`，回落至健康的 `≤ 2.0×`。
