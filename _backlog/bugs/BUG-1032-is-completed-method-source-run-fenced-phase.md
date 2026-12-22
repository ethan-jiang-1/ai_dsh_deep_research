---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1032：isCompletedMethodSourceRun 未遮罩围栏——代码块内 phase: accepted 冒充已验收 run（BUG-932 同类漏网）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 BUG-932 邻近变体扫描 `lib/method-library/` 其余未遮罩正则；动态复现。

## 症状

`run.md` 头部的 YAML 代码围栏内含 `phase: accepted` 时，`isCompletedMethodSourceRun` 返回 `true`，允许未验收的 run 作为方法提炼源。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/method-library/method-library-source.ts） / ② 行为
- DSH 不变量：fail-loud — 结构化状态字段只认正文，不认代码围栏示例
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `isCompletedMethodSourceRun`

```text
isCompletedMethodSourceRun({
  hasFinalVersion: true, hasDeliverableContent: true, hasDeliveredRecord: true, hasLegacyAcceptance: false,
  question: { kind: 'ok', text: '# Q' },
  runHeader: { kind: 'ok', text: '# Run\n```yaml\nphase: accepted\n```\n## Body\n' },
})
// Actual: true  (Expected: false)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/method-library/method-library-source.ts:34-37` 直接对未遮罩的 `runHeader.text.split(/^##\s/m)[0]` 执行正则匹配。

## 牵出的失败类

- 同机制第 4 次（未遮罩 Markdown，参考 BUG-932）｜处置：类修。

## 修法

先调用 `maskMarkdownLines(evidence.runHeader.text)`（含 BOM 剥离，见 BUG-996），再在遮罩后的头部行切片上判定 `phase: accepted`。

## 修复判据

- 代码围栏内的 `phase: accepted` 返回 `false`；真实正文行的 `- phase: accepted` 仍返回 `true`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-source.ts",
    "tests/cockpit/lib/method-library/method-library-read.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-read.spec.ts -t BUG-1032",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-read.spec.ts -t BUG-1032",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-read.spec.ts"
  }
}
```
