---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1187：review-contract 尾缀标题回退 r1 覆盖表且 resolved-critical 剥括号放行未决 C1

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 变体探针（BUG-1113 残差，Node v24.23.0 动态复现）

## 症状
(a) `## 第 2 轮审查 — 终局` 未命中 `roundRe`，`coverageTableOf` 静默回退返回第 1 轮通过表；(b) `- resolved-critical: all（待下轮修复）` 剥掉括号后被当作全部已修并返回 `[]`。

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
coverageTableOf("## 第 1 轮审查\n| topic | official |\n|---|---|\n| T1 | 1 卡 |\n## 第 2 轮审查 — 终局\n| topic | official |\n|---|---|\n| T1 | — |\n") // T1: "1 卡"
severityIssues("## CRITICAL\n- C1: bad\n\n## 终局\n- resolved-critical: all（待下轮修复）\n") // []
```

## 根因（假设 → 已证）
`checks/lib/gates/review-contract.ts:44,62,189-195,227-238`：`roundRe` 未覆盖 `— 终局` 等常见尾缀；`resolved-critical` 正则直接剔除 `（...）`/`(...)` 注释而不检否定/未完成语义。
根因证据：Node v24.23.0 动态复现：`{"tbl":[["topic","official"],["T1","1 卡"]],"sev":[]}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1113）｜处置：类修 — 严格轮次解析 + 禁括号内否定/延期豁免

## 修法
放宽 `roundRe` 识别标准轮次标题尾缀（或对未知二轮标题 fail-closed 报错）；`resolved-critical` 括号内出现「未/待/暂/拟/部分」等词一律拒豁免。

## 修复判据
上述两例均报失败（不回退 r1、不豁免 C1）；合法 `resolved-critical: all` 与 `resolved-critical: C1（已于 r2 修正）` 正常通过。

## 修复关联
BUG-1113 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1187\"",
    "exit": 1,
    "output": "AssertionError: expected 1 卡 to be 2 卡"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1187\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
