---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-526：侧栏「深挖」静默吞掉指令发送失败，且无冷会话等待与防重入锁

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — promoteSession 先 open + ensureSessionReady(sessions.using) 再发指令，{ ok: false } 转 throw，行与菜单双加 promotingId 防重入锁，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在左侧栏「其他对话」分组点击行内「深挖」快捷胶囊或行级「…」菜单中的「转为深度研究」时，存在三处可靠性缺陷：

1. **发送失败完全静默（违反 `fail-loud`）**：底层 `sendInstruction` 捕获全部错误并返回 `{ ok: false, detail }` 而不抛异常；但 `promoteSession` 丢弃了返回值，导致当 `remote.prompt` 被拒绝、网络断连或冷会话尚未打开时，界面切进目标会话后没有任何报错提示，用户误以为深度研究已启动。
2. **冷会话竞态**：`promoteSession` 调用同步 `openSession(sessionId)` 后立即发出 `sendInstruction(sessionId, ...)`，不等待会话完成挂载/打开，冷会话首次发送极易撞上未就绪拒绝。
3. **无防重入锁**：快速连点「深挖」或菜单项不会禁用按钮，会向同一会话连续投递多条重复的立项指令。

## 分诊与授权

- 严重级：P1 — 「其他对话 → 一键深挖」是新侧栏的核心升级路径，静默吞错会让非专家管理者干等无响应。
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 指令发送失败不得静默吞掉
- 触及面：pack 公共行为 — 侧栏「一键深挖」主路径
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 读码已证 + 单测可 100% 复现
边界：client

1. 审阅 [lead-prompt.ts](../../../packages/deep-research-pack/src/client/lead-prompt.ts)（L15–26）：`sendInstruction` 在 `steer` 与 `queue` 均失败或抛出异常时，始终 `return { ok: false, detail }`，永不 `reject`。
2. 审阅 [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts)（L155–159）：`promoteSession` 执行 `await deps.sendInstruction(sessionId, ...)` 后未检查 `res.ok`，函数正常 `resolve`。
3. 审阅 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L460–469）：`runSafe(() => promoteSession(item.id))` 仅靠 `.catch` 展示 `noticeBar`，且按钮未绑定 `promotingId` 禁用态。

## 根因（假设 → 已证）

已证：
1. `createLeadPrompt().sendInstruction` 采用返回值协议 `{ ok: boolean; detail: string }`，而 `registerResearchSidebar` 将其按「失败必抛错」的 Promise 契约接线（`sendInstruction: (...) => Promise<unknown>`），未把 `!res.ok` 转为 `throw new Error(res.detail)`。
2. [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) 未维护按 `sessionId` 粒度的 `promoting` 在途锁，也未在发送前等待会话就绪。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（统一核查所有消费 `sendInstruction` 的 client 入口，避免返回值协议与抛错协议混接）
- 「返回值错误协议（`{ ok: false }`）被装进仅监听 `catch` 的通用封装（`runSafe`）」是典型的静默吞错源。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 将 `RegisterResearchSidebarDeps['sendInstruction']` 收窄为显式 `{ ok: boolean; detail?: string }`，当 `!res.ok` 时 `throw new Error(res.detail || ...)` 使 `runSafe` 诚实呈现错误提示；
- 在 `ResearchSidebarBrowser` 增加 `promotingSessionId` 在途禁用态防重复提交，并确认冷会话打开后再发指令。

## 修复判据

1. 当 `sendInstruction` 返回 `{ ok: false, detail: 'session not ready' }` 时，点击「深挖」或菜单「转为深度研究」必须在界面显性报错，不得静默成功。
2. 同一会话「深挖」在途期间重复点击不触发第二次 `sendInstruction` 调用。
3. 正常返回 `{ ok: true }` 时仍保持零弹窗一键进入会话并触发立项。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-526：sendInstruction 返回 { ok: false } 被 promoteSession 静默吞掉且允许并发重入"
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
