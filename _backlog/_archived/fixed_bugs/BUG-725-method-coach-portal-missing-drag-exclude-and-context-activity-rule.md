---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-725：`MethodCoachPortal` 缺失 DSH 0.2.2 `data-window-drag-exclude` 边界且样式未隐藏 `ProcessActivity: 'context'` 行

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `MethodCoachPortal` 挂载 `data-window-drag-exclude=""`，`METHOD_COACH_PORTAL_RULES` 新增 `[data-process-activity="context"]{display:none !important}`。

## 症状

在「研究工作台 › 方法编辑」打开独立 Method Coach 对话 Portal（`[data-method-coach-portal]`）时，存在两项 0.2.2 遗漏：
1. `MethodCoachPortal` 通过 `shell.overlay` Portal 渲染在主聊天流之外，其根节点 `<div data-method-coach-portal="">`（`coach.tsx:90-97`）未声明 `data-window-drag-exclude`（也无含该属性的祖先），若顶部区域靠近 macOS 标题栏拖区会违反 DSH 0.2.2 `window-drag-regions` 规则且鼠标拖拽可能误拽窗口；
2. `styles.ts:33-36` `METHOD_COACH_PORTAL_RULES` 仅隐藏 `[data-preview]` 与 `[data-tool="skill"]`，未覆盖 DSH 0.2.2 在对话过程组新增的 `ProcessActivity: 'context'` 节点（`[data-process-activity="context"]`），使方法访谈区出现本应隔离的上下文注入折叠行。

## 分诊与授权

- 严重级：P1 — 0.2.2 新特性 `window-drag-exclude` 与 `ProcessActivity: 'context'` 覆盖缺口（BUG-692 同源类漏项）
- 表面 / 边界：`packages/deep-research-pack/src/client/method-library/coach.tsx`、`packages/deep-research-pack/src/client/styles.ts` / ② 单测 + ④ 真实 Chromium
- DSH 不变量：跨宿主 `shell.overlay` portal 互动容器须显式挂 `data-window-drag-exclude`（BUG-692 同款）；`MethodCoachPortal` 仅向用户呈净问答流
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — Tour 2G `G1_DIRTY_LEAVE_GUARDS.coachCheck` 在真实 Chromium 实测复现 + `vendor/dsh` `ChatGroupSeat.tsx:118` 核对
边界：② 客户端单测 + ④ 真实 Chromium

1. 打开 Research Hub › 研究打法与偏好 › 新建方法 › 从空白开始；
2. 检查 DOM `[data-method-coach-portal]`：`{ portalFound: true, hasDragExclude: false, closestDragExclude: false }`；
3. 检查 `styles.ts:33-36`：`METHOD_COACH_PORTAL_RULES` 不包含 `[data-process-activity="context"]`。

## 根因（已证）

- `packages/deep-research-pack/src/client/method-library/coach.tsx:90-93` `<div data-method-coach-portal="">` 建立在 `BUG-692` 纳入 0.2.2 拖拽守卫之前；
- `packages/deep-research-pack/src/client/styles.ts:33-36` 的样式屏蔽清单停留在 0.2.1 的 `[data-preview]` 与 `[data-tool="skill"]`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 为 `MethodCoachPortal` 根容器补上 `data-window-drag-exclude=""`，并在 `METHOD_COACH_PORTAL_RULES` 追加 `[data-method-coach-portal] [data-process-activity="context"]{display:none !important}`；保持 `COCKPIT_HOST_OVERRIDE_SELECTORS['method-coach']` 只检查稳定必现的 `[0]` / `[1]` 选择器以防无 context 节点夹具误红。

## 修法

1. `packages/deep-research-pack/src/client/method-library/coach.tsx`：在 `<div data-method-coach-portal="">` 上补充 `data-window-drag-exclude=""`；
2. `packages/deep-research-pack/src/client/styles.ts`：`METHOD_COACH_PORTAL_RULES` 增加 `[data-process-activity="context"]` 隐藏规则；
3. `tests/cockpit/client/browser-plugin.spec.mjs`：增补 `BUG-725` 先红后绿单测，并在真实 Chromium 复测 `hasDragExclude: true`。

## 修复判据

1. 新增 `BUG-725` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 真实 Chromium 中 `[data-method-coach-portal]` 带 `data-window-drag-exclude` 属性且 `method-coach-portal` `<style>` 含 `[data-process-activity="context"]` 规则；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/method-library/coach.tsx` 为 `<div data-method-coach-portal="">` 增加 `data-window-drag-exclude=""`；`styles.ts` `METHOD_COACH_PORTAL_RULES` 补充隐藏 `data-process-activity="context"` 规则；`tests/cockpit/client/method-library/coach-panel.spec.mjs` 增补先红后绿永久守卫；真实 Chromium 方法库工作台实测两者同时到位。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/coach.tsx",
    "packages/deep-research-pack/src/client/styles.ts",
    "tests/cockpit/client/method-library/coach-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-725\" tests/cockpit/client/browser-plugin.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-725：method-coach-portal 样式必须隐藏 0.2.2 data-process-activity=\"context\" 行"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/coach-panel.spec.mjs"
  }
}
```
