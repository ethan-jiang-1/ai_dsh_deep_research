---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1183：checkFinalSections 以单个组合标题放行全部 6 项必填章节且空正文返回 PASS

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 Gate 05 变异探针（Node v24.23.0 动态复现）

## 症状
仅含一个标题 `## 决策摘要 备选与取舍 关键依据 目前不能判断 覆盖与不可判 边界` 即可满足全部 6 项 `protocol.output.sections`；空字符串正文亦直接返回 `[]`。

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
checkFinalSections({ version: 1, output: { sections: ["决策摘要","备选与取舍","关键依据","目前不能判断","覆盖与不可判","边界"] } }, "## 决策摘要 备选与取舍 关键依据 目前不能判断 覆盖与不可判 边界")
// Actual: []
```

## 根因（假设 → 已证）
`checks/lib/gates/protocol-audit-core.ts:617-630` 使用 `findIndex` + 子串 `includes` 且不排除已占用标题索引，不对否定标题设防，且空正文早退 `[]`。
根因证据：Node v24.23.0 动态复现：`[]`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 标题一对一匹配 + 拒空正文与否定标题

## 修法
每个必填章节须匹配未被占用的独立标题（并拒否定前缀如「不适用」）；空正文应由 `checkFinalSections` 或上游明确报错。

## 修复判据
单个拼接标题至少报缺 5 个章节；含否定前缀的标题不计覆盖；独立 6 节正文正常通过。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-audit-core.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1183\"",
    "exit": 1,
    "output": "AssertionError: expected false to be true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1183\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
