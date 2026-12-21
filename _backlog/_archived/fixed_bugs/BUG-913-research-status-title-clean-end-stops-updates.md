---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-913：BUG-909 漏了活标题 ResearchStatusTitle——follow clean end 后 HITL 标题永不重订，停在 tabStatus

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

在 `packages/deep-research-pack/src/client` 全量搜 `follow(`：BUG-909 把 6 个消费者接到
`followWithCleanEndRetry`，但 `research-status/ResearchStatusTab.tsx:553` 的 `ResearchStatusTitle` 仍直接
`for await (const frame of follow(sessionId, controller.signal))`。PoC 用临时 vitest 配置渲染真实组件：
`node_modules/.bin/vitest run --config runtime/classics-round3/lead/vitest.config.ts runtime/classics-round3/lead/poc-status-title-clean-end.spec.ts`。

## 症状

fake follow 第 1 次调用只 yield 一条空 history 后 clean end；第 2 次调用会 yield 一条 `tool/call ask_user_question`
（应把标题切成 `tabStatusPending`）。等待 1.2 秒（超过 1s 首次重订延迟）后：

```text
{"first":"tabStatus","second":"tabStatus","followCalls":1}
```

即：`followCalls` 停在 1，没有重订；标题永远停在 `tabStatus`，不会显示 HITL「等你拍板」。

## 分诊与授权

- 严重级：P1 — 侧栏页签的活标题是 HITL 挂起提示；流 clean end 后静默停更，用户看不到待确认状态（与 BUG-909 同族但漏的消费者）。
- 表面 / 边界：client（`ResearchStatusTab.tsx` 的 `ResearchStatusTitle`） / ② 行为
- DSH 不变量：fail-loud — 流结束必须可见（重订或错误），不得静默停更
- 触及面：pack 公共行为 — 驾驶舱活标题
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node_modules/.bin/vitest run --config runtime/classics-round3/lead/vitest.config.ts runtime/classics-round3/lead/poc-status-title-clean-end.spec.ts --reporter=verbose`

边界：② 行为（真实组件 + fake follow；jsdom）

```text
{"first":"tabStatus","second":"tabStatus","followCalls":1}
```

对照：同文件 `useStatusFeed` 的同类场景在 1s 后会二次订阅（BUG-909 修复），第 2 次订阅的 ask 事件会让标题变为
`tabStatusPending`。

## 根因（假设 → 已证）

已证：`ResearchStatusTitle` 的 effect 直接消费裸 `follow`，clean end 时循环退出、没有重订或错误态；
`followWithCleanEndRetry` 的 6 个消费者名单（BUG-909）不含它。`grep -rn followWithCleanEndRetry` 里也没有该文件。

## 牵出的失败类

- 同机制第 2 次（BUG-909 clean-end 类）｜处置：类修 — 活标题接入 `followWithCleanEndRetry`，或把
  `ResearchStatusTitle` 的流折叠抽到已接入的统一消费面。

## 修法

`ResearchStatusTab.tsx:553` 改用 `followWithCleanEndRetry(follow, sessionId, controller.signal)`；重订耗尽后按现有
fail-soft 约定记录错误，不静默。

## 修复判据

- clean-end 后 ≥1s 自动重订（有界退避），第 2 次订阅的 ask 事件让标题显示 `tabStatusPending`。
- abort 后不再重订（负控）。
- 切会话立即复位、切 locale 立即刷新（BUG-475 既有用例）不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/research-status/status-feed-behavior.spec.ts` BUG-913 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-status/status-feed-behavior.spec.ts -t BUG-913",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-status/status-feed-behavior.spec.ts -t BUG-913",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-feed-behavior.spec.ts"
  }
}
```
