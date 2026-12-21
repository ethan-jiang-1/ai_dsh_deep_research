---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-917：parseBriefDocument 对非法枚举/类型静默改写成合法值——`stance:"bullish"`→mixed、`verifiedCount:"12"`→0、`blindspot.status:"made_up"`→unavailable

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/run/brief-schema.ts:124-146`、`:295-298`：`parseStance` 对任何无效值返回
`'mixed'`，`parseBlindspotStatus` 返回 `'unavailable'`，`verifiedCount` 对非数字回落 0；文件头注释声称「严格解码 …
任何字段损坏即返回显式错误，不静默降级成半残对象」。PoC
`runtime/classics-round3/run-gates/poc-brief-schema-coercion.ts` 用非法枚举/类型构造 brief 调真实
`parseBriefDocument`。

## 症状

```json
{"ok": true, "stance": "mixed", "verifiedCount": 0, "blindspotStatus": "unavailable", "error": null}
```

输入是 `stance: "bullish"`（不在枚举）、`verifiedCount: "12"`（字符串）、`blindspots[0].status: "made_up"`：
解析器 `ok:true` 并悄悄改写成合法值。用户看到的 brief 立场、已核实数、盲区状态都与文件实际内容不同，没有错误。

## 分诊与授权

- 严重级：P2 — 读面把损坏 brief 静默归一化（可见值被改写）；不阻断主路径但误导读者。
- 表面 / 边界：pack lib（lib/run/brief-schema.ts） / ② 行为
- DSH 不变量：fail-loud — 字段损坏应显式报错，不得静默降级
- 触及面：pack 公共行为 — `parseBriefDocument`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/run-gates/poc-brief-schema-coercion.ts`

边界：② 行为（纯函数）

```text
{"ok":true,"stance":"mixed","verifiedCount":0,"blindspotStatus":"unavailable","error":null}
```

## 根因（假设 → 已证）

已证：`parseStance`/`parseBlindspotStatus`/`parseTrend`/`parseBarTone`/`parseTier` 是「校验或默认值」helper，
不向错误列表追加；数值 clamp 对字符串回落 0。只有必需字符串缺失/容器形状错才被拒。因此合法 JSON 形状 +
非法枚举/类型全部通过并被归一化。

## 牵出的失败类

- 同机制第 1 次（宽松归一化冒充严格解码）｜处置：类修 — 枚举/类型无效要记录 field path 错误；默认值只用于
  真正缺席的可选字段。

## 修法

让每个枚举/数值解析器在「值在场但非法」时返回 `undefined` + 记录 error（`ok:false`）；缺席可选字段才用默认值。

## 修复判据

- 非法 stance / blindspot status / 字符串 verifiedCount → `ok:false` 且有明确 error。
- 缺席可选字段仍按现状默认（负控）。
- 合法 brief 绿基线不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/contract/research-brief-contract.spec.ts` BUG-917 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/brief-schema.ts",
    "tests/pack/contract/research-brief-contract.spec.ts",
    "tests/cockpit/lib/run/brief-deck.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-brief-contract.spec.ts -t BUG-917",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/research-brief-contract.spec.ts -t BUG-917",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/research-brief-contract.spec.ts"
  }
}
```
