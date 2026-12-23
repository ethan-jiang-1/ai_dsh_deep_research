---
status: 已修
severity: P1
opened: 2026-12-23
source: gate
---

# BUG-1184：auditHashOf 缺少行首锚点取首个命中且删除 protocol-audit.md 将历史链降为 warning

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ParseGap 与删档绕过探索（Node v24.23.0 动态复现）

## 症状
`auditHashOf` 误匹配 `prev1 design_sha256=...` 且在历史行先于正行时返回旧哈希 `000...`；删除 `protocol-audit.md` 可将全部历史哈希链校验降级为 warning。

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
auditHashOf("prev1 design_sha256=" + "a".repeat(64), 1) // "aaa..."
auditHashOf("旧记录 v1 design_sha256=" + "0".repeat(64) + "\nv1 design_sha256=" + "a".repeat(64), 1) // "000..."
```

## 根因（假设 → 已证）
`checks/lib/gates/protocol-core.ts:351-355` 缺少 `^` 行首锚点与多匹配冲突检查；`protocol-audit-core.ts:496-555` 在审计文件缺失时仅发 warning。
根因证据：Node v24.23.0 动态复现：`{"h1":"aaaaaaaa","h2":"00000000"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次｜处置：类修 — 行首锚定并拒绝删除既有版本链校验

## 修法
为 `auditHashOf` 加 `^\s*v${n}\b` 锚定（重复冲突即报错），与 `versionLinesOf` 单源复用；存在 `protocol/vN.json` 历史快照但缺 `protocol-audit.md` 时报错而非降级 warning。

## 修复判据
`prev1` 与散文行内 `v1 design_sha256=...` 返回 `null`；有历史快照却缺审计档报 red。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/protocol-core.ts",
    "checks/lib/gates/protocol-audit-core.ts",
    "tests/contracts/round7-wave5.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1184\"",
    "exit": 1,
    "output": "AssertionError: expected prev1 hash to be null"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave5.spec.ts -t \"BUG-1184\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave5.spec.ts"
  }
}
```
