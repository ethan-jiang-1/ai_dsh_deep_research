---
status: 已修
severity: P1
opened: 2026-12-27
source: audit
---

# BUG-1267：交付门不核 claim-verdict 覆盖：跳过 review_record_verdicts 仍可 present/freeze

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 审计修复，审查：独立子代理，去向：none — 审计修复）

## 抓法

`validateSingleBundlePresent` 只在 `review/claims.json` 存在时核 `finalRef`，不读
`review/verdicts-r*.json`；`bundle_freeze_delivery` 同样把 claims 当可选；
`review_submit_readiness` 的 PASS 只核 review.md 与 final 哈希。`verdict-audit` 只在
`run-accept` 事后跑，因此跳过 `review_record_verdicts` 的 Lead 仍可交付。

## 症状

schema:2 非 quick 新契约 run 有合法 v3 PASS、claims 表，但没有 `verdicts-r1.json` 时，
`present` 返回成功；critical claim 没有结论性裁决也能被用户看到。与 `content/manual.md`
“新契约 run 另需 critical 全有结论性裁决（verdict-audit 绿）”冲突。

## 分诊与授权

- 严重级：P1 — 交付门缺 claim 级覆盖，核心结论可未经独立 verdict 审核。
- 表面 / 边界：pack / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为（present / freeze / readiness）
- 授权：用户 2026-12-27 直派“set up goal 补 gap”；P1 自授权

## 复现

只读内存 IO 探针：合法 v3 PASS + claims（C1 critical）+ 无 verdicts → `validatePresentGuard`
返回 `null`（放行）。修复后同输入拒绝并点名 `review_record_verdicts`。

## 根因

claim 级复核被写进 always-loaded manual/preset，却只在离线 `verdict-audit` 消费；
三个交付写前入口没有共用覆盖纯核，缺工件路径静默通过。

## 修法

`verdicts-schema.ts` 抽出 `latestRoundClaimCoverage` / `claimVerdictCoverageProblems` 与
`requiresClaimCoverage` 的 pack 正本；`host/claim-coverage.ts` 读取 run.md、claims 与各轮
verdicts；`present`、`bundle_freeze_delivery`、`review_submit_readiness` PASS 三处共用，
缺 claims/verdicts、critical 无结论性裁决或 PASS 带 unverified/unsupported 均拒。

## 修复判据

`protocol.gates` 为 `full` 时，schema:2 非 quick 缺 claims 或缺 verdicts 三处入口都拒绝且
不落盘；补齐同一轮 verdicts 后放行。仅 status=approved、approval_basis∈{card,revision} 且
§Decisions/§Protocol 的 protocol: vN 匹配的协议，其 `claims` 策略只要求 claims 表、`none`
按协议豁免；旧场 / quick_factual 仍豁免；完整会话原文审计仍归 `verdict-audit`。

## 修复落地（2026-12-27）

审查：独立子代理 — 代码/测试/台账复核；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/verdicts-schema.ts",
    "packages/deep-research-pack/src/lib/run/protocol-schema.ts",
    "packages/deep-research-pack/src/host/claim-coverage.ts",
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/research-tools.ts",
    "packages/deep-research-pack/src/review-readiness-tool.ts",
    "checks/lib/gates/verdict-audit-core.ts",
    "checks/lib/gates/protocol-core.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/pack/contract/research-tools.spec.ts",
    "tests/pack/contract/host-tool-pipeline.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-27-delivery-claim-coverage-and-readiness-legacy-date.md"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts -t 'BUG-1267' --reporter=dot",
    "exit": 1,
    "output": "Test Files 2 failed (2); Tests 2 failed | 67 skipped (69) — 禁用 claimCoverage 前置后缺 claims/verdicts 用例放行"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts -t 'BUG-1267' --reporter=dot",
    "exit": 0,
    "output": "Test Files 2 passed (2); Tests 2 passed | 67 skipped (69)"
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
