---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-621：`research-turn.ts` 在 `write` 失败时仍发假绿里程碑卡、误匹配 `tests/`/`notes/` 路径且优先选中草稿 `final.md`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — research-turn 过滤失败写入与非束目录并复用 isBundleTopLevelFile；delivered 优先 final/vN.md，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
对话流内嵌里程碑折算器 `researchTurnDefinition`（`research-turn.ts:42-43, 60-105`）存在三处同源失真：
1. `match()` 只订阅 `turn/start`、`tool/call` 与 `deliverables/presented`，完全忽略 `tool/result`；当写入 `drt_x/review.md` 或 `drt_x/protocol.json` 被守卫拦截或失败（`isError: true`）时，`ResearchMilestoneCard` 仍输出绿色 `data-state="done"` 里程碑卡；
2. `DRT_PROTOCOL_RE` / `DRT_REVIEW_RE` 缺少非研究束容器路径排除（如 `notes/`、`tests/`、`src/`），写入 `tests/fixtures/drt_fake/protocol.json` 也会发出研究契约已定稿里程碑；
3. 第 100 行在 `deliverables/presented` 多文件列表中直接回落 `candidates[0]` 而未优先选 `final/vN.md`，把草稿 `drt_x/final.md` 排在已封版 `drt_x/final/v1.md` 之前。

## 分诊与授权
- 严重级：P1 — 写失败也亮绿色「已完成对抗审查/已定稿契约」里程碑，且从对话内按钮跳转进可变草稿而非定稿版本
- 表面 / 边界：`packages/deep-research-pack/src/client/research-turn.ts`（42–43, 60–105 行） / 客户端流折算边界
- DSH 不变量：model-visible ⟺ logged / fail-loud — 失败工具调用不得渲染为绿色完成里程碑，非 bundle 容器路径不得绑定
- 触及面：none — 客户端里程碑流折算缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 喂入带 `isError: true` 的 `tool/result`、`tests/fixtures/drt_fake/protocol.json` 及 `[drt_x/final.md, drt_x/final/v1.md]` 给 `researchTurnDefinition` 与 `ResearchMilestoneCard`。
边界：`client` / `research-turn` + `ResearchMilestoneCard` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { researchTurnDefinition } from './packages/deep-research-pack/src/client/research-turn.ts';
import { ResearchMilestoneCard } from './packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const tZh = makeTranslator(zh);
let state = researchTurnDefinition.start({}, { event: { type: 'turn/start', seq: 1, data: { turn: 2 } }, role: 'start', location: { kind: 'session' } }, { previous: () => undefined });
const reviewFail = { type: 'tool/result', seq: 3, data: { turn: 2, step: 1, message: { id: 'm1', role: 'user', content: [{ type: 'tool-result', toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'Error: blocked by gate' }] }], source: { kind: 'tool', callId: 'c1', name: 'write' } } } };
const matchResult = researchTurnDefinition.match(reviewFail);
state = researchTurnDefinition.update({ state }, { event: { type: 'tool/call', seq: 2, data: { turn: 2, callId: 'c1', name: 'write', arguments: { file_path: 'drt_x/review.md' } } }, role: 'update', location: { kind: 'session' } });
state = researchTurnDefinition.update({ state }, { event: { type: 'tool/call', seq: 4, data: { turn: 2, callId: 'c2', name: 'write', arguments: { file_path: 'tests/fixtures/drt_fake/protocol.json' } } }, role: 'update', location: { kind: 'session' } });
state = researchTurnDefinition.update({ state }, { event: { type: 'deliverables/presented', seq: 5, data: { turn: 2, files: [{ path: 'drt_x/final.md' }, { path: 'drt_x/final/v1.md' }] } }, role: 'update', location: { kind: 'session' } });
const data = researchTurnDefinition.buildLocationData({ state }, 'turn', null);
const html = renderToStaticMarkup(createElement(ResearchMilestoneCard, { sessionId: 's1', turn: { turn: 2, end: { seq: 10 }, data: { get: (k) => k === 'deep-research-milestone' ? data.value : undefined } }, seq: 10, openFile: () => {}, openStatus: () => {}, openFinal: () => {}, t: tZh }));
console.log('E-R2-2:', { matchResult, milestones: data.value.milestones, hasDoneDot: html.includes('data-state=\"done\"'), count: (html.match(/data-state=\"done\"/g) ?? []).length });
"
```

实测输出：
```
E-R2-2: {
  matchResult: null,
  milestones: [
    { kind: 'review', path: 'drt_x/review.md', seq: 2 },
    { kind: 'protocol', path: 'tests/fixtures/drt_fake/protocol.json', seq: 4 },
    { kind: 'delivered', path: 'drt_x/final.md', seq: 5 }
  ],
  hasDoneDot: true,
  count: 3
}
```

## 根因（假设 → 已证）
已证：`research-turn.ts` 只看 `tool/call` 请求未看 `tool/result` 成败、自写正则未复用 `bundle-bind` 的非束路径排除与 `final-target` 的交付路径排序规则。

## 牵出的失败类
只盯 `tool/call` 不对账 `tool/result`，且多处重复手写 `drt_` 路径提取正则。

## 修法

run-context.ts 导出单一正本 isBundleTopLevelFile，research-turn.ts 追踪 failedCallIds 并通过 candidates.find 优先可读版与 final/vN.md。

## 修复判据

tests/cockpit/client/research-turn.spec.mjs BUG-621 红→绿，且 run-context-single-source 门禁通过。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-context.ts",
    "packages/deep-research-pack/src/client/research-turn.ts",
    "tests/cockpit/client/research-turn.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-turn.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-621 researchTurnDefinition：失败 tool/result 不发射完成里程碑、排除 tests/fixtures 路径且 delivered 优先 final/vN.md"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-turn.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-turn.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
