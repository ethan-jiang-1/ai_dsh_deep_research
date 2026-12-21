---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-912：auditCriticalCount 不剥 markdown 围栏——整份结构化审计报告放进代码块仍判 valid / CRITICAL=0

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/shared/node-gate-contracts.ts:91-140`：`auditCriticalCount` 用 `text.split(/\r?\n/)` 直接数
`# Evidence Audit` / `## 概要` / 表格行 / `## CRITICAL` 标题，未调用 `maskMarkdownLines`（BUG-892 未覆盖此文件）。
PoC `runtime/classics-round3/lead/poc-audit-fence.ts` 把同一份结构化 audit.md 整体包进 ```` ```md ```` 围栏后
调用真实 `auditCriticalCount`。

## 症状

```text
normal: {"valid":true,"count":0}
fenced: {"valid":true,"count":0}
```

即：`audit.md` 只是一段 markdown 示例代码块，没有任何真实报告结构，`auditCriticalCount` 仍认为它是有效的
Evidence Audit 报告（`valid: true, count: 0`）。`node-gate-delivery-gate.ts:88-100` 在交付前置达成时正是用这个
返回值决定「audit 可解析、CRITICAL=0」，于是可被围栏示例满足。

## 分诊与授权

- 严重级：P1 — 交付门（门 A）的 audit 证据校验 fail-open；一份围栏代码示例可充当「已审计且 CRITICAL=0」。
- 表面 / 边界：checks/lib/shared（node-gate-contracts） / ② 行为
- DSH 不变量：fail-loud — 报告结构只能来自真实 markdown 结构，不能来自代码围栏
- 触及面：门禁与验收合同 — `checks/lib/shared/node-gate-contracts.ts`、`checks/lib/gates/node-gate-delivery-gate.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/lead/poc-audit-fence.ts`

边界：② 行为（`auditCriticalCount` 直接调用）

```text
normal: {"valid":true,"count":0}
fenced: {"valid":true,"count":0}
```

## 根因（假设 → 已证）

已证：`auditCriticalCount` 全部结构识别（titleIndexes / overviewIndexes / summaryRows / criticalHeadings / body 循环）
都基于未掩码的行数组。它甚至用 `structured = titleIndexes.length > 0 || ...` 判定「是否为结构化报告」——围栏里
的一整套伪造结构会把 `structured` 置真并通过后续所有格式校验。

## 牵出的失败类

- 同机制第 4 次（BUG-892 的 markdown 围栏类）｜处置：类修 — 结构解析统一先 `maskMarkdownLines`；给
  `auditCriticalCount` 补「整份报告被围栏包裹 → invalid」的负控。

## 修法

`auditCriticalCount` 开头改为 `const lines = maskMarkdownLines(stripBom(text))`（注意 `maskMarkdownLines` 保留行数
不变）。标题 / 概要与 CRITICAL 节的扫描、`structured` 判定都基于掩码后的行。

## 修复判据

- 整份结构化报告包在围栏内 → `valid: false`（附 reason）。
- 正常结构化报告（无围栏）→ `valid: true, count: 0`（负控）。
- 正常报告中出现一个示例围栏（含 `## 示例` 等）→ 仍 `valid: true`（不误红）。
- 现有 `node-gate-delivery` 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/node-gate-delivery.spec.ts` BUG-912 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-contracts.ts",
    "tests/run/gates/node-gate-delivery.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/node-gate-delivery.spec.ts -t BUG-912",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/node-gate-delivery.spec.ts -t BUG-912",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/node-gate-delivery.spec.ts"
  }
}
```
