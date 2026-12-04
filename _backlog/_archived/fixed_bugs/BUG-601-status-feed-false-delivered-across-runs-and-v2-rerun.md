---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-601：`useStatusFeed` / `ResearchStatusTab` 在跨 run 切换与 v2 rerun 期间延续旧交付态，假绿「delivered」并压制停摆/报错横幅

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — useStatusFeed 按当前 boundSlug 与 rerun 状态作用域计算交付态并复位旧回执，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在以下两种常见研究运行态下，状态页（`ResearchStatusTab`）均错误保留了过时的交付态（`focusPhase="delivered"`、交付步标 `done`），并且因为向 `stalledBannerOf` 传入 `delivered: true` 而**彻底压制停摆/错误报警横幅**：
1. **同会话切换新 run**：会话先交付 `drt_run1/final/v1.md`（产生 `deliverables/presented`），随后写入新目录 `drt_run2/question.md` 并因 `provider 500` 报错停摆；状态页仍显示 `focusPhase="delivered"`，点击「打开终稿」打开旧的 `drt_run1/final/v1.md`，且 `provider 500` 报警横幅被吞掉；
2. **v2 证据扩张 rerun 进行中**：`drt_v2_rerun` 已有旧 `v1` 回执并开启了 `v2 rerun`（`versionFace.state === 'rerun-in-progress'`），即使 v2 崩溃报错 `v2 crashed`，状态页仍维持 `delivered` 且压制错误横幅。

## 分诊与授权
- 严重级：P1 — 新 run 或 v2 rerun 真实崩溃/停摆时页面显示假绿「已交付」且吞掉错误横幅，用户完全不知研究已失败
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`（375, 385 行）、`packages/deep-research-pack/src/client/ResearchStatusTab.tsx`（137, 164, 188, 317 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud — 不得用旧 bundle 或旧版本的交付事件压制当前绑定 run/version 的报错与停摆提示
- 触及面：none — 客户端状态页投影隔离缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchStatusTab`，分别模拟同会话切换新 bundle 与 v2 rerun 崩溃场景。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { ResearchStatusTab } from './packages/deep-research-pack/src/client/ResearchStatusTab.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const { render, act, fireEvent, cleanup } = await loadRtl();
const tZh = makeTranslator(zh);
const run = makeMaliciousRunSource({
  tree: {
    drt_run1: { 'question.md': '# R1\n\nOld\n', final: { 'v1.md': '# v1\n\nOld\n' } },
    drt_run2: { 'question.md': '# R2\n\nNew\n' },
    drt_v2_rerun: {
      'question.md': '# Rerun\n> rerun: v2 · evidence-expansion · 2026-12-04 · 触发：补证据\n\nBody\n',
      'leads.md': '# L\n\n- L1\n', evidence: { 'e1.md': '# E\n\nBody\n' }, 'findings.md': '# F\n\nBody\n',
      'review.md': '# R\nreadiness: PASS\n', 'final.md': '# Draft\n\nDraft\n', final: { 'v1.md': '# v1\n\nBody\n' },
      'delivered.json': JSON.stringify({ version: 1, slug: 'drt_v2_rerun', acceptedAt: '2026-12-01T00:00:00Z', gate: { status: 'PASS', exit: 0 }, final: { version: 1 }, present: { path: 'drt_v2_rerun/final/v1.md', version: 1, callId: 'c1' } }),
    },
  },
});
const follow = (events) => async function* () { yield { kind: 'history', events }; await new Promise(() => {}); };
const oldTs = Date.now() - 40 * 60_000;
const opened3A = [];
const view3A = render(createElement(ResearchStatusTab, {
  sessionId: 's-multi', t: tZh, useSession: () => undefined, useSessions: () => undefined, useSessionStatus: () => undefined,
  openFinal: (s, p) => opened3A.push([s, p]), openOwner: () => {}, revealStatusTab: () => {},
  follow: follow([
    { type: 'tool/call', seq: 1, time: oldTs - 5000, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_run1/question.md' } } },
    { type: 'deliverables/presented', seq: 2, time: oldTs - 4000, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_run1/final/v1.md' }] } },
    { type: 'turn/start', seq: 3, time: oldTs - 1000, data: { turn: 2 } },
    { type: 'tool/call', seq: 4, time: oldTs - 500, data: { name: 'write', callId: 'w2', arguments: { file_path: 'drt_run2/question.md' } } },
    { type: 'turn/end', seq: 5, time: oldTs, data: { turn: 2, reason: { kind: 'error', error: { message: 'provider 500', code: 'UPSTREAM' } } } },
  ]),
  runSource: () => run.source, visible: true,
}));
await flushUi(act);
const openBtn3A = view3A.container.querySelector('[data-testid=\"status-hero-open-final\"]');
if (openBtn3A) fireEvent.click(openBtn3A);
console.log('E3 Case A:', view3A.container.querySelector('[data-testid=\"research-focus-hero\"]')?.getAttribute('data-focus-phase'), 'stalledBanner:', view3A.container.textContent?.includes('provider 500'), 'opened:', JSON.stringify(opened3A));
cleanup();
const view3B = render(createElement(ResearchStatusTab, {
  sessionId: 's-rerun', t: tZh, useSession: () => undefined, useSessions: () => undefined, useSessionStatus: () => undefined,
  openFinal: () => {}, openOwner: () => {}, revealStatusTab: () => {},
  follow: follow([
    { type: 'tool/call', seq: 1, time: oldTs - 2000, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_v2_rerun/question.md' } } },
    { type: 'turn/start', seq: 2, time: oldTs - 1000, data: { turn: 2 } },
    { type: 'turn/end', seq: 3, time: oldTs, data: { turn: 2, reason: { kind: 'error', error: { message: 'v2 crashed', code: 'UPSTREAM' } } } },
  ]),
  runSource: () => run.source, visible: true,
}));
await flushUi(act);
console.log('E3 Case B:', view3B.container.querySelector('[data-testid=\"research-focus-hero\"]')?.getAttribute('data-focus-phase'), 'finalStep:', view3B.container.querySelector('[data-step-key=\"final\"]')?.getAttribute('data-step-state'), 'stalledBanner:', view3B.container.textContent?.includes('v2 crashed'));
process.exit(0);
"
```

实测输出：
```
E3 Case A: delivered stalledBanner: false opened: [["s-multi","drt_run1/final/v1.md"]]
E3 Case B: delivered finalStep: done stalledBanner: false
```

## 根因（假设 → 已证）
已证：`useStatusFeed.ts:375,385` 以 `latestFinalDelivery(journalEvents, cwd) ?? receiptDelivery` 计算 `delivery`，既未按当前 `boundSlug` 过滤 `latestFinalDelivery`（对比 `research-projection.ts:231` 会在 `writeSlug` 切换时清空 `deliveredPath`），也未在 `versionFace.state === 'rerun-in-progress'` 或 `receiptDangling` 时失效旧交付态。

## 牵出的失败类
跨 bundle / 跨版本重跑边界未做作用域隔离，旧交付事件穿透污染新运行周期的状态机与错误告警门控。

## 修法

final-target.ts 增加 slug 作用域查询，useStatusFeed.ts 切 run 清理旧 diskDelivery 并在 rerun-in-progress 隐藏旧 delivered 恢复停摆报错显示。

## 修复判据

tests/cockpit/client/research-status/status-feed-behavior.spec.mjs BUG-601 红→绿，且 status-feed.spec.mjs 全通过。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-601 ResearchStatusTab：跨 run 切换与 v2 rerun 进行中不得延续旧交付态压制停摆报错"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
