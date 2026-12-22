---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1119：run-accept/run-receipt 存在未锚定 CRITICAL 正则、--sessions 参数碰撞、裸 readFileSync、漏 BOM；silent-zone 空白/BOM 前导绕过

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 验收与静默区门禁审计。

## 症状

`/CRITICAL\s+(\d+)/` 抓取 `audit.md` 首处出现而非摘要行；`--sessions foo foo` 误删位置参数；多处裸 `readFileSync` 跟随 symlink；`repairReceiptPaths` 漏 `stripBom`；`" [guard:foo]"` 或 `"\uFEFF[guard:foo]"` 被 `silent-zone-core:141` 误认真人消息豁免整回合。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（run-accept.ts:53,113,188 · run-receipt.ts:216,304,402 · silent-zone-core.ts:141） / ② 行为
- DSH 不变量：fail-loud — 验收门禁不得被正文措辞、symlink 或前导空白绕过
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：正则未锚定摘要表行、参数解析用 `indexOf` 去重、未复用 `safeReadText` 与 `stripBom`、`isGuardInjection` 未先 `trimStart()`。

## 牵出的失败类

同机制第 2 次｜处置：类修。

## 修法

锚定 `| 发现 | CRITICAL N`；参数解析改游标遍历；文件读取改 `safeReadText`；`repairReceiptPaths` 剥 BOM；`isGuardInjection` 先剥 BOM 与前导空白。

## 修复判据

- 正文提 `CRITICAL 0` 不掩盖摘要行 `CRITICAL 2`；`--sessions foo foo` 保留位置参数；`"\uFEFF[guard:x]"` 不再豁免静默区。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/run-gates/run-accept.ts",
    "checks/lib/shared/run-receipt.ts",
    "checks/lib/gates/silent-zone-core.ts",
    "tests/run/gates/silent-zone-core.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1119\" tests/run/gates/silent-zone-core.spec.ts",
    "exit": 1,
    "output": "isGuardInjection bypassed by leading BOM/whitespace"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1119\" tests/run/gates/silent-zone-core.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/silent-zone-core.spec.ts"
  }
}
```
