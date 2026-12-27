# Agent Note: 驾驶舱快捷键所有权、离场守卫、全屏分屏、草稿安全与引用导航批（BUG-640…656）

Status: implemented
Archived: 2026-12-27

## Problem

17 张 P1 缺陷卡（2026-12-05 探索建卡）在 `packages/deep-research-pack/src/client` 上分成七个根因簇；
每簇的机制证据都在对应卡里，这里只记**为什么这样修**：

| 簇 | 卡 | 已证根因 |
|---|---|---|
| A 快捷键所有权 | 643 / 646 / 647 | ① 空白/无目标会话分支**先 return 后消费** → 手势漏回被遮蔽的 `ui-workspace`（其 `session.archive` 不查 `blank`）；② macOS Web `Option+Cmd+N` 报 `Dead`，vendor `dom.ts` 只对 dispatch 通道豁免 `composing`，fixed 通道仍标 `composing: true`；③ 桌面端 `native = true` 时原生命令直走 `ShortcutRegistry`，本包 `observeFixedInput` 旁路永不执行 |
| B 离场守卫穿透 | 648 / 649 / 650 | ① Hub 的 `activeSessionId` 三轮兜底只排 `origin === subagent`，未排 `method-editor` / `method-coach-*`；② 侧栏工作区切换与 `layout.selectPanel` 是裸通道；③ `rightbar-nav.openMember` 直接 `openSession` |
| C subagent 会话 | 653 | 观察面拿裸子会话 id `follow()`，host 地址守卫抛 `RemoteError: subagent Sessions require their durable parent address` |
| D 全屏/分屏态 | 654 / 655 / 656 | ① 证据页签插入引用不退出全屏；② `openTab` 只在**活动分屏**去重，兄弟分屏已开状态页签时劫持终稿分屏并重复新开；③ `studio-shell` / `sidebar-body` 异 `key` 重挂 `BriefView`，幻灯模式与页码归零 |
| E 草稿非破坏性 | 640 | 局部 `prefilledCopy !== null` 被当作「整框等于上次预填」，二次点击直接 `setDraft`（vendor 清空整框） |
| F 布局对等 | 641 / 642 / 645 | ① `Menu` 包裹 `<span>` 无 `min-width:0` → 长工作区名把搜索钮顶出 `overflow-x:hidden`；② hero 控件行不换行 + options 槽 `flex:none`；③ 替换 `ui-sidebar` 时漏迁 `[data-windows-titlebar]` 固定定位规则 |
| G 能力面/引用 | 644 / 651 / 652 | ① `pickDirectory()` 只服务 `native` 能力；② 图谱把复合子节点 id 直接当顶层展开 → `selectedNode` 恒 null；③ `onClick` 直传带可选参数的回调，React 事件被当 `expectedSessionId` |

## Decision

- **643 命中即消费**：凡识别为本包接管的快捷键先 `input.consume()`，再判断「该不该动作」。旧行为（不该动作就不消费）正是回漏 `ui-workspace` 的成因；`ui-workspace` 的 `session.archive` 不校验 `blank`，因此在空白会话上按归档键会直接归档并弹含死按钮的旧 Toast。
- **647 与 vendor 同构的 `Dead` 键判据**：`web + macos + KeyN + meta + alt（无 ctrl/shift）` 时把 `composing` 手势当命令手势处理并消费。判据抄自 `dom.ts` 的 `commandDeadKey`，不另造一套。
- **646 在服务执行体上接管**：新增 `session-start-ownership.ts`，只接管**裸 `startSession()`**（原生菜单/快捷键的形态 → 研究侧开跑：选中工作区 + 离场守卫 + Lead 预设），显式 `workspaceId` 调用原样透传；幂等 disposer 且只在方法仍是本适配器时还原。
- **644 native 优先、能力不可用才退回包内浏览**：回退条件严格限定 `needs the native capability` / `directory-picker/unavailable`；权限/网络失败原样上抛。浏览面只用宿主本就提供的 `listDirectory`（`browse`）拼弹窗（`DirectoryBrowseDialog` + `shell.overlay`），不新增宿主能力。
- **648 共享内部会话谓词**：`isInternalMethodSession`（`method-editor` 预设或 `method-coach-*` id）住 `src/lib/workspace/sidebar-partition.ts`，Hub 三处锚点选择统一排除；不做「run 投影豁免」——锚点没有「先当教练再当研究」的过渡态。
- **649 / 650 三通道同门**：侧栏工作区切换（`guardLeave` + `onSelectWorkspacePath`）、`selectPanel`、`openMember` 全部先过 `canLeaveActivePanel`。
- **653 单一投影家**：新增 `session-observation.ts` 承担 `subagent.address.parentSessionId ?? 自身` 与 `running` 的**唯一**快照读取；状态/配置/活标题/顶栏胶囊统一走它，交付监听对队员会话不开流（队员不是研究锚点）。
- **654 / 655 / 656**：插入引用成功即退全屏（与图谱/终稿同款）；显性化先查 `tabsIn()` 既有 `research-status`，**且只在目标会话已挂载时**命中就 `focus(tabId)` 并展开右栏（`tabsIn` 能读到未挂载会话的布局，而 `focus` 只作用于当前挂载面，跨会话误判会静默吞掉显性化），否则走原有的挂载等待后新开；演示态与页码提升到页签体（`useBriefSlides`，按「会话 + 目录 + 文件」作用域复位）。
- **640 决策表 + 可见草稿**：`prefillActionOf` 三态（空框或整框恰等于上次预填 → `replace`；同一条再点 → `skip`；其余 → `append`）；读不到草稿（宿主没给 `useInput`）一律只追加。插入失败**不再**回退 `setDraft`——整框重写会顺手丢掉用户挂在草稿里的引用胶囊。
- **641 / 642 / 645** 分别补 flex 收缩约束、hero 行换行与文案省略号、Windows 标题栏规则族逐条镜像。

