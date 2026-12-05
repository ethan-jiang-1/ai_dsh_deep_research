---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-667：`DefaultsPanel` 输出行 `.rowFlex` 禁止换行，300px 右栏下「目标读者」输入框被压成 0–14px 无法阅读与输入

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 DSH 右侧栏默认/最小宽度（`RIGHTBAR_MIN = 300px` ~ `340px`）下打开「研究配置」页签时，「输出」一行并排放置了 150px 固定宽的格式下拉框、「目标读者 / Audience」不换行标签和输入框。由于 `.rowFlex` 缺少 `flex-wrap: wrap`，在英文界面下 `defaults-audience` 输入框被压缩到 `0px`（且轻微溢出），中文界面下也仅剩 `~14px` 净宽（连 1 个汉字都放不下），占位符和已输入内容完全不可见。

## 分诊与授权
- 严重级：P1 — 默认/窄右栏下「目标读者」核心配置框不可读不可用。
- 表面 / 边界：client（`DefaultsPanel.tsx` + `defaults.module.css` × `vendor/dsh` `ui-layout` `columns.ts`）/ 浏览器（`300px` 窄右栏 CSS 布局）
- DSH 不变量：不适用
- 触及面：none — 局部 CSS flex-wrap 布局修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — CSS 几何必现（`defaults.module.css:150-162, 235-246` + `config.module.css:1-9` + `vendor/dsh/packages/client/ui-layout/src/client/columns.ts:25`）
边界：浏览器（右栏宽度 300–340px 下打开「研究配置」）
1. 打开任一绑定会话，切换到右栏「研究配置」页签，并将右栏保持默认/收窄至 `300px`（`RIGHTBAR_MIN`）；
2. 扣去 `config.module.css` 左右 `12px` 内边距（24px）与 `.row` 左列 `52px + 8px gap`，`.rowFlex` 可用宽度仅 `216px`；
3. `.controlFixed`（`flex: 0 0 150px`）+ `Audience`（`~55px`）/ `目标读者`（`~24px`）+ 两个 `6px` gap = `217px`（en）/ `186px`（zh）；
4. 因 `.rowFlex` 无 `flex-wrap: wrap`，`<Input data-testid="defaults-audience">` 被压缩至 `0px`（英文）或 `~30px` 外框（中文）。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/defaults/defaults.module.css:157-162` 的 `.rowFlex` 定义为 `display: flex; align-items: center; gap: 6px; min-width: 0;`，缺少 `flex-wrap: wrap;`；同时 `.controlFixed` 为 `flex: 0 0 150px`，而 `.controlGrow` 没有 `min-width` 下限（如 `min-width: 120px`）来触发窄栏自动换行。

根因证据：`DefaultsPanel.tsx:194-239` + `defaults.module.css:150-162, 184-188, 235-246` + `config.module.css:1-9` + `columns.ts:25`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（排查 `DefaultsPanel` 其他 `.rowFlex` 行如 `Authority`/`Recency` 是否存在同款窄栏无换行挤压）

## 修法
在 `defaults.module.css` 中为 `.rowFlex` 增加 `flex-wrap: wrap;`（并与「来源」子行对齐或为 `.controlGrow` / 读者组设合理 `min-width: 140px`），使 300px 窄右栏下「目标读者 + 输入框」自动折到第二行并占满可用宽度。

## 修复判据
1. 在 `300px` 右栏宽度下（zh 与 en），`[data-testid="defaults-audience"]` 的实际渲染宽度 `>= 120px`，无横向溢出；
2. 在宽栏 / Hub `compact` 模式下仍保持单行紧凑排布；
3. 负控：未加 `flex-wrap: wrap` 时 `300px` 右栏下英文 `defaults-audience` 宽度塌缩接近 `0px`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/defaults.module.css",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-667\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": ".rowFlex 缺少 flex-wrap: wrap 与 .audienceGroup"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-667\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
