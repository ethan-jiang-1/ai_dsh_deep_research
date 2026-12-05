---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-647：macOS Web 按 `Option+Cmd+N`（`Dead` 键）被 `research-sidebar-wiring` 误当组合输入丢弃，回漏至 `ui-workspace`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 macOS 浏览器中按下新建研究默认快捷键 `Option+Cmd+N`（macOS Web 浏览器对该组合键产生 `event.key === 'Dead'`）：
- `research-sidebar-wiring.ts` 因 `input.gesture.composing === true` 直接丢弃该事件且不调用 `input.consume()`；
- 随后事件落入被遮蔽的 `ui-workspace` `session.new` 处理器，直接调用 `uiWorkspace.startSession(undefined)`——**无视用户当前在侧栏选中的 `selectedWorkspacePath`**，也**绕过 `ResearchHubPanel` 未保存修改的离开守卫**。

## 分诊与授权
- 严重级：P1 — macOS Web 默认「新研究」快捷键（`Option+Cmd+N`）跨工作区串台并绕过 Hub 离开守卫
- 表面 / 边界：`packages/deep-research-pack/src/client/research-sidebar-wiring.ts`（179 行） / DSH `shortcuts/dom` 生产原语边界
- DSH 不变量：表面替换对等性（必须与上游 `dom.ts` 的 `commandDeadKey` 豁免口径一致）
- 触及面：none — 客户端手势守卫漏掉 macOS `Dead` 键特例
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 使用 DSH 真实 `installKeyboard` (`dom.ts`) + `ShortcutRegistry` + `research-sidebar-wiring`，以 `runtime: 'web', platform: 'macos'` 派发 `Option+Cmd+N`（`key: 'Dead', code: 'KeyN', metaKey: true, altKey: true`）。
边界：`client` / `research-sidebar-wiring` DSH 生产原语装配边界 —
命令：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s4/bench-web-deadkey.ts`

实测输出：
```text
researchCalls: []
shadowed uiWorkspace startSession calls: [ 'uiWorkspace.startSession(undefined)' ]
```

## 根因（假设 → 已证）
已证：`vendor/dsh/packages/client/shortcuts/src/client/dom.ts:81-93` 专门为 macOS Web 的 `Option+Cmd+N` 计算了 `commandDeadKey`，在第 92 行传给 `shortcuts.dispatch` 时放行 `composing: guarded || (isDead && !commandDeadKey)`，但在第 85 行传给 `fixed`（`observeFixedInput`）的 `gesture` 里仍传了 `composing: guarded || isDead`（即 `true`）。`packages/deep-research-pack/src/client/research-sidebar-wiring.ts:179` 仅检查 `if (input.gesture.composing ... ) return`，在 `Option+Cmd+N` 产生 `Dead` 键时直接丢弃事件而不 `consume()`，导致第 92 行的 `shortcuts.dispatch` 命中旧 `ui-workspace` `session.new`。

## 牵出的失败类
- 同机制第 2 次（同 `BUG-646` 同源：均因仅靠 `observeFixedInput` 旁路拦截而非拥有或协同 `shortcuts` 命令层）｜处置：建议结合 `BUG-646` 一并根治。

## 修法

新增 `isMacOsWebCommandDeadKey`（`web + macos + KeyN + meta + alt，无 ctrl/shift`，抄 `dom.ts` 的 `commandDeadKey` 判据）：fixed 通道收到 `composing: true` 的该手势时按命令手势处理并消费。


## 修复判据

- `web:macos` 派发 `key: Dead, code: KeyN, meta+alt` → 命中研究 `startResearch(selectedWorkspacePath)` 且手势被消费（不再回漏 `ui-workspace` 的 `session.new`）。
- 负控：真正的组合输入（同键但修饰键不符）仍让路，不被吞。
- 守卫 = BUG-647 例（真实 `ShortcutRegistry` 夹具 + `composing` 手势）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-647\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "macOS Web 的 Option+Cmd+N 必须被研究侧消费（否则回漏 ui-workspace 的 session.new）false !== true"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-647\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
