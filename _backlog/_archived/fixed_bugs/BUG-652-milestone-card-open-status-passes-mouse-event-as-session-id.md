---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-652：对话流 `ResearchMilestoneCard` 点击「查看状态」把 React 点击事件当成 `expectedSessionId`，按钮完全失效并抛错

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在对话流回合尾里程碑卡片（`data-testid="research-milestone-card"`）上，所有非交付阶段的行（如 `protocol.json`、`review.md`）均渲染「查看状态」（`Open status`）按钮。点击该按钮后：
1. 右栏**不会**打开或切到「研究状态」页签（无任何可见跳转）；
2. 控制台持续抛出 `console.error`：`[research-status] openTab 失败 Error: sidebarRight: expected session "[object Object]" did not mount`。

## 分诊与授权
- 严重级：P1 — 对话流主通道中每次阶段里程碑（契约/审查）提供的「查看状态」主操作按钮彻底失效并报错
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts`（470 行）、`ResearchMilestoneCard.tsx`（58 行）、`rightbar-nav.ts`（119 行）、`startup.ts`（151–160 行） / 真实 Chromium 客户端交互边界
- DSH 不变量：fail-loud / 窄注入面契约（回调透传不可把 DOM 事件对象混入可选业务 ID 参数）
- 触及面：none — 客户端事件回调绑定传参错误
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 会话打开含 `protocol.json` / `review.md` 里程碑卡的历史研究会话，点击里程碑卡上的「查看状态」按钮。
边界：`client` / `ResearchMilestoneCard` 真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s1/explore10.mjs`

实测输出：
```text
milestoneCard: "已定稿研究契约（protocol.json） 契约 查看状态 已完成对抗审查（review.md） 审查 查看状态"
Milestone button opened status hero? false
consoleErrors: [
  '[research-status] openTab 失败 Error: sidebarRight: expected session "[object Object]" did not mount'
]
```

## 根因（假设 → 已证）
已证：
1. `packages/deep-research-pack/src/client/index.ts:470` 将带可选参数 `expectedSessionId?: SessionId` 的 `revealStatusTab` 直接作为 `openStatus` 注入（未像 451 行那样包成 `() => { revealStatusTab() }`）；
2. `packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx:58` 直接写 `onClick={props.openStatus}`，点击时 React 将 `SyntheticMouseEvent` 作为第一参数传入；
3. `rightbar-nav.ts:119` 将该事件对象当作 `expectedSessionId` 传给 `openTabWhenMounted`（`startup.ts:151-160`），后者轮询等待 `sidebarRight.mounted.getSnapshot() === "[object Object]"` 直至超时失败并触发 `onError`。

## 牵出的失败类
- 同机制第 1 次｜处置：排查其余 `onClick={...}` 直接透传带可选参数函数（`revealStatusTab` / `revealGraphTab` / `openTab` 等）的客户端组件。

## 修法

入口把带可选参数的回调包成零参闭包（Hub / 顶栏胶囊 / 回合尾三处注入点），里程碑卡再显式 `() => { props.openStatus() }`；两层都保证 React 事件对象不进入 `expectedSessionId`。


## 修复判据

- 点击里程碑卡「查看状态」：立即打开/聚焦「研究状态」页签，`openStatus` 收到**零个**参数，控制台零 `[research-status] openTab 失败`。
- 负控：带 `expectedSessionId` 的调用点（Hub 的运行卡片）仍能按会话等待挂载。
- 守卫 = BUG-652 例（真实卡片点击 + 入口注入面扫描）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-652\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "openStatus 不得收到 DOM 事件对象（BUG-652 的根因）1 !== 0"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-652\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
