---
topic: sidebar-hub-navigation-reorg
intent: 面向方案 A 的工程级深度敲打：拆穿 7 处真实源码与交互边界坑，敲定数据模型、组件拆分、异步生命周期、全入口重路由、验收测试矩阵与品牌改名候选
---

# 方案 A 深度敲打：工程设计与边界闭环（2026-12-30）

> 基于用户拍板方向（方案 A：红框平铺「方法库」+「开题默认」弹窗、消灭蓝框 3-Tab、绿框下沉「研究档案」补位/全量 + HoverCard），逐文件核对现行源码后形成的工程级细化设计。

---

## 1. 深度敲打出的 7 处真实边界坑与确定解

逐一核对 `runs-catalog.ts`、`sidebar-partition.ts`、`defaults-contract.ts`、`DefaultsModal.tsx`、`ResearchSidebarShell.tsx`、`ResearchSidebarBrowser.tsx`、`StartCard.tsx` 与 `client-load.entry.ts` 后，暴露出 7 处如果直接动手必踩的深坑，全部在此收口：

### 坑 ①：`DefaultsModal` 在已锁协议会话下会自动秒关（致命交互断链）

- **源码事实**：`DefaultsModal.tsx:34-39` 写死了：
  ```tsx
  const editable = useSessionDefaultsEditable(sessions, activeSessionId)
  useEffect(() => { if (state.open && !editable) modalStore.close() }, [state.open, editable, modalStore])
  if (!state.open || activeSessionId === null || !editable) return null
  ```
  原本只服务空白会话输入框左侧的 `DefaultsButton`。但红框「开题默认」是**全局常驻入口**——当用户正在浏览进行中或已交付的研究时点击红框「开题默认」，沿用现逻辑会导致弹窗打不开或瞬间关闭。
- **确定解（`scope` 二分）**：
  - 扩展 `contract/defaults-contract.ts` 的 `DefaultsModalState`：
    ```ts
    export type DefaultsModalScope = 'kickoff-capsule' | 'workspace-global'
    export interface DefaultsModalState {
      readonly open: boolean
      readonly sessionId: SessionId | null
      readonly scope: DefaultsModalScope
    }
    ```
    `open(sessionId, options?: { readonly scope?: DefaultsModalScope })` 缺省 `'kickoff-capsule'`，**100% 兼容既有单测与输入框胶囊行为**。
  - `'kickoff-capsule'`（空白会话输入框胶囊 / 协议未锁态 `/research-defaults`）：保持 V7 铁律，会话锁定即自动关闭弹窗。
  - `'workspace-global'`（红框「开题默认」/ 协议已锁态 `/research-defaults`）：
    - **允许在任何会话状态打开**；
    - 当 `!editable`（当前会话协议已锁）时，弹窗顶部渲染琥珀色作用域提示（`defaultsModalLockedScopeNotice`）：「当前会话已锁定研究协议；以下修改不会影响正在进行的研究，将自动应用于本工作区后续新研究。」（Host 侧 `defaults/index.ts` 已用 `isSessionProtocolLocked` 拦截已锁会话重注，前后端语义 100% 闭环）；
    - 当工作区下**尚无任何会话**（`anchorSessionId === null`）时，弹窗仍可打开并诚实展示「请先发起新研究以绑定工作区后再设置开题默认」+ 一键「发起新研究」按钮，绝不点击无反应。

### 坑 ②：绿框「补位（Delta）」的精确数学定义与 3 种边缘态

