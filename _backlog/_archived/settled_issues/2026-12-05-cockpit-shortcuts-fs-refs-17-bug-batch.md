---
status: 已结
opened: 2026-12-05
closed: 2026-12-05
---

# 推敲：驾驶舱快捷键所有权、离场守卫、全屏/分屏、草稿安全与引用导航批修复（BUG-640…656）

> 立卡：2026-12-05 ｜ 结项：2026-12-05 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md`（用户本轮直派：系统梳理、按根因分组、按仓库流程全部修完并静默自主执行）
> 对象：`_backlog/bugs/` 中 `BUG-640`–`BUG-656` 全部 17 张活跃缺陷卡（发现于 2026-12-05 的研究驾驶舱 UI/UX 探索轮）。

**问题与期望结果：** 17 张 P1 卡按七个共享根因簇系统收口：快捷键所有权（643/646/647）、Hub 离场守卫穿透（648/649/650）、subagent 会话解算（653）、全屏与分屏态（654/655/656）、草稿非破坏性预填（640）、布局与窗口标题栏对等（641/642/645）、能力面与引用导航（644/651/652）。每张卡走「红证 → 绿证 → 永久守卫」并把卡翻到 `已修` 归档；全量 `verify` / `test` / `typecheck` / `lint` / `release:check` 闭环。

## 聚类总表（按机制归簇）

| 卡 | 症状摘要 | 表面 / 边界 | 共有根因簇 | 严重级 | 处置 |
|---|---|---|---|---|---|
| [BUG-643](../fixed_bugs/BUG-643-blank-session-archive-shortcut-leaks-to-ui-workspace.md) | 空白会话按归档快捷键漏回 `ui-workspace` 后台归档并弹死按钮 Toast | `research-sidebar-wiring.ts` / 真浏览器快捷键边界 | 簇 A：快捷键所有权 | P1 | 已修 |
| [BUG-646](../fixed_bugs/BUG-646-electron-desktop-shortcuts-bypass-research-sidebar-wiring.md) | 桌面端 `native = true` 五条主快捷键绕过研究接线 | `research-sidebar-wiring.ts` / DSH 生产原语装配 | 簇 A：快捷键所有权 | P1 | 已修（残余记卡） |
| [BUG-647](../fixed_bugs/BUG-647-macos-web-option-cmd-n-dead-key-bypasses-research-sidebar.md) | macOS Web `Option+Cmd+N` 的 `Dead` 键被当组合输入丢弃 | `research-sidebar-wiring.ts` / DSH `shortcuts/dom` 边界 | 簇 A：快捷键所有权 | P1 | 已修 |
| [BUG-648](../fixed_bugs/BUG-648-hub-active-session-fallback-picks-method-coach-resets-workbench.md) | Hub 兜底选中 `method-coach-*` 内部会话致方法库自毁复位 | `ResearchHubPanel.tsx` / JSDOM 客户端 | 簇 B：离场守卫与锚点 | P1 | 已修 |
| [BUG-649](../fixed_bugs/BUG-649-workspace-switch-while-method-library-dirty-wipes-draft.md) | 方法库脏草稿期切侧栏工作区绕过守卫清空草稿 | `ResearchHubPanel.tsx` / 真浏览器与 JSDOM | 簇 B：离场守卫与锚点 | P1 | 已修 |
| [BUG-650](../fixed_bugs/BUG-650-sidebar-select-panel-bypasses-hub-leave-guard.md) | `selectPanel` 与 `openMember` 绕 `hubLeaveGuard` | `research-sidebar-wiring.ts` / `rightbar-nav.ts` | 簇 B：离场守卫与锚点 | P1 | 已修 |
| [BUG-653](../fixed_bugs/BUG-653-open-member-child-session-breaks-status-pill-watch-config-with-remote-error.md) | 队员子会话裸 id 崩掉状态/配置/胶囊/交付监听 | 右栏观察面 / vendor subagent 会话边界 | 簇 C：subagent 会话解算 | P1 | 已修 |
| [BUG-654](../fixed_bugs/BUG-654-evidence-tab-insert-ref-stays-trapped-in-fullscreen.md) | 全屏证据卡插入引用不退全屏 | `ResearchEvidenceTab.tsx` / 真浏览器全屏边界 | 簇 D：全屏与分屏态 | P1 | 已修 |
| [BUG-655](../fixed_bugs/BUG-655-hitl-pending-reveal-status-hijacks-split-final-pane-duplicates-tab.md) | 分屏读终稿时 `hitl.pending` 劫持分屏并重复开状态页签 | `useStatusFeed.ts` / `rightbar-nav.ts` | 簇 D：全屏与分屏态 | P1 | 已修 |
| [BUG-656](../fixed_bugs/BUG-656-final-fullscreen-toggle-unmounts-brief-slide-mode.md) | 全屏切换重挂 `BriefView` 丢失 16:9 模式与页码 | `ResearchFinalTab.tsx` / `BriefView.tsx` | 簇 D：全屏与分屏态 | P1 | 已修 |
| [BUG-640](../fixed_bugs/BUG-640-final-prefill-draft-overwrites-existing-composer-draft.md) | 二次点击「填入草稿」整框清空用户草稿 | `ResearchFinalTab.tsx` / 真浏览器交互边界 | 簇 E：草稿非破坏性 | P1 | 已修 |
| [BUG-641](../fixed_bugs/BUG-641-multi-workspace-bar-overflows-sidebar-clips-search.md) | 多工作区长名撑破侧栏把搜索钮裁出视口 | 侧栏 CSS / 真浏览器几何 | 簇 F：布局对等 | P1 | 已修（几何复测欠） |
| [BUG-642](../fixed_bugs/BUG-642-hero-research-options-clips-offscreen-narrow-viewport.md) | 390×844 首屏偏好入口被右边界裁切 | hero 样式 / 真浏览器几何 | 簇 F：布局对等 | P1 | 已修（几何复测欠） |
| [BUG-645](../fixed_bugs/BUG-645-research-sidebar-shell-misses-windows-titlebar-collapsed-rules.md) | Windows 标题栏收起态展开钮与「新研究」消失 | 侧栏壳 CSS / 真浏览器几何 | 簇 F：布局对等 | P1 | 已修（几何复测欠） |
| [BUG-644](../fixed_bugs/BUG-644-choose-workspace-fails-under-browse-capability.md) | `browse` 宿主所有目录入口报 pick 能力错误 | `workspace-boot.ts` / `vendor` `browse` 能力边界 | 簇 G：能力面与引用 | P1 | 已修 |
| [BUG-651](../fixed_bugs/BUG-651-graph-tab-drops-composite-child-at-ref-selection.md) | 复合子节点引用点开图谱无任何选中/展开 | `ResearchGraphTab.tsx` / JSDOM 与真浏览器 | 簇 G：能力面与引用 | P1 | 已修 |
| [BUG-652](../fixed_bugs/BUG-652-milestone-card-open-status-passes-mouse-event-as-session-id.md) | 「查看状态」把 React 事件当 `expectedSessionId` | `index.ts` / 里程碑卡 | 簇 G：能力面与引用 | P1 | 已修 |

## 逐卡证据与守卫

每卡的红/绿命令、`changes` 与守卫路径见各卡 `## 修复落地` 的 `json fix-evidence`。类级守卫两处：

- `tests/cockpit/client/research-bugs-640-656.spec.mjs`（16 卡；标题带卡号，`--test-name-pattern` 单卡重放）；
- `tests/cockpit/client/research-final/prefill.spec.mjs`（640 的预填决策表与页签接线）。

## 需要后续决定/补证的事项

1. **646 桌面残余**：`session.search` / `session.rename` / `workspace.add` / `session.archive` 在 `native = true` 下仍归 `ui-workspace` 命令所有（vendor 无命令替换/注销公开面）。触发条件 = 上游开放接管面或拆出可禁用的 shortcuts 行。
2. **几何复测（641/642/645）**：本轮以源码契约守卫收口，未重跑真 Chromium 几何（双工作区种子 / 390×844 / 768×900 / `data-windows-titlebar`）。
3. **655 的 UX 残留**：全屏读稿期不强制退全屏，待拍板问卡仍可能被全屏遮住；是否自动退全屏留给后续体验决定。
