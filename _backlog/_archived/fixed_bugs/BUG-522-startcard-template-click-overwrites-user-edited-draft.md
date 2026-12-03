---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-522：空白首屏 StartCard 点过一次起题模板后，用户手打补充内容会被再次点选模板静默覆盖

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — StartCard 经 useInput 读取 currentDraft 对照 lastTemplateRef，区分未改模板与手写草稿防止静默覆盖，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在空白「新研究」首屏（`StartCard`），如果用户先点了一张起题灵感卡（例如「行业格局与竞争对比」），接着在输入框里手动修改或补充了自己的具体研究需求，随后又好奇点了一下另一张起题灵感卡（例如「多方案选型对比」），**输入框里用户刚手打的全部内容会被无确认地直接清空并整段替换**（实机复测 `hasUserTypedBeforeTpl2: true` → `hasUserTypedAfterTpl2: false`）。

## 分诊与授权

- 严重级：P2 — 静默丢失用户手写草稿，且在空白页没有任何撤销提示。
- 表面 / 边界：`packages/deep-research-pack/src/client/StartCard.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 破坏性覆写用户已编辑的输入内容且零提示
- 触及面：pack 公共行为 — 空白首屏起题卡预填逻辑
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 打开「新研究」空白页，点击第 1 张模板卡（`deep-research-start-template-landscape`），输入框填入行业格局模板。
2. 点击输入框，手动追加输入 `【我手打的补充需求】`。
3. 再点击第 3 张模板卡（`deep-research-start-template-compare`）：
   - 观测：输入框全文被直接替换为多方案选型模板，用户手打的 `【我手打的补充需求】` 彻底消失。

## 根因（假设 → 已证）

已证：
- [StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx)（L68-82）的 `fillComposerDraft` 仅用布尔式 `lastTemplateRef.current !== null` 判断是否直接 `actions.setDraft(text)`，从未检查当前草稿是否仍等于上次填入的模板文本（或是否已被用户手工改动）。只要此前点过任意一次模板，之后每次点击其他模板都会无条件 `setDraft` 整段覆写。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（仅当当前草稿仍与 `lastTemplateRef.current` 相同或为空时替换，否则追加插入或提示确认）

## 修法

待定（本轮不改代码）。在覆写前比对当前输入框内容与 `lastTemplateRef.current`（若 `InputActions` 不暴露当前草稿读取，则通过追加 `insertText` 或仅在未触发用户编辑时替换），避免静默抹掉用户手打文本。

## 修复判据

1. 连续点击模板卡 A → 模板卡 B（未手动编辑）时，草稿干净替换为模板 B（不拼接两份模板）。
2. 点击模板卡 A → 手动编辑/追加自定义文字 → 点击模板卡 B 时，用户手打内容不被静默清空。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "tests/cockpit/client/start-card.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/start-card.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-522：点选模板后手改草稿再点另一模板时用户输入被直接覆写"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/start-card.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/start-card.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
