---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-949：分页 nextAction 丢掉 section / evidenceId：按提示续读会读错段或直接 MISSING_EVIDENCE_ID

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/service.ts:1006-1007` 的 nextAction 拼装，与 `mcp/src/artifacts.ts:562-565` 的截断尾注 extraArgs（正确保留两参）对照。PoC：`runtime/classics-round4/mcp-service/poc-05-nextaction-loses-context.ts`。

## 症状

section 读截断后，nextAction 的下一次调用没有 section → 返回的是全文 offset 256 处的正文（AAA... 开场），不是该章续页；artifact='evidence' 截断后 nextAction 无 evidenceId → 照做直接 MISSING_EVIDENCE_ID。同一响应的正文尾注却带着完整参数——两条续读指令矛盾。

## 分诊与授权

- 严重级：P1 — nextAction（约定由模型跟随的 HATEOAS 字段）在节读/证据卡读被截断时静默导向错误范围，或导向必然报错的调用；内容的尾注与 structure 化的 nextAction 是两份事实。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — 机器可读续读指令必须复现这次调用的全部收窄参数，且两处续读提示不能互相矛盾
- 触及面：none — `mcp/src/service.ts` 的 nextAction 拼装
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-05-nextaction-loses-context.ts`

```text
nextAction: Content truncated (256/1207 chars). Call research_report(jobId="...", view="full", artifact="readable", offset=256) ...
following nextAction starts with: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
still inside section? false
...
nextAction: ... artifact="evidence", offset=256) ...
following nextAction throws: MISSING_EVIDENCE_ID
```

## 根因（假设 → 已证）

已证：getReportView 的 nextAction 只拼 jobId/view/artifact/offset；section/evidenceId 仅在传给 paginateArtifactText 的 extraArgs 里写进内嵌尾注（artifacts.ts:562-565）。两处各写一份被截断提示 → 必然漂移。

## 牵出的失败类

- 同机制第 1 次（C3 双投影 / C2 上下文丢失）｜处置：类修 — 续读提示与可选参数来自同一个函数/结构。

## 修法

抽一个共享的 nextCallArgs(options, offset)：把 section、evidenceId 原样带进 nextAction；最好让 nextAction 与尾注由同一模板生成。

## 修复判据

- section 分页：照 nextAction 续读仍留在该节。
- evidence 分页：带 evidenceId 成功续读。
- 常规/无 section 路径与现有分页 N20/N22 仍绿。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-949 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-949\"",
    "exit": 1,
    "output": "AssertionError: nextAction 必须保留 section：Content truncated (256/1645 chars). Call research_report(jobId=\"drj_14a0ea780b864608\", view=\"full\", artifact=\"readable\", offset=256) to continue, or inspect evidence via artifact=\"evidence_list\". — service-idempotency.spec.ts:1257 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-949\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
