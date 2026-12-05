---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-678：侧栏折叠态（`!wide`）卸载 `noticeBar`，静默吞掉快捷提示与工作区错误且展开后回放陈旧提示

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当左侧栏处于折叠窄条态（`!wide`）时，用户在全局研究工作台（Hub）激活期间按重命名（`session.rename`）或归档（`session.archive`）快捷键，或者按 `workspace.add` 快捷键触发目录选择失败：
1. 系统没有任何提示反馈（`noticeBar` 被卸载，用户不知道操作为何无效或失败原因）；
2. 之后用户重新展开侧栏时，一条早已过时的错误/提示横幅会突然冒在会话列表顶部。

## 分诊与授权
- 严重级：P1 — 折叠侧栏下关键操作提示与目录选择错误完全不可见，破坏 fail-loud 原则且后续延迟闪现陈旧告警。
- 表面 / 边界：client（`ResearchSidebarBrowser.tsx` + `research-sidebar-wiring.ts`）/ ② 行为（条件渲染丢反馈）
- DSH 不变量：fail-loud（错误与拒绝提示不可因侧栏收起而静默丢失）
- 触及面：none — 局部通知承载层（`Toast` / 常驻外层通知）修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码渲染结构必现（`ResearchSidebarBrowser.tsx:134-138, 297-344` + `research-sidebar-wiring.ts:220-249`）
边界：② 行为（`!wide` 分支渲染）
1. 收起左侧栏（进入 56px 折叠态 `!wide`）；
2. 打开「研究工作台」并按 `session.rename` / `session.archive` 快捷键，或触发一次 `workspace.add` 失败；
3. `research-sidebar-wiring.ts:223/231/242` 调用 `pushNotice(...)` 更新 `actionNotices`，`ResearchSidebarBrowser.tsx:137` 调用 `setNotice(actionNotice.message)`；
4. 但 `ResearchSidebarBrowser.tsx:297-344` 把 `{notice !== null && <div className={css.noticeBar}>...</div>}` 仅放在 `wide` 分支内，`!wide` 只渲染 `<SidebarRailSearch>`，用户零反馈；之后展开侧栏时旧 `notice` 才突然出现。

## 根因（假设 → 已证）
`ResearchSidebarBrowser.tsx:297-344` 将 `noticeBar` 放在了 `{!wide ? <SidebarRailSearch /> : <div className={css.root}> ... noticeBar ... </div>}` 的 `wide` 分支内部，而同组件下方的 `<Toast>` 与弹窗（第 372-430 行）则位于 `!wide / wide` 分支之外。

根因证据：`ResearchSidebarBrowser.tsx:134-138, 297-344, 372-430` + `research-sidebar-wiring.ts:220-249`。
DSH 不变量：fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（将非展开态下发出的操作提示/错误提升到跨态 `<Toast>` 或折叠感知外层通知，并避免过期回放）

## 修法
当 `!wide` 收到 `actionNotice` 或操作错误时，使用与 `archiveToast` 同层（`!wide / wide` 分支外）的 DSH `<Toast>` 展示即时提示（或在 `!wide` 下通过 `<Toast>` 呈现而不滞留在折叠态消失的 `noticeBar` 中）。

## 修复判据
1. 在侧栏折叠（`!wide`）且 Hub 打开时按 `session.rename` / `session.archive` 快捷键或触发 `workspace.add` 报错，界面立即可见提示/告警；
2. 该提示消费完毕关闭后，后续展开侧栏不会重新冒出陈旧横幅；
3. 负控：仅在 `wide` 分支渲染 `noticeBar` 时，`!wide` 期间 DOM 无任何 `role="alert"` / Toast 输出。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-678\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "折叠侧栏 !wide 期间反馈不立即渲染，展开后反而延迟回放旧 noticeBar"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-678\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
