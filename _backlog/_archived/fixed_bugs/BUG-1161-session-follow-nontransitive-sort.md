---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1161：historyEventsAfter 排序比较器违反严格弱序（非传递）打乱混合事件时序

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 PBT 代数性质审计（传递性违反，Node v24.23.0 动态复现）

## 症状
当事件序列同时含带 `seq` 与无 `seq` 事件时，比较器 `A<B<C<A` 违反严格弱序，`seq: 5` 事件滞留在 `seq: 10` 之后，破坏尾敏感折叠器（`foldHitlPending`、`streamFailureOf`）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：client / ② 行为
- DSH 不变量：model-visible ⟺ logged
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F2-client-state；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：client / ② 行为
```ts
historyEventsAfter([{ seq: 10, type: "a" }, { type: "no-seq" }], { kind: "history", hasMore: true, events: [{ seq: 5, type: "b" }] })
// Actual seqs: [10, null, 5]
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/contract/session-follow.ts:94-104` 在 `a.seq === null || b.seq === null` 时退化为比较 `idx`，与双方非空时比较 `seq` 构成环。
根因证据：Node v24.23.0 动态复现：seqs `[10,null,5]`。
DSH 不变量：违反 model-visible ⟺ logged。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 改为严格弱序（如 partitioned sort 或稳定归并）

## 修法
将有 `seq` 与无 `seq` 事件分层或赋予单调有效排序键，确保任意三元组满足传递性与反对称性。

## 修复判据
属性测试验证任意混合 `seq`/`null` 序列下比较器满足传递性且所有有 `seq` 子序列严格升序。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/session-follow.ts",
    "tests/contracts/round7-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1161\"",
    "exit": 1,
    "output": "AssertionError: strict weak ordering violated"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave2.spec.ts -t \"BUG-1161\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave2.spec.ts"
  }
}
```
