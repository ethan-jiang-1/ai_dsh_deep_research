---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-604：`ResearchFinalTab` 在 `brief-vN.json` 与 `readable-vN.md` 有效但 `vN.md` 缺失/不可读时误报「终稿未能读取」并锁死整页

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — ResearchFinalTab 在 brief 与 readable-vN 有效时直接渲染简报工作台，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当交付目录 `final/` 下拥有合法的 `brief-v1.json` 与 `readable-v1.md`，但正本 `v1.md` 缺失、为空或不可读时，`ResearchFinalTab` 的加载阶段判定成功并选中 `view = 'brief'`；然而渲染路径要求 `showingReader = !showingBrief && ...`，于是 `displayed` 回落为 `text`（即 `null`），并在第 382 行触发 `if (displayed === null && view !== 'claims') return <div className={css.message}>{props.t('finalUnread')}</div>`，把有效的简报页（`BriefView`）、有效的读者版、工具栏及重试按钮全部遮死，整页只显示 `（终稿未能读取）`。

## 分诊与授权
- 严重级：P1 — `brief-vN.json` 与 `readable-vN.md` 均完整可读时，终稿工作台却白屏锁死为「终稿未能读取」且无切换/重试出口
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`（350–358, 382 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud / 降级可用 — `brief` / `readable` 已就绪时不得因正本 `vN.md` 缺失而整页不可用
- 触及面：none — 客户端终稿组件渲染早退条件缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchFinalTab`，仅在 `final/` 放置 `readable-v1.md` 与 `brief-v1.json`。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e '
import { createElement } from "react"
import { zh } from "./packages/deep-research-pack/src/client/locales.ts"
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from "./tests/cockpit/client-dom-helpers.mjs"
const { ResearchFinalTab } = await import("./packages/deep-research-pack/src/client/ResearchFinalTab.tsx")
const { render, cleanup, act } = await loadRtl()
const tZh = makeTranslator(zh)
const brief = {
  schemaVersion: 1, title: "Executive Brief Title", subtitle: "Subtitle",
  thesis: { headline: "Headline", verdict: "Verdict", stance: "split" },
  kpis: [{ label: "KPI", value: "42%", context: "Context" }],
  tensions: [], comparisons: [], decisions: [], boundaries: { verifiedCount: 3, blindspots: [] },
}
const run = makeMaliciousRunSource({
  tree: { drt_demo: { final: { "readable-v1.md": "# Reader\n\nValid reader content\n", "brief-v1.json": JSON.stringify(brief) } } },
})
const { container } = render(createElement(ResearchFinalTab, {
  sessionId: "s1", t: tZh,
  useTabInfo: () => ({ tab: { navigation: { address: "dsh-resource://file/session/s1/drt_demo/final/readable-v1.md" }, visible: true, actions: { openTab: () => {}, openResource: () => {}, bindCommands: () => () => {} } } }),
  runSource: () => run.source,
}))
await flushUi(act); await flushUi(act)
console.log("D1:", { briefView: container.querySelector("[data-testid=\"final-brief-view\"]") !== null, toolbar: container.querySelector("[data-testid=\"final-toolbar\"]") !== null, text: container.textContent })
cleanup(); process.exit(0)
'
```

实测输出：
```
D1: { briefView: false, toolbar: false, text: '（终稿未能读取）' }
```

## 根因（假设 → 已证）
已证：`ResearchFinalTab.tsx:156` 用 `finalViewOf({ body: bodyArt.state, reader: readerArt?.state ?? 'absent', requested: 'reader' })` 允许 `body` 缺失而 `reader` 就绪时进入正常渲染；当 `brief-v1.json` 就绪选中 `view = 'brief'` 时，357 行 `showingReader = !showingBrief && ...` 变为 `false`，358 行 `displayed` 退回 `text`（为 `null`），被 382 行兜底早退拦截并吞掉 `FinalToolbar` 与 `BriefView`。

## 牵出的失败类
视图分发条件（`showingBrief`）与早退兜底判据（`displayed === null`）对可展示视图集合假设不一致。

## 修法

ResearchFinalTab.tsx 放宽页面门禁，仅当当前视图所需工件真缺席/不可读时才报 finalUnread。

## 修复判据

tests/cockpit/client/final-studio-r2.spec.mjs BUG-604 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/final-studio-r2.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-604 ResearchFinalTab：brief-v1 与 readable-v1 有效但正本 v1.md 缺席时正常展示简报工作台"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/final-studio-r2.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-studio-r2.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
