---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1160：builtin-display.ts 原型键查找导致自定义方法名 toString 抛 TypeError

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 原型键 fuzz 探索（Node v24.23.0 动态复现）

## 症状
用户自定义方法名合法允许 `toString`/`constructor`（`methodNameIssue` 放行），但 `displaySectionsOf("toString")` 抛 `TypeError: Cannot read properties of undefined (reading 'source')`，`displayNameOf("constructor")` 误传入 `t("Object")`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-proto-pollution；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：client / ② 行为
```ts
displaySectionsOf("toString") // throws TypeError: Cannot read properties of undefined (reading "source")
displayNameOf("constructor", k => `T:${k}`) // "T:Object"
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/contract/builtin-display.ts:122-164` 对普通对象 `BUILTIN_DISPLAY_KEYS` / `PATTERN_DISPLAY_KEYS` 直接索引而缺 `Object.hasOwn`。
根因证据：Node v24.23.0 动态复现：`{"threw":"Cannot read properties of undefined (reading 'source')","nm":"T:Object"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1079）｜处置：类修 — 客户端字典查表统一 `Object.hasOwn`

## 修法
在 `displayNameOf`/`displaySectionsOf`/`displaySummaryOf`/`displayPatternsOf` 加 `Object.hasOwn` 检查。

## 修复判据
自定义方法名 `toString`/`constructor`/`valueOf`/`hasOwnProperty`/`__proto__` 零异常并原样回显；内置方法名双语显示正常。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/builtin-display.ts",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1160\"",
    "exit": 1,
    "output": "AssertionError: prototype key returned"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1160\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
