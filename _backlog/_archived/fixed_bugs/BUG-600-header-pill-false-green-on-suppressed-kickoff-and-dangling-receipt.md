---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-600：`ResearchHeaderPill` 在 `suppressed` 启动态与悬空 `delivered.json` 下仍亮绿标「报告已就绪」并误导打开旧/缺失终稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — ResearchHeaderPill 忽略 suppressed 立项预读并核验悬空回执文件后才亮绿标，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在以下两种非交付态下，顶部状态胶囊 `ResearchHeaderPill` 均错误渲染绿色成功态 `triggerDone`（`"报告已就绪"`），并引导用户点击跳转到旧报告或不存在的版本文件：
1. 新研究尚在立项启动（`skill: research-brief` 后预读旧目录 `drt_old/final.md`），`bindingTrust` 已判定 `{ kind: 'suppressed', slug: 'old', reason: 'kickoff' }`，但胶囊仍按旧 `slug` 读取 `drt_old/delivered.json` 并亮绿标，点击直接打开 `drt_old/final/v1.md`；
2. 某目录存在 `delivered.json` 但声明的 `final/vN.md` 在磁盘上不存在（dangling receipt），胶囊未核验版本文件存在性仍亮绿标「报告已就绪」。

## 分诊与授权
- 严重级：P1 — 启动中或缺失终稿的 run 在顶部常驻主入口呈现假绿「已就绪」并把用户导到旧报告/空目标
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchHeaderPill.tsx`（74–94 行） / JSDOM 客户端组件边界
- DSH 不变量：verify the world — 不得把 `suppressed` 预读回溯或悬空回执投影为已交付绿灯
- 触及面：none — 客户端 HeaderPill 绑定信任与回执核验缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchHeaderPill`，分别传入 kickoff 预读事件与悬空 `delivered.json`。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { ResearchHeaderPill } from './packages/deep-research-pack/src/client/ResearchHeaderPill.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const { render, act, fireEvent, cleanup } = await loadRtl();
const tZh = makeTranslator(zh);
const run = makeMaliciousRunSource({
  tree: {
    drt_old: {
      final: { 'v1.md': '# Old\n\nDone\n' },
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_old', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 1 }, present: { path: 'drt_old/final/v1.md', version: 1, callId: 'c-old' } }),
    },
    drt_dangling: {
      'question.md': '# Q\n\nBody\n', final: {},
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_dangling', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 9 }, present: { path: 'drt_dangling/final/v9.md', version: 9, callId: 'c-9' } }),
    },
  },
});
const follow = (events) => async function* () { yield { kind: 'history', events }; await new Promise(() => {}); };
const openedA = [];
const viewA = render(createElement(ResearchHeaderPill, {
  sessionId: 's-kickoff', t: tZh,
  follow: follow([
    { type: 'tool/call', seq: 1, time: 1, data: { name: 'skill', callId: 's1', arguments: { name: 'research-brief' } } },
    { type: 'tool/call', seq: 2, time: 2, data: { name: 'read', callId: 'r1', arguments: { file_path: 'drt_old/final.md' } } },
  ]),
  openStatus: () => {}, openFinal: (sid, p) => openedA.push([sid, p]), runSource: () => run.source,
}));
await flushUi(act);
const pillA = viewA.container.querySelector('[data-testid=\"research-header-pill\"]');
fireEvent.click(pillA);
console.log('E2 Case A:', JSON.stringify(pillA?.textContent), JSON.stringify(pillA?.className), JSON.stringify(openedA));
cleanup();
const openedB = [];
const viewB = render(createElement(ResearchHeaderPill, {
  sessionId: 's-dangling', t: tZh,
  follow: follow([{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_dangling/question.md' } } }]),
  openStatus: () => {}, openFinal: (sid, p) => openedB.push([sid, p]), runSource: () => run.source,
}));
await flushUi(act);
const pillB = viewB.container.querySelector('[data-testid=\"research-header-pill\"]');
fireEvent.click(pillB);
console.log('E2 Case B:', JSON.stringify(pillB?.textContent), JSON.stringify(pillB?.className), JSON.stringify(openedB));
process.exit(0);
"
```

实测输出：
```
E2 Case A: "报告已就绪" "trigger triggerDone" [["s-kickoff","drt_old/final/v1.md"]]
E2 Case B: "报告已就绪" "trigger triggerDone" [["s-dangling","drt_dangling/final/v9.md"]]
```

## 根因（假设 → 已证）
已证：`ResearchHeaderPill.tsx:74` 允许 `trust.kind === 'suppressed'` 透传 `trust.slug` 并读盘（而 Status/Graph/Config 页签均严格要求 `trust.kind === 'bound'`），且 82–94 行消费 `delivered.json` 时未核验目标 `final/vN.md` 在磁盘上存在。

## 牵出的失败类
HeaderPill 未复用状态页已收口的 `trust.kind === 'bound'` 与悬空回执过滤语义，造成同页面/跨组件交付口径分裂。

## 修法

ResearchHeaderPill.tsx 过滤 suppressed 启动前读态，并对 disk delivery 校验 final 文件真实存在。

## 修复判据

tests/cockpit/client/research-tabs.spec.mjs BUG-600 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHeaderPill.tsx",
    "tests/cockpit/client/research-tabs.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-tabs.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-600 ResearchHeaderPill：suppressed 立项预读与悬空 delivered.json 均不得亮「已就绪」或跳旧终稿"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-tabs.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-tabs.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
