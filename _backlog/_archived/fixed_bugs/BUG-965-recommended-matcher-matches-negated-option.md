---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-965：「推荐」正则还测 option.description：描述写「不推荐」的那个选项被当成推荐并自动选中

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/hitl-resolver.ts:90`（把 description 也 re.test）与 :122 的 /推荐|recommended|默认|default/i 无否定感知。PoC：`runtime/classics-round4/mcp-hitl-sdk/poc-04-recommendation-negation.ts`。

## 症状

两个选项：一个 description 是「推荐：快而准」，另一个 description 是「不推荐：……」。自动决策选了「方案比较」（描述含「不推荐」的那个），而不是真推荐的事实核查。

## 分诊与授权

- 严重级：P1 — 推荐匹配把否定也当肯定；默认 auto_all 下可直接忤逆选项描述给出的推荐（与 user-facing 推荐相反）。
- 表面 / 边界：mcp/hitl-resolver / ② 行为
- DSH 不变量：fail-loud — 匹配不得被否定词骗过，命中「不推荐」不能当推荐
- 触及面：none — `mcp/src/hitl-resolver.ts:90,122` 的偏好/推荐匹配
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-hitl-sdk/poc-04-recommendation-negation.ts`

```text
decision = {"action":"reply","cardKind":"hitl1_intake","answers":[{"id":"research_type","selected":["方案比较"]}],...}
EXPECTED: 事实核查 (the option whose description says 推荐); OBSERVED: 方案比较 (the "不推荐" description matched /推荐/)
```

## 根因（假设 → 已证）

已证：pickOptionLabel 对 opt.label 与 opt.description 都执行同一个 re.test（hitl-resolver.ts:90）；最后一条 matcher /推荐|recommended|默认|default/i（:122）没有否定感知，不推荐先被第一个 option 命中就返回。

## 牵出的失败类

- 同机制第 1 次（C1 推荐匹配）｜处置：类修 — 推荐锚点不能只做裸子串；至少排除否定上下文，或只在内部显式推荐标记上匹配。

## 修法

要么只在 option 的结构化推荐标记/label 上匹配（不扫 description），要么用否定感知（(?<!不)推荐 等）并配反例；与 pack 的「推荐」生产者对齐。

## 修复判据

- 「不推荐」描述不再被选中，选到真正带「推荐」的项。
- 正常中英 recommended/default 文案仍匹配。
- 没有推荐时回到既有 fallback 策略（另见 BUG-962）。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/hitl-resolver.spec.ts` 的 BUG-965 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-965",
    "exit": 1,
    "output": "AssertionError: BUG-965：「不推荐」描述不得被当推荐\n- \"事实核查\"\n+ \"方案比较\"\nTests  1 failed | 9 skipped (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/hitl-resolver.spec.ts -t BUG-965",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/hitl-resolver.spec.ts"
  }
}
```
