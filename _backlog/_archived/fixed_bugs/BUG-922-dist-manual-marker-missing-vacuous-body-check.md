---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-922：dist-manual-version 的正文新鲜度在 `## 一、` 锚点缺席时变空跑——indexOf -1 → slice(-1) 只比最后一个字符

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/verify/gates/e-workspace.ts:224-231`：`const marker = '## 一、'`，两边都
`readFileSync(...).slice(indexOf(marker))`，没有 `-1` 守卫。PoC
`runtime/classics-round3/toolchain/poc-dist-manual-marker.ts` 在 `git archive HEAD` 的临时副本里改名 source 与
dist 的 marker，再制造 source 正文漂移，跑真实 `verify --only=dist-manual-version`。

## 症状

```text
=== control: source body drift, marker present (exit=1) ===
FAIL  dist-manual-version
  [dist-manual-version] 源手册正文与 _dist/安装手册.md 不一致——改源后跑 node tools/release/export-dist.ts
=== marker renamed in source+dist (same content) (exit=0) ===
PASS  dist-manual-version
=== BUG: source body drift after marker rename (exit=0) ===
PASS  dist-manual-version
result: BUG CONFIRMED — gate is green although source body != generated manual
```

锚点缺席时 `indexOf` 返回 -1，两边 `slice(-1)` 都只剩最后一个 `\n`，比较恒等 → 任何正文漂移都 PASS。

## 分诊与授权

- 严重级：P1 — 契约门禁假绿：source 手册与生成物正文不一致时仍 PASS（只要 marker 不在）。
- 表面 / 边界：checks/verify/gates（e-workspace.ts） / ② 行为
- DSH 不变量：fail-loud — 锚点找不到必须红，不得静默空跑
- 触及面：门禁与验收合同 — `checks/verify/gates/e-workspace.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/toolchain/poc-dist-manual-marker.ts`

边界：② 行为（临时副本里的真实 verify 门禁）

```text
=== BUG: source body drift after marker rename (exit=0) ===
PASS  dist-manual-version
result: BUG CONFIRMED — gate is green although source body != generated manual
```

## 根因（假设 → 已证）

已证：`e-workspace.ts:225/231` 的 `indexOf(marker)` 未检查 `-1`；`slice(-1)` 是合法但无意义的末字符后缀。
`marker` 是写死耦合到生成手册标题（`## 一、`）的硬锚点。

## 牵出的失败类

- 同机制第 1 次（锚点缺席 → slice(-1) 空跑）｜处置：类修 — 锚点找不到 fail-loud；比较改用稳定结构锚。

## 修法

两边 `indexOf(marker) === -1` 时 `fail(gate, ...)`；比较整段正文（或改用首个 `## ` 标题等结构锚），别用裸 `indexOf`。

## 修复判据

- marker 缺席 → FAIL（明确说锚点找不到）。
- marker 改名但 source/dist 同步 → 仍能检测后续正文漂移（control 红）。
- 正常基线不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/checks/repo/dist-manual-freshness.test.ts` BUG-922 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/dist-manual-body.ts",
    "checks/verify/gates/e-workspace.ts",
    "checks/lib/harness/gates-cases.ts",
    "tests/checks/repo/dist-manual-freshness.test.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/dist-manual-freshness.test.ts -t BUG-922",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/checks/repo/dist-manual-freshness.test.ts -t BUG-922",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/repo/dist-manual-freshness.test.ts"
  }
}
```
