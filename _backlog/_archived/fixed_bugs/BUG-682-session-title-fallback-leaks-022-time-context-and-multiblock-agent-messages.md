---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-682：session-title-fallback 未按 source.kind 过滤非用户注入，导致 0.2.2 time-context 与多块 agent-message / subagent-settled 泄漏为会话标题

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — 补齐 source.kind 白名单与多块首块系统前缀熔断，去向：none — 纯函数局部加固，审查：agent（2026-12-07）

## 症状

使用真实 `0.2.2-rc.5` Lead 会话日志（`team-preflight.e2e` 实录 `session-44f1d461-bdbc-4274-98bc-c0d4b55312c1`）测试 `deriveFallbackSessionTitle`（模拟无首条可读人类文本或冷恢复场景）时：
1. `time-context` 事件（`source: { kind: 'time-context', form: 'snapshot' }`）文本 `Time sampled while preparing turn 1, step 1: 2026-12-07...` 被直接采纳为会话标题：`Time sampled while preparing turn 1, st…`；
2. `agent-message`（`source: { kind: 'agent-message', form: 'relay' }`）与 `subagent-settled`（`source: { kind: 'subagent-settled', form: 'notice' }`）消息中，前缀块 `content[0]` 被过滤，但第 2 块正文 `content[1]`（如 `'预检就绪-ANALYST'`、`'It sent you a message just before finishing, so its closing message is omitted.'`）直接泄漏为 `firstUser` / `firstInbox` 会话标题。

## 分诊与授权

- 严重级：P1 — 0.2.2 运行态冷对账与活会话兜底命名（BUG-514 路径）在首条人类消息缺席/仅模板时，会把系统时钟或子代理回报内容永久写入 `session/title`
- 表面 / 边界：host plugin pure core（`packages/deep-research-pack/src/session-title-fallback.ts`） / ② 行为（纯函数单测 + 真实 0.2.2 日志差分）
- DSH 不变量：model-visible ⟺ logged
- 触及面：none — 局部纯函数源过滤加固，不改公共合同
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 直接调用纯函数 100% 稳定复现
边界：② 行为（`session-title-fallback.ts` 对照真实 `0.2.2` 线协议多块结构）

```sh
node --import tsx/esm -e '
import assert from "node:assert/strict";
import { deriveFallbackSessionTitle } from "./packages/deep-research-pack/src/session-title-fallback.ts";
const h = { id: "s1", createdAt: 1, cwd: "/tmp/ws", agentPreset: "lead" };
const t1 = deriveFallbackSessionTitle(h, [
  { type: "user/message", data: { source: { kind: "time-context", form: "snapshot" }, content: [{ type: "text", text: "Time sampled while preparing turn 1, step 1: 2026-12-07T00:12:48+08:00" }] } },
]);
const t2 = deriveFallbackSessionTitle(h, [
  { type: "user/message", data: { source: { kind: "agent-message", form: "relay", senderSessionId: "c1" }, content: [{ type: "text", text: "Agent probe-analyst sent a message: " }, { type: "text", text: "预检就绪-ANALYST" }] } },
]);
const t3 = deriveFallbackSessionTitle(h, [
  { type: "user/message", data: { source: { kind: "subagent-settled", form: "notice", senderSessionId: "c1" }, content: [{ type: "text", text: "Background subagent probe-analyst finished." }, { type: "text", text: "Its closing message:" }, { type: "text", text: "done" }] } },
]);
console.log({ t1, t2, t3 });
assert.ok(!t1.startsWith("Time sampled"), `time-context leaked: ${t1}`);
assert.notEqual(t2, "预检就绪-ANALYST", `agent-message block[1] leaked: ${t2}`);
assert.ok(!t3.includes("Its closing message"), `subagent-settled block[1] leaked: ${t3}`);
'
```

## 根因（已证）

- `vendor/dsh/packages/subagent/subagent/src/continuation-messages.ts:69-75, 155-175` 实证：0.2.2 的 `createAgentMessage` 与 `createSettlementMessage` 将系统前缀放在 `content[0]`、将消息正文/收尾词放在 `content[1..N]`，并带有权威 `source.kind`（`'agent-message'` / `'subagent-settled'`）；
- 0.2.2 的 `time-context`（`source.kind === 'time-context'`）不再以 `<system-reminder>` 包裹，而是直接输出 `Time sampled while preparing turn ...`；
- `packages/deep-research-pack/src/session-title-fallback.ts:149-160, 232-238` 既未检查 `event.data.source?.kind`（也未检查 `agent/inbox/spliced` 每条 `item.source?.kind`），又在 `extractTextFromContent` 中逐块过滤而非整条消息判伪，导致 `content[0]` 被滤掉而 `content[1..N]` 穿透成为标题；
- 既有单测仅构造了单块拼接字符串，未覆盖 0.2.2 真实多块数组与 `time-context` 结构。
- DSH 不变量：不适用。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 将「系统注入排除」从脆弱的逐块文本正则升级为「权威 `source.kind` 白名单（仅 `source === undefined || source.kind === 'user'`）+ 整消息前缀熔断（若 `content[0]` 命中系统前缀则整条 `content[]` 判为系统消息）」双层防线。

## 修法

在 `packages/deep-research-pack/src/session-title-fallback.ts` 中：
1. 对 `user/message` 与 `agent/inbox/spliced` 的每条记录先校验 `source.kind`：当 `source` 存在且 `source.kind !== 'user'`（如 `'time-context'`、`'runtime-context'`、`'skill-catalog'`、`'agent-message'`、`'subagent-settled'`、`'deep-research-guard'`）时整条跳过；
2. 兼容无 `source` 的旧日志：在 `extractTextFromContent` 中若首块文本命中 `SYSTEM_TEXT_PREFIX_RE`（并补充 `Time sampled while preparing `），直接整条返回 `undefined`，绝不落入后续 `content[1..N]`；
3. 在 `tests/pack/contract/session-title-fallback.spec.mjs` 补齐真实 0.2.2 多块 `agent-message` / `subagent-settled` / `time-context` 与普通多块用户消息正例。

## 修复判据

1. 上述 3 类 0.2.2 系统注入（含带/不带 `source.kind` 及多块 `content[]` 变体）均不污染标题，回退到真实用户消息或 `preset · workspace`；
2. 负控/正例：真实多块人类用户消息（`source: { kind: 'user' }` 或无 `source`）仍正常提取首条标题；
3. `tests/pack/contract/session-title-fallback.spec.mjs` 与 `pnpm test` 全绿。

## 修复关联

- 落地：`session-title-fallback.ts` 对 `user/message` 与 `agent/inbox/spliced` 按 `isNonUserMessageSource` 过滤非 `user` 源，并增加 `Time sampled while preparing ` 前缀与多块首块熔断。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-title-fallback.ts",
    "tests/pack/contract/session-title-fallback.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 1,
    "output": "AssertionError: 'Time sampled while preparing turn 1, st…' !== 'lead · research'"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/session-title-fallback.spec.mjs"
  }
}
```
