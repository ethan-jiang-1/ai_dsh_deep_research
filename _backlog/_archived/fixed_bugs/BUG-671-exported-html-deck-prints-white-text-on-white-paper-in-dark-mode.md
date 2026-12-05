---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-671：深色模式下导出的独立 HTML 幻灯简报在打印 / 导出 PDF 时把近白色文字印在白纸上（几乎不可见）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
用户在深色模式（macOS / Windows Dark Mode）系统下点击终稿工具栏「导出 HTML」下载独立简报 `.html` 文件并用浏览器「打印 / 另存为 PDF」时，导出的 PDF / 打印预览在默认设置（浏览器默认不勾选「背景图形」）下呈现白底配近白色文字（`#eef2ff`）和极淡次要文字（`#94a3b8`），整份报告近乎空白无法阅读。

## 分诊与授权
- 严重级：P1 — 导出的 HTML 简报的核心离线分享途径之一就是「打印 / PDF」，深色模式系统用户直接打出白纸浅字废稿。
- 表面 / 边界：pack lib（`deck-html.ts`）/ 浏览器打印媒体样式（`@media print`）
- DSH 不变量：不适用
- 触及面：none — `@media print` 令牌覆盖修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码 CSS 必现（`packages/deep-research-pack/src/lib/run/deck-html.ts:324-349, 479-483`）
边界：② 行为 / 浏览器打印输出
1. 在系统深色模式下（`prefers-color-scheme: dark`）打开任意带 `brief*.json` 的终稿并导出 HTML；
2. 在 Chrome / Safari / Edge 中打开导出文件并点击「打印 / PDF」（默认不勾选背景图形）；
3. `:root` 的深色主题变量 `--text: #eef2ff` / `--muted: #94a3b8` 在 `@media print` 中未被覆盖为浅底深字。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/deck-html.ts:324-349` 默认将 `:root` 设为深色变量（`--bg: #0b0f17`、`--text: #eef2ff`），仅在 `@media (prefers-color-scheme: light)` 切为深色字（`--text: #0f172a`）；而第 `479-483` 行的 `@media print` 只隐藏了 `.topbar` 和展平了 `.slide`，完全遗漏了对 `:root` 颜色变量重置为打印高对比度浅底深字（如 `--bg: #ffffff; --surface: #ffffff; --surface-2: #f1f5f9; --text: #0f172a; --muted: #334155; --border: rgba(15, 23, 42, 0.18)`）。

根因证据：`packages/deep-research-pack/src/lib/run/deck-html.ts:324-349, 479-483`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（确保独立导出 HTML 在 `@media print` 下强制锁定白纸黑字高对比度令牌）

## 修法
在 `deck-html.ts` 的 `@media print` 块内显式重置 `:root` 颜色变量为浅底高对比度深色字，并增加边框兜底防止无背景打印时卡片边界完全消失。

## 修复判据
1. 导出 HTML 字符串中包含 `@media print` 对 `:root` 颜色变量的浅底深字重置（`--text: #0f172a` 等）；
2. 在 Chromium `emulateMedia({ colorScheme: 'dark', media: 'print' })` 实测下，正文文本计算颜色为深色（非 `#eef2ff`）；
3. 负控：删除 `@media print` 变量重置后，深色模式下打印态计算文字色仍为 `rgb(238, 242, 255)`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/deck-html.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-671\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "@media print 缺少 --text: #0f172a 与 --bg: #ffffff 覆盖"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-671\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
