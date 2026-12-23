---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1188：findings-core 重复支撑证据行覆盖前者且允许 F1/F01 重号

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 变异探针（Node v24.23.0 动态复现）

## 症状
同一 `F1` 下写两行 `- 支撑证据：` 时第二行覆盖第一行（静默丢弃 `e1.md`）；`## F1` 与 `## F01` 被存成两个不同 ID 绕过重复检测；且未像 `review-contract` 检查 `isGapCardText`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：run-gates / L0
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-gate-false-green；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：run-gates / L0
```ts
parseFindingsOf("## F1：结论\n- 支撑证据：evidence/e1.md\n- 支撑证据：evidence/e2.md\n- gap: supported") // evidence: ["evidence/e2.md"]
parseFindingsOf("## F1：a\n- gap: supported\n## F01：b\n- gap: supported") // length 2 (F1, F01)
```

## 根因（假设 → 已证）
`checks/lib/gates/findings-core.ts:199,206,249-280` 赋值 `cur.evidence = [...]` 覆盖旧值、未将 `F(d+)` 数值归一防前导零、且 `findingsContractIssues` 缺 gap 卡拒认。
根因证据：Node v24.23.0 动态复现：`{"f1":["evidence/e2.md"],"f2ids":["F1","F01"]}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-916）｜处置：类修 — 复用 `isGapCardText` 与数值归一 ID

## 修法
多行 `- 支撑证据：` 改为去重追加（或重复键报错）；ID 键以 `Number(m[1])` 归一判重；`supported` 断言引用 gap 卡直接报错。

## 修复判据
双行支撑证据保留全部条目；`F1`+`F01` 报重号；`gap: supported` 仅引 gap 卡报红。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/findings-core.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1188\"",
    "exit": 1,
    "output": "AssertionError: expected [evidence/e2.md] to deeply equal [evidence/e1.md, evidence/e2.md]"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1188\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
