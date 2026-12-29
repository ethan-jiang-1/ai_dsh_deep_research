# Agent Note: 交付前 claim-verdict 覆盖与 readiness v2 legacy 断代加固

Status: implemented
Archived: 2026-12-30

## Problem

2026-12-27 的 L1 只读体检确认两个交付守卫缺口：

1. **交付门不核 claim-verdict 覆盖**：`content/manual.md` 要求新契约 run 的 critical claim
   全有结论性裁决，但 `validateSingleBundlePresent`、`bundle_freeze_delivery` 与
   `review_submit_readiness` 的 PASS 前置只读 report-level readiness；`review/claims.json`
   可缺席，`review/verdicts-r<N>.json` 完全不读。`verdict-audit` 只在 `run-accept` 事后跑。
2. **readiness v2 legacy 断代信任可编辑日期**：`isPreReadinessBindingContract` 走
   `epochDateOf` → `createdDateOf`，而 `run.md` 是 Lead 可用通用写工具编辑的文件。新
   schema:2 run 把 `created` 回拨到契约日前即可让旧 v2 PASS 跳过 v3 内容哈希绑定；这与
   2026-12-14 已修过的“created 回拨让 verdict/protocol 门不适用”是同一类假设。
   同理，若 claim 覆盖只认 `run.md` 的 schema 行，删除该行/清空 run.md 也会让已有 v3
   readiness 的新 run 退回 legacy；现行判定必须同时认 v3 readiness 与正在写 v3 的调用。

## Decision

1. **claim-verdict 覆盖成为交付前置**：
   - `verdicts-schema.ts` 新增 `latestRoundClaimCoverage` 与 `claimVerdictCoverageProblems`；
     `requiresClaimCoverage` 迁入 pack 纯核，checks 的 `verdict-audit-core` 复用同一实现。
   - `host/claim-coverage.ts` 读取 `run.md`、`claims.json` 与各轮 `verdicts-r<N>.json`；
     `validateSingleBundlePresent`、`bundle_freeze_delivery`、`review_submit_readiness` 的
     schema:2 非 quick 路径共用它。只有 `status=approved`、`approval_basis ∈ {card,revision}`、
     §Decisions 与 §Protocol 的 `protocol: vN` 均匹配的协议，其 `protocol.gates` claim 策略才生效：
     `full` 要求 critical verdict 覆盖，`claims` 只要求 claims 表，`none` 按协议豁免；缺 claims、缺
     verdicts、critical 无结论性裁决、PASS 带 unverified/unsupported 在 `full` 下均拒绝，
     并在错误里点名 `review_record_verdicts`。删除 `run.md` / schema 不得让已有 v3 readiness
     的 bundle 退回 legacy；`review_submit_readiness` 正在写 v3 时按现行契约处理。
   - 仍只做文件级覆盖；会话身份、原文逐字一致与 `run-accept` 的完整审计保持原职责。
2. **readiness v2 legacy 只看交付文件 mtime**：
   - `isPreReadinessBindingContract` 改为按 `deliveryDate(bundleDir)`（`final.md` mtime 族）
     断代，保留 `asOf` 测试注入；`run.md` 的 `created` 不再能取得豁免。历史 schema:2
     v2 且 final 文件 mtime 早于 2026-12-26 的 bundle 仍按 PRE-CONTRACT 兼容。
3. **回归与台账**：新增 BUG-1267 / BUG-1268 测试标题与 `guard-ledger` 条目；同步
   [readiness-content-hash-binding](../architecture/2026-12-26-readiness-content-hash-binding.md)
   的现行事实与 [data-model.md](../../../docs/contracts/data-model.md) 的决策入链。

## Alternatives considered

- **只补 prompt / manual 规则**：手册已写明 claim 级复核，缺口仍是文件状态可跳过；
  确定性遗漏不能用 L4 eval 或再加 prose 兜底。否决。
- **把完整 `auditClaimVerdicts` 搬进同步 guard**：它依赖会话事实、原文解析与离线壳；
  守卫只复用它已纯化的文件级覆盖核心，会话身份仍留 `run-accept`。否决。
- **按 schema:2 一刀切要求 critical verdict**：会误伤 `protocol.gates=light` 的 claims-only
  策略与 approved `claim_verification=off` 的显式豁免；按已批准协议策略分流。否决。
- **删除全部 v2 legacy 兼容**：会让已归档的 schema:2 历史 run 集体变红；改为只认不可由
  `tool-fs` 写工具回拨的交付文件 mtime，保留旧归档可读。否决。
- **改用 `delivered.json.acceptedAt` 断代**：回执本身也可编辑且可能缺席；文件系统
  mtime 是更少被 Agent 触碰的交付事实。否决。

## Consequences

- schema:2 非 quick 的 present / freeze / readiness PASS 现在必须带 claim 表与当前轮
  verdicts；缺覆盖时在写盘前失败，无半成品。错误直接指向 `review_record_verdicts`。
- `created` 日期回拨不再改变 readiness v2 的 legacy 判定；若旧 bundle 的 final 文件
  被改写导致 mtime 晚于契约日，须由 Critic 重审并签发 v3。
- BUG-1267 / BUG-1268 已入 `guard-ledger`；完整会话原文审计仍由 `verdict-audit` 负责。
- **已知残留（未封口）**：pre-delivery guard 不读 `protocol-audit.md` 的 `v<N> design_sha256`；
  一份 status/Decisions/投影/快照都匹配的 approved protocol，在审批后只改 `gates.critic=light` 或
  `claim_verification=off`、且尚未写 `protocol-audit.md` 时，策略仍可能被采信。run-accept 的
  `protocol-audit` 会报 `protocol-changed` 并阻断验收。彻底修需把 `gates` 纳入审批投影或把
  `design_sha256` 校验收进 pre-delivery guard；本轮未做，留后续审计。

## Verification

- `node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/node-gate-delivery.spec.ts tests/checks/test-infra/guard-ledger.test.ts --reporter=dot`
- `pnpm typecheck`
