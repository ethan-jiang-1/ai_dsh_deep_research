---
status: 已修
severity: P2
opened: 2026-12-03
closed: 2026-12-03
---

# BUG-512：交付完成后流程轨道「交付」步骤永远显示进行中，且 `delivered.json` 缺模板与手册契约

> 严重级别：P2｜发现：2026-12-03｜状态：已修 — `deriveSteps` 消费交付事实并将终步推进为 `done`，补齐 `delivered.json` 模板与定位指针校验，去向：none — 机械/局部修复，审查：agent（2026-12-03）

## 症状

1. Run 完成完整交付（HITL2 拍板 + `final/v1.md` / `final/readable-v1.md` + `present` 见证 + 合法 `delivered.json` + `review/readiness.json` `PASS`）后，「研究状态」页签顶部 Focus Hero 已显示「已交付」且 `◆交付审阅 ✓` 已通过，但 `TrackRail` 流程轨道末尾的「交付」步骤仍然永远停在 `● 进行中`（`current` / `ongoing`），形成"顶部已交付 / 轨道仍进行中"的自相矛盾。`run-dashboard` 共享同一折算，同样受影响。
2. `packages/deep-research-pack/content/templates/run/` 缺少 `delivered.json` 模板，且 `content/manual.md` 对 `delivered.json` 的说明与视图侧 `decodeDeliveredReceipt()` / `deliveryFromReceipt()` 要求不一致：Lead 按语意手写回执时，若未命中 `version: 1`、`slug`、`acceptedAt`、`gate.status === 'PASS'` 会触发 `statusReceiptInvalid`；若通过了 `decodeDeliveredReceipt()` 但缺 `present.path` 且同时缺 `present.version` / `final.version`，`deliveryFromReceipt()` 会静默返回 `null`。

## 分诊与授权

