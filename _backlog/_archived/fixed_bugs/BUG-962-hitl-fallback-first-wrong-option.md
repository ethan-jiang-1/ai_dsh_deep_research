---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-962：fallbackToFirst 把语义题的「第一选项」当推荐：计划选了「修订计划」却记 auto_hitl1_plan_approved，FAIL 重研选了「定稿」却发补研 custom

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/hitl-resolver.ts:93-95` 的 fallback、:214（hitl1_plan）、:243（hitl2 rerun）、:280（hitl2 finalize）与硬编码 detail。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-01-fallback-first.ts`。

## 症状

没有锚点文案时 pickOptionLabel(..., true) 取 options[0]：HITL1 plan 的选项 [修订计划, 按计划开跑] → 选「修订计划」但 detail=auto_hitl1_plan_approved；HITL2 FAIL 的选项 [定稿（按现稿交付）, 补研究] → selected 是「定稿」而 custom 说「自动补研」。detail 与答案互相矛盾。

## 分诊与授权

- 严重级：P1 — 默认 auto_all 下自动答语义 HITL 卡时，选项匹配不到锚点就盲选第一个，并写死「已批准/已补研」的日志；用户从未批准的计划可能被当批准，FAIL 可能被「定稿」。
- 表面 / 边界：mcp/hitl-resolver / ② 行为
- DSH 不变量：fail-loud — 未命中锚点时必须 suspend/保守，而不是拿 options[0] 当同意
- 触及面：none — `mcp/src/hitl-resolver.ts:93-95,214,243,280` 的 fallbackToFirst
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-01-fallback-first.ts`

```text
A selected = [{"id":"hitl1_plan","selected":["修订计划"]}]
A EXPECTED: suspend (no anchored approval option); OBSERVED: reply selecting 修订计划
B hitl2 detail = auto_hitl2_rerun_1
B answers = [{...,"selected":["定稿（按现稿交付）"],"custom":"自动补研..."}]
B EXPECTED: reply selecting 补研究; OBSERVED: selected 定稿 + custom says rerun
```

## 根因（假设 → 已证）

已证：pickOptionLabel 在 fallbackToFirst && options.length>0 时 return options[0].label（hitl-resolver.ts:93-95）；调用点 :214/:243/:280 都传 true；detail 字符串在 :222/:255 等处是常量，没有按实际选项核对。

## 牵出的失败类

- 同机制第 1 次（C1 自动代答 / 锚点失败）｜处置：类修 — 锚点匹配失败 → suspend，不许 first-option fallback 参与自动决策。

## 修法

hitl1_plan / hitl2 分支只在「找到匹配的批准/补研/定稿选项」时回复，否则 suspend；detail 从实际选项生成；可选：fallbackToFirst 仅在非语义的 HITL1 intake 保留。

## 修复判据

- 无锚点的 plan 卡 → suspend，不产生 approved 日志。
- FAIL 重研：selected 必须是「补研究」类；找不到就 suspend。
- 正常带「推荐/按计划开跑」选项的路径不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/hitl-resolver.spec.ts` 的 BUG-962 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-962",
    "exit": 1,
    "output": "AssertionError: BUG-962：无「按计划开跑/确认」锚点时不得把 options[0] 当批准\n'reply' !== 'suspend'\nExpected: \"suspend\"\nReceived: \"reply\"\nTests  1 failed | 9 skipped (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-962",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
