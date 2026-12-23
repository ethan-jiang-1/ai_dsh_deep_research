---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1136：markdown-mask 列表内嵌套引用块围栏（- > ```）永不闭合吞没后续行

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 差分/边界探索（BUG-1086 残差，Node v24.23.0 动态复现）

## 症状
列表项内嵌套引用块打开围栏（`- > ``` `）后，后续闭合行 `  > ``` ` 无法闭合围栏，导致其后的 `readiness: PASS` 等正文行被全部掩码为空串。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：不适用
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-markdown-mask；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
maskMarkdownLines("- > ```\n  > code\n  > ```\n  readiness: PASS")
// Actual: ["", "", "", ""]
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/shared/markdown-mask.ts:241` 的围栏闭合检测在 `line 306` 剥离列表内嵌套 `>` 之前执行，导致 `quoteDepth` 与开栏时（剥离后为 `0`）不一致，`FENCE_RE.exec("> ```")` 失配。
根因证据：Node v24.23.0 动态复现输出 `["","","",""]`（第 3 行 `  readiness: PASS` 被吞）。
DSH 不变量：不适用

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1086）｜处置：类修 — 统一容器剥离先于围栏开闭判定

## 修法
在 `markdown-mask.ts` 中先完成当前行列表缩进与嵌套 blockquote 前缀剥离，再按真实容器深度判定围栏闭合。

## 修复判据
`- > ``` ...   > ``` ` 正常闭合且后续行保留；嵌套两层 `- > > ``` ` 与带 `~~~` 围栏同过；真实未闭合围栏仍保持掩码。

## 修复关联
BUG-1086 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/markdown-mask.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1136\"",
    "exit": 1,
    "output": "AssertionError: fenced block unclosed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1136\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
