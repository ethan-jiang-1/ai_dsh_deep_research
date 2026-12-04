---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-603：`useStatusFeed` 把不可读或空模板 `final.md` 误报为 `pending` 而非 `unknown`，掩盖交付工件读取故障

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — useStatusFeed 将 unreadable 或空 final.md 映射为 unknown 而非 pending，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `useStatusFeed.ts` 构建五步轨道（`question` / `leads` / `evidence` / `findings` / `review` / `final`）时，前五步在底层文件为 `unreadable`、`empty` 或空模板时均正确映射为 `unknown`（轨道显示 `?` 故障态）；唯独 `final` 步直接写成 `final: finalBody ? 'present' : 'absent'`，忽略了 `finalArt.state`（`unreadable`/`empty`）与 `finalBodyIssue`，导致终稿损坏或读失败时在轨道上静默显示为普通未开始（`data-step-state="pending"`，无 `?` 提示）。

## 分诊与授权
- 严重级：P1 — 终稿读取故障被轨道静默折算为「尚未生成（pending）」，违背观察面读失败三态一致性
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`（第 313 行） / JSDOM 客户端组件边界
- DSH 不变量：fail-loud — 读失败/损坏状态不得伪装成 `absent`/`pending`
- 触及面：none — 客户端状态轨道 `stepInputs` 计算局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — JSDOM 渲染 `ResearchStatusTab`，向 `drt_x/final.md` 注入 `unreadable` 读取故障。
边界：`client` / JSDOM 组件边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --input-type=module -e "
import { createElement } from 'react';
import { ResearchStatusTab } from './packages/deep-research-pack/src/client/ResearchStatusTab.tsx';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';
import { flushUi, loadRtl, makeMaliciousRunSource, makeTranslator } from './tests/cockpit/client-dom-helpers.mjs';
const { render, act } = await loadRtl();
const run = makeMaliciousRunSource({
  tree: { drt_x: { 'question.md': '# Q\n\nBody\n', 'leads.md': '# L\n\nBody\n', evidence: { 'e1.md': '# E\n\nBody\n' }, 'findings.md': '# F\n\nBody\n', 'review.md': '# R\nreadiness: PASS\n', 'final.md': '' } },
  readFaults: { 'drt_x/final.md': 'unreadable' },
});
const follow = (events) => async function* () { yield { kind: 'history', events }; await new Promise(() => {}); };
const view = render(createElement(ResearchStatusTab, {
  sessionId: 's-final-unreadable', t: makeTranslator(zh), useSession: () => undefined, useSessions: () => undefined, useSessionStatus: () => undefined,
  openFinal: () => {}, openOwner: () => {}, revealStatusTab: () => {},
  follow: follow([{ type: 'tool/call', seq: 1, time: 1, data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_x/question.md' } } }]),
  runSource: () => run.source, visible: true,
}));
await flushUi(act);
const finalStep = view.container.querySelector('[data-step-key=\"final\"]');
console.log('E5 finalStep:', finalStep?.getAttribute('data-step-state'), JSON.stringify(finalStep?.textContent));
process.exit(0);
"
```

实测输出：
```
E5 finalStep: pending "交付"
```

## 根因（假设 → 已证）
已证：`useStatusFeed.ts:304-314` 对其他步骤分别检查了 `art.state === 'unreadable'` / `bodyIssue`，但第 313 行对 `final` 仅写了 `finalBody ? 'present' : 'absent'`，未将 `finalArt.state === 'unreadable' || finalArt.state === 'empty' || finalBodyIssue !== null` 折算为 `'unknown'`。

## 牵出的失败类
同组枚举映射（`stepInputs`）仅覆盖部分步骤而遗漏终步 `final` 的三态对齐。

## 修法

useStatusFeed.ts 传递 final 读取态给 deriveSteps，在 unreadable/empty 时输出 unknown 状态信号。

## 修复判据

tests/cockpit/client/research-status/status-feed-behavior.spec.mjs BUG-603 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-603 ResearchStatusTab：final.md unreadable 或空文件时步骤条 final 须呈 unknown（而非 pending）"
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
