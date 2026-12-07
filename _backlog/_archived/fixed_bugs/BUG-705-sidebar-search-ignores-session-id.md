---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-705：左侧栏搜索无法按 Session ID 检索会话（DSH 0.2.2 搜索对齐退化）

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `partitionSidebarSessions()` 纳入 `item.id` 大小写不敏感匹配并同步双语搜索占位文案，单测与真实 Chromium 复测通过。

## 症状

在左侧栏点击搜索图标并输入某个现有会话的 Session ID 或 ID 前缀（例如 `session-2473`），左侧栏显示「无匹配结果（No matches）」，无法按 Session ID 快速定位会话。

## 分诊与授权

- 严重级：P1 — DSH 0.2.2 迁移回归：上游明确在 0.2.2 为侧栏搜索补齐 Session ID 检索（排障、日志跳转与跨团队共享会话 ID 的基础闭环），本包接管侧栏后丢失该能力
- 表面 / 边界：`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts`、`src/client/locales/` / ② 单测 + ④ 真实 Chromium
- DSH 不变量：与 DSH 0.2.2 `ui-workspace` 侧栏搜索能力对齐（标题 + slug + Session ID）
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — `explore-all.mjs` 实测输入 `session-2473`（匹配已有会话 `session-2473b678-...`）返回 `matched=0 noMatches=1`
边界：② 单测 + ④ 真实 Chromium

1. 打开左侧栏搜索框 `[data-testid="research-sidebar-search-input"]`；
2. 输入现有会话的 `id` 前缀（如 `session-2473`）；
3. 观察返回空结果并提示无匹配。

## 根因（已证）

- `packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts:148-153` 的 `matchesQuery()` 仅检索 `item.title` 与 `item.projection?.slug`，完全忽略 `item.id`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `sidebar-partition.ts` 的 `matchesQuery()` 中将 `item.id.toLowerCase().includes(needle)` 纳入检索范围，并同步更新中英文搜索占位提示词。

## 修法

1. `src/lib/workspace/sidebar-partition.ts`：`matchesQuery()` 增加 `item.id.toLowerCase().includes(needle)`；
2. 更新 `locales/zh-cockpit.ts` 与 `locales/en-cockpit.ts` 的 `sidebarSearchPlaceholder`，向用户显性传达支持按标题或会话 ID 检索；
3. 增补先红后绿单测覆盖按完整/前缀/大小写混合 Session ID 检索活跃/已交付/已归档会话。

## 修复判据

1. 新增 `BUG-705` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中搜索 `session-2473` 能立即命中对应会话行；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts` 搜索过滤加入 `item.id.toLowerCase().includes(query)`；同步更新 `zh-cockpit.ts` / `en-cockpit.ts` 搜索占位文案；`tests/cockpit/client/research-sidebar.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-705\" tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-705：按大小写不敏感 Session ID 前缀应命中对应已交付报告 (0 !== 1)"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```
