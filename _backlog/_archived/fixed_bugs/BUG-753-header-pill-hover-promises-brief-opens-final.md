---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-753：顶栏胶囊 hover 文案「点击直接阅读简报」但点击打开终稿

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：pillHoverDelivered

## 症状

`报告已就绪` hover 卡写「点击直接阅读简报」，点击实际打开终稿（brief run 除外/或一律终稿）。

## 复现

st-dark-en-05-pillhover + 点击。

## 根因（已证）

hover 文案与点击目标使用两套语义。

## 修法

文案与行为对齐（统一「阅读终稿」或按 brief 存在分流）。

## 修复判据

hover 描述与点击结果一致。

## 证据

runtime/exploratory/shots/st-dark-en-05-pillhover.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-753\"",
    "exit": 1,
    "output": "pillHoverDelivered 仍写「简报」，用例红"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  }
}
```
