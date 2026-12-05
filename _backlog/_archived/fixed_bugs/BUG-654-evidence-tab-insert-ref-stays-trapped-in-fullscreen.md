---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-654：`ResearchEvidenceTab` 在全屏状态下点击「插入 @ 引用」后不退出全屏，主对话框被全屏遮罩锁死

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当用户在全屏右栏（`[data-rightbar-fullscreen="true"]`）阅读证据卡（`ResearchEvidenceTab`）并点击顶栏「插入 @ 引用」（`[data-testid="evidence-insert-ref"]`）时：
- 按钮文字切换为「已填入草稿」，文本也确实写入了底层对话输入框；
- 但右栏**不退出全屏**，全屏遮罩继续覆盖整个视口（包括底部输入框与左侧栏），用户看不到刚刚填入的草稿，也无法在页面上直接补充提问或点击左侧栏，必须手动寻找并点退全屏按钮（而同仓 `ResearchFinalTab` 与 `ResearchGraphTab` 在填入草稿时均自动退出全屏）。

## 分诊与授权
- 严重级：P1 — 全屏阅读证据卡的主交互闭环（「插入 @ 引用」回到对话提问）完成后焦点与主输入区被全屏遮罩遮死
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts`（344–345 行）、`ResearchEvidenceTab.tsx`（28–30, 150–157 行） / 真实 Chromium 客户端全屏交互边界
- DSH 不变量：跨页签交互一致性（与 `ResearchGraphTab.tsx:290`、`ResearchFinalTab.tsx:345` 保持一致的「插入/预填自动退全屏」合同）
- 触及面：none — 客户端页签注册遗漏 `toggleFullscreen` 注入
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 打开证据卡页签并切换右栏全屏，点击 `[data-testid="evidence-insert-ref"]`。
边界：`client` / `ResearchEvidenceTab` 真浏览器全屏边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s2/wave3-sec23.mjs`

实测输出：
```json
{
  "hit100": true,
  "composerOccludedByRightbar": true,
  "rightbarFullscreenAttr": "true",
  "insertBtnLabel": "已填入草稿",
  "composerText": "@drt_dsh-plugin-ecosystem-2026/evidence/e1-cordis-plugin-seam.md "
}
```
此后点击左侧栏会话行触发 `subtree intercepts pointer events` 超时（全屏右栏仍遮住全屏）。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/index.ts:344-345` 注册 `ResearchEvidenceTab` 时仅注入 `{ runSource }`，遗漏 `toggleFullscreen: toggleRightFullscreen`（第 336 行图谱与第 340 行终稿均有注入）；且 `ResearchEvidenceTab.tsx:150-157` 的 `insertRef` 未检查 `tab.sidebar?.fullscreen === true` 并调用 `props.toggleFullscreen?.()`。

## 牵出的失败类
- 同机制第 1 次｜处置：核对全部全屏可打开页签内触发主输入框操作时统一退全屏。

## 修法

`ResearchEvidenceTabInjected` 增 `toggleFullscreen`（入口注入 `toggleRightFullscreen`，与图谱/终稿同款）；`insertRef` 插入成功且 `tab.sidebar.fullscreen === true` 时退出全屏。


## 修复判据

- 全屏证据卡点击「插入 @ 引用」：草稿写入成功、右栏退出全屏、输入框可见可编辑。
- 负控：非全屏态插入不触发任何全屏切换；插入失败（`insertText` 返回 false）不退出全屏。
- 守卫 = BUG-654 例（真实页签渲染 + 全屏/非全屏两态）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchEvidenceTab.tsx",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-654\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "全屏态插入引用后必须退出全屏 0 !== 1"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-654\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
