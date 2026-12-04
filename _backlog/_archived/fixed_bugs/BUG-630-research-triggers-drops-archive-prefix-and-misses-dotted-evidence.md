---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-630：`research-triggers` 与 `research-references` 点击 `@archive/` / `@_abandoned/` 引用时丢弃目录前缀且漏匹配文件名含 `.` 的证据卡

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — parseResearchRefToken 保留 archive/ / _abandoned/ 前缀至 runDir 且 INLINE_REF_RE 匹配含点号文件名，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在对话消息渲染与输入框 `@` 引用触发链路中存在两处路径失真：
1. **归档/放弃目录前缀被剥除**：`parseResearchRefToken`（`research-references.ts:28-61`）用非捕获分组吞掉了 `(?:archive\/|_abandoned\/)?`，`research-triggers.tsx`（96–104, 230–239 行）打开时又硬编码拼接 `` `drt_${slug}` ``；导致点击 `@archive/drt_topic/evidence/ev-01.md` 或 `@_abandoned/drt_topic/evidence/ev-01.md` 时均被错误导向根目录 `drt_topic/evidence/ev-01.md`（打错成当前活跃束或找不到文件）；
2. **含小数点证据卡名漏匹配**：`INLINE_REF_RE`（`research-references.ts:30`）在文件名主干部分排除了 `.`，导致合法证据卡（如 `@drt_topic/evidence/ev-1.2.md`）在消息正文中 `findNextResearchRef` 返回 `null`，无法渲染为可点芯片。

## 分诊与授权
- 严重级：P1 — 归档与废弃研究的证据引用点击全部指向错误根目录，且带版本号/域名的证据卡名完全无法交互打开
- 表面 / 边界：`packages/deep-research-pack/src/lib/events/research-references.ts`（28–61 行）、`packages/deep-research-pack/src/client/research-triggers.tsx`（96–104, 230–239 行） / 客户端消息渲染与输入触发器边界
- DSH 不变量：单一路径正则契约 — 引用解析必须完整保留 `runDir`（含 `archive/`、`_abandoned/`）并与 `isEvidenceCardName` 共享合法文件名集合
- 触及面：none — 引用解析与触发器路由局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 测试 `findNextResearchRef` 对 `ev-1.2.md` 的匹配以及 `ResearchRefChip` / `openReference` 对 `@archive/` 与 `@_abandoned/` 引用的跳转输出。
边界：`pack lib` + `research-triggers` JSDOM 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import React from 'react';
import { installClientDom, loadRtl } from './tests/cockpit/client-dom-helpers.mjs';
import { findNextResearchRef, parseResearchRefToken } from './packages/deep-research-pack/src/lib/events/research-references.ts';
import { isEvidenceCardName } from './packages/deep-research-pack/src/lib/run/artifact-content.ts';
import { evidenceAddressOf, isEvidenceAddress } from './packages/deep-research-pack/src/lib/run/evidence-card.ts';
import { ResearchRefChip, registerResearchTriggers, researchReferenceRule } from './packages/deep-research-pack/src/client/research-triggers.tsx';

installClientDom();
const { render, fireEvent, cleanup } = await loadRtl();
const dottedCard = 'ev-1.2.md';
const dottedInlineMatch = findNextResearchRef('See @drt_topic/evidence/' + dottedCard + ' for details', 0);
const dottedTokenParsed = parseResearchRefToken('@drt_topic/evidence/' + dottedCard);
const dottedAddr = evidenceAddressOf('s1', 'drt_topic', dottedCard);
const opened = [];
let triggerSource = null;
registerResearchTriggers({
  get: () => undefined,
  inject: (_n, cb) => cb({ inputTriggers: { registerSource: (src) => { triggerSource = src; return () => {}; } }, effect: (fn) => fn() }),
}, {
  t: (k) => k, runSource: () => ({}),
  openEvidence: (sid, runDir, cardFile) => opened.push({ via: 'openEvidence', sid, runDir, cardFile, addr: evidenceAddressOf(sid, runDir, cardFile) }),
  openGraph: () => {},
});
const chipNode = researchReferenceRule.match('@archive/drt_topic/evidence/ev-01.md', 0);
const chipView = render(React.createElement(ResearchRefChip, {
  node: chipNode, raw: '@archive/drt_topic/evidence/ev-01.md', interactive: true, sessionId: 's1',
  openEvidence: (sid, runDir, cardFile) => opened.push({ via: 'chip', sid, runDir, cardFile, addr: evidenceAddressOf(sid, runDir, cardFile) }),
  openGraph: () => {},
}));
fireEvent.click(chipView.getByRole('button'));
triggerSource.openReference({ sessionId: 's1' }, { ref: '@_abandoned/drt_topic/evidence/ev-01.md' });
console.log('C-R2-3:', JSON.stringify({ dottedValid: isEvidenceCardName(dottedCard), dottedTokenOk: Boolean(dottedTokenParsed), dottedAddrValid: isEvidenceAddress(dottedAddr), dottedInlineMatch: dottedInlineMatch ?? null, opened }));
cleanup();
"
```

实测输出：
```json
{"dottedValid":true,"dottedTokenOk":true,"dottedAddrValid":true,"dottedInlineMatch":null,"opened":[{"via":"chip","sid":"s1","runDir":"drt_topic","cardFile":"ev-01.md","addr":"dsh-resource://file/session/s1/drt_topic/evidence/ev-01.md"},{"via":"openEvidence","sid":"s1","runDir":"drt_topic","cardFile":"ev-01.md","addr":"dsh-resource://file/session/s1/drt_topic/evidence/ev-01.md"}]}
```

## 根因（假设 → 已证）
已证：`research-references.ts:28-61` 未把容器前缀捕获进 `runDir` 字段，且 `INLINE_REF_RE`（30 行）误把 `.` 放进主干排除字符集；`research-triggers.tsx:96-104, 230-239` 直接用 `` `drt_${slug}` `` 拼接打开目标。

## 牵出的失败类
`@` 引用解析与打开路径各自用硬编码 `drt_${slug}` 拼装，丢弃 `archive/`、`_abandoned/` 容器维度（且正文中 `.md` 匹配规则比 `isEvidenceCardName` 更窄）。

## 修法

research-references.ts 在 ResearchRefTarget 输出 runDir 并放宽 INLINE_REF_RE 允许主干非末尾点号；research-triggers.tsx 透传 runDir。

## 修复判据

tests/cockpit/client/research-commands-shortcuts.spec.mjs 与 research-references.spec.mjs BUG-630 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-references.ts",
    "packages/deep-research-pack/src/client/research-triggers.tsx",
    "tests/cockpit/lib/events/research-references.spec.mjs",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-630 research-triggers：点击归档/放弃态 @ 引用芯片透传完整 runDir 与含点号文件名"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