- **源码事实**：上方 `SidebarBrowserSections` 直接露出的仅是 `partitioned.active` 和 `partitioned.delivered`（`other` 和 `archived` 默认折叠）；而 `scanRunsCatalog` 返回三位置（`active / archive / abandoned`）与 8 种状态。
- **确定解（新建纯函数 `partitionSidebarArchives`，住 `src/lib/workspace/runs-catalog.ts`，零 React、100% keyless 单测）**：
  - 定义 `coveredIds = new Set([...partitioned.active, ...partitioned.delivered].map(r => r.id))`。
  - 每条 `RunCatalogEntry` 配合 `RunSessionMatch` 判定是否进入 **`delta`（补位集合）**：
    1. `run.location !== 'active'`（即 `archive/` 已归档或 `_abandoned/` 已停放）；
    2. `run.status === 'unreadable' || run.status === 'reviewed_fail' || run.status === 'reviewed_conflict'`（任何损坏/读失败/审查异常——如实机截图中的 `drt_thermo-fisher`，哪怕其活会话仍在上方「研究报告」中，盘上回执已坏必须在异常补位中显性露头告警）；
    3. `match.kind !== 'owned'`（无关联未归档会话的孤儿目录，需提供续跑/只读入口）；
    4. `!coveredIds.has(match.sessionId)`（关联会话已归档，或因 `finalAvailability === 'missing'` 降级进折叠 `other`）。
  - 其余（`location === 'active'` + 健康态 + 有活跃归属且已在上方 `active`/`delivered` 明列）归入 `covered`，仅在「全部」视图出现。
  - **排序规则**（高紧急度优先）：`unreadable / reviewed_fail / reviewed_conflict` → `orphan (active)` → `in_progress` → `delivered / reviewed_pass` → `archived` → `abandoned`；同类按 `slug` 稳定排序。
  - **三种边缘态精确处理**：
    1. **空工作区（`all.length === 0 && dirErrors.length === 0`）**：绿框整个不渲染（零噪音，干净首屏）；
    2. **干净工作区（`all.length > 0 && delta.length === 0 && dirErrors.length === 0`）**：默认保持**折叠单行头** `▸ 研究档案 (N)`（绝不展开一个写着「无补位档案」的空盒！）；用户点开折叠行时自动切入「全部」展示这 N 份目录，方便复制路径或核对版本；
    3. **全局搜索联动（`searchQuery.trim() !== ''`）**：搜索词非空时，绿框**按全量 `all` 匹配** `title / slug / rootPath`，命中即自动展开绿框抽屉（与 `otherExpanded` / `archivedExpanded` 自动展开纪律一致）；清空搜索词后恢复用户先前选中的 `delta / all` 与折叠态。

### 坑 ③：绿框扫盘的 RPC 节流、多工作区诚实性与异步取消

- **风险**：把 `scanRunsCatalog` 搬进常驻左栏后，若直接依赖 `sessionsState` 引用，流式输出每个 token 都会触发重渲染并疯狂发 `workspaceFiles.list` RPC！
- **确定解（独立 Hook `useSidebarArchives.ts`）**：
  - **锚点选择（单工作区 + 多工作区）**：
    - 选定单一工作区（或仅登记 1 个工作区）：挑 1 个未归档、非 `subagent`、非 `isInternalMethodSession` 的锚点 `sessionId`（优先 `mainView > 0` → `storedId` → 首个同 cwd 会话，**允许空白新会话作为文件读锚点**）；
    - 多工作区且下拉框选「全部工作区」：为每个已登记工作区各挑至多 1 个锚点（并发上限 3），合并结果并保留所属 `workspaceTitle` 供 HoverCard 标注；某工作区 0 会话时在绿框底部展示极简诚实注记「工作区 X 暂无会话，暂未扫盘」。
  - **精准刷新信号（绝不绑全量 `sessionsState`）**：
    - 仅由 4 个低频标量指纹驱动 `useEffect`：
      1. `anchorKey`（`<cwd>:<anchorSessionId>` 排序拼接）；
      2. `researchSignalKey`（所有未归档非内部会话的 `<id>:<slug>:<phase>:<reopenedAt>:<deliveredPath>` 排序拼接——新研究立项/交付/重开才变化，流式输出 0 触发）；
      3. `wide`（收起窄栏时不主动扫盘）；
      4. `refreshTick`（用户点绿框 `↻` 手动刷新）。
  - **异步生命周期守卫**：150ms 防抖 + `AbortController` 每次依赖变更/卸载 `.abort()` + `t` 严禁进入 `useEffect` deps（守 `semantic-guardrails.test.ts`）。
  - **`dirErrors` 诚实呈现**：任一桶返回 `unreadable` 时，绿框顶部展示紧凑告警条 + `重试` 按钮，绝不静默折成空态。

### 坑 ④：红框双入口的原生槽位装配与窄栏 / Windows 标题栏兼容

- **设计原则**：`方法库` 继续复用 `RESEARCH_HUB_PANEL_ID`（`'deep-research-hub'`）注册在 `sidebar.panellist` + `main` 槽位：
  - **收益**：`Primary+Shift+D` 快捷键、layout 活动面板状态、`assembled-client-boot.spec.ts`、`host-capability-matrix.spec.ts`、`styles.ts` 的 `[data-testid="deep-research-hub"]` 零破坏无缝承接！
  - `ResearchHubIcon` 换用书本/方法图标，文案 `hubPanelLabel` 更新为「方法库 / Method Library」。
