---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-622：`GraphVersionRail` 在仅有同版本或超前快照时渲染「看 vnull 旧图」且差异开关全为空转

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — GraphVersionRail 当 latestSnapshot===null 时隐藏旧图对比与差异按钮避免看 vnull，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当研究束的 `plan/` 子目录中仅存在版本号 `>= plan.md` 的快照文件（如 `plan.md` 为 `图版本：v1`，`plan/v1.md` 也存在）时，`useGraphFeed.ts:202-203` 会正确排除非更早版本并把 `latestSnapshot` 置为 `null`。但 `GraphVersionRail.tsx:32` 判断显隐的条件却是 `snapshots.length > 0`（而非 `latestSnapshot !== null`），结果在顶部渲染出坏标签按钮 `"看 vnull 旧图"` 与 `"看差异"`；点击后按钮文案甚至切变成 `"收起差异"`，但下方因 `latestSnapshot === null` 什么也不渲染（完全空转）。

## 分诊与授权
- 严重级：P1 — 正常单轮图谱带快照文件时直接暴露 `"vnull"` 字面量与点击无效的死按钮
- 表面 / 边界：`packages/deep-research-pack/src/client/research-graph/GraphVersionRail.tsx`（32–39, 51 行）、`useGraphFeed.ts`（202–203 行）、`ResearchGraphTab.tsx`（355 行） / JSDOM 客户端组件边界
- DSH 不变量：界面显隐条件与消费数据判据一致
- 触及面：none — 客户端图谱版本栏显隐守卫遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchGraphTab`，`drt_g/plan.md` 与 `drt_g/plan/v1.md` 同为 `v1`。
边界：`client` / `ResearchGraphTab` JSDOM 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { ResearchGraphTab } from './packages/deep-research-pack/src/client/ResearchGraphTab.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const { render, act, fireEvent, cleanup } = await loadRtl();
const planV1 = ['# Plan — demo', '', '图版本：v1', '', '## 节点表', '', '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |', '|---|---|---|---|---|---|---|---|---|---|---|---|', '| W1.1 | — | active | broad-scan | q1 | scout | — | leads.md | ok | 1 | L1 | task-1 |'].join('\n');
const run = makeMaliciousRunSource({ tree: { drt_g: { 'plan.md': planV1, plan: { 'v1.md': planV1 } } } });
const view = render(createElement(ResearchGraphTab, {
  sessionId: 's-g', t: makeTranslator(zh), useSession: () => undefined,
  useSessions: (sel) => sel({ projectionsBySession: {} }), useSessionStatus: (sel) => sel(new Map()),
  openOwner: () => {}, follow: async function* () { yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_g/plan.md' } } }] }; await new Promise(() => {}); },
  runSource: () => run.source, visible: true,
}));
await flushUi(act);
const buttons = [...view.container.querySelectorAll('button')].map((b) => b.textContent);
const diffBtn = [...view.container.querySelectorAll('button')].find((b) => b.textContent === '看差异');
if (diffBtn) fireEvent.click(diffBtn);
await flushUi(act);
console.log('E-R2-3:', { buttons: buttons.slice(0, 3), diffRendered: view.container.textContent?.includes('结构差异'), diffBtnAfter: diffBtn?.textContent });
cleanup(); process.exit(0);
"
```

实测输出：
```
E-R2-3: {
  buttons: [ '当前图', '看 vnull 旧图', '看差异' ],
  diffRendered: false,
  diffBtnAfter: '收起差异'
}
```

## 根因（假设 → 已证）
已证：`GraphVersionRail.tsx:32` 检查未过滤的 `snapshots.length > 0` 而非 `latestSnapshot !== null`（`priorSnapshots.length > 0`），导致 `latestSnapshot` 为 `null` 时仍渲染交互控件。

## 牵出的失败类
按钮显隐判断原始列表非空，但按钮动作与文案消费过滤后的 `latestSnapshot`（与 `BUG-584` 同属版本轨条件分裂）。

## 修法

GraphVersionRail.tsx 对 latestSnapshot === null 不再插值渲染按钮或差异切换。

## 修复判据

tests/cockpit/client/tabs-fault-matrix.spec.mjs BUG-622 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/GraphVersionRail.tsx",
    "tests/cockpit/client/tabs-fault-matrix.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/tabs-fault-matrix.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-622 ResearchGraphTab / GraphVersionRail：仅有同版本或超前快照（latestSnapshot=null）时不得渲染「看 vnull 旧图」或空转差异钮"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/tabs-fault-matrix.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/tabs-fault-matrix.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