## Alternatives considered

- **646：注册同名命令覆盖 `session.new`** — vendor `Shortcuts.register` 对重复 id 直接 throw，取不到他人的 disposer；不可行。
- **646：禁用 `ui-workspace` 由本包复刻 `uiWorkspace` 服务** — 服务面（会话创建/归档/目录原语/团队路由）全在产品依赖上，复刻面过大且必然漂移；否决。
- **646：直接动 `Shortcuts` 私有 `registry`（删命令再注册）** — 私有状态手术，HMR/卸载语义全失守；否决（本仓纪律也禁止影子契约）。
- **644：把 `pickDirectory` 的失败改成提示「请改用系统文件框」** — 在 `browse` 宿主上没有任何 native 文件框，等于功能永久不可用；否决。
- **644：直接渲染 vendor `ui-directory-picker-browse` 的流程组件** — 其 `DirectoryBrowser` 非包导出，`sidebar.workspaces.directoryFlow` 又是 `ui-workspace` 独占声明的子槽（重复声明触单声明铁律）；否决。
- **643：保留「不该动作就不消费」，改为在 `ui-workspace` 侧拦 blank** — 那要改 vendor；否决。
- **656：把两条布局分支合成同一个容器**（只换 class）— 会改动终稿页签的滚动/宽度语义，回归面远大于收益；改为状态提升。

## Consequences

- 新增两个永久守卫（同边界、keyless、`--test-name-pattern` 单卡可重放）：`tests/cockpit/client/research-bugs-640-656.spec.ts`（16 卡）与 `tests/cockpit/client/research-final/prefill.spec.ts`（640）。每卡 `json fix-evidence` 记逐卡红证（先按卡回退被修文件实跑 exit=1，再还原 exit=0）。
- 同批同步的账与生成物：`tests/fixtures/guard-ledger/ledger.json`（17 条）、`tests/fixtures/asset-ledger/ledger.json`、`tests/INDEX.generated.md`、`docs/reference/{cockpit-registry,package-catalog}.generated.md`、`_dist/`（安装手册 + tgz 重建）、`tests/checks/test-infra/client-surface.test.ts`（两个新装配件的 smoke 理由）、`browser-plugin.spec.mjs`（样式补丁计数 5）。
- 两处既有断言按行为变更同步：`research-sidebar.spec.mjs`（空白会话 rename/archive 由「不消费」改为「必须消费」）、`final-studio-r2.spec.mjs`（重复点击预填由「必须 setDraft」放宽为「不得再次拼接」）。
- **明写的证据缺口**：641/642/645 只以源码契约守卫收口，**未重跑真 Chromium 几何复测**；646 只在 JSDOM + 服务替身边界验证，未在 Electron 实机跑；655 不强制退全屏，全屏读稿期问卡仍可能被遮住（留给后续 UX 决定）。
- **646 残余**：桌面端 `session.search` / `session.rename` / `workspace.add` / `session.archive` 仍归 `ui-workspace` 命令所有（公开面无接管点）。触发条件 = 上游暴露命令替换/注销面，或 `ui-workspace` 拆出可禁用的 shortcuts 行；届时按同批守卫复测。
- 17 张卡全部 `已修` 归档到 `_backlog/_archived/fixed_bugs/`，`去向：implemented — 批 Note`。