- **红框第二行「开题默认」**：
  - 不强行伪装成 `main` panel（因为点击语义是弹 `DefaultsModal`，不是切 `layout.selectPanel`）；
  - 给 `ResearchSidebarShellInjected` 增加可选窄字段：
    ```ts
    readonly openDefaults?: () => void
    readonly hooks: {
      ...
      readonly defaultsSummary?: HostObservable<SidebarDefaultsIndicator>
    }
    ```
    其中 `SidebarDefaultsIndicator = { kind: 'auto' | 'active' | 'invalid'; count?: number; modalOpen: boolean }`。
  - 在 `ResearchSidebarShell` 的 `<nav className={css.panelList}>` 紧跟 `panels` 之后渲染同款 `.panelRow`（复用完全一致的 `34px` 行高、icon 尺寸、narrow rail `36×36` 样式、`Tooltip` 与 Windows 标题栏 `.collapsed .panelList { display: none; }` 规则）：
    - 纯自动态：无尾标（保持红框呼吸感）；
    - 已设默认：尾标显示紧凑计数（zh `{count} 项` / en `{count}`），避免长文本在 274px 宽栏截断 `Kickoff Defaults`；
    - 配置异常/冲突：尾标显示警告圆点 + `需检查`，把默认配置故障直接抬升到一级可见。

### 坑 ⑤：HoverCard 必须用 DSH 原生原语 + 三重防遮挡守卫

- **零手写定位**：直接使用 `@deepseek-ai/dsh-client-ui-primitives/client` 的 `HoverCard`（先核验 `tests/vendor/client-primitives.vendor.spec.ts` 导出白名单），自带 Portal 与视口碰撞翻转。
- **三重避让**：
  1. `openMenu !== null`（任意行三点/右键菜单展开时）禁用 `HoverCard`，杜绝浮层压在菜单后打架；
  2. 窄屏抽屉态（`window.innerWidth < 768` 或 `drawer === true`）禁用 `HoverCard`，避免移动端/窄窗遮挡列表；
  3. 列表滚动时自然失焦，且 HoverCard 仅只读展示（完整课题名、相对路径、证据份数、读者版/终稿版本号、归属/孤儿标记、错误告警块、一键操作提示），所有操作归点击与行 `Menu`（键盘无障碍 `role="treeitem"` + `Enter`/`Space`）。

### 坑 ⑥：全链路旧入口精确重路由与死代码清理

逐一核对全仓 12 处旧 Hub / `RunsView` 消费点，不留任何孤立入口或失效断言：

