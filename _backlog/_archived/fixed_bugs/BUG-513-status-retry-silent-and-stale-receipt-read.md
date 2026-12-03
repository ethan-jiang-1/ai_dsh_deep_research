---
status: 已修
severity: P2
opened: 2026-12-03
closed: 2026-12-03
---

# BUG-513：「研究状态」页签「重试」按钮无加载与结果反馈，且「交付回执不合法」疑似读旧快照

> 严重级别：P2｜发现：2026-12-03｜状态：已修 — 重试按钮补齐在途禁用与双语结果反馈，并修复 `useStatusFeed` 过期中止扫描覆盖竞态，去向：none — 机械/局部修复，审查：agent（2026-12-03）

## 症状

1. 在 `drt_gpu-gaming-selection`（`runtime/smoke-workspace/cdp-ask-1795939397503/drt_gpu-gaming-selection`）交付后，Lead 按 canonical schema 重写了磁盘上的 `delivered.json` 并核对字段合规，但用户报告「研究状态」页签仍继续提示「交付回执不合法——无法确认本场交付」（`statusReceiptInvalid`）。
2. 点击报错旁边的「重试」按钮后，按钮既没有禁用/loading 态，扫描结束后也没有结果反馈（当结果仍为不合法或快速完成时画面零变化），用户体感上像"按了没反应"。

## 分诊与授权

- 严重级：P2 — 「重试」交互缺少状态与结果反馈，用户在排查/修正回执文件后无法确认重扫是否执行及结果；旧快照疑似读问题待活会话复现定性。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchStatusTab.tsx`、`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`、`packages/deep-research-pack/src/client/research-status/status-state.ts` / client + browser
- DSH 不变量：fail-loud — 重试操作是否在途、重扫后结果为何对用户不可见
- 触及面：pack 公共行为 — 状态页签重试交互反馈与回执重扫刷新
- 授权：自授权（P2 修理型修复）
- 批：none

## 复现

复现状态：部分证实 — 「重试」按钮无反馈已在源码证实；`statusReceiptInvalid` 疑似读旧快照需在活浏览器会话现场复现
边界：client + browser

1. **「重试」按钮无反馈（源码已证）**：
   - [ResearchStatusTab.tsx](../../../packages/deep-research-pack/src/client/ResearchStatusTab.tsx)（L204、L263、L294、L304）将各报错旁的「重试」按钮直接绑定 `onClick={retry}`；
   - [useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts)（L79-L82）中 `retry()` 仅执行 `dispatch({ kind: 'retry-requested' })` 与 `setRetryNonce((n) => n + 1)`；
   - [status-state.ts](../../../packages/deep-research-pack/src/client/research-status/status-state.ts)（L154-L155）中 `retry-requested` 只把 `scanSettled` 置为 `false`。而 `scanSettled` 仅用于门控 `reads.bundle !== 'ok'` 顶栏错误（`ResearchStatusTab.tsx:97,201`），对 `receiptIssue`（L301-L306）与 `statusNotices`（L257-L267）无任何影响；按钮自身也无 `disabled` / loading 文案或重扫完成提示。
2. **异步扫描过期覆盖竞态与服务端缓存核对（源码已证；原现场已随 runtime 清理移除）**：
   - 核对 `runtime/smoke-workspace/cdp-ask-1795939397503/drt_gpu-gaming-selection/delivered.json` 被并行清理前现场，直接调用 `decodeDeliveredReceipt` 与 `deliveryFromReceipt` 均返回合法（`ok: true` 与 `drt_gpu-gaming-selection/final/readable-v1.md`）；
   - 核对 `vendor/dsh/packages/api/workspace-files/src/index.ts`（L234-L247），`workspaceFiles.read` 每次直接调用 `locateFile` 与 `cutPage` 读盘，无服务端文件内容缓存；
   - 审查 `useStatusFeed.ts` 发现 `scan()` 在 `await` 恢复与 `catch` 分支缺少 `if (stopped || signal.aborted) return` 守卫：当旧扫描被新一轮重试或切换中止（或 reject）而新扫描已完成时，旧扫描异步收尾可把状态覆写回旧结论/错误。

## 根因（假设 → 已证）

1. **已证（「重试」无反馈）**：`retry-requested` 状态转移没有建模 `retrying`（在途状态）与 `retryFeedback`（最近一次人工重扫完成态 `'checked' | 'failed' | null`），按钮亦未消费在途禁用态，导致快速完成或结果未变时 UI 零可见变化。
2. **已证（过期扫描覆盖竞态）** + **排查边界**：服务端 `workspaceFiles.read` 无内容缓存；`useStatusFeed.ts` 多处 `await` 后与 `catch` 缺 `signal.aborted` 守卫会使旧中止扫描结果覆写新状态（已同卡修复）。注：原报告现场 `drt_gpu-gaming-selection` 工作区已在并行 `runtime` 清理中被删除，未能再用该具体目录在 3083 浏览器复测。
- 根因证据：逐行核对 `ResearchStatusTab.tsx:97,201-206,257-267,301-306`、`useStatusFeed.ts:79-82,165-218,366`、`status-state.ts:154-155`、`vendor/dsh/packages/api/workspace-files/src/index.ts:234-247` 及原 `delivered.json` 解码测试与 JSDOM 竞态单测。
- DSH 不变量：fail-loud — 用户主动触发的刷新操作未给出在途状态与完成结论，且过期异步扫描可静默覆盖当前状态。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（`status-state.ts` + `useStatusFeed.ts` 统一 modeling `retrying`/`retryFeedback` 并加 `signal.aborted` 幂等屏蔽；覆盖 `ResearchStatusTab` 全部 4 处重试按钮与 `QualityRadar` 重试入口）。

## 修法

1. 在 `status-state.ts` 为手动重试建模 `retrying: boolean` 与 `retryFeedback: 'checked' | 'failed' | null`（含 `scan-succeeded`、`scan-bundle-failed`、`scan-error`、切换 `session-changed` 清零）。
2. 在 `useStatusFeed.ts` 于每段 `await` 后与 `catch` 检查 `if (stopped || signal.aborted) return`，防止被中止/过期的异步 `scan()` 覆盖较新的有效扫描结果。
3. 在 `ResearchStatusTab.tsx`、`QualityRadar.tsx`、`status.module.css` 与 `locales/{zh,en}.ts` 为所有重试按钮接入 `disabled={retrying}`、在途文案及局部 `status-retry-feedback` 提示。

## 修复判据

1. 点击「重试」时按钮进入禁用/重扫中态（防连点），扫描完成后页面通过 `status-retry-feedback` 给出双语结果反馈；若扫描抛错则给出失败提示。
2. 人工慢扫描未完成前触发新重试，旧扫描晚到完成或错误拒绝时不得覆盖新扫描产出的已交付状态。

## 修复落地（2026-12-03）

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-513-status-retry-silent-and-stale-receipt-read.md",
    "packages/deep-research-pack/src/client/research-status/status-state.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/research-status/QualityRadar.tsx",
    "packages/deep-research-pack/src/client/research-status/status.module.css",
    "packages/deep-research-pack/src/client/locales/zh.ts",
    "packages/deep-research-pack/src/client/locales/en.ts",
    "tests/cockpit/client/research-status/status-state.spec.mjs",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-status/status-state.spec.mjs tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "status-state.spec.mjs retrying.retrying === undefined; status-feed-behavior.spec.mjs [data-testid=\"status-receipt-retry\"] === null"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-status/status-state.spec.mjs tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs"
  }
}
```

## 修复关联

去向：none
审查：agent（2026-12-03）
