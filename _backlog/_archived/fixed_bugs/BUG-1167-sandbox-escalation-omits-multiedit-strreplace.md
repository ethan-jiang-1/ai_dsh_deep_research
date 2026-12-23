---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1167：validateSandboxEscalationGuard 遗漏 multiedit 与 str_replace_editor

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 RES-REM 探索（BUG-1109 残差，Node v24.23.0 动态复现）

## 症状
对 `multiedit` 或 `str_replace_editor` 传入 `sandbox_permissions: "danger-full-access"` 时，`validateSandboxEscalationGuard` 返回 `null`（放行）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：host plugin / ② 行为
```ts
validateSandboxEscalationGuard("multiedit", { sandbox_permissions: "danger-full-access" }) // null
validateSandboxEscalationGuard("str_replace_editor", { sandbox_permissions: "danger-full-access" }) // null
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:489-490` 硬编码 `SANDBOX_ESCALATION_TOOLS`，未与 `WRITE_TOOLS` 同步。
根因证据：Node v24.23.0 动态复现：`{"r1":null,"r2":null}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1013/1109）｜处置：类修 — 直接并集复用 `WRITE_TOOLS`

## 修法
令 `SANDBOX_ESCALATION_TOOLS = new Set([...WRITE_TOOLS, "bash", "pwsh", "run_code"])`。

## 修复判据
`WRITE_TOOLS` 全成员传 `danger-full-access` 均被拒绝。

## 修复关联
BUG-1109 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1167\"",
    "exit": 1,
    "output": "AssertionError: multiedit not blocked"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1167\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