| 消费点 | 现行行为 | 方案 A 新行为 |
|---|---|---|
| 左栏红框入口 | 「方法与档案」→ 3-Tab Hub | 「方法库」→ 全幅方法库主面板 + 「开题默认」→ `DefaultsModal (workspace-global)` |
| 左栏「研究报告」右端 `全部档案 ›` | `openHubTab('runs')` | **移除**（绿框「研究档案」就在下方直达） |
| `ResearchHubPanel.tsx` | 大 Header + 3-Tab + `RunsView` + `DefaultsPanel` + `MethodLibraryView` | 瘦身为**纯粹全幅「方法库」主面板**（紧凑单行工具栏 + `8 种内置分析视角` 弹窗 + 全高 `MethodLibraryView`），**删除 `SegmentedTabs`、`RunsView.tsx` 与 `HubTab / requestedHubTab` 管道** |
| `DefaultsModal.tsx` | 仅 `kickoff-capsule`，协议锁定即关 | 支持 `scope: 'kickoff-capsule' \| 'workspace-global'`；已锁协议全局打开时展示「仅作用于下场新研究」琥珀条 |
| `StartCard.tsx:537`（无活跃会话但盘上有 `drt_*`） | 按钮「打开方法与档案」→ `openHubTab('runs')` | 改为引导并触发左栏展开「研究档案」（`onFocusSidebarArchives`：展开侧栏 + 展开绿框「全部」并滚动到视图内），真正把用户带到盘上档案而不是跳进方法库！ |
| `ResearchTabMenuItem.tsx`（右栏页签更多菜单） | 「打开方法与档案」→ `openHub` | 文案更新为「打开方法库」→ `openMethodLibrary`（即 `openHub`） |
| `/hub` 命令（`research-commands.ts`） | `openHubTab('runs')` | 文案更新为「打开方法库」→ 直接打开方法库面板（保留 `/hub` 命令名兼容） |
| `/research-defaults` 的 `action:open-config` | 未锁弹 Modal，已锁跳 Hub `defaults` Tab | 统一弹 `DefaultsModal`（未锁 `kickoff-capsule`，已锁 `workspace-global`） |
| 快捷键 `Primary+Shift+D`（`RESEARCH_SHORTCUT_HUB`） | 切换「方法与档案」 | 切换「方法库」面板（`shortcutOpenHub` 文案同步更新） |
| `rightbar-nav.ts` `createHubNavControl` | 维护 `pendingHubTab` / `openHubTab` / `requestedHubTab` | 精简为 `openHub` / `toggleHub` / `backToChat` / `registerHubLeaveGuard`（消灭无用状态机） |
| `client-load.entry.ts` §⑦ | 点「方法与档案」验 `RunsView` 卡片 + OBS-02 归档/多版本夹具 + 方法库 | 拆为两段更真实的用户旅程：① 在**左栏绿框「研究档案」**验证 `owned` / `obs02-multi-variant` / `obs02-single-brief-quick` / `delivered.json invalid` 本地化与点击开终稿；② 点红框「方法库」验证全幅方法库零溢出 + 点红框「开题默认」验证全局弹窗打开！ |
| `docs/contracts/client-ui.md` & `README*.md` | 描述 3-Tab「方法与档案」 | 同步更新为「方法库主面板 + 开题默认轻弹窗 + 左栏研究档案抽屉」 |

### 坑 ⑦：单向分层纪律与词表门禁零违规验证

- **3 层单向拓扑（`client-domain-graph`）**：
  - `partitionSidebarArchives` 与状态/错误格式化纯函数放在 `src/lib/workspace/runs-catalog.ts`（或 `sidebar-archives.ts`），Layer 0 公共共享；
  - `sidebar/` 通过 props 注入 `runSource` / `onOpenArchiveFinal` / `onResumeOrphan` / `openDefaults`，**不 import `research-hub/` 或 `defaults/`**；
  - `apply.ts`（Layer 2）统一接线 `defaultsStore` → `sidebarWiring` 的 `defaultsSummary` 观测源与 `openDefaults` 回调；
  - `client-keys` 门禁：`RESEARCH_HUB_PANEL_ID` 保持单一正本，新增任何 slot/key 均入 `contract/keys.ts`。
- **双语词表门禁（`client-vocab` + `client-locale`）**：
  - 新文案全部走 `zh-cockpit.ts` / `en-cockpit.ts` 成对维护，严格使用锁定词表（`方法库 / 开题默认 / 研究档案 / 研究报告 / 分析视角`），零触碰 `BANNED_CLIENT_ZH_VOCAB` / `BANNED_CLIENT_EN_VOCAB`。

---

## 2. 推荐分片实施路线（可单次交付，步步可验）

1. **Slice 1 · 纯逻辑核 + 契约（keyless 单测先行）**：
   - `src/lib/workspace/runs-catalog.ts`：新增 `partitionSidebarArchives` 纯函数与单测（覆盖补位 4 条判定、异常强露头、空工作区、干净工作区、搜索全量命中、排序稳定性）；
   - `src/client/contract/defaults-contract.ts` & `DefaultsModal.tsx`：新增 `scope: 'kickoff-capsule' | 'workspace-global'` 与已锁协议提示/无会话空态 + 单测；
   - `src/client/contract/rightbar-nav.ts`：精简 `createHubNavControl`（退役 `requestedHubTab`）。
2. **Slice 2 · 绿框左栏「研究档案」抽屉**：
   - 新增 `src/client/sidebar/useSidebarArchives.ts`（多工作区锚点 + 低频指纹刷新 + AbortController）；
   - 新增 `src/client/sidebar/internal/SidebarArchiveSection.tsx`（折叠头、`补位 | 全部` 切换、`↻` 刷新、紧凑行、原生 `HoverCard` + 三重避让、行 `Menu`）；
   - 接入 `ResearchSidebarBrowser.tsx` & `SidebarBrowserSections.tsx`（移除 `全部档案 ›`，接通搜索自动展开与 `StartCard` 聚焦回调）。
