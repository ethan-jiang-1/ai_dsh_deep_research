---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-599：`health.ts` 未读取规范 DSH `tool/result` 块内 `isError`/`content[].text`/`data.error`，导致真实工具失败漏报或隐匿错误详情

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — health.ts 解包规范 DSH tool/result.data.message.content（嵌套 tool-result 块内 isError / content[] / data.error.code，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在标准 DSH wire 格式的 `tool/result` 记录中，错误标记与文本位于 `data.message.content[0]` 的 `{ type: 'tool-result', isError: true, content: [{ type: 'text', text }] }` 中，且 `data.error` 仅含 `{ name, code }`（无 `message`）。`health.ts` 的 `failureOf()` 只检查扁平的 `block.text`、`record.data?.isError` 与 `record.data?.error.message`，导致真实工具报错时 `runHealthOf()` 返回 `lastTurnError: null`——若后跟 `step/end` 则直接漏报停摆与错误横幅（`stalled: false`, `banner: null`）；若悬空在 `tool/result` 则横幅只显示无原因（`runStalledNoError`）并吞掉真实工具报错文本。

## 分诊与授权
- 严重级：P1 — 与 `vendor/dsh` 规范 wire 契约脱节，导致真实工具报错静默漏报或丢失故障原因
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/health.ts`（24–41 行）对比 `vendor/dsh/packages/session/session-format-v0-to-v1/src/payload-validation.ts`（268–276, 449–508 行） / pack lib 契约边界
- DSH 不变量：fail-loud — 真实工具失败不得被状态折算层静默吞没
- 触及面：none — 客户端运行态健康折算模块局部缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 直接用 `vendor/dsh` 规范 `tool/result` payload 调用 `runHealthOf` / `stalledBannerOf`。
边界：`pack lib` / `health.ts` 纯折算边界 —

```bash
./node_modules/.bin/tsx -e "
import { runHealthOf, stalledBannerOf, DEFAULT_STALL_MS } from './packages/deep-research-pack/src/lib/run/health.ts';
const t0 = 1_700_000_000_000;
const events1 = [
  { type: 'turn/start', seq: 1, time: t0, data: { turn: 1 } },
  { type: 'tool/call', seq: 2, time: t0 + 1000, data: { turn: 1, step: 1, callId: 'c1', name: 'web_search', arguments: '{}' } },
  {
    type: 'tool/result', seq: 3, time: t0 + 2000,
    data: {
      turn: 1, step: 1, error: { name: 'ToolError', code: 'TOOL_EXECUTION_FAILED' },
      message: { id: 'm1', role: 'user', content: [{ type: 'tool-result', toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'Error: upstream search timeout' }] }], source: { kind: 'tool', callId: 'c1', name: 'web_search' } },
    },
  },
  { type: 'step/end', seq: 4, time: t0 + 3000, data: { turn: 1, step: 1 } },
];
const h1 = runHealthOf(events1, { now: t0 + DEFAULT_STALL_MS + 60_000 });
console.log('E1 Case 1:', JSON.stringify(h1), 'banner:', stalledBannerOf({ health: h1, bound: true, delivered: false }, (k, p) => k + ':' + JSON.stringify(p)));
const h2 = runHealthOf(events1.slice(0, 3), { now: t0 + DEFAULT_STALL_MS + 60_000 });
console.log('E1 Case 2:', JSON.stringify(h2), 'banner:', stalledBannerOf({ health: h2, bound: true, delivered: false }, (k, p) => k + ':' + JSON.stringify(p)));
"
```

实测输出：
```
E1 Case 1: {"lastActivityAt":1700000003000,"lastTurnError":null,"quietMs":1857000,"stalled":false} banner: null
E1 Case 2: {"lastActivityAt":1700000002000,"lastTurnError":null,"quietMs":1858000,"stalled":true} banner: runStalledNoError:{"minutes":"31"}
```

## 根因（假设 → 已证）
已证：`health.ts:24-41` 假设 `tool/result` 的内容块直接带 `.text`、错误标志在 `data.isError`、`data.error` 带 `.message`；而 `vendor/dsh` 规范 `tool/result` 把 `isError` 与嵌套 `content: [{ type: 'text', text }]` 放在 `message.content[]` 的 `tool-result` 块内，`data.error` 仅含 `{ name, code }`。

## 牵出的失败类
pack 侧日志解析未对齐 `vendor/dsh` `session-format-v0-to-v1` 真实 payload schema，仅靠手写扁平 mock 通过单测（影子契约失效）。

## 修法

packages/deep-research-pack/src/lib/run/health.ts 统一读取 data.message.content 嵌套 tool-result 块与顶层 data.error/isError，识别 isError、文本与错误码。

## 修复判据

tests/cockpit/lib/run/health.spec.mjs BUG-599 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/health.ts",
    "tests/cockpit/lib/run/health.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/health.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-599 runHealthOf：识别规范 DSH tool/result 嵌套 tool-result 块内 isError/content[].text 及 data.error.code"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/lib/run/health.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/health.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
