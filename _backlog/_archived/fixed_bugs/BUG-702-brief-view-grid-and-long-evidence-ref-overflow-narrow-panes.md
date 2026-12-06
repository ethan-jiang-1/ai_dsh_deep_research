---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-702：`BriefView` 网格下限与超长溯源链接缺少窄容器收缩约束，窄分栏下卡片与链接横向溢出

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `BriefView.module.css` 网格统一采用 `minmax(min(100%, 210px), 1fr)`、卡片与条目补 `min-width: 0`、`.refButton` 补全宽左对齐折行约束，单测与窄屏 Chromium 复测全绿。

## 症状

在 DockKit 窄分栏（如 240px–260px 分屏终稿）或含较长证据卡文件名（如 `evidence/un-security-council-founding-members-succession-analysis.md`）的视觉简报中：
1. `BriefView.module.css:104-109` 的 `.kpiGrid, .cardGrid` 写死 `grid-template-columns: repeat(auto-fit, minmax(210px, 1fr))`（缺少 `min(100%, 210px)` 保护），当卡片内宽不足 210px 时直接撑破父容器；
2. `.card` 缺少 `min-width: 0`，`.refButton`（`BriefView.module.css:407-417`）未设 `max-width: 100%; text-align: left; overflow-wrap: anywhere;`，导致超长 `evidence/...md` 等宽溯源路径不折行、把整张 KPI / 张力 / 决策卡片横向撑爆出屏。

## 分诊与授权

- 严重级：P1 — 视觉简报是终稿页签默认首屏视图，在真实多证据长文件名与分屏对照场景下极易触发横向撑爆与裁切
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/BriefView.module.css` / ② CSS 契约单测 + ④ 真实 Chromium 窄容器校验
- DSH 不变量：narrow-pane & responsive overflow safety
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — CSS 源码核查 + 窄容器单测与真实 Chromium 100% 复现
边界：② CSS 契约单测 + ④ 窄分栏真实 Chromium

1. 检查 `packages/deep-research-pack/src/client/research-final/BriefView.module.css`：
   - 第 107 行 `grid-template-columns: repeat(auto-fit, minmax(210px, 1fr))`（无 `min(100%, 210px)`）；
   - 第 111 行 `.card` 无 `min-width: 0`；
   - 第 407 行 `.refButton` 无 `max-width: 100%` / `overflow-wrap: anywhere` / `text-align: left`；
2. 在 250px 窄分栏容器内渲染含长 `evidenceRef` 的 `BriefView`，卡片发生横向溢出。

## 根因（已证）

- `BriefView.module.css` 在设计 KPI/张力/决策自适应网格与等宽溯源链接按钮时，仅考虑了桌面宽屏与短路径示例，漏掉了 `min(100%, 210px)` 与等宽路径折行约束（对比 `method-library/library.module.css:309` 已使用的 `minmax(min(100%, 260px), 1fr)`）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 统一给 `BriefView` 网格轨道加 `min(100%, 210px)`、给 `.card` / `.barRow` / `.auditStat` 加 `min-width: 0`，给 `.refButton` 加 `max-width: 100%; text-align: left; overflow-wrap: anywhere; word-break: break-word;`，并在 `brief-view.spec.mjs` 增补 `BUG-702` 永久守卫。

## 修法

1. `packages/deep-research-pack/src/client/research-final/BriefView.module.css`：
   - `.kpiGrid, .cardGrid` 改为 `grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));`；
   - `.slide`, `.card`, `.barRow`, `.auditStat` 补齐 `min-width: 0;`（`.auditStat` 的 `min-width: min(100%, 120px)`）；
   - `.refButton` 补齐 `max-width: 100%; text-align: left; overflow-wrap: anywhere; word-break: break-word;`；
2. 在 `tests/cockpit/client/research-final/brief-view.spec.mjs` 增补先红后绿的 `BUG-702` 守卫。

## 修复判据

1. 新增 `BUG-702` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 窄分栏及 375px Chromium 中 `BriefView` 零横向溢出；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-final/BriefView.module.css` 将 `.kpiGrid` / `.cardGrid` 改为 `minmax(min(100%, 210px), 1fr)`、为 `.slide`/`.card`/`.barRow`/`.auditStat` 补 `min-width: 0`，并为 `.refButton` 补 `max-width: 100%; text-align: left; overflow-wrap: anywhere; word-break: break-word;`；在 `tests/cockpit/client/research-final/brief-view.spec.mjs` 增补永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/BriefView.module.css",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-702\" tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-702：.kpiGrid/.cardGrid 必须使用 minmax(min(100%, 210px), 1fr) 防窄分栏横向溢出"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```
