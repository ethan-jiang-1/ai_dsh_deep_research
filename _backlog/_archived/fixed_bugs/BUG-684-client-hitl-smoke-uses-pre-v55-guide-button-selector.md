---
status: 已修
severity: P2
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-684：client-hitl.entry 仍使用 V5.5 之前的按钮文案选择器定位研究状态引导入口，导致真模型 HITL 冒烟红灯

> 严重级别：P2｜发现：2026-12-07｜状态：已修 — client-hitl.entry 对齐 V5.5 guide-open-status 与自动拉起状态页签，去向：none — 冒烟选择器对齐，审查：agent（2026-12-07）

## 症状

运行真模型浏览器冒烟 `node --import tsx/esm checks/smoke/client-hitl.entry.mjs --port 3173` 时：
- 真模型成功发起 `ask_user_question` 并落盘挂起；
- 页面 reload 后成功定位并打开该会话行，无任何 `pageerror`；
- 在步骤 ④ 报 `FAIL 「研究状态」guide 胶囊在场`，导致后续活标题翻转与自动展开右栏校验被跳过（exit 1）。

## 分诊与授权

- 严重级：P2 — dev-only 真模型浏览器冒烟选择器落后于 V5.5 UI，不影响产品功能但导致 HITL 端到端冒烟失效
- 表面 / 边界：smoke script（`checks/smoke/client-hitl.entry.mjs`） / 浏览器（Playwright）
- DSH 不变量：不适用
- 触及面：none — 仅对齐其余 3 条浏览器冒烟已采用的稳定 `data-testid` 锚点
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 真模型档下 100% 稳定复现（exit 1）
边界：浏览器（Playwright + 真模型）

```sh
source tools/env.sh
node --import tsx/esm checks/smoke/client-hitl.entry.mjs --port 3173
```

## 根因（已证）

- V5.5 `packages/deep-research-pack/src/client/ResearchGuideTab.tsx:47` 将引导页主入口改为 `data-testid="guide-open-status"`（中文文案为「查看当前研究进度」，不匹配 `TAB_TEXT.status = /研究状态/`）；
- `client-load.entry.mjs:239`、`cockpit-locale.entry.mjs:161`、`snapshot-replay.entry.mjs:529` 均已更新为优先定位 `[data-testid="guide-open-status"]`，唯独 `checks/smoke/client-hitl.entry.mjs:187` 仍使用旧选择器 `page.getByRole('button', { name: TAB_TEXT.status }).first()`；
- 此外，当会话打开时若因挂起已由 `revealStatusTab` 自动切入「研究状态」页签，右栏展示的已是状态页签而非引导页，此时脚本应直接识别已在场的「研究状态」页签而非强制要求引导按钮可见。
- 根因证据：实跑输出与 `git grep "guide-open-status\|TAB_TEXT.status" checks/` 四处消费方对照。
- DSH 不变量：不适用。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修 — 全仓已确认仅剩 `client-hitl.entry.mjs` 一处旧选择器。

## 修法

更新 `checks/smoke/client-hitl.entry.mjs:184-195`：
1. 若右栏已直接打开「研究状态」页签（匹配 `[data-research-face]` 或 `role="tab"` 命中 `TAB_TEXT.status` / `TAB_TEXT.statusPending`），直接计入状态页签就位；
2. 否则定位 `[data-testid="guide-open-status"]`（回退旧按钮模式）点击进入状态页签，并完整跑通步骤 ⑤ 收起右栏 → `hitl-answer` → 二次挂起自动展开。

## 修复判据

1. `source tools/env.sh && node --import tsx/esm checks/smoke/client-hitl.entry.mjs --port 3173` 退出 0，步骤 ①–⑤ 全绿且零 `pageerror`；
2. `tests/checks/repo/scripts-typecheck.test.mjs` 与 `pnpm verify` 全绿。

## 修复关联

- 落地：`checks/smoke/client-hitl.entry.mjs` 步骤 ④ 改为先认已自动拉起的 `[data-research-face]`，否则优先点 `[data-testid="guide-open-status"]`（回退旧按钮）。真模型端到端复验步骤 ①–⑤ 全绿。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "checks/smoke/client-hitl.entry.mjs"
  ],
  "red": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/client-hitl.entry.mjs --port 3173",
    "exit": 1,
    "output": "FAIL 「研究状态」guide 胶囊在场"
  },
  "green": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/client-hitl.entry.mjs --port 3173",
    "exit": 0
  },
  "guard": {
    "path": "checks/smoke/client-hitl.entry.mjs"
  }
}
```
