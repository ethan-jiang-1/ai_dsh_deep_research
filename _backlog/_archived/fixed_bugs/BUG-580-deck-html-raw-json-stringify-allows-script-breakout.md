---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-580：`renderDeckHtml` 内联 `<script>` 未转义 `labels.slideOf` 中的 `</` 序列，存在脚本标签闭合注入风险

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — deck-html 新增 safeJsonForHtmlScript 转义内联 JSON 的 </> & \u2028/\u2029，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`renderDeckHtml` 生成独立离线 HTML 简报时，在第 497 行使用 `const tpl = ${JSON.stringify(labels.slideOf)};` 直接将字符串插入 `<script>` 块中，未转义 `<`（如 `\u003c`）。若 `labels.slideOf`（或调用方传入的本地化模板）含 `</script><script>...`，生成的 HTML 会提前闭合内联脚本标签并执行任意脚本。

## 分诊与授权
- 严重级：P2（独立导出 HTML 的内联脚本边界未做 HTML `<script>` 安全编码，违反自洽 HTML 导出安全边界）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/deck-html.ts`（第 497 行）
- DSH 不变量：向 HTML `<script>` 上下文序列化 JSON 字符串必须转义 `<`（如 `.replace(/</g, '\\u003c')`），不得仅依赖 `JSON.stringify`
- 触及面：`packages/deep-research-pack/src/lib/run/deck-html.ts`
- 授权：待定（加一步 `<` Unicode 转义即可，无副作用）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3c.mjs` `C3_briefDeckAndHover`。

实测输出（`slideOf: '</script><script>x</script>'`）：
```json
{
  "deckContainsRawScriptInSlideOf": true
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/lib/run/deck-html.ts` 第 497 行直接写 `${JSON.stringify(labels.slideOf)}`，`JSON.stringify` 不会转义 `/` 或 `<`。

## 牵出的失败类
HTML 内联 `<script>` 模板误以为 `JSON.stringify` 等价于 HTML script-safe 转义。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "tests/cockpit/lib/run/brief-deck.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/brief-deck.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-580：labels.slideOf 含 </script> 时在生成 HTML 中形成提前脚本闭合注入"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/brief-deck.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/brief-deck.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
