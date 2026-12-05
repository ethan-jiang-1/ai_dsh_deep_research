---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-669：终稿「填入草稿」在发送或清空输入框后仍显示「已填入」且点击永久失效（全屏点击还会空手退出全屏）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在终稿页脚点击「下一版优先项」或「三种改法」的「填入草稿」按钮后，用户将消息发出或手动清空输入框。此时按钮依然停留在已禁用/完成语义的「已填入输入框（确认后再发送）」文案，再次点击该按钮完全没有任何效果（不会重新填入草稿）；若是在全屏精读模式下再次点击，甚至会先把全屏退掉，只留给用户一个空输入框。

## 分诊与授权
- 严重级：P1 — 发送后想再次引用另一项或重填同一续研建议时按钮永久失效且文案撒谎，全屏下还误退全屏。
- 表面 / 边界：client（`prefill.ts` + `FinalFollowupFooter.tsx`）/ ② 行为（`prefillActionOf` 判据顺序）
- DSH 不变量：One value states one fact（不得用陈旧 `prefilledCopy` 遮蔽「当前输入框已为空」的事实）
- 触及面：none — 局部预填决策与全屏退出顺序修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码必现（`prefill.ts:28-46, 76, 80-84` + `FinalFollowupFooter.tsx:31-33, 50-52`）
边界：② 行为（`prefillActionOf` 与 `useDraftPrefill`）
1. 在终稿页脚点击任意一项「填入草稿」→ `prefilledCopy` 被设为该文案 `X`；
2. 发送该消息或手动删除输入框全部文字（`currentDraft === ''`）；
3. `FinalFollowupFooter` 仅对比 `prefilledCopy === draft`，继续显示「已填入输入框（确认后再发送）」；
4. 再次点击同一项：`prefillActionOf` 第 36 行先执行 `if (copyText === prefilledCopy) return 'skip'`（排在第 37 行 `if (current === '') return 'replace'` 之前！）；`prefillDraft` 第 82 行甚至先调 `if (isFullscreen) toggleFullscreen?.()` 后才判断 `if (action === 'skip') return`。
5. 另：`EMPTY_DRAFT_HOOK`（`prefill.ts:46, 76`）返回 `''` 而非 `null`，与注释声称的「读不到草稿一律 append」矛盾，宿主未传 `useInput` 时也会误走 `replace`。

## 根因（假设 → 已证）
1. `packages/deep-research-pack/src/client/research-final/prefill.ts:36-37` 把 `if (copyText === prefilledCopy) return 'skip'` 放在 `if (current === '') return 'replace'` 之前，无视了输入框已被发送/清空的事实；
2. `prefill.ts:82-84` 在判定 `action === 'skip'` 之前就调用 `toggleFullscreen?.()`；
3. `FinalFollowupFooter` 判断「已填入」只比对 `prefilledCopy === copyText` 而未确认当前草稿非空（或包含该内容）；
4. `EMPTY_DRAFT_HOOK` 返回 `''` 而非 `null`。

根因证据：`prefill.ts:28-46, 76, 80-94` + `FinalFollowupFooter.tsx:31-33, 50-52`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-640` 预填安全修复引入的判据顺序与空钩子返回值缺陷）｜处置：类修（调整 `prefillActionOf` 判定顺序、把 `EMPTY_DRAFT_HOOK` 改为返回 `null`、`skip` 不退全屏、UI 同步真草稿是否为空）

## 修法
1. 在 `prefillActionOf` 中将 `if (current === '') return 'replace'` 移到 `if (copyText === prefilledCopy) return 'skip'` 之前（仅当当前草稿非空且包含/等于 `prefilledCopy` 时才 `skip`）；
2. 将 `EMPTY_DRAFT_HOOK` 改为返回 `null`（匹配 `DraftSelectorHook` 类型 `string | null`）；
3. 在 `prefillDraft` 中先计算 `action`，`if (action === 'skip') return` 在 `toggleFullscreen?.()` 之前执行；
4. 当 `currentDraft` 变为空串时，`FinalFollowupFooter` 不再把任何条目显示为「已填入」。

## 修复判据
1. 点击填入草稿 → 清空/发送输入框后，按钮恢复「填入草稿」，再次点击可正常重新填入；
2. 当前草稿非空且就是 `prefilledCopy` 时，全屏模式下再点同一条既不重复追加也不误退全屏；
3. 未注入 `useInput` 时 `EMPTY_DRAFT_HOOK` 返回 `null`，走 `'append'` 不走 `'replace'`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/prefill.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-669\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "prefillActionOf('', COPY_A, COPY_A): 'skip' !== 'replace'"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-669\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