3. **Slice 3 · 红框双入口 + 全幅方法库面板**：
   - `ResearchSidebarShell.tsx` & `research-sidebar-wiring.ts`：红框增加「开题默认」行与尾标观测，方法库入口更新图标与文案；
   - `ResearchHubPanel.tsx`：瘦身为纯粹全幅「方法库」主面板，删除 `RunsView.tsx` 与蓝框 `SegmentedTabs`；
   - `apply.ts` / `research-commands.ts` / `research-shortcuts.ts` / `ResearchTabMenuItem.tsx` / `StartCard.tsx`：全链路重路由 + 双语文案同步。
4. **Slice 4 · 验证门禁与文档收口**：
   - 更新单测（`research-hub-panel.spec.ts`、`research-sidebar-browser.spec.ts`、`browser-plugin.spec.ts`、`cross-panel-state-machine.spec.ts`、`research-commands-shortcuts.spec.ts`、`defaults-modal.spec.ts`）；
   - 更新真浏览器冒烟 `checks/smoke/client-load.entry.ts` §⑦ 与 `docs/contracts/client-ui.md`；
   - 全套验证：`pnpm build && pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup` + `client-load.entry.ts --seed tests/fixtures/client-load-home` + 重启通道实机自验。

---

## 3. 品牌去「Orca」改名候选（实查查重记录）

原因：`Orca` 与多款知名软件冲突（OrcaSlicer、GNOME Orca、Microsoft Orca、Orca Security 等）。
已实查排除的撞车词：`Minke`（同属 DeepSeek Harness 生态桌面插件 `lencx/Minke`）、`Beluga`（Stability AI / Beluga AI / Beluga IDE）、`Hadal`（Hadal AI coding / QA）、`Baleen`（NeurIPS QA / UK Dstl）、`Kogia`（Kogia AI Co-founder）、`Pelagos`（科研数据仓库）、`Cetra`（LLM 可观测性）、`Vaquita`（macOS Agent IDE）、`Orcinus`（AI 文件管理器）。

以下 **5 个候选**均经网络查重，在 AI / 深度研究 / 开发工具领域无知名冲突，且适配侧栏 24px 单行槽位：

| 候选名 | 中 / 英呈现 | 意象与契合度 | 查重状态 | 图标建议 |
|---|---|---|---|---|
| **DeepSonde** ★ | `DeepSonde 深度研究` / `DeepSonde` | **Sonde = 声呐测深探针**；1970 年代 Scripps 海洋研究所深海科考船队即名 *Deepsonde*；与 DeepSeek 天然呼应，兼具“深潜 + 探针考证” | **极净**（AI/软件圈空白） | 声呐波纹 + 鲸/探针剪影 |
| **Ziphius** | `Ziphius 深度研究` / `Ziphius Deep Research` | **柯氏喙鲸属名**——海洋哺乳动物深潜世界冠军（下潜 ~3,000m、静默潜航 3 小时+，靠回声定位精准猎食），完美隐喻「静默自主研究 + 证据回声定位」 | **干净**（仅一家疫苗公司与早期 Kickstarter 玩具艇） | 沿用/微调深潜喙鲸剪影 |
| **Sondis** | `Sondis 深度研究` / `Sondis Deep Research` | *sonde*（探深）+ *discern*（明察辨析）原创 6 字母词；简短响亮、中英文极易排单行、品牌独创度最高 | **极净**（软件/AI 圈近乎空白） | 保留现有鲸豚剪影或声呐脉冲 |
| **Cuvier** | `Cuvier 深度研究` / `Cuvier Deep Research` | 双重致敬：深潜冠军**柯氏喙鲸**（Cuvier's beaked whale）+ 现代实证比较学奠基人**居维叶**（“由一枚证据反推完整事实”） | **干净**（无主流通用软件冲突，仅极小众高光谱工具 `Cuvis.AI`） | 极简鲸尾/贝壳/透镜线条 |
| **Bryde** | `Bryde 深度研究` / `Bryde Deep Research` | **布氏鲸**（5 字母短词），延续 DeepSeek 鲸豚家族谱系，短促顺口、单行绝不截断 | **干净**（仅小众车队租车 app，AI/研究工具空白） | 沿用鲸豚剪影 |
