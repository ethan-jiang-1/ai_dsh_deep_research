---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-779：Goal A 要求 quick_factual 派工前输出 3 行可见回读，直接触发 silent-zone-audit 报 MAJOR（exit 1）

> 严重级别：P1｜发现：2026-12-13｜状态：已修

## 症状

Goal A（提交 `f4fa188c` / `fc413773`）修改了 `packages/deep-research-pack/presets/lead.patch.yml` 与 `presets/lead/skills/research-brief/SKILL.md`，要求当 `quick_factual` 携带用户口头约束时，Lead 在调用 `subagent` 派 `research-worker` 的这一步或前一步**必须在 assistant `text` 正文块实际输出 3 行可见回读**（明确禁止只写进思考过程而空正文调工具）。
然而 L4 门禁 `checks/run-gates/silent-zone-audit.ts`（`checks/lib/gates/silent-zone-core.ts`）：
- 因为 `quick_factual` 豁免计划确认卡，所以把静默区起点 `zoneStart` 设在 HITL1 签名卡 `ask_user_question` 之后；
- HITL1 用户确认通过 `tool/result` 返回而非真人 `user/message`（`exemptTurns` 为空）；
- 因此 Lead 严格遵循 Goal A 发出的 3 行可见文本回读必定落入 `(zoneStart, hitl2At)` 静默区内，被 `silent-zone-audit` 判定 `status: 'MAJOR'` 并以 **exit 1 失败**。

普通研究有计划确认卡还能把回读放进确认卡同轮避免触发静默区，但 `quick_factual` 无计划确认卡，Lead **无法同时满足** Goal A persona/skill 与 L4 审计门禁 `silent-zone-audit`。

## 分诊与授权

- 严重级：P1 — 近期 Goal A 明确规范的行为与仓内 L4 阻断审计直接互相打架，严格按文档运行的 `quick_factual` 会稳定在 `silent-zone-audit` 报红
- 表面 / 边界：`preset` + `checks/run-gates/`（`presets/lead/` / `silent-zone-core.ts`） / L4-lite / 静默区判据核与 CLI
- DSH 不变量：fail-loud（合同之间不得互相矛盾，导致合规模型必触发红灯）
- 触及面：门禁与验收合同 / pack 公共行为 — 需决定是在 `silent-zone-core.ts` 对 `quick_factual` 首条回读/首轮豁免，还是调整 `quick_factual` 回读落点
- 授权：等人拍板（用户 2026-12-13 放行）
- 批：none

## 复现

复现状态：稳定 — `silentZoneOfLog`、`auditSilentZone` 与 `node checks/run-gates/silent-zone-audit.ts` CLI 100% 稳定复现。
边界：`checks/run-gates/` — `checks/run-gates/silent-zone-audit.ts` + `checks/lib/gates/silent-zone-core.ts`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts
```

实测输出：
```text
silentZoneOfLog status: JUDGED violations: 1 first: {
  seq: 6,
  turn: 1,
  time: 1797156011000,
  chars: 79,
  excerpt: '已按「事实核查」骨架接手：\n' +
    '- 找来源→research-worker：仅看官方 release notes，不采信二手博客\n' +
    '- 其余沿用默认，六条底线不变。',
  kind: 'narration'
}
auditSilentZone status: MAJOR ...
CLI silent-zone-audit exit: 1
CLI silent-zone-audit out: · lead-quick-1
    MAJOR seq6 turn1 已按「事实核查」骨架接手：
- 找来源→research-worker：仅看官方 release notes，不采信二手博客
- 其余沿用默认，六条底线不变。
silent-zone-audit — drt_quick（--require 不断代全判）: MAJOR — 静默区可见文本 1 条（interactive 0 / narration 1；合同要求 0）...
```

## 根因（假设 → 已证）

`checks/lib/gates/silent-zone-core.ts:209-216` 将 `zoneStart` 定义为末次 HITL1 卡或计划确认卡 `ask` 之后；对于免计划确认卡的 `quick_factual`，`zoneStart` 即为 HITL1 三问 `ask_user_question`，而第 240-248 行的 `exemptTurns` 只豁免 `(zoneStart, ...)` 内收到 `type: 'user/message'` 且 `source.kind === 'user'` 的回合，不豁免消费 HITL1 `tool/result` 的同回合（`turn 1`）或紧接其后派发 `research-worker` 前发出的 Goal A 约束回读文本。
而 Goal A（`presets/lead.patch.yml:20`、`presets/lead/skills/research-brief/SKILL.md:35`）又明确写死在调 `subagent` 派 `research-worker` 前输出 3 行可见正文回读，二者在机制上互斥。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-goal-a-b.ts` Charter 3 按 Goal A 合规日志驱动真实 `silent-zone-audit.ts` CLI，稳定退出码 `1` 并报 `MAJOR`。
DSH 不变量：同一仓库发布的产品规则与验证门禁必须自洽。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（同时需检查两段式 HITL1「问→答→确认→派工」跨回合边界在 `silent-zone-core.ts` 与 Goal A 间的一致性）

## 修法

建议二选一（拍板决定边界）：
1. 在 `silent-zone-core.ts` 对 `quick_factual`（消费 HITL1 `tool/result` 且在派首个 `research-worker` 前紧跟发出的短约束回读，或带明确结构化约束回读前缀的同批文本）设边界豁免并钉住负控（仍拦普通进度播报与问询）；
2. 或调整 Goal A 口径：在 `quick_factual` 时把 3 行回读并入 HITL1 首问摘要，或强制消费同批可见文本只在确认区发完。

## 修复判据

1. 报告例：按 Goal A 合规运行的 `quick_factual`（HITL1 确认 → 3 行口头约束回读 → 写 `protocol.json` → `subagent` 派 `research-worker` → HITL2）在 `silent-zone-audit` 返回 `PASS`（exit 0）。
2. 邻接变体：Goal A 回读出现在消费 HITL1 `tool/result` 的同一 turn 或紧接 `turn+1`（派 `research-worker` 之前）均正常通过。
3. 负控：`quick_factual` 在 `research-worker` 派发后/回合等待期间输出的进度叙述（"正在等你结果/进度 1/2"）或问询文本（`interactive`）仍严格判 `MAJOR` / `RED`（exit 1）。

## 修复落地

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/silent-zone-core.ts",
    "notes/implemented/bug-fix/2026-12-01-silent-zone-narration-split.md",
    "tests/run/gates/silent-zone-core.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/silent-zone-core.spec.ts",
    "exit": 1,
    "output": "AssertionError: quick_factual 派工前单条有界回读应 PASS: 'MAJOR' !== 'PASS'"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/silent-zone-core.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/silent-zone-core.spec.ts"
  }
}
```
