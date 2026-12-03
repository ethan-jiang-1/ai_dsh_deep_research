---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-529：ResearchSidebarShell 声明 `sidebar.panellist.actions` 子槽却从未渲染，上游与插件的侧栏扩展入口静默落空

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — wiring 订阅 sidebar.panellist.actions 与 unpinnedPanels，ResearchSidebarShell 通过 PanelMoreMenu 按需渲染插件列表项，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

新左侧栏薄壳 `ResearchSidebarShell` 替代了上游 `ui-sidebar` 并原样声明了 8 个标准子槽（含 `sidebar.panellist.actions`），但在组件 JSX 中从未调用 `renderSlot('sidebar.panellist.actions', ...)`：

1. DSH 内置的 `ui-entry-customization` 插件通过 `ctx.slots.inject('sidebar.panellist.actions', ...)` 成功挂载其 `EntryMenuContent`（提供「浏览插件 / 创建带左侧栏入口的插件」菜单项），没有任何告警或错误，但 UI 永远不渲染该入口。
2. 任何第三方或后续上游插件向 `sidebar.panellist.actions` 注册的侧栏扩展菜单都会静默掉进黑洞。

## 分诊与授权

- 严重级：P1 — 声明了标准扩展槽却不渲染是「空头契约」，违反 DSH 槽位组合承诺与 `fail-loud`。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarShell.tsx`、`packages/deep-research-pack/src/client/research-sidebar-wiring.ts` / client + 浏览器
- DSH 不变量：registrations are effects / fail-loud — 声明的子槽被成功注入后不得静默丢弃渲染
- 触及面：pack 公共行为 — 左侧栏宿主槽位完整度
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 读码 + 实机通道 `http://127.0.0.1:3083` 验证
边界：client + 浏览器

1. 审阅 [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)（L117）：已声明 `[RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT]: { kind: 'list', scope: 'root' }`。
2. 审阅 [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarShell.tsx)（L274–288）：`<nav>` 仅遍历渲染 `sidebar.panellist`，通篇零 `renderSlot(RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT, ...)` 调用；而上游 `vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.tsx`（L103–122）通过 `PanelMoreMenu` 渲染该槽。
3. 实机通道 `http://127.0.0.1:3083` 观测 `[data-testid=research-sidebar-shell] nav button` 仅含 `[{"label":"方法与归档"}]`，无任何 `sidebar.panellist.actions` 触发入口。

## 根因（假设 → 已证）

已证：
编写 `ResearchSidebarShell` 时为了保证 `SlotCore` 8 个标准子槽不断链，在注册选项 `children` 中声明了 `sidebar.panellist.actions`，并在 Props 类型里列入 `PropsRenderSlots<... | 'sidebar.panellist.actions'>`，但遗漏了上游 `ui-sidebar` 对应的 `useEntryActions` 占用监听与 `PanelMoreMenu` 渲染（或按需在底部折叠收口渲染）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（同步盘点 `ResearchSidebarShell` 声明的全部 8 个子槽，确保每个声明的子槽都有对应 `renderSlot` 消费，且用单测守住）
- 「声明槽位满足注册不报错，但 JSX 漏写 `renderSlot`」会在静默中吞掉宿主或插件贡献。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 与上游 `vendor/dsh/packages/client/ui-sidebar/src/client/SidebarRoot.tsx` 对齐：当 `sidebar.panellist.actions` 有非空注册时渲染对应触发入口（或按管理者无痛定位收进克制的折叠更多入口并传递完整 `entries / onOpen / onPinnedChange / onDismiss` owner props），并在单测断言注册项实际可见。

## 修复判据

1. 向 `sidebar.panellist.actions` 注册测试项后，`ResearchSidebarShell` 必须渲染可触发的入口并在打开后展示该注册项内容。
2. 当 `sidebar.panellist.actions` 无任何注册项时，不渲染多余的空菜单按钮，保持侧栏简洁。
3. `ResearchSidebarShell` 声明的 8 个标准子槽全部有对应 `renderSlot` 消费路径。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarShell.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-529：注入 sidebar.panellist.actions 后 ResearchSidebarShell 未渲染更多操作入口"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
