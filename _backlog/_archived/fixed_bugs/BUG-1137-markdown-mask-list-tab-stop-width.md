---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1137：markdown-mask 列表标记后制表符（-\t）硬编码宽度 4 而非 tab-stop

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 CommonMark 边界探索（BUG-1086 残差，Node v24.23.0 动态复现）

## 症状
CommonMark 中 `-\t``` ` 的制表符推进到列 4（宽度 3），但 `markdown-mask.ts` 硬编码宽度 4 计算出 `itemContentIndent = 5`，导致列 4 的续行 `    code` 与闭合围栏 `    ``` ` 被提前弹出列表帧、围栏永不闭合。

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
extractFencedBlocks("-\t```\n    code\n    ```")
// Actual: [{ info: "", body: "", closed: false, topLevel: false }]
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/shared/markdown-mask.ts:290`：`const padWidth = afterMarker === "\t" ? 4 : ...`，未按 `4 - (col % 4)` 计算 tab-stop。
根因证据：Node v24.23.0 动态复现输出 `[{"info":"","body":"","closed":false,"topLevel":false}]`。
DSH 不变量：不适用

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1086）｜处置：类修 — 复用 CommonMark 列推进函数

## 修法
将列表标记后 `\t` 宽度改为 `4 - ((baseIndent + markerSpaces + markerToken.length) % 4)`，与续行缩进统一走列推进语义。

## 修复判据
`-\t```\n    code\n    ``` ` 与 `1.\t```\n    code\n    ``` ` 均正确闭合；负控 `  ``` `（仅 2 空格）仍弹出列表。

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
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1137\"",
    "exit": 1,
    "output": "AssertionError: tab-stop width mismatch"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1137\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
