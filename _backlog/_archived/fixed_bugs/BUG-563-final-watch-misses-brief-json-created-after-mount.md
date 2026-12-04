---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-563：`ResearchFinalTab` 初次加载若无 `brief-vN.json`，后台轮询永不察觉后续新生成的视觉简报

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ResearchFinalTab 后台轮询始终携带 expectedBriefNameOf 捕获后置 brief-vN.json，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
用户先打开只含 `final/v1.md` 的研究终稿页签，随后后台进程或 Lead/脚本在盘上补写生成 `final/brief-v1.json` 时：终稿页签后台 5 秒版本轮询（`fetchWatchVersion`）因为加载时保存的 `targetNamesRef.current.briefName === null` 而直接提前返回主文件版本，导致页面永不标 `stale`，也不出现刷新提示，用户无法看到新落盘的「简报」视图（除非手动关掉重开页签）。

## 分诊与授权
- 严重级：P2（`brief-vN.json` 与 `vN.md` 存在生成时差或 rerun 后补写时，已打开的终稿页签漏感知新产物）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`、`packages/deep-research-pack/src/client/research-final/brief-status.ts`
- DSH 不变量：运行态新增关键展示件应被观察面自动/刷新感知，不得依赖加载期缺席快照长期短视
- 触及面：`brief-status.ts`、`ResearchFinalTab.tsx`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P4，对照加载期无 `brief-v1.json` 与补写后探测结果。

实测输出：
```json
{
  "watchWhenBriefNull": "mtime-1",
  "watchWhenBriefKnown": "mtime-1|mtime-brief-1",
  "missedBriefAddition": true
}
```

## 根因（假设 → 已证）
已证：`brief-status.ts` 第 64 行 `if (briefName === null || briefName === primaryName) return main.value`，且 `ResearchFinalTab.tsx` 仅把初次 `load()` 命中的文件名放进 `targetNamesRef.current.briefName`（无简报时记为 `null`），轮询时既未探测预期名 `brief-vN.json`/`brief.json`，也未列举 `final/` 目录检测新增文件。

## 牵出的失败类
文件 watcher 仅追踪初始化阶段已存在的文件列表，导致“初始缺席 → 后续创建”状态变化漏报。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `fetchWatchVersion` 或 `briefName` 推导中对已知版本 `vN` 同时关注对应的 `brief-vN.json`（及通用地址的 `brief.json`），从 `missing` 变为有版本字符串即可触发刷新。

## 修复判据
1. 单测与 RTL 覆盖「初始仅 `final/v1.md` 挂载 → 后续写出 `final/brief-v1.json`」，断言版本哨兵变化并触发页签 `stale` 提示或自动刷新出现「简报」分段。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-563：挂起时无 brief-vN.json，后续创建简报时后台轮询未触发版本刷新"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
