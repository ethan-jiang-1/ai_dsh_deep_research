---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1197：markdown-mask 把 emphasis/strong/link 内的行内 HTML 注释当块级遮罩，整行清空并静默截断 plan 表

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影 × RE-31 差分（独立祖先上下文 oracle + review-readiness/plan-index 消费者实测，Node v24.23.0）

## 症状
`maskMarkdownLines("**readiness: PASS <!-- note -->**")` 返回 `[""]`，`terminalVerdictLine` 为 `null`、`readinessOfSources(...).pass` 为 `false`（去掉注释后的同一行判 PASS）；`planIndex` 的 3 行表在 W2 单元格写 `*<!-- note -->*` 后 `rows.length===1`、`nodes===["W1"]`、`status==="decoded"`、`diagnostics===[]`，W2/W3 被静默丢弃。`link`、`linkReference`、嵌套 emphasis 同样。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — `markdown-mask.ts` 是 review-readiness / plan-index / L0 门禁共用的唯一遮罩正本
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-markdown-mask — 同源：mdast 行内容器上下文判定；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：pack lib / ② 行为
```
输入：**readiness: PASS <!-- note -->**
maskMarkdownLines -> [""]        期望：剥除注释后的 "**readiness: PASS **"
terminalVerdictLine -> null      期望：{value:"PASS"}（仅去注释的对照版返回 PASS）
plan 表 3 行，W2 单元 *<!-- note -->* -> rows=1, nodes=["W1"], diagnostics=[]
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/shared/markdown-mask.ts:94` 的 `blockMaskedLinesOf` 只在 `html` 节点的直接父节点是 paragraph/heading 时按行内注释剥除；其父为 emphasis/strong/link/linkReference 时落到整行置空分支。模块头契约（:7-9）说的是「段落与标题内的行内 HTML 注释按字符区间剥除」。
根因证据：Node v24.23.0 实测上述输出。`tests/contracts/markdown-mask-conformance.spec.ts:41-48` 的 mdast oracle 复制了同一个 direct-parent 规则，所以回归保持绿。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 行内上下文应沿祖先传播，mdast oracle 不得复制实现判定

## 修法
按祖先是否为行内上下文（paragraph/heading 及其内联后代）判定 html 注释；或使用 mdast 的 inline/flow 语义区分。同步修正 conformance oracle，使其独立于实现（不复制 direct-parent 规则）。

## 修复判据
`**readiness: PASS <!-- note -->**` / `*<!-- note -->* readiness: PASS` / Markdown 链接包裹的注释后接 readiness: PASS 剥注释后仍得 PASS；plan 表含 emphasis 注释单元格仍得 3 行 3 节点；块级 `<!-- -->` 与代码围栏遮罩不变；未嵌套注释的正文负控不变。

## 修复关联
none — 机械/局部修复（round8-wave1）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/markdown-mask.ts",
    "tests/contracts/round8-wave1.spec.ts",
    "tests/contracts/markdown-mask-conformance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave1.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 2 failed (2)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave1.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave1.spec.ts"
  }
}
```
