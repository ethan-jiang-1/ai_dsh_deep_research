---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-623：`useConfigFeed` 在束目录 `unreadable` 读故障时误报「尚未生成 question.md」且不提供重试按钮

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — useConfigFeed 在 run/bundle 目录 unreadable 时置显性读取错误态与重试入口，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当绑定的 `drt_<slug>` 目录在 `openRun` 阶段发生 `reason: 'unreadable'` IO 错误时，`useConfigFeed.ts:173-175` 调用 `foldMethodAdoption(null, { bundle: opened.reason !== 'missing', question: false })` 却**没有传入 `questionState: 'unreadable'`**。`foldMethodAdoption` 随之落入 `kind: 'missing'` 分支，导致 `ResearchConfigTab` 错误提示用户「`question.md` 不存在 / 本次研究尚未生成 `question.md`」，同时隐藏重试按钮，使配置页签无法恢复或报错。

## 分诊与授权
- 严重级：P1 — 目录权限/IO 读取失败时配置页伪装为「未生成文件」并丢失重试恢复出口
- 表面 / 边界：`packages/deep-research-pack/src/client/research-config/useConfigFeed.ts`（173–175 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud — IO `unreadable` 故障不得折算为 `missing` 缺失态
- 触及面：none — `useConfigFeed` 故障状态映射遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchConfigTab`，向 `drt_cfg` 注入 `dirFaults: { drt_cfg: 'unreadable' }`。
边界：`client` / `ResearchConfigTab` JSDOM 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { ResearchConfigTab } from './packages/deep-research-pack/src/client/ResearchConfigTab.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const { render, act, cleanup } = await loadRtl();
const run = makeMaliciousRunSource({
  tree: { drt_cfg: { 'question.md': '# Q\n\n## 研究方法（本次实际采用）\n- 采用: 事实核查\n' } },
  dirFaults: { drt_cfg: 'unreadable' },
});
const SNAP = { phase: 'ready', value: {}, problems: [], warnings: [], methodDefault: null, methodConflict: false, methodRead: 'absent', revision: 0, pending: false, outcome: null };
const defaults = { subscribe: () => () => {}, getSnapshot: () => SNAP, refresh: async () => {}, setPatch: async () => {}, unset: async () => {}, clear: async () => {}, dispose: () => {} };
const view = render(createElement(ResearchConfigTab, {
  sessionId: 's-cfg', t: makeTranslator(zh), readFile: async () => null,
  readLibrary: async () => ({ kind: 'absent', text: null, path: 'method-library.md' }),
  runSource: () => run.source, listDir: async () => [],
  follow: async function* () { yield { kind: 'history', events: [{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_cfg/question.md' } } }] }; await new Promise(() => {}); },
  sendInstruction: async () => ({ ok: true, detail: 'ok' }), defaults, visible: true,
}));
await flushUi(act);
console.log('E-R2-4:', { showsMissing: view.container.textContent?.includes('question.md 不在'), showsReadFailed: view.container.textContent?.includes('读取失败') });
cleanup(); process.exit(0);
"
```

实测输出：
```
E-R2-4: { showsMissing: true, showsReadFailed: false }
```

## 根因（假设 → 已证）
已证：`useConfigFeed.ts:173-175` 在 `openRun` 返回 `unreadable` 时未传 `questionState: 'unreadable'`（而 `useConfigFeed` 在读 `question.md` 本身失败时已传 `questionState: 'unreadable'`），导致 `foldMethodAdoption` 误落 `missing`。

## 牵出的失败类
目录级 IO `unreadable` 与文件级 `unreadable` 未映射到同一错误态，导致上层折叠把目录故障伪装成文件缺失。

## 修法

useConfigFeed.ts 暴露 bundle 目录 listDir unreadable 错误给 ResearchConfigTab，阻止误报缺失 question.md。

## 修复判据

tests/cockpit/client/research-config/config-feed-behavior.spec.mjs BUG-623 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-config/useConfigFeed.ts",
    "tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-623 ResearchConfigTab：bundle dir unreadable 时必须报读取失败并提供重试钮而非误报缺 question.md"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-config/config-feed-behavior.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
