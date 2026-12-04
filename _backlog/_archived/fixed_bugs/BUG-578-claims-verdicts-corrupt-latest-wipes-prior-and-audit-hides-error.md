---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-578：`readClaimsAndVerdicts` 在 `verdicts-r2.json` 损坏时清零 r1 结论，且 `ClaimsAuditView` 误报缺席并无重试按钮

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — mergeVerdictsDocuments 保留有效前轮并维持错误态，ClaimsAuditView 显式报错带重试，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
核查结果读取与展示面存在双重失真：
1. 当 `review/verdicts-r1.json` 合法存在（`C1: supported`），而高轮次 `review/verdicts-r2.json` 为损坏或截断 JSON 时，`readClaimsAndVerdicts` 仅选择最高轮次文件并整组返 `verdictsState: 'invalid'`，`joinClaimsVerdicts` 将所有已有 r1 裁决重置为 `UNVERIFIED`（无任何旧轮回退或警告）；
2. `ClaimsAuditView` 对 `verdictsState` 为 `'unreadable'` / `'invalid'` / `'empty'` 时均展示 `"verdicts.json 未就绪..."`（`finalVerdictsMissing`），掩盖真实 IO/解析故障，且即使宿主传入 `onRetry` 也完全不渲染「重试」按钮。

## 分诊与授权
- 严重级：P1（多轮核查写坏最新一轮文件会抹除历史全部通过结论；IO/解析故障时用户看到“尚未核查”且无法一键重试）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/claims-verdicts.ts`、`packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx`
- DSH 不变量：可读/解析错误必须与缺席态（absent）诚实区分；高轮次损坏不得静默把已有前置轮次裁决掩盖成未核查而无提示
- 触及面：`claims-verdicts.ts`、`ClaimsAuditView.tsx`
- 授权：待定（需确认 verdicts 合并策略：逐轮合法回退合并或显式展示损坏文件名 + 重试按钮）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3b.mjs` `C1_claimsAuditIssues` + `r2-probe-batch3c.mjs` `C1_corruptR2WipesR1`。

实测输出：
- 存在合法 `verdicts-r1.json` + 损坏 `verdicts-r2.json`：
```json
{ "claimsState": "ok", "verdictsState": "invalid", "joinedVerdictForC1": null }
```
- 向 `ClaimsAuditView` 传入 `verdictsState: "unreadable"` 与 `onRetry`：
```json
{
  "showsMissingMsgInsteadOfUnreadable": true,
  "hasRetryBtn": false
}
```

## 根因（假设 → 已证）
已证：`readClaimsAndVerdicts` 仅读取最高轮号 `verdicts-rN.json` 一份文件，遇损坏直接整体判 `invalid` 丢弃低轮次记录；`ClaimsAuditView` 仅判断 `verdictsState !== 'ok'` 就统一渲染缺席占位提示且未消费 `onRetry`。

## 牵出的失败类
多版本追加产物的读取层只读最新文件（损坏即全军覆没），前端五态展示把 `unreadable` / `invalid` / `empty` 折叠成 `absent`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/claims-verdicts.ts",
    "packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/lib/run/claims-verdicts.spec.mjs",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/claims-verdicts.spec.mjs tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-578：r2 损坏清零 r1 已核查 verdicts 且 ClaimsAuditView 伪报无 verdict 且无重试钮"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/lib/run/claims-verdicts.spec.mjs tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/claims-verdicts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
