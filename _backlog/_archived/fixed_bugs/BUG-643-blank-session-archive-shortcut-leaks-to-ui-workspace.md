---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-643：空白会话按归档快捷键（`Meta+Alt+A`）泄漏至 `ui-workspace` 并弹出含死按钮的旧 Toast

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在空白首屏会话（`target.blank === true`）下按下归档快捷键（Web macOS 为 `Meta+Alt+A`）：
1. 本意应拦截空白会话归档的守卫未消费快捷键事件，事件穿透回 DSH 原生 `ui-workspace`；
2. `ui-workspace` 直接归档该空白会话并弹出自带的旧 Toast（`「会话已归档，可撤销或筛选已归档会话」`，按钮为 `['撤销', '筛选已归档会话']`）；
3. 点击 Toast 上的「筛选已归档会话」按钮**完全无效**（修改的是未挂载的 `ui-workspace` 内部 `viewStore`，左侧 `ResearchSidebarBrowser` 的「已归档」抽屉保持关闭，且空白会话被 `partitionSidebarSessions` 隐藏）。

## 分诊与授权
- 严重级：P1 — 空白会话被误归档并弹出失效操作按钮的脱节宿主 Toast，破坏表面接管一致性
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（225–228 行） / 真实 Chromium 客户端快捷键交互边界
- DSH 不变量：表面替换对等性（接管 `sidebar.workspaces` 后不得将失效快捷键回漏给被屏蔽的原生视图控制器）
- 触及面：none — 客户端快捷键拦截遗漏 `input.consume()`
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 打开空白首页会话，按下 `Meta+Alt+a`，观察弹出的 Toast 按钮并点击「筛选已归档会话」。
边界：`client` / `research-sidebar-wiring` 真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s1/explore5.mjs`

实测输出：
```text
Toast buttons after Meta+Alt+a on blank session: [ '撤销', '筛选已归档会话' ]
Archived drawer expanded after clicking toast "筛选已归档会话"? null
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts:225-228`：
```ts
const target = currentMainSession()
if (currentSessions?.list !== undefined && (target === undefined || target.blank === true)) return
input.consume()
```
当 `target.blank === true` 时代码先执行了 `return` 而未调用 `input.consume()`，`vendor/dsh/packages/client/shortcuts/src/client/dom.ts:90-93` 随后将未消费的 `session.archive` 手势继续派发给 `vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts:111-116`；而 `ui-workspace` 的 `session.archive` 不校验 `target.blank`，直接执行归档并调用 `viewInstance.actions.setArchivedFilter('show')` 关联的死按钮 Toast。

## 牵出的失败类
- 同机制第 1 次｜处置：同步审计 `research-sidebar-wiring.ts` 内 `session.rename` / `session.fork` 等所有接管快捷键的早期 `return` 是否也漏调 `input.consume()`。

## 修法

`session.rename` / `session.archive` 命中即 `input.consume()`，之后才判断面板态与目标会话是否适用；空白/无目标会话时消费但不请求（不回漏 `ui-workspace`）。既有 BUG-533 的「不无端消费」断言按行为变更同步为「必须消费」。


## 修复判据

- 空白会话按归档快捷键：手势被消费、`archiveRequests` 不增、不出现含「筛选已归档会话」的旧 Toast；rename 同款。
- 负控：非接管的组合不被吞（普通组合输入让路）。
- 守卫 = `tests/cockpit/client/research-bugs-640-656.spec.mjs` + 更新的 `research-sidebar.spec.mjs`。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-643\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "空白会话下 session.archive 必须被消费（否则 ui-workspace 直接归档空白会话并弹死按钮 Toast）false !== true"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-643\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
