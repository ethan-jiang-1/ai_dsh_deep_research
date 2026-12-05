---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-651：点击复合子节点的 `@` 引用胶囊（如 `@drt_<slug>/W3.1.1`）打开「研究图谱」后无任何节点被选中或展开

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当 `plan.md` 存在复合子节点（如 `W3.1.1`，其 `parent` 为 `W3.1`）时：
1. 输入框 `@` 补全弹窗（`research-triggers.tsx`）会正常列出并允许插入 `@drt_<slug>/W3.1.1` 可点击引用胶囊（以及用户消息中生成的 `ResearchRefChip`）；
2. 用户点击该 `@drt_<slug>/W3.1.1` 胶囊时，虽然会打开右栏「研究图谱」页签，但页面**无任何节点被选中**（`graph-selected-node` 缺席），父节点 `W3.1` 也未展开，用户看不到被引用子节点的状态或详情；而点击顶层节点 `@W2.2` 则能正常高亮并展开详情卡片。

## 分诊与授权
- 严重级：P1 — `@` 补全提供的合法子节点引用胶囊点击后导航落空、找不到目标节点
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchGraphTab.tsx`（120–124, 180, 222 行）、`research-triggers.tsx`（195–215, 240 行） / 真实 Chromium + JSDOM 客户端交互边界
- DSH 不变量：引用往返一致性（`research-triggers` 产出的每个节点引用 id 在 `ResearchGraphTab` 必须有唯一可落位的选中态）
- 触及面：none — 图谱导航参数未做子节点→顶层父节点映射
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium 在会话输入框输入 `@` 选入复合子节点 `W3.1.1` 后点击胶囊，对比顶层节点 `W2.2`；JSDOM 同源复现。
边界：`client` / `ResearchGraphTab` + `research-triggers` 真浏览器与 JSDOM 边界 —
1. 真浏览器：`node --import tsx/esm runtime/smoke-workspace/exp-s3/test-chips.mjs`：
   - `[W22] After clicking W2.2 chip: selectedNode="当前选中节点\nW2.2..."`
   - `[W311] After clicking W3.1.1 (child node!) chip: selectedNode="NONE", hasW31Expanded=false`
2. JSDOM：`TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.tsx.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs runtime/smoke-workspace/exp-s3/repro-jsdom.mjs`：
   - `[REPRO-3] ResearchGraphTab navNodeId=W3.1.1: expandedCards = 0 (expected 1 if parent W3.1 expanded!)`

## 根因（假设 → 已证）
已证：`research-triggers.tsx:195-215` 枚举全部 `plan.nodes`（含子节点 `W3.1.1`）并把子节点的 `node.id` 原样传给 `openGraph(nodeId)`；而在 `packages/deep-research-pack/src/client/ResearchGraphTab.tsx:120-124,180,222`，`graphNodes` 仅包含顶层无父节点（`topPlanNodes`），`useEffect` 直接执行 `setExpandedId(navNodeId)` 而未像 `focusTask`（247–249 行）那样将子节点向上解析为其父节点 `planNodeById.get(navNodeId)?.parent`（并高亮/滚动到对应子项），导致 `selectedNode = graphNodes.find((n) => n.id === 'W3.1.1') ?? null` 始终为 `null`。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 `ResearchGraphTab` 其他按 `nodeId` 定位入口（URL/params/reload 恢复）是否均统一先解算到顶层节点并支持子节点高亮。

## 修法

`navNodeId` 先解算顶层祖先（`navTopId`，沿 `plan.parent` 上溯 + 环保护），导航 effect 用 `navTopId` 展开；子节点明细随父卡片的「内部节点」区展示。effect 位置移到解算之后（依赖数组在渲染期求值）。


## 修复判据

- 点击复合子节点 `@drt_<slug>/W3.1.1` 胶囊：图谱打开并展开父节点 `W3.1` 卡片，卡内展示被引用子节点明细（`graph-selected-node` 在场）。
- 负控：顶层节点引用（`@W2.2`）仍直接命中，不多绕一层；环/悬空 parent 不死循环。
- 守卫 = BUG-651 例（真实 `plan.md` + 导航参数）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchGraphTab.tsx",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-651\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "点击复合子节点引用后必须有节点被选中/展开"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-651\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
