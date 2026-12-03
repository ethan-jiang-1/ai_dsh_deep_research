---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-527：首页 StartCard「继续最近研究」无视会话 `running` 真值，给已暂停历史课题画旋转蓝点与左栏矛盾

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 抽出 resolveSessionDotState 并在 StartCard 与 SidebarBrowserSections 共用 running === true 真值折算圆点状态，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

打开空白「新研究」首屏时，同一屏幕左侧栏与中间 `StartCard`「继续最近研究」对完全相同的两个历史未完成会话展示出截然相反的状态：

- **左侧栏「进行中」**：`薄装配探针会话`、`头部 GPU 显卡游戏选购对比` 显示灰色静默圆点（`_dot`）+ 副文案「未完成 · 点此继续」；
- **同屏中间 StartCard「继续最近研究」**：同一两个会话胶囊前却画着持续旋转的蓝色活跃加载圈（`<svg class="_spinner_..." data-state="ongoing">`），误导用户以为它们仍在后台跑任务。

## 分诊与授权

- 严重级：P1 — 同屏两个界面对同一课题给出矛盾的运行态信号，直接违背「诚实状态」与管理者零焦虑原则。
- 表面 / 边界：`packages/deep-research-pack/src/client/StartCard.tsx` / client + 浏览器
- DSH 不变量：verify the world — UI 状态必须由原生 `raw.running` 真值驱动，不得由持久化 `phase === 'running'` 臆造「正在运行」
- 触及面：pack 公共行为 — 首屏 StartCard 最近研究续接条
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083`（Chromium 1280×800，zh-CN）端到端复现
边界：client + 浏览器

1. 打开 `http://127.0.0.1:3083/?token=<token>`，点击左侧栏「新研究」进入空白首屏。
2. 对比同屏 DOM：
   - 左侧栏 `[data-sidebar-section=active]` 中 `薄装配探针会话` 与 `头部 GPU 显卡游戏选购对比` 渲染静默圆点与「未完成 · 点此继续」；
   - 中间 `[data-testid=deep-research-start-recent]` 中 `data-recent-slug="cn-us-gpu-gap"` 与 `data-recent-slug="gaming-gpu-flagship-pick"` 均渲染 `<svg data-state="ongoing">` 旋转蓝圈。

## 根因（假设 → 已证）

已证：
1. [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L351–368）已改为读取 DSH 原生 `raw.running === true` 区分 `ongoing` 与 `idle`。
2. 但 [StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx)（L236–253、L336–340）既未从 `sessionsSnap.byId[id]` 读取 `running` 字段，也把所有非 `hitl_pending` / 非 `delivered` 投影硬编码为 `dotState = 'ongoing'`：
   ```ts
   const dotState = item.projection.phase === 'hitl_pending'
     ? 'warning'
     : item.projection.phase === 'delivered'
       ? 'done'
       : 'ongoing'
   ```

## 牵出的失败类

- 同机制第 2 次（此前左侧栏刚修过同类问题）｜处置：类修（将「投影 phase × 原生 running → StateDot 状态」抽成 `src/lib/` 共享纯函数，供 `ResearchSidebarBrowser` 与 `StartCard` 同源消费）
- 同一会话运行态的视觉映射散落在多个组件各自写 `if/else`，修一处漏另一处。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 在 `src/lib/` 提供共享纯函数推导会话状态点（`hitl_pending → warning`、`delivered → done`、`running === true → ongoing`、其余 `idle`）；
- `StartCard.tsx` 读取 `row.running === true` 并复用该共享函数（同步联动 `BUG-516` 过滤已归档会话）。

## 修复判据

1. `phase === 'running'` 但 `row.running !== true` 的历史未交付会话，在 `StartCard`「继续最近研究」中渲染 `StateDot state="idle"`（非 `ongoing` 旋转圈），与左侧栏完全一致。
2. 仅当 `row.running === true` 时才渲染 `StateDot state="ongoing"`；`hitl_pending` 与 `delivered` 分别保持 `warning` 与 `done`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "tests/cockpit/client/start-card.spec.mjs",
    "tests/cockpit/lib/events/research-projection.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/start-card.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-527：StartCard 对 running!==true 历史未交付课题错画 ongoing 旋转圆点"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/start-card.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/start-card.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
