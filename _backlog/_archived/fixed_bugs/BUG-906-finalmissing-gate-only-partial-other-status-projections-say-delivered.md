---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-906：BUG-887 的 `finalMissing` 门控只补了一部分——状态页的 focusPhase / 步骤条 / 版本面 / anchor / stalled / graph 仍把「终稿已删盘」当已交付

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；useStatusFeed finalMissing 并入 delivered（anchors/versionFace/steps 同判））

## 抓法

读 BUG-887 的修复面（`ResearchStatusTab.tsx:165,255,372,489` 用了 `!finalMissing`）；对照同一文件 `:181`（`focusPhase` → delivered）、`:190`（criticHealing `delivered: delivery !== null`）、`:215`（stalledBanner `delivered: delivery !== null`）、`:329`（embedded graph `delivered: delivery !== null`）与 `useStatusFeed.ts:507,524,538,542`（`deriveAnchors` / `runVersionFaceOf` / `deriveSteps` 全用 `delivered: delivery !== null`，无 finalMissing 输入）。`runtime/classics-round2/ui-toolchain-hunter/finalmissing-projection-poc.mts` 直调这三个纯函数并传入 delivered:true。

## 症状

`finalAvailability === 'missing'`（交付的终稿文件已不在盘）时：

- `deriveAnchors(..., {delivered:true})` → `anchor-2` 仍 `passed`；
- `stalledBannerOf({...delivered:true})` → null（缺终稿的 stalled 恢复横幅被抑制）；
- `attentionOf(..., {delivered:true})` → `[]`；
- `deriveSteps(..., {delivered:true})` → 末步 `done`；`runVersionFaceOf({delivered:true})` → state `delivered`；`focusPhase` → `'delivered'`。

即 BUG-887 已把 brief / hero tone / 徽章 / showOpenFinal 改成 `!finalMissing`，但状态页其它投影仍以 `delivery !== null` 为 delivered 真值 → 同一交付事实两个判定。

## 分诊与授权

- 严重级：P1 — 观察面撒谎：终稿缺失时步骤条/版本面/anchor 仍说已交付（与 BUG-887 同款，只是漏改的消费者）。
- 表面 / 边界：client（`research-status/ResearchStatusTab.tsx`、`useStatusFeed.ts`） / ② 行为
- DSH 不变量：观察面不得撒谎 — 单一事实源（final-availability）
- 触及面：pack 公共行为 — 驾驶舱
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/ui-toolchain-hunter/finalmissing-projection-poc.mts`

边界：② 行为（纯函数；`finalMissing` 由 `useFinalAvailability` 给出）

```text
anchors [{"key":"anchor-1","state":"passed"},{"key":"anchor-2","state":"passed"}]
stalled null
attention []
```

## 根因（假设 → 已证）

已证：`finalMissing` 只在 `ResearchStatusTab` 局部算出来并用于 4 处；`useStatusFeed` 根本不知道 finalAvailability（grep 无 finalMissing/finalAvailability）。BUG-887 的修法是逐点打补丁，没有把「delivered = delivery !== null && !finalMissing」收成单一输入。

## 牵出的失败类

- 同机制第 2 次（BUG-887 的 finalMissing 同判）｜处置：类修 — 把 finalMissing 并入 useStatusFeed 的 delivery 事实（`effectiveDelivery = finalMissing ? null : delivery`），所有派生消费者自然同判。

## 修法

在 `useStatusFeed` 计算 `effectiveDelivery`（`finalAvailability === 'missing'` → null）并让 deriveAnchors/runVersionFaceOf/deriveSteps/focusPhase/stalledBanner/graph 都用它；或把 finalMissing 传进这些派生。

## 修复判据

`finalAvailability='missing'` 时：anchor-2 非 passed、stalled 有提示、attention 非空、末步非 done、versionFace 非 delivered、focusPhase 非 delivered；finalAvailability='ok' 时保持正控。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/cockpit/client/tabs-fault-matrix.spec.ts BUG-906 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx",
    "tests/cockpit/client/tabs-fault-matrix.spec.ts",
    "tests/cockpit/lib/events/status-feed.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/tabs-fault-matrix.spec.ts -t BUG-906",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/tabs-fault-matrix.spec.ts -t BUG-906",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/tabs-fault-matrix.spec.ts"
  }
}
```
