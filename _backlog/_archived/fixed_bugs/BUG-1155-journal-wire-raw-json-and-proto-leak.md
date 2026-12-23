---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1155：journal-wire.ts 裸 JSON.parse 允许重复键劫持 HITL 分类且 argValueOf 泄漏原型属性

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ParseGap + 原型键探索（Node v24.23.0 动态复现）

## 症状
重复 `questions` 键使 `classifyHitlCard` 将 `hitl2_delivery` 静默改为 `hitl1_intake`；`argValueOf({}, "toString")` 返回 `Function.prototype.toString`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-proto-pollution；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
classifyHitlCard('{"questions":[{"id":"hitl2_delivery"}],"questions":[{"id":"research_type"}]}') // "hitl1_intake"
typeof argValueOf({}, "toString") // "function"
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/journal-wire.ts:97` 用裸 `JSON.parse` 未走 `parseStrictJson`；`:158` 直接返回 `obj[key]` 未检查 `Object.hasOwn`。
根因证据：Node v24.23.0 动态复现：`{"c":"hitl1_intake","v":"function"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 4 次（承接 BUG-1087）｜处置：类修 — 接入 `parseStrictJson` 与 `Object.hasOwn`

## 修法
`argsObjectOf` 切 `parseStrictJson` 并拒数组/原始值；`argValueOf` 增加 `Object.hasOwn(obj, key)`。

## 修复判据
重复键 JSON 返回 `null`/`unknown`；`toString`/`constructor`/`__proto__` 返回 `null`。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1155\"",
    "exit": 1,
    "output": "AssertionError: duplicate key accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1155\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
