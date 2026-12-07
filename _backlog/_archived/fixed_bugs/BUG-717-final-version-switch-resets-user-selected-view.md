---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-717：`ResearchFinalTab` 在同一终稿内切换版本（`v1 ↔ v2`）时强行重置用户已选中的「审计版 / 核查清单」视图为「读者版 / 简报版」

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 区分文档身份与版本切换，切同报告 `v1 ↔ v2` 保留用户所选视图并在缺失读者版时平滑降级审计版。

## 症状

用户在多版本交付（存在 `v1` 与 `v2`）的「终稿」页签中切换到「审计版」或「核查清单」后，点击版本切换按钮（如 `v1`）对比不同版本的审计内容时，工具栏高亮与正文被暴力跳回「读者版」或「高管简报」，打断同一视图下的跨版本对比流。

## 分诊与授权

- 严重级：P1 — 多版本报告同视图对比（如对比 v1 与 v2 的审计版或核查清单）核心路径被强制打断
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`、`research-final/brief-status.ts` / ② 客户端单测 + ④ 真实 Chromium
- DSH 不变量：切同报告版本号是视图内子状态切换，不应冒充跨文档/跨会话导航清除 `userSelectedViewRef`
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2F `F2_VERSION_SWITCH_AUDIT` 在真实 Chromium 实测复现
边界：② 客户端单测 + ④ 真实 Chromium

1. 为已交付 run 准备 `v1.md` + `readable-v1.md` + `brief-v1.json` 与 `v2.md` + `readable-v2.md` + `brief-v2.json`；
2. 打开「终稿」，在分段切换栏点选「审计版」（`审计版 aria-selected="true"`）；
3. 点击版本切换器 `[data-version-option="1"]`；
4. 实测 `afterSwitch`: `读者版 aria-selected="true"`，`审计版 aria-selected="false"`——视图被强制重置。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchFinalTab.tsx:230-252` 的加载 `useEffect` 依赖 `[load, resetPrefill, props.sessionId]`，而 `load` 依赖 `plan`（第 64–70 行 `plan` 依赖 `selectedVersion`）；
- 用户切 `selectedVersion` 导致 `load` 函数标识变化并重新执行该 effect，其中第 240–242 行无条件执行 `setView('reader'); userSelectedViewRef.current = false; viewRef.current = 'reader'`，直接清空了用户的视图选择。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 区分「切换到了另一份报告文档（`sessionId:address` 变化）」与「在同一报告内切换历史版本（`selectedVersion` 变化）」：仅当文档身份真正变化时才复位 `view` 与 `userSelectedViewRef`；且若目标版本缺失读者版而用户停在 `'reader'` 时由 `resolveLoadedView` 平滑回落至 `'audit'`；点选已激活版本直接幂等忽略。

## 修法

1. `packages/deep-research-pack/src/client/research-final/brief-status.ts`：
   - 导出 `shouldResetFinalViewOnReload(prevDocIdentity, nextDocIdentity)`；
   - 扩展 `resolveLoadedView(userSelected, currentView, parsedBrief, hasReader)`：支持在 `currentView === 'reader' && !hasReader` 时自然降级 `'audit'`，同时在 `userSelected === true` 时忠实保留 `'audit'` / `'claims'` / `'draft'` / `'brief'`；
2. `packages/deep-research-pack/src/client/ResearchFinalTab.tsx`（严守 `<= 500` 行上限）：
   - 跟踪 `prevDocIdentityRef`（`${sessionId ?? ''}:${address}`），仅在文档身份变更时复位视图与预填态，切 `selectedVersion` 保留 `userSelectedViewRef` 与当前视图；
   - 点击当前已激活版本号时不重复 `setSelectedVersion`；
3. `tests/cockpit/client/research-final/final-studio-sub.spec.mjs`：增补 `BUG-717` 先红后绿单测并在真实 Chromium 复测通过。

## 修复判据

1. 新增 `BUG-717` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中处于「审计版」时点击 `v1`/`v2` 切换版本后仍稳定保持「审计版」选中状态；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/research-final/brief-status.ts` 导出 `shouldResetFinalViewOnReload` 并完善 `resolveLoadedView`；`ResearchFinalTab.tsx` 改按 `docIdentity` 重置视图并在同版本号点击时幂等忽略；`tests/cockpit/client/research-final/final-studio-sub.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 切换 `v1` 复测 `aria-selected="true"` 保留。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-717\" tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-717：切换历史版本 v1 后必须保留用户选中的「审计版」，不得重置回简报版/读者版 ('false' !== 'true')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```
