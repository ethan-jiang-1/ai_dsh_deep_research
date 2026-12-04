---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-567：`StartCard` 近期运行条目遇到 `row.title === ''` 时留空渲染，未回退到 `displayTitle` 或 `drt_<slug>`

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — StartCard 对空串/空白 title 先 trim 再依次回退 displayTitle 与 drt_<slug>，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在首屏起步卡（`StartCard`）的「最近研究（`recentRuns`）」快捷条中，若工作区某一历史运行会话的 `row.title` 为空字符串 `""`（即使 `displayTitle` 与 `projection.slug` 均在场），该条目按钮会渲染成一段空白标题（仅可见状态圆点和「打开终稿 ›」/「继续 ›」），无任何可辨识的研究主题文本。

## 分诊与授权
- 严重级：P2（空白标题导致近期研究快捷入口失去可读身份标识；同侧栏 `ResearchSidebarBrowser` 已做非空 `trim()` 回退）
- 表面 / 边界：`packages/deep-research-pack/src/client/StartCard.tsx`
- DSH 不变量：空字符串元数据不是有效标题，必须回退到 `displayTitle` / `drt_<slug>`
- 触及面：`packages/deep-research-pack/src/client/StartCard.tsx`（第 284 行）
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P6 传入 `title: ''`、`displayTitle: 'Fallback Title'`、`slug: 'my-slug'` 渲染 `StartCard`。

实测输出：
```json
{
  "recentText": "打开终稿 ›",
  "spanTexts": ["", "", "打开终稿 ›"]
}
```

## 根因（假设 → 已证）
已证：`StartCard.tsx` 第 284 行写成 `title: row.title ?? row.displayTitle ?? \`drt_${proj.slug}\``，使用 `??` 仅检查 `null`/`undefined` 而放过了 `''` 或全空白字符串（对比 `ResearchSidebarBrowser.tsx` 第 171–173 行则严格检查 `.trim() !== ''`）。

## 牵出的失败类
同一会话标题字段在 sidebar 做过空串清洗而在 StartCard 沿用 `??`，产生空白标题渲染差异。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：对 `row.title` 与 `row.displayTitle` 先 `.trim()` 判非空后再回退 `drt_${proj.slug}`（复用或对齐侧栏标题选择逻辑）。

## 修复判据
1. `row.title === ''` 或 `'   '` 时，`StartCard` 近期运行条正确显示 `displayTitle` 或 `drt_<slug>`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "tests/cockpit/client/start-card.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/start-card.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-567：row.title 为空串或空白时 StartCard 渲染空标题而非 displayTitle/drt_<slug>"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/start-card.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/start-card.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