- 严重级：P2 — 不影响研究内容与交付结论本身，但已交付 run 在流程轨道上永久显示"进行中"，且缺少模板导致回执易写偏。
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/run-fold.ts`、`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`、`packages/deep-research-pack/src/client/ResearchStatusTab.tsx`、`checks/lib/analyze/run-dashboard-core.mjs`、`packages/deep-research-pack/content/templates/run/`、`packages/deep-research-pack/content/manual.md`、`packages/deep-research-pack/src/lib/run/final-target.ts` / pack lib + client + content
- DSH 不变量：One value states one fact — 主标题（已交付）与流程轨道（交付 · 进行中）对同一场交付给出矛盾状态
- 触及面：pack 公共行为 — 流程轨道步骤状态折算与 `delivered.json` 模板契约（未改协议语义或 D 号）
- 授权：自授权（P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 折算纯函数与模板目录缺口均在源码确定性复现
边界：pack lib — 下方命令直接调用 `deriveSteps` 传入全部 `present` 信号，末尾 `final` 步骤仍返回 `current`

```sh
node --import tsx/esm -e "import { deriveSteps } from './packages/deep-research-pack/src/lib/run/run-fold.ts'; console.log(JSON.stringify(deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 3, findings: 'present', review: 'present', final: 'present' })))"
```

观察输出末尾项为 `{"key":"final","label":"交付","state":"current"}`；同时检查 `packages/deep-research-pack/content/templates/run/` 目录无 `delivered.json`。

## 根因（假设 → 已证）

1. **轨道不消费交付事实**：[run-fold.ts](../../../packages/deep-research-pack/src/lib/run/run-fold.ts)（`deriveSteps`）把 `STEP_ORDER` 中最后一个 `signal === 'present'` 的索引记为 `lastDone`，将 `i === lastDone` 判为 `'current'`。而 `final` 永远位于 `STEP_ORDER` 末位（索引 6），`useStatusFeed.ts` 只把 `final.md` 是否有正文传入 `stepInputs.final`（与是否已交付无关）；`TrackRail.tsx` 的 `stepDotState()` 与 `ResearchStatusTab.tsx`（仅在 `focusPhase` 中判断 `delivery !== null`）均未把「已交付」事实传给轨道，`checks/lib/analyze/run-dashboard-core.mjs`（`deriveStep`）也调用同一无交付参数签名，导致已交付后 `final` 永远成不了 `'done'`。
2. **`delivered.json` 模板与解码边界错位**：[templates/run/](../../../packages/deep-research-pack/content/templates/run/run.md) 仅含 `run.md` 等 11 个模板，缺 `delivered.json`；[manual.md](../../../packages/deep-research-pack/content/manual.md) 对 `delivered.json` 仍写旧的 `门结果/audit 哈希/present 指针/final+reader 哈希`，未列出 [final-target.ts](../../../packages/deep-research-pack/src/lib/run/final-target.ts) 中 `decodeDeliveredReceipt()` 要求的 `version: 1`、`slug`、`acceptedAt`、`gate: { status: 'PASS' }` 与 `deliveryFromReceipt()` 需要的 `present.path` / `present.version` / `final.version`。此外 `decodeDeliveredReceipt()` 在无 `present` 且无 `final` 时仍返回 `ok: true`，导致 `deliveryFromReceipt()` 静默返回 `null` 而面板不报 `statusReceiptInvalid`。
- 根因证据：逐行核对 `run-fold.ts:45-100`、`TrackRail.tsx:34-40`、`ResearchStatusTab.tsx:137,276`、`useStatusFeed.ts:300-310,341,371`、`checks/lib/analyze/run-dashboard-core.mjs:330`、`final-target.ts:306-358`、`manual.md:47,91,190` 与 `drt_gpu-gaming-selection`（`runtime/smoke-workspace/cdp-ask-1795939397503/drt_gpu-gaming-selection/delivered.json`）现场回执。
- DSH 不变量：One value states one fact — 同一场交付在 Focus Hero 与 TrackRail 上呈现相互矛盾的状态。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（统一 `deriveSteps` 的交付收口输入，并让 `useStatusFeed`、`run-dashboard-core` 与 `client-load.entry` / `run-property.spec` 共用同一交付态判据；同步补齐 `delivered.json` 模板、手册说明与解码校验一致性）。
- 关联协调面：`checks/smoke/client-load.entry.mjs` 目前在轨道断言里期待 `rail.cur === 1`，调整 `deriveSteps` 交付终态时需同步核对该冒烟对「已交付场 vs 进行中场」的期望。

## 修法

1. 为 [run-fold.ts](../../../packages/deep-research-pack/src/lib/run/run-fold.ts) `deriveSteps(inputs, t, opts?)` 增加可选 `delivered?: boolean`（或在 `{ t, delivered }` 中收口）：当 `delivered === true` 且 `final` 信号为 `'present'`（未落 `'unknown'`）时，将 `final` 步标为 `'done'` 而非 `'current'`；未交付时保持 `'current'`，保证「有 `final.md` 草稿但未交付（如 HITL2 等待中）」仍显示进行中。
2. 在 [useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 与 [run-dashboard-core.mjs](../../../checks/lib/analyze/run-dashboard-core.mjs) 调用 `deriveSteps` 时传入真实的交付事实（`delivery !== null` / 盘面交付见证）；同步更新 [client-load.entry.mjs](../../../checks/smoke/client-load.entry.mjs) 与 [client-load-reference.support.mjs](../../../checks/smoke/client-load-reference.support.mjs) 轨道终态断言。
3. 在 `packages/deep-research-pack/content/templates/run/` 补入 `delivered.json` canonical 模板（含 `version`、`slug`、`acceptedAt`、`gate.status`、`present`、`final`），在 `content/templates/run/run.md` 与 `content/generic/state-and-recovery.md` 同步指针与契约说明（刻意保留 `content/manual.md` 原样以保持 `snapshot-replay` B 层语料稳定），并在 `decodeDeliveredReceipt()` 收口 `present.path` / `present.version` / `final.version` 定位键校验（避免解码通过却静默判未交付）。

## 修复判据

1. 纯函数单测：`deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 3, findings: 'present', review: 'present', final: 'present' }, translateZh, { delivered: true })` 返回全部 7 步均为 `'done'`（无 `'current'`）；同输入 `{ delivered: false }`（或省略）时末尾 `'final'` 仍为 `'current'`；且 `'final'` 缺席或前序某步为 `'unknown'` 时既有 `run-property.spec` 不变量（`unknown` 永不回填）保持成立。
2. UI / 消费方对齐：`ResearchStatusTab` 在 `delivery !== null` 时 `TrackRail` 末尾 `final` 节点呈 `done`（✓）；`run-dashboard` 与 `client-load.entry` 同源推进；HITL2 挂起但未交付时 `final` 仍呈 `current`（●）。
3. 回执模板与契约：`content/templates/run/delivered.json` 可通过 `decodeDeliveredReceipt` 与 `deliveryFromReceipt`，且缺失可定位字段的回执不再在 `decodeDeliveredReceipt` 返回 `ok: true` 后被 `deliveryFromReceipt` 静默丢弃。

## 修复落地（2026-12-03）

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-512-delivery-step-never-done-and-receipt-template.md",
    "packages/deep-research-pack/src/lib/run/run-fold.ts",
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/content/templates/run/delivered.json",
    "packages/deep-research-pack/content/templates/run/run.md",
    "packages/deep-research-pack/content/generic/state-and-recovery.md",
    "checks/lib/analyze/run-dashboard-core.mjs",
    "checks/smoke/client-load-reference.support.mjs",
    "checks/smoke/client-load.entry.mjs",
    "tests/pack/template-files-helpers.mjs",
    "tests/run/shared/run-fold.spec.mjs",
    "tests/run/gates/final-target.spec.mjs",
    "tests/run/analyze/run-dashboard.spec.mjs",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/run/shared/run-fold.spec.mjs tests/run/gates/final-target.spec.mjs tests/run/analyze/run-dashboard.spec.mjs",
    "exit": 1,
    "output": "run-fold.spec.mjs final step returned 'current' instead of 'done'; final-target.spec.mjs decodeDeliveredReceipt(noLocator).ok returned true !== false; run-dashboard.spec.mjs deliveredModel.delivered was undefined"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/run/shared/run-fold.spec.mjs tests/run/gates/final-target.spec.mjs tests/run/analyze/run-dashboard.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/run-fold.spec.mjs"
  }
}
```

## 修复关联

去向：none
审查：agent（2026-12-03）
