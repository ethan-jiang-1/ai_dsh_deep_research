---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-697：全屏精读台（Studio Mode）同时渲染失效的「查看待核项 →」空转按钮与重复的「核查清单」页签，点击后者直接坍塌三栏布局

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — Studio 模式下主工具栏收敛 `showClaimsTab={!studioActive}`、背书条按钮按 `studioTab !== 'claims'` 收敛并自动将侧栏 `claims` 态切回三栏精读台，单测与全屏 Studio 真实 Chromium 复测全绿。

## 症状

在宽视口进入终稿全屏三栏精读台（`studioActive === true`）后，右侧常驻的 `StudioInspectorPane` 已默认激活并完整展示了 `核查清单 (N)`：
1. 顶部绿色背书条仍显示可点击按钮 `查看待核项 →`（`data-testid="final-endorsement-jump-risk"`），点击后仅执行 `setStudioTab('claims')`，因为右侧对照栏本来就处于 `claims` 态，成为 **100% 无任何反馈的死按钮**；
2. 顶部主工具栏的分段器仍重复渲染第二个 `核查清单 (N)` 选项（与右侧对照栏的 `核查清单 (N)` 同屏双份出现）；用户一旦误点顶部工具栏的 `核查清单 (N)`，整个三栏精读台（简报/正文 + 证据速览对照栏）瞬间销毁坍塌成单列核查清单。

## 分诊与授权

- 严重级：P1 — 终稿全屏精读台是 V5.5 核心交付体验，死按钮与重复页签导致的布局坍塌直接破坏用户心智与对照核查流
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx` + `research-final/FinalToolbar.tsx` / ② 组件单测 + ④ 全屏真实浏览器
- DSH 不变量：single authority · honest interactive affordances
- 授权：用户 2026-12-07 第二轮显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第二轮探索性测试修复批（BUG-693…702）

## 复现

复现状态：稳定 — 全屏 Studio 真实 Chromium（`r2b-studio-full.png` & `r2b-studio-dup-claims.png`）100% 复现
边界：② 组件单测 + ④ 全屏真实 Chromium

1. 打开含 `brief-v1.json`、`claims.json`、`verdicts-r1.json`（含风险主张）的终稿并进入全屏精读台（≥960px）；
2. 右侧 `StudioInspectorPane` 已选中 `核查清单 (4)`，但顶部背书条仍出现 `查看待核项 →`，点击无任何变化；
3. 主工具栏同时出现第二个 `核查清单 (4)`，点击后 `data-testid="final-studio-shell"` 与 `data-testid="final-studio-inspector"` 均从 DOM 消失。

## 根因（已证）

- `ResearchFinalTab.tsx:436`：`showJumpRisk={endorsement !== null && endorsement.risk > 0 && view !== 'claims'}` 未区分 `studioActive` 下核查清单的真实承载位是 `studioTab === 'claims'` 而非主区 `view === 'claims'`；
- `FinalToolbar.tsx:140` 无条件渲染 `{ value: 'claims', ... }`，未随 `studioActive` 收起已被右侧常驻 `StudioInspectorPane` 承接的 `claims` 分段；且从常规侧栏 `view === 'claims'` 切进全屏 Studio 时，也未自动把 `claims` 交接给右侧对照栏并将主区切回简报/正文。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 明确常规侧栏与全屏 Studio 两种布局下核查清单的单一承载位：常规侧栏住主分段 `view === 'claims'`，全屏 Studio 唯一住右侧 `StudioInspectorPane`（主工具栏不重复渲染 `claims`，从侧栏 `claims` 进全屏时自动切主区回正文/简报并激活右侧 `claims`，背书条 `showJumpRisk` 仅在核查清单当前不可见时才出现）。

## 修法

1. `FinalToolbar.tsx`：新增可选 prop `showClaimsTab?: boolean`（缺省 `true`），为 `false` 时主分段器省略 `claims` 选项；
2. `ResearchFinalTab.tsx`：
   - 向 `FinalToolbar` 传 `showClaimsTab={!studioActive}`；
   - `showJumpRisk` 改为 `endorsement !== null && endorsement.risk > 0 && (studioActive ? studioTab !== 'claims' : view !== 'claims')`（仅在 Studio 切到 `evidence` 时才显示「查看待核项 →」以一键切回 `claims`）；
   - 当 `studioActive && view === 'claims'` 时，将 `studioTab` 置 `'claims'` 并将主区切回 `hasBrief ? 'brief' : hasReader ? 'reader' : 'audit'`，确保进全屏即可对照正文看核查清单；
3. 在 `tests/cockpit/client/final-studio-r2.spec.mjs` 增补先红后绿的 `BUG-697` 守卫。

## 修复判据

1. 新增 `BUG-697` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 全屏 Studio 真实 Chromium 中：背书条在 `studioTab === 'claims'` 时不渲染死按钮、切到 `evidence` 时出现且点击有效切回 `claims`，主工具栏无重复 `核查清单`；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`ResearchFinalTab.tsx` 与 `FinalToolbar.tsx` 传入 `showClaimsTab={!studioActive}`、`showJumpRisk={... && (studioActive ? studioTab !== 'claims' : view !== 'claims')}`，并在从侧栏 `claims` 切入全屏 Studio 时自动回正主视图且聚焦 `studioTab='claims'`；在 `tests/cockpit/client/final-studio-r2.spec.mjs` 增补永久守卫并在全屏 Studio 真实 Chromium 截图核验。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "tests/cockpit/client/final-studio-r2.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-697\" tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-697：全屏 Studio 模式下主工具栏不得重复渲染核查清单，实际=[\"读者版\",\"审计版\",\"核查清单 (2)\"]"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && node --import tsx/esm checks/smoke/client-load.entry.mjs --seed tests/fixtures/client-load-home --port 3109",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-studio-r2.spec.mjs"
  }
}
```
