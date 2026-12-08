---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-728：「研究状态」首帧 ~4s 谎报「尚未确认——问题定稿写盘后在这里显示」

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：研究状态页签（scanSettled 未落定的首帧）

## 症状

已交付 run 打开状态页签后 200ms–4s 内，主卡把已存在且非空的 question.md 显示为「尚未确认——问题定稿写盘后在这里显示」，同时步骤轨/协议/雷达缺失；约 5s 后才出现真实问题与数据。

## 复现

打开「中美乒乓球的差异」→ 分屏看状态（或 Primary+Shift+U）→ 在 200/800/1500/3000/5000ms 采样：前 4 档 `尚未确认`，5s 后恢复。证据 runtime/exploratory/shots/st-load*。

## 根因（已证）

`useStatusFeed` 已提供 `scanSettled`，但 `deriveBusinessBrief`/首帧卡未用它区分「尚未读到」与「读到缺失」，把未落定的空值渲染成 absent 文案。

## 修法

首帧（scanSettled=false 且 face 空/未就绪）渲染明确的骨架/加载态；只有扫描落定且 question 真 absent 才显示「尚未确认」。

## 修复判据

打开已交付 run 后 0–4s 不出现「尚未确认」；扫描落定后仍能如实显示 absent。

## 证据

runtime/exploratory/shots/st-load-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/brief-fold.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "tests/cockpit/lib/run/brief-fold.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/run/brief-fold.spec.ts --test-name-pattern \"BUG-728\"",
    "exit": 1,
    "output": "首帧 goal 断言「正在读取」失败（旧实现输出「尚未确认——问题定稿写盘后在这里显示」）"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/brief-fold.spec.ts"
  }
}
```
