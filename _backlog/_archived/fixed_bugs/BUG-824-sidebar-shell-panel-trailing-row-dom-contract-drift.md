---
status: 已修
severity: P2
opened: 2026-12-16
---

# BUG-824：ResearchSidebarShell 面板行缺 vendor sidebar.panel.trailing 行 DOM 契约（aria-describedby + .panelTrailing 包裹 span）

> 严重级别：P2｜发现：2026-12-16｜状态：已修（2026-12-16；`ResearchSidebarShell` `PanelRow` 补齐 `useId()` `aria-describedby` 与 `<span className={css.panelTrailing}>` 包裹，样式同步 vendor `.panelTrailing`；去向：none — 对齐 vendor `SidebarRoot` DOM/CSS 契约；审查：agent — 侧栏 React 19 单测 26/26 全绿）

## 症状
0.3.0 迁移新增的 `sidebar.panel.trailing` 工厂槽：本包的**工厂槽契约面已对齐**（槽名 `sidebar.panellist.trailing`、owner props `{id,wide,active}` 透传、`only:id` 路由、空态渲染 nothing、children 声明 `{kind:'list',scope:'root',inline:true}`——进程内 C1/C3 全绿），但**行 DOM 契约漂移**：vendor `ui-sidebar` 的面板行按钮把 trailing 内容包进 `<span id={trailing} className={css.panelTrailing}>` 并用 `aria-describedby={trailing}` 链到按钮（`SidebarRoot.tsx:78,94`）；本包 `ResearchSidebarShell.tsx` 的 `PanelRow`（:94-125）裸渲染工厂输出、无 describedby 链、无包裹 span。后果：第三方/宿主注册的 trailing 内容（vendor 合同示例 = 「66 waiting」类计数徽标）无法可达性描述行按钮（vendor 合同原文：*its text describes that button for assistive technology*），其装饰部分该标 `aria-hidden` 的契约也无落点；布局语义（inline span 包裹）不一致。

进程内证据：React 19 jsdom 渲染真 `ResearchSidebarShell`，行按钮 `aria-describedby` 为 null、行内无 `panelTrailing` 包裹 span（C4 两项红）。证据 = `runtime/explore/2026-12-16-030-sweep/client-state2/probe.spec.ts` test C + `results.json` C4.*。

## 分诊与授权
- 严重级：P2 — 可达性/契约 parity 缺陷；当前部署若无 trailing 注册则无可见症状（本包不注册 `sidebar.panellist.trailing`，vendor `ui-workspace` 源内也未发现注册者），故不阻断主路径；但该槽是 0.3.0 公共扩展点，任何下游注册即刻踩中。
- 表面 / 边界：pack client（sidebar 壳）/ ③ 注册 + ② 行为（进程内真渲染对照）
- DSH 不变量：不适用（Surface Replacement Parity 缺口——本包替换 vendor `sidebar` 壳时的槽渲染 parity 义务）
- 触及面：文档合同候选 — `docs/contracts/client-ui.md` 若登记过 trailing parity 义务需同步；未触入口链/门禁
- 授权：自授权（P2 修理型修复）
- 批：none

## 复现
复现状态：稳定 — 同命令 test C（C4 两断言）
边界：pack client（进程内 React 19 渲染 ResearchSidebarShell） — `probe.spec.ts` C
最小复现：渲染 `ResearchSidebarShell`（panels 含一条、`renderFactorySlot` 假实现记录调用）→ 行按钮存在且 trailing 工厂被调用（C3 绿）→ `button.getAttribute('aria-describedby')` 为 null、行内无 `.panelTrailing` span（C4 红）。
vendor 对照正本：`vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:78`（`aria-describedby={trailing}`）与 `:94`（`<span id={trailing} className={css.panelTrailing}>`）+ `tests/panel-list.client.spec.tsx:534-…`（「describing the row button」契约行为测试）。

## 根因（已证）
0.3.0 迁移实现 `ResearchSidebarPanelTrailing`/`PanelRow` 时按工厂槽**契约的类型面**（slots.ts 声明）对齐了槽与 children 声明，但没有移植 vendor 行渲染的**DOM/可达性包装**（trailing span + describedby 链）——迁移 Note §8 记录了「同步注册工厂槽并把面板行尾随内容渲染出来」，未记录行包装层。
根因证据：probe C4 对照 + vendor SidebarRoot 原文（上引）。
DSH 不变量：不适用。

## 牵出的失败类
- Surface Replacement Parity 第 N 次（本包替换 vendor `sidebar` 壳；0.2.2 时 icon 槽对齐过一次，0.3.0 新增的 trailing 槽只对了类型面没对 DOM 面）｜处置：类修建议 — 对 vendor 壳替换面建立「槽渲染 parity = 类型面 + 行 DOM 包装」的双面核对习惯（新槽迁移时照抄 vendor 行渲染原文），必要时在 client-ui.md 登记核对清单。

## 修法
`ResearchSidebarShell.tsx` `PanelRow`：行按钮加 `aria-describedby={trailingId}`，trailing 工厂输出包 `<span id={trailingId} className={css.panelTrailing}>`（id 稳定生成，对齐 vendor `useId` 用法）；顺带核对 `PanelMoreMenu` 行（More 行不渲染 trailing，与 vendor 一致即可）。CSS 侧 `ResearchSidebarShell.module.css` 需补 `.panelTrailing` 等价样式（inline span、折叠态角标定位可后跟）。

## 修复判据
- C4 两断言红转绿：行按钮带 `aria-describedby` 指向存在的 trailing span（id 稳定、随行）；span 为 inline 元素且工厂输出渲染于其内；
- 邻接变体：① 有 trailing 注册时文本进入按钮可访问名/描述链（对照 vendor panel-list spec 的 describedby 行为断言）；② 无注册时空 span 不产生多余可访问文本（vendor 空态行为）；
- 负控：`sidebar.panel.icon` 行为不变（C1/C3 全绿保持）。

## 修复关联
已修进树（`packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx` + `ResearchSidebarShell.module.css` + `tests/cockpit/client/research-sidebar.spec.ts`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.module.css",
    "tests/cockpit/client/research-sidebar.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-sidebar.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-824：行按钮 aria-describedby 缺席，行内无 .panelTrailing span 包裹"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/research-sidebar.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.ts"
  }
}
```

负控全绿：空态 span 无多余文本、`sidebar.panel.icon` 与行点击行为保持不变。
