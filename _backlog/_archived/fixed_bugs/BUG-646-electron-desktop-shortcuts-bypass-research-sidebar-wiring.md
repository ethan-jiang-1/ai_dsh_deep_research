---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-646：Electron 桌面端（`native = true`）下 5 条主快捷键与原生菜单项完全绕过 `research-sidebar-wiring.ts`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 Electron 桌面端（macOS 与 Windows，即 `shortcuts` 运行时 `native = true`）通过键盘快捷键或原生应用菜单触发 `session.new`（`Cmd/Ctrl+N`）、`session.search`（`Cmd/Ctrl+K`）、`workspace.add`（`Cmd/Ctrl+O`）、`session.rename`（`Cmd/Ctrl+Opt/Alt+G`）、`session.archive`（`Cmd/Ctrl+Shift+A`）时，`research-sidebar-wiring.ts` 的全部处理逻辑**一次也不会执行**：
- `session.search` 与 `session.rename`：完全无响应（驱动未挂载的 `ui-workspace` `WorkspaceBrowser` 状态）；
- `workspace.add`：报错 `shortcut.noPicker`（因 `ui-workspace` 未拿到 `directoryFlow`）；
- `session.new`：直接调用 `uiWorkspace.startSession(undefined)`，无视侧栏当前选中的 `selectedWorkspacePath` 并绕过 `ResearchHubPanel` 未保存草稿离开守卫；
- `session.archive`：绕过 `ResearchSidebarBrowser` 的活动拒绝提示、当前会话收口（`onArchivedCurrent`）与撤销 Toast。

## 分诊与授权
- 严重级：P1 — 桌面客户端全量会话/工作区主快捷键与菜单操作失效或绕过研究工作区/离场守卫
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（176–231 行） / DSH `shortcuts` + `ui-workspace` 生产原语装配边界
- DSH 不变量：表面替换对等性（接管命令须在 `ctx.shortcuts` 注册层覆盖或协同，不可仅挂 Web `keydown` 监听器）
- 触及面：none — 客户端快捷键接线边界错位
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 使用 DSH 真实 `ShortcutRegistry` + `ui-workspace` 装配 `research-sidebar-wiring`，以 `native = true`（Electron 桌面菜单/全局快捷键通路）派发这 5 条命令。
边界：`client` / `research-sidebar-wiring` DSH 生产原语装配边界 —
命令：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s4/bench-native-shortcuts.ts`

实测输出：
```text
ResearchSidebarBrowser hooks: { searchRequests: 0, renameRequests: 0, archiveRequests: 0, actionNotices: null }
researchCalls (expected handler): []
Shadowed ui-workspace state: { searchRequest: 2, addRequested: false, directoryBusy: false, renameTarget: { sessionId: 'ses_main', currentTitle: 'Main Research' } }
Shadowed ui-workspace startSession calls: [ 'uiWorkspace.startSession(undefined)' ]
Shadowed ui-workspace archive calls: [ 'ses_main' ]
```

## 根因（假设 → 已证）
已证：`vendor/dsh/packages/client/shortcuts/src/client/index.ts:62-71`、`native.ts:15-45` 与 `dom.ts:91` 规定：在桌面端（`native = true`）下，原生快捷键与菜单项直接走 `ShortcutRegistry.dispatch` / `invoke`（只向 `fixedInput` 发 `{ type: 'reset' }`），且 `dom.ts:91` 在 `if (native) return` 处提前返回，**从不**向 `observeFixedInput` 派发 `keydown`；而 `packages/deep-research-pack/src/client/research-sidebar-wiring.ts:176-231` 仅订阅 `svc.observeFixedInput(...)` 拦截这 5 条命令，未在 `ctx.shortcuts` 命令层注册/替换，导致桌面端命令所有权仍留在被视觉遮蔽的 `vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts:81-115`。

## 牵出的失败类
- 同机制第 1 次｜处置：将接管的 5 条命令迁移或绑定到正确的 DSH 快捷键所有权机制。

## 修法

新增 `installSessionNewOwnership`：只接管 `uiWorkspace.startSession()` 的**裸调用**（原生菜单/快捷键 `session.new` 的执行体）→ 研究侧按侧栏选中工作区开跑并过离场守卫；显式 `workspaceId` 调用原样透传；disposer 只在方法仍是本适配器时还原。残余（桌面端 search/rename/add/archive 仍归 vendor 命令）已写入「修复关联」。


## 修复判据

- `native = true`（等价装配）：`session.new` 不再落到 `ui-workspace` 的裸 `startSession(undefined)`，而是研究侧开跑且携带侧栏选中工作区、尊重离场守卫。
- 负控：本包显式 `startSession(workspaceId, {agentPreset})`（选择工作区/启动恢复/研究开跑）必须原样透传；dispose 后回到原始方法。
- 残余：桌面端 `session.search` / `session.rename` / `workspace.add` / `session.archive` 公开面无接管点（上游能力缺口，触发条件见批 Note §5）。
- 守卫 = BUG-646 例（seam 契约 + 入口装配面）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/session-start-ownership.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-646\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "入口必须为 uiWorkspace 装上 session.new 接管（operator: 'match'）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-646\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
