---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1053：ResearchFinalTab 切文档未重置 htmlViews/htmlView/setSigRef/staleFiles，且 watchTargetOf 漏传 htmlName

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C5（RE-51 / RE-31）：审读 `ResearchFinalTab.tsx:218-226,288-300,312-315` 的状态重置清单与 watcher 传参。

## 症状

从含 `final/report-v1.html` 的 Run A 切到无 HTML 或加载失败的 Run B，Run A 的 HTML tab、内容签名与 `staleFiles` 残留串稿；在 HTML 视图下修改 `final/*.html` 不触发过期提醒。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（src/client/research-final/ResearchFinalTab.tsx） / ② 行为
- DSH 不变量：fail-loud — 切文档不得串稿；当前活跃视图必须盯住自身磁盘文件
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需组件切换文档测试） — 读码确认 `ResearchFinalTab.tsx:218-226,312-315`

```text
// resetContentFields & doc-change effect reset text/reader/brief/draft, omit htmlViews/htmlView/setSigRef/staleFiles
// watchTargetOf(...) omits htmlName
```

## 根因（假设 → 已证）

已证：新增 HTML 视图后未同步更新文档切换清理表与 `watchTargetOf` 参数。

## 牵出的失败类

- 同机制第 2 次（新视图面漏接既有状态清理/订阅表）｜处置：类修。

## 修法

在 `resetContentFields` 与文档切换 effect 中清零 `htmlViews`、`htmlView`、`setSigRef.current`、`staleFiles`；调用 `watchTargetOf` 时传入 `htmlName`。

## 修复判据

- 从 Run A（有 HTML）切 Run B（无 HTML/加载失败）后零 HTML 残留；HTML 视图改盘时正常弹出 stale 提示。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/v61-final-html.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/v61-final-html.spec.ts -t BUG-1053",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/v61-final-html.spec.ts -t BUG-1053",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/v61-final-html.spec.ts"
  }
}
```
