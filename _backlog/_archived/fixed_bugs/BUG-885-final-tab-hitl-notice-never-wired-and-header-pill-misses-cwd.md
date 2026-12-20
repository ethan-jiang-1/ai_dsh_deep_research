---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-885：V6.0 S4 全屏阅读态 HITL 提示条生产死代码 + `ResearchHeaderPill` 漏传 `{ cwd }` 令 BUG-771 重开检测全失效

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；apply final tab 注入 follow、ResearchHeaderPill 折事件带 cwd；去向：none — 机械修复；审查：通过 — agent 自审，3 spec 18 passed）

## 抓法
读 `client/apply.ts` 的 `RESEARCH_FINAL_TAB_KEY` 装配、`ResearchFinalTab.tsx` 的 `props.follow` 依赖、`ResearchHeaderPill.tsx` 的 fold 调用；对照单测 `v60-reading-contracts.spec.ts` 手动传 follow 的掩盖。

## 症状
- `apply.ts` 唯一漏注 `follow` 给 final tab（单测手传 follow 掩盖）→ 全屏阅读时 `final-hitl-notice` 永不渲染，流程静默挂起。
- `ResearchHeaderPill.tsx` 调 `foldResearchRunEvents(events)` 漏 `{cwd}` → 绝对 present 路径无法归一 → `reopenedAt` 恒 null（`E7a_REOPEN_NO_CWD: {"noCwd":null,"withCwd":0}`）。

## 分诊与授权
- 严重级：P1 — 全屏阅读时 HITL 挂起无提示；重开会话始终显示已交付。
- 表面 / 边界：client（`src/client`） / ② 行为
- DSH 不变量：model-visible ⟺ logged / 观察面同源
- 触及面：pack 公共行为 — 驾驶舱状态显示
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`foldResearchRunEvents`）

```text
E7a_REOPEN_NO_CWD: {"noCwd":null,"withCwd":0}
```

## 根因（假设 → 已证）
`apply.ts` 的 tab 注入漏一个依赖；`ResearchHeaderPill` 折事件没带 `cwd`，绝对路径归一失败。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「单测手传依赖掩盖生产装配缺失；折事件漏上下文」。

## 修法
`apply.ts` 注入 `follow`；`HeaderPill` 传 `{ cwd: row.cwd }`（或统一用已解析的投影）。

## 修复判据
全屏阅读时 HITL 提示条出现；重开会话 pill 显示重开态。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；browser-plugin / research-bugs-771 / v60-reading-contracts 三 spec 18 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/apply.ts", "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx", "tests/cockpit/client/browser-plugin.spec.ts", "tests/cockpit/client/research-bugs-771.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/client/browser-plugin.spec.ts tests/cockpit/client/research-bugs-771.spec.ts tests/cockpit/client/v60-reading-contracts.spec.ts", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/client/browser-plugin.spec.ts tests/cockpit/client/research-bugs-771.spec.ts tests/cockpit/client/v60-reading-contracts.spec.ts", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/research-bugs-771.spec.ts" }
}
```
