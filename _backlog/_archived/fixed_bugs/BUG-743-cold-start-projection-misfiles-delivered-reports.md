---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-743：Host researchRun 投影未热时已交付报告被归入「其他对话」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：Host researchRun / sidebar-partition

## 症状

同一 live 实例前后：5 报告/55 其他/无进行中 → 16/6/38；总数 62 不变；11 份已交付报告在投影缺失窗口被当普通对话，进行中研究消失。

## 复现

刚启动通道的页面 vs 投影热后；sb-counts 与侧栏截图。

## 根因（已证）

侧栏仅凭 `researchRun` 投影分类，投影未计算时不显示 pending/旧分类。

## 修法

投影未落定的会话显示「加载中/待分类」或使用 run 文件探测兜底，不静默降级为 other chat。

## 修复判据

冷启动窗口不再把已交付报告显示为普通对话；投影到达后一致。

## 证据

runtime/exploratory/shots/sb-counts*；侧栏截图

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/sidebar/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/sidebar/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/exploratory-round5-ui-contracts.spec.ts --test-name-pattern \"BUG-743\"",
    "exit": 1,
    "output": "无投影 lead 被归 other，用例红"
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
