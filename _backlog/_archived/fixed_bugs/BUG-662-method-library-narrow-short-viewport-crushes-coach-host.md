---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-662：窄/矮视口下方法库工作台 `MethodSummaryView` 挤压 `MethodCoachPanel` 至零高度且禁止滚动

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在较窄或较矮的视口（如 390×844 移动端或 ~650–720px 高的分屏/笔记本窗口）下打开「研究工作台 → 方法库」进入新建/编辑访谈态时，顶部 Hub 标题栏 + 页签栏 + 方法库标题栏 + 不可收缩的 `.summaryRoot`（四字段摘要+按钮）合计占去 ~480px 以上固定高度，而下方的 `.workbenchInner` 与 `.coachPanel`/`.coachHost` 均被钉死为 `overflow: hidden`，导致 Method Editor 对话区域被压扁到几乎零高度或仅数十像素且无法滚动使用。

## 分诊与授权
- 严重级：P1 — 在常见笔记本矮屏（≤720px）或移动端（390px）上，「开始访谈」后方法编辑对话界面不可见、不可滚、无法交互。
- 表面 / 边界：client（`MethodLibraryView.tsx` + `library.module.css` + `hub.module.css`）/ 浏览器（窄/矮视口 CSS 布局）
- DSH 不变量：不适用（包内页签容器必须自带可用滚动口）
- 触及面：none — 局部工作台布局与滚动策略修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — CSS 布局必现（`MethodLibraryView.tsx:444-478` + `library.module.css:163-245, 372-444`）
边界：浏览器（窄/矮视口下 `MethodLibraryView` 访谈阶段）
1. 将窗口调整为 `390×844` 或 `1024×660`；
2. 打开「研究工作台 → 方法库」→「新建 → 从零开始」；
3. `.summaryRoot`（`flex: 0 0 auto`）展开四行摘要与操作栏后，`.workbenchInner` 显式设 `overflowY: 'hidden'`（`MethodLibraryView.tsx:459`），`.coachHost` 剩余高度被压缩至极小且外部不可滚动。

## 根因（假设 → 已证）
1. `MethodLibraryView.tsx:450-459` 在 `workbenchStage === 'interview'` 时将非滚动、不可折叠的 `<MethodSummaryView />`（`.summaryRoot`, `flex: 0 0 auto`）与 `.workbenchInner` 竖直堆叠在 `.workbenchMain`（`overflow: hidden`）内，且第 459 行显式设置 `overflowY: mode === 'read' || workbenchStage !== 'interview' ? 'auto' : 'hidden'`。
2. `.coachPanel` 与 `.coachHost` 虽有 `min-height: 0; overflow: hidden`，但没有最小可用高度（如 `min-height: 260px`），也没有在父容器允许整体纵向滚动，导致顶部摘要在窄/矮屏折行膨胀后直接把 `.coachHost` 压成 0–100px 死区。

根因证据：`MethodLibraryView.tsx:444-478` + `library.module.css:163-245, 372-444` + `hub.module.css:80-86, 234-247`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（确保复合工作台在窄/矮屏下为嵌入式聊天保留最小高度并放开外层滚动，同时检查 `MethodSummaryView` 是否支持折叠或随外层滚动）

## 修法
1. 在 `.workbenchMain` / 访谈态布局中，为 `.coachPanel` / `.coachHost` 设定合理 `min-height`（如 `260px`–`320px`）并允许 `.workbenchMain` 在垂直空间不足时整体 `overflow-y: auto`（或让 `.summaryRoot` 可折叠/随外层滚动，而非把 `.workbenchInner` 锁死为 `overflowY: 'hidden'`）；
2. 宽屏高视口下仍保持仅对话区内部滚动的流畅体验。

## 修复判据
1. 在 `390×844` 与 `1024×660` 视口下进入方法编辑访谈态并点「开始访谈」后，`.coachHost` 保持足够可用高度（`>= 240px`）且所有头部信息、对话消息与输入框均可完整滚动到达与点击；
2. 常规 `1280×800` 桌面视口布局无退化、无多余双滚动条。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/library.module.css",
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-662\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": ".workbenchMain 为 overflow: hidden 且 .coachHost 在窄矮视口下被压至零高度"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-662\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
