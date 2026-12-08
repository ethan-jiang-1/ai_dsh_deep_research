---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-735：从文件树点 final.md 产生重复「终稿」页签

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：文件页签 › final.md / 右栏页签单例去重

## 症状

已有「终稿」页签时，从文件页签点 `final.md` 再开一个同名「终稿」页签（终稿、文件、终稿），无法区分；同一内容两份。

## 复现

打开乒乓终稿 → 开始（guide）→ 查看底层研究文件 → 展开 run → 点 final.md；tabs 出现两个终稿，证据 files3-after-final。

## 根因（已证）

文件树的资源打开路径未走 `openFinal` 的 contentId 去重（BUG-655 的 `tabsIn` 只覆盖部分入口）。

## 修法

文件打开 final 地址统一走 `openFinal`/单例 contentId 聚焦；已验证的 dedupe 路径扩展。

## 修复判据

再次打开同一 final 只聚焦既有终稿页签，不新增。

## 证据

runtime/exploratory/shots/files3-after-final.png

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/final-tab-dedupe.ts",
    "packages/deep-research-pack/src/client/contract/startup.ts",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-735\"",
    "exit": 1,
    "output": "同一 run 两个终稿页签未去重，用例红"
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
