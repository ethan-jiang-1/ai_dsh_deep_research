---
status: 已结
opened: 2026-12-04
closed: 2026-12-04
---

# 推敲：研究驾驶舱新侧栏与首屏缺陷批修复程序（BUG-515…531）

> 立卡：2026-12-04 ｜ 结项：2026-12-04 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md`（用户 2026-12-04 授权全量自主修完）
> 对象：`_backlog/bugs/` 中 `BUG-515`–`BUG-531` 共 17 张活跃卡，外加源码核查同机制漏出的 2 处同类点（`ResearchHubPanel`/`resolveRunSessionMatch` 漏滤已归档会话、`DefaultsPanel` audience 输入框漏 IME Enter 守卫）。

**问题与期望结果：** 左侧栏薄壳（`ResearchSidebarShell`）、参谋台三段列表（`ResearchSidebarBrowser`）、空白首屏 `StartCard` 与 `ResearchHubPanel` 在 [ec8e8462](../../../packages/deep-research-pack/src/client/index.ts) 上线后经实机走查集中暴露 17 项缺陷（含 P0 归档闭环断裂与死空屏、已归档会话泄漏、快捷键与 `ui-workspace` 接缝断裂、键盘/IME/无障碍交互漏洞及样式/状态机偏差）。期望按「先根因聚类 → 共享底座先红后绿 → 双半构建与真浏览器端到端验证 → 批 Note 与同暂存集归档」一次性闭环修复，零 `vendor/dsh/` 修改。

## 聚类总表（按机制归簇）

| 卡 | 症状摘要 | 表面 / 边界 | 机制 | 共有根因簇 | 严重级 | 处置 |
|---|---|---|---|---|---|---|
| [BUG-515](../fixed_bugs/BUG-515-sidebar-archive-no-undo-recovery-and-dead-screen.md) | 归档无撤销/恢复入口、在途缺确认、归档当前会话死空屏+释放异常 | `research-sidebar-wiring.ts` / `ResearchSidebarBrowser.tsx` | 替换 `WorkspaceBrowser` 后裸调低层 `archiveSession` 且 `clearMain` 无兜底落点 | 簇 A：`ui-workspace` 接缝断裂 | P0 | 修复（同源闭环） |
| [BUG-529](../fixed_bugs/BUG-529-sidebar-shell-declares-panellist-actions-slot-unrendered.md) | `sidebar.panellist.actions` 声明未渲染 | `ResearchSidebarShell.tsx` / `research-sidebar-wiring.ts` | 替代 `ui-sidebar` 时漏渲染 `PanelMoreMenu` | 簇 A：`ui-sidebar` 槽位契约 | P1 | 修复（按需渲染） |
| [BUG-530](../fixed_bugs/BUG-530-sidebar-shortcuts-sync-snapshot-and-workspace-add-noop.md) | `shortcuts` 同步抓拍且 `workspace.add` 快捷键失效 | `research-sidebar-wiring.ts` | 同步读取 `catalog` + 只拦截 `session.search` | 簇 A：快捷键接缝断裂 | P2 | 修复（响应式桥接+统一拦截） |
| [BUG-516](../fixed_bugs/BUG-516-startcard-recent-runs-shows-archived-sessions.md) | `StartCard` 最近研究未滤已归档，点击陷死空屏 | `StartCard.tsx`（+ `ResearchHubPanel.tsx` / `research-projection.ts`） | 消费 `useSessions` 未对齐 `archivedSessionIds` | 簇 B：跨面共享真值缺失 | P1 | 类修（全消费方统一过滤） |
| [BUG-527](../fixed_bugs/BUG-527-startcard-recent-runs-shows-ongoing-spinner-for-paused-sessions.md) | `StartCard` 给暂停历史课题画旋转蓝点 | `StartCard.tsx` / `src/lib/` | 运行态圆点投影未抽共享纯函数 | 簇 B：跨面共享真值缺失 | P1 | 类修（共享纯函数） |
| [BUG-524](../fixed_bugs/BUG-524-sidebar-nav-bypasses-method-library-leave-guard.md) | 侧栏导航绕过方法库离页守卫 | `client/index.ts` / `ResearchHubPanel.tsx` | 离页守卫留在 Hub 局部 ref | 簇 B：共享导航协调缺失 | P2 | 类修（提升至 `client/index.ts`） |
| [BUG-531](../fixed_bugs/BUG-531-sidebar-stale-workspace-filter-and-frozen-relative-time.md) | 删工作区残留幽灵筛选；相对时间不刷新 | `ResearchSidebarBrowser.tsx` | 未对外部工作区集合做存在性收敛 + 无分钟刷新 | 簇 B+E：状态收敛与定时刷新 | P2 | 修复 |
| [BUG-526](../fixed_bugs/BUG-526-sidebar-promote-swallows-failure-and-lacks-lock.md) | 「深挖」吞发送失败、冷会话竞态、无重入锁 | `research-sidebar-wiring.ts` / `ResearchSidebarBrowser.tsx` | 返回值协议 `{ ok: false }` 混接 `runSafe` 异常路径 | 簇 C：失败协议与重入防护 | P1 | 类修 |
| [BUG-520](../fixed_bugs/BUG-520-sweep-old-chats-no-confirm-no-lock-and-archives-pinned.md) | 「整理旧对话」零确认、无锁、吞错误且归档置顶项 | `sidebar-partition.ts` / `ResearchSidebarBrowser.tsx` | 漏 `isPinned` 保护 + 无确认弹窗与执行锁 | 簇 C：破坏性批操作防护 | P1 | 修复 |
| [BUG-519](../fixed_bugs/BUG-519-rename-modal-ime-enter-submits-and-hides-error.md) | 重命名 IME Enter 误提交、报错藏遮罩后、与快捷键分裂 | `SidebarRowMenu.tsx` / `ResearchSidebarBrowser.tsx` / `wiring`（+ `DefaultsPanel.tsx`） | 缺 IME 守卫、错误未内显、未拦截 `session.rename` | 簇 A+C+D | P1 | 类修（含 `DefaultsPanel` IME） |
| [BUG-517](../fixed_bugs/BUG-517-sidebar-row-keydown-hijacks-menu-and-child-buttons.md) | 会话行 `onKeyDown` 劫持子按钮与 Portal 菜单 | `ResearchSidebarBrowser.tsx` | `onKeyActivate` 未校验 `target === currentTarget` | 簇 D：键盘事件冒泡误拦截 | P1 | 类修（全行统一守卫） |
| [BUG-525](../fixed_bugs/BUG-525-sidebar-search-clear-focus-notice-dismiss-and-dup-aria.md) | 清空搜索丢焦点、提示条不可关、重复 `aria-label` | `SidebarRowMenu.tsx` / `ResearchSidebarBrowser.tsx` / `ResearchSidebarShell.tsx` | 缺少聚焦回传、关闭按钮与区分性可访问名 | 簇 D：焦点与 A11y 细节 | P2 | 修复 |
| [BUG-518](../fixed_bugs/BUG-518-other-chats-drawer-cannot-collapse-when-active.md) | 「其他对话」选中或搜索命中时无法手动折叠 | `ResearchSidebarBrowser.tsx` | 布尔或覆盖用户手动切换态 | 簇 E：局部展开状态机 | P1 | 修复（边沿触发同步） |
| [BUG-528](../fixed_bugs/BUG-528-sidebar-search-shows-no-matches-when-other-sections-match.md) | 搜索命中其他区时「研究报告 0」硬显「无匹配」 | `ResearchSidebarBrowser.tsx` | 全局空态文案错放在必显子分区 | 簇 E：搜索空态与显隐 | P1 | 修复 |
| [BUG-521](../fixed_bugs/BUG-521-sidebar-active-and-other-rows-missing-pin-indicator.md) | 「进行中」与「其他对话」置顶不显图钉图标 | `ResearchSidebarBrowser.tsx` | 仅 `delivered` 行渲染 `pinGlyph` | 簇 E：四形态行渲染统一 | P2 | 修复 |
| [BUG-522](../fixed_bugs/BUG-522-startcard-template-click-overwrites-user-edited-draft.md) | 起题模板二次点击静默覆盖手写草稿 | `StartCard.tsx` | 未通过 `useInput` 校验草稿是否已被手改 | 簇 E：草稿保护 | P2 | 修复 |
| [BUG-523](../fixed_bugs/BUG-523-hub-segmented-tabs-label-wraps-and-clips.md) | Hub 「研究透镜与默认」页签折行裁切 | `hub.module.css` | `.tabsControl` 写死 `max-width: 360px` | 簇 E：布局宽度约束 | P2 | 修复 |

## 方案与取舍

1. **归档恢复与撤销（BUG-515）**：保持 `ui-workspace` 服务与 `vendor/dsh/` 只读；通过 `observeFixedInput` 统一接管 `session.archive` / `session.rename` / `workspace.add` / `session.search`，在 `ResearchSidebarBrowser` 内闭环处理「停止并归档」确认弹窗、原生 `Toast` 撤销/跳转、「已归档对话」折叠视图与还原按钮，并在归档当前打开会话成功后切回工作区空白「新研究」视图。
2. **「整理旧对话」确认（BUG-520）**：改为弹出原生 `Modal` 显示待归档数量（已排除置顶会话）后再执行，执行期加防重入锁并汇总部分失败详情；同步更新 `research-sidebar.spec.mjs` 对应断言。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

不适用 — 不改变持久存储格式、节点拓扑或协议字段，仅修复客户端交互、共享投影消费与纯函数过滤逻辑。

## 验收标准

1. **L0 全量**：`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint` 全部退出 0（零跳过）。
2. **双半构建与真浏览器（keyless）**：`packages/deep-research-pack` 构建通过，`client-load.entry.mjs --seed tests/fixtures/client-load-home` 与 `cockpit-locale.entry.mjs` 通过（覆盖 `BUG-523` 中英文页签无折行裁切）。
3. **实机交互走查**：通过 `run-driver.mjs up` 在真实 Chromium 对 `BUG-515`–`BUG-531` 关键路径逐项验证（归档撤销/还原/停止并归档/无死空屏、StartCard 过滤与状态点、键盘与 IME Enter、清理旧对话确认、快捷键），无控制台异常。
4. **收尾归档**：每张卡附带 `json fix-evidence`（`changes`/`red`/`green`/`guard`），同暂存集提交并归档至 `_backlog/_archived/fixed_bugs/`。

## 关闭条件

17 张缺陷卡（BUG-515..531 + 两处同类点）已全量完成红→绿修复、通过 L0/build/verify/test/typecheck/lint 与真浏览器验证、完成对抗审校，随批 Note（[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)）并入归档。
