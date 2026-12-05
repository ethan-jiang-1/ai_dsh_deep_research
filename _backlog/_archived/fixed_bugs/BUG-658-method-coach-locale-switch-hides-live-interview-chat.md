---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-658：方法库访谈进行中切换界面语言会导致 MethodCoach 聊天界面消失并丢失访谈态

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户在全局「研究工作台 → 方法库」点击新建/编辑方法并启动 Method Editor 访谈对话后，若在设置弹窗中切换界面语言（中文 ↔ English），方法编辑对话区域会整块消失（回退 `display: none`），顶部按钮也错误重置为「开始访谈」（允许向同一教练会话重复发送首问），同时底层 `watchCoach` 流被重启。

## 分诊与授权
- 严重级：P1 — 正在进行的方法编辑访谈界面在切换语言后直接消失，用户误以为对话丢失或重复触发初始化提示词。
- 表面 / 边界：client（`coach.tsx` / `MethodLibraryView.tsx` × `vendor/dsh` `scoped-slots.tsx`）/ ② 行为（组件 effect 依赖）
- DSH 不变量：registrations are effects（`t` 随 locale 修订产生新引用，不应触发会话重绑定）
- 触及面：none — 局部依赖与 `t` 引用稳定性修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码契约必现（`coach.tsx:188-232, 278` + `MethodLibraryView.tsx:129, 348` + `scoped-slots.tsx:303-317`）
边界：client 组件重挂载/effect 生命周期
1. 打开「研究工作台 → 方法库」，点击「新建 → 从零开始」或编辑已有方法；
2. 点击「开始访谈」并与 Method Editor 进行多轮问答（此时 `started === true`，`data-method-coach-host` 为 `display: flex`）；
3. 按 `Cmd+,` 打开 Settings 弹窗切换语言（如 中文 → English），关闭设置弹窗；
4. 观察方法库工作台：`coach.tsx` 重跑 `useEffect`，对话界面被 `display: none` 隐藏，按钮变回「开始访谈」。

## 根因（假设 → 已证）
1. `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx:303-317` 的 `localeSeat` 在每次 locale revision 变更时都会铸造新的 `t` 函数引用。
2. `packages/deep-research-pack/src/client/method-library/coach.tsx:188-232` 的绑定 `useEffect` 依赖数组包含 `[sessionId, draftKey, ensure, onCoach, onError, t]`，且 `MethodLibraryView.tsx:129` 的 `onCoachError` 也依赖 `t`。
3. 当 `t` 引用变化时，effect 卸载清理（释放并重开 `coachChat`），并同步执行 `setCoach(null); setStarted(false); setStartBusy(false); setError(null)`（`coach.tsx:191-194`）。
4. `ensure(sessionId, draftKey)` 重新返回同一 `method-coach-<draftKey>` 会话后，`started` 仍保持 `false`，导致 `data-method-coach-host`（`coach.tsx:278`）变成 `display: none`，按钮文本回退为 `startLabel`。
5. 同理 `MethodLibraryView.tsx:348` 的 `watchCoach` `useEffect` 将 `t` 列入依赖数组，切换语言时也会不必要地中断并重连教练流（`setCoachReady(false)`）。

根因证据：`coach.tsx:188-238, 268, 278` + `MethodLibraryView.tsx:129, 348` + `scoped-slots.tsx:303-317`。
DSH 不变量：不适用（包内 React effect 错将翻译函数 `t` 纳入生命周期重绑定依赖）。

## 牵出的失败类
- 同机制第 2 次（类似 `BUG-475` status feed 依赖 `t`）｜处置：类修（清查 `MethodCoachPanel` 与 `MethodLibraryView` 中所有随 `t` 重跑的副作用，改用 ref 持有 `t` / `onError`）

## 修法
1. 在 `MethodCoachPanel`（`coach.tsx`）中用 `useRef` 持有 `t` 与 `onError`/`onCoach`，将其移出 session-binding `useEffect` 依赖数组，只在 `[sessionId, draftKey, ensure]` 真正变更时重绑并重置 `started`；
2. 在 `MethodLibraryView.tsx:348` 中用 `tRef` 持有 `t`，将 `t` 从 `watchCoach` `useEffect` 依赖中移除。

## 修复判据
1. 访谈已启动后切换 locale（zh ↔ en），`MethodCoachPanel` 不卸载重连、`started` 保持 `true`、对话历史与输入框保持可见且按钮文案即时更新为目标语言；
2. `watchCoach` 流在切换语言时不中断；
3. 负控：切到不同 `sessionId` 或 `draftKey` 时仍正常重绑并复位 `started: false`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/coach.tsx",
    "packages/deep-research-pack/src/client/MethodLibraryView.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-658\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "切换语言后访谈聊天框回退成 display: none 且 watchCoach 流被重启"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-658\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
