---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1030：方法字段内行内 HTML 注释被 UI 静默剥除，跨行注释直接吞掉下一字段（verify: null）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 PBT 往返属性注入跨字段 `<!-- ... -->`；动态复现。

## 症状

`- 找来源: check <!-- note\n- 怎么核实: end --> docs` 经 `foldLibrary` 解析后 `verify` 直接变为 `null`（UI 写库因两侧都用 `foldLibrary` 校验而静默显示成功并丢数据；Lead 工具则触发 `ML_READBACK_MISMATCH`）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（library-fold.ts · markdown-mask.ts） / ② 行为
- DSH 不变量：fail-loud — 往返 `fold(serialize(x))` 不得静默丢失正文或吞没相邻字段
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldLibrary`

```text
foldLibrary('## A\n- 找来源: check <!-- note\n- 怎么核实: end --> docs\n- 报告怎么写: r\n- 不承诺: l\n')[0].sections
// Actual: {"source":"check","verify":null,"report":"r","limit":"l"}
```

## 根因（假设 → 已证）

已证：`library-fold.ts:178` 调 `maskMarkdown` Pass 2，而 `markdown-mask.ts:360-375` 把连续列表项拼成同一段落作用域跨行剥除 `<!-- ... -->`。

## 牵出的失败类

- 同机制第 1 次（RE-31 往返失真）｜处置：类修。

## 修法

在 `library-fold` 解析字段正文时仅使用围栏遮罩（`scanMarkdownFences`），或在写入/校验阶段显式拒绝/转义未闭合 `<!--` 以免吞没相邻字段。

## 修复判据

- 上述跨行注释不再把 `verify` 置为 `null`；单字段内含 `<!-- keep -->` 的文本保存后原样保留（或显式拒绝并报字段级错误）。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/library-fold.ts",
    "tests/cockpit/lib/method-library/library-fold.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/library-fold.spec.ts -t BUG-1030",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/library-fold.spec.ts -t BUG-1030",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/library-fold.spec.ts"
  }
}
```
