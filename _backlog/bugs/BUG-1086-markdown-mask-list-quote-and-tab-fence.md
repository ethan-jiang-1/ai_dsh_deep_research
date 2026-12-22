---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1086：markdown-mask 漏遮罩列表内嵌套引用 `- > ``` ` 与 `\t` 缩进续行围栏

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 CommonMark 边缘矩阵测试；node 当场复现。

## 症状

列表项内的引用围栏（`- > ``` `）与制表符缩进围栏（`- item\n\t``` `）未被遮罩，围栏内部的 `readiness: PASS`、标题或方法条目直接泄漏为活正文。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib（src/lib/shared/markdown-mask.ts:56-60,152-190,240-290） / ② 行为
- DSH 不变量：fail-loud — 代码围栏内文本在所有消费面均不得被当成活判据
- 触及面：pack 公共行为 / 门禁共用掩码正本
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — `maskMarkdownLines("- > ```\n  > readiness: PASS\n  > ```")` 实测返回 `["- > ```","  > readiness: PASS",""]`；tab 变体同理泄漏。

## 根因（假设 → 已证）

已证：blockquote 前缀仅在 list-marker 剥除前执行一次；`leadingSpacesOf` 仅计空格 `0x20`，未按 CommonMark 将 `\t` 展开至 4 列 tab-stop。

## 牵出的失败类

同机制第 1 次（BUG-996 后仍存容器组合盲区）｜处置：类修。

## 修法

将 blockquote 与 list 容器解析改为交替循环，并将缩进计算改为 CommonMark tab-stop 列宽。

## 修复判据

- `- > ``` `、`1. > <!--`、`- item\n\t``` ` 等组合均完整遮罩，并对照 `mdast-util-from-markdown` 一致。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/markdown-mask.ts",
    "tests/contracts/markdown-mask-conformance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/markdown-mask-conformance.spec.ts -t \"BUG-1086\"",
    "exit": 1,
    "output": "列表内引用围栏不得泄漏 PASS"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/markdown-mask-conformance.spec.ts -t \"BUG-1086\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/markdown-mask-conformance.spec.ts"
  }
}
```
