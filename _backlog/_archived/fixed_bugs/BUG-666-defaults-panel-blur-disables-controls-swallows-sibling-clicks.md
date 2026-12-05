---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-666：`DefaultsPanel` 目标读者失焦写盘立即全局置灰，吞掉用户对同面板其他控件的点击

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户在「研究配置」页签或「研究工作台 → 研究透镜」的 `DefaultsPanel` 中修改「目标读者（`defaults-audience`）」输入框后，不按 Enter 而是直接点击面板内其他控件（例如点击任一信源 `Pill`、深度/格式/权威性/时效性下拉框，或点击「清除项目默认」按钮）：
失焦 `onBlur` 在微任务中触发 `pending: true` 并立即把所有兄弟控件设为 `disabled={true}`，导致随后触发的 `click` 事件被浏览器静默丢弃。用户原本点击的下拉菜单、信源切换或清除操作完全没有生效。

## 分诊与授权
- 严重级：P1 — 表单内自然鼠标交互（填完文本框直接点下一个选项/清除按钮）每次必被吞点击，造成「点了没反应」或误把清除点击变成保存。
- 表面 / 边界：client（`DefaultsPanel.tsx` + `store.ts`）/ ② 行为（组件事件时序与微任务重渲染）
- DSH 不变量：不适用
- 触及面：none — 局部失焦保存与点击交互协调
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码时序必现（`DefaultsPanel.tsx:77, 87, 225` + `store.ts:223-246`）
边界：② 行为（`DefaultsPanel` 真实 DOM/指针交互）
1. 打开「研究配置」页签，点击 `defaults-audience` 输入框并输入新内容（如 `"高管决策层"`）；
2. 直接用鼠标点击任意 `defaults-source-*` `Pill`、`defaults-depth` 下拉按钮或 `defaults-clear` 按钮；
3. `mousedown` 触发输入框 `blur` → `commitAudience()` → `store.setPatch(...)` → `Promise.resolve().then(task)` 在 `mousedown` 与 `mouseup`/`click` 之间的微任务中运行并置 `pending: true`；
4. `DefaultsPanel` 随即将 `controlsDisabled` 置为 `true`，全部按钮变成 `disabled`，浏览器随后丢弃 `click` 事件。

## 根因（假设 → 已证）
1. `DefaultsPanel.tsx:225` 在 `onBlur` 时调用 `commitAudience()`；
2. `store.ts:224-232` 的 `enqueue` 通过 `Promise.resolve().then(...)` 立即将 `pending` 置为 `true`；
3. `DefaultsPanel.tsx:77, 87` 将 `controlsDisabled = busy || ...` 绑定到全表单每一个 `SelectMenu`、`Pill` 与 `Button`，且 `store` 在输入失焦保存完成前不会缓冲或延迟禁用兄弟控件，导致微任务窗口内所有点击目标在 `click` 派发前被禁用。

根因证据：`DefaultsPanel.tsx:77, 87, 90-109, 217-255` + `store.ts:223-246`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（`onBlur` 异步锁控件吞点击；检查面板内失焦提交与点击并存的交互模式）

## 修法
1. 在 `DefaultsPanel` 中对 `audience` 采用防抢夺策略（或由 `store` 串行队列吸收连续突变：`SelectMenu`/`Pill` 点击直接入 `store` 队列，不因上一项刚发起 `pending` 就把兄弟控件整块禁用吞掉原生 `click`；仅对正在等待自身写回的或明确 `phase === 'loading' | 'unreadable' | unknownKeysPresent` 禁用，或对 `audience` 设 `saving` 提示同时允许队列串行排队后续变更）；
2. 若用户点击的是「清除项目默认」，`onMouseDown` 或统一队列不应让失焦写入把点击吞掉。

## 修复判据
1. 在 `defaults-audience` 输入文本后直接鼠标点击（`mousedown` → `mouseup` → `click`）任一信源 `Pill` 或 `SelectMenu`，`audience` 与被点击控件的变更均按顺序完整写入；
2. 点击「清除项目默认」不被失焦写入吞掉首次点击；
3. 负控：保留 `pending: true` 立即 `disabled` 兄弟控件时，在真实浏览器/Pointer 序列中第二次控件 `onClick` 不触发。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-666\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "目标读者 onBlur pending 期间信源 Pill disabled=true 吞掉点击"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-666\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
