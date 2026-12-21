---
status: 已修
severity: P2
opened: 2026-12-21
source: audit
---

# BUG-937：ResearchEvidenceTab 的 copy / insert 共用同一个 feedbackTimerRef——copy 后 insert 会清掉 copy 的重置计时，「已复制」永久卡住

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/research-evidence/ResearchEvidenceTab.tsx:51`（单个 `feedbackTimerRef`）、`:151-155`（copy 设置它）、
`:162-168`（insert 清同一个 ref 并设自己的 timer）、`:58-61`（只有地址变化才复位两个 state，且不 clear timer）。
PoC `pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-evidence-feedback.spec.tsx`。

## 症状

点 `evidence-copy-ref`（label → `hubCopied`），1.6s 内点 `evidence-insert-ref`：insert 清掉 copy 的 reset timer；
1.8s 后 copy 按钮仍显示 `hubCopied` 永远不还原，insert 的 label 正常复位。

```text
{"copyLabelAfterWindow":"hubCopied","insertLabelAfterWindow":"graphInsertRef","idleLabel":"hubCopyPath"}
AssertionError: copy feedback must expire after 1600ms even if insert was clicked meanwhile
```

反向顺序（insert → copy）则 `inserted` 永久为 true（同机制）。

## 分诊与授权

- 严重级：P2 — 视觉反馈永久卡住（文案说谎），不影响功能。
- 表面 / 边界：client（research-evidence/ResearchEvidenceTab） / ② 行为
- DSH 不变量：不适用（UI 反馈）
- 触及面：pack 公共行为 — 证据页签复制/插入反馈
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-evidence-feedback.spec.tsx`

边界：② 行为（真实组件 + 真实 timer）

```text
copyLabelAfterWindow: hubCopied
insertLabelAfterWindow: graphInsertRef
```

## 根因（假设 → 已证）

已证：`copyRef` 与 `insertRef` 共用 `feedbackTimerRef.current`；insert 显式清掉上一个 timer，只复位自己的 state。
`copyState` 因此保持 `'copied'`（直到地址变化）。

## 牵出的失败类

- 同机制第 1 次（两类反馈共用单一 timer）｜处置：类修 — 两个 feedback 各自 timer，或统一 timer 复位全部相关 state；
  address 变化 / unmount 时 clear。

## 修法

copy 与 insert 各用一个 timer ref；或在任何反馈触发时同时重置两者并清理旧 timer。

## 修复判据

- copy → 1.6s 内 insert → 1.8s 后 copy label 回到 `hubCopyPath`、insert 回到 idle。
- 反向顺序同理。
- 地址变化立即复位（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/final-evidence.spec.ts` BUG-937 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx",
    "tests/cockpit/client/final-evidence.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/final-evidence.spec.ts -t BUG-937",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/final-evidence.spec.ts -t BUG-937",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-evidence.spec.ts"
  }
}
```
