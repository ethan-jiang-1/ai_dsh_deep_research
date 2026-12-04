---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-537：`cockpit-locale.entry.mjs` S29 在点击交付会话即自动弹出终稿页签后失灵报错

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — cockpit-locale openGuide 通过 addTab 显式打开并聚焦 [data-research-face] 所在研究状态页签，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
运行 `node --import tsx/esm checks/smoke/cockpit-locale.entry.mjs` 时 4/5 通过，唯有 S29（`en 1 evidence file 单数`）稳定失败：期望读取 `research-status` 右栏状态文案中的 `1 evidence file`，实际只读到终稿页签（`Final report ReaderAuditClaims (0)Audit edition · v1...`）。

## 分诊与授权
- 严重级：P1（英文复数本地化冒烟 S29 当前红灯）
- 表面 / 边界：`checks/smoke/cockpit-locale.entry.mjs` (`openGuide`) × `ResearchSidebarBrowser.tsx` 自动打开交付终稿逻辑
- DSH 不变量：门禁导航与新版侧栏点击行为契约一致
- 触及面：`checks/smoke/cockpit-locale.entry.mjs:143-164`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — 直接执行 `node --import tsx/esm checks/smoke/cockpit-locale.entry.mjs` 必现
边界：keyless

1. `openSessionById` 点击已交付会话 `drt_unsc-p5-members`。在新版 `ResearchSidebarBrowser` 中，点击已交付行触发 `onOpenReport` -> `openSessionFinal`，立刻展开右栏并切到 `ResearchFinalTab`（已挂载 `[data-sidebar-right-tab]`）。
2. S29 随后调用 `openGuide(page, 'research-status')`。`checks/smoke/cockpit-locale.entry.mjs:143-164` 在每次循环先检查 `page.locator('[data-sidebar-right-tab]').count() > 0`，第一轮（`i=0`）即命中已经打开的 `ResearchFinalTab` 并提前 `break`，根本没有点击 `[data-sidebar-right-guide-entry="research-status"]` 切换页签！
3. S29 从终稿页签正文读不到 `1 evidence file` 而失败（实测输出 `Final report ReaderAuditClaims (0)Audit edition · v1...`）。

## 根因（假设 → 已证）
已证：`openGuide(page, tabId)` 将「任意右栏页签已打开（`[data-sidebar-right-tab]` count > 0）」等价为「目标 `tabId` 已打开」，在侧栏改版改为点击交付会话自动打开 `research-final` 后失效，导致未真正切换到 `research-status`。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 `checks/lib/` 与 `checks/smoke/` 中所有依赖点击会话后右栏默认未展开假设的辅助函数

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `openGuide(page, tabId)` 中显式断言目标属性 `[data-sidebar-right-tab="${tabId}"]`（并在非目标 tab 时主动点击导览入口切换到 `tabId`）。

## 修复判据
1. `node --import tsx/esm checks/smoke/cockpit-locale.entry.mjs` 全量 5/5 PASS。
2. `openGuide(page, 'research-status')` 在右栏已展开于 `research-final` 时仍能准确切换至 `research-status` 并校验单数形式 `1 evidence file`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "checks/smoke/cockpit-locale.entry.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cockpit-locale.entry.mjs S29 S30",
    "exit": 1,
    "output": "FAIL S29 en 1 evidence file 单数 — 误读已打开的 Final report 页签正文"
  },
  "green": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cockpit-locale.entry.mjs",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/cockpit-locale.entry.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
