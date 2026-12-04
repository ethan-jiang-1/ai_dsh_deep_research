---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-569：Critic 同步写保护守卫 `isCriticRestrictedTarget` 放行 `question.md`、`protocol.json`、`delivered.json` 与 `findings.md`

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — Critic 同步写保护收紧为 drt_<slug>/review.md 与 review/readiness.json 白名单，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`guards` 运行期工具守卫通过 `isCriticRestrictedTarget` 拦截 Critic / `claim-verdict` 角色修改研究产物，但匹配正则仅包含 `final.md`、`final/*`、`evidence/*`，允许 Critic 直接对同一 `drt_<slug>/` 内的 `question.md`（包含 `§Decisions` 与 `present` 前置判据读源）、`protocol.json`、`delivered.json`、`plan.md`、`findings.md`、`leads.md`、`review/claims.json` 调用 `write` / `edit`。

## 分诊与授权
- 严重级：P1（Critic 角色契约限定只写 `review.md` / `review/readiness.json` / 输出 JSON 裁决；写穿 `question.md` 可绕过/篡改 HITL2 记账源或改写核心结论文件 `findings.md`）
- 表面 / 边界：`packages/deep-research-pack/src/guards/policy.ts`（`isCriticRestrictedTarget`）
- DSH 不变量：Critic 除 `review.md` 与 `review/*`（不含 Lead 拥有的 `claims.json`）外不应篡改研究工作区账本与上游产物
- 触及面：`packages/deep-research-pack/src/guards/policy.ts`、`guards/index.ts`
- 授权：待定（需与既有策略对齐：收窄白名单影响 pack 运行态公共行为）
- 批：none

## 复现
复现状态：稳定 — `r2-lib-and-rtl-2.mjs` Q4 直接调用 `isCriticRestrictedTarget(target, '/tmp/ws')`。

实测输出：
```json
{
  "drt_slug/final.md": true,
  "drt_slug/final/v1.md": true,
  "drt_slug/evidence/ev1.md": true,
  "drt_slug/question.md": false,
  "drt_slug/protocol.json": false,
  "drt_slug/delivered.json": false,
  "drt_slug/plan.md": false,
  "drt_slug/findings.md": false,
  "drt_slug/leads.md": false,
  "drt_slug/review/claims.json": false
}
```

## 根因（假设 → 已证）
已证：`guards/policy.ts` 第 136–140 行以黑名单列举 `/(?:^|\/)(?:final\.md|final\/[^/]+|evidence\/[^/]+)$/i`，未把 `question.md`、`protocol.json`、`delivered.json`、`plan.md`、`findings.md`、`leads.md` 及 `review/claims.json` 等非 Critic 产出文件纳入只读保护范围（对照 `presets/critic.patch.yml`：Critic 仅允许写 `review.md` / `review/readiness.json`）。

## 牵出的失败类
权限守卫采用不完整黑名单而非按角色只写白名单，新增关键文件（如 `protocol.json` / `delivered.json` / `review/claims.json`）后自动逃逸保护。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：对 `drt_<slug>/` 内目标把 Critic 收口为写白名单（仅允许 `review.md` 及 `review/readiness.json` / `review/verdicts-*.json`，或显式禁止 `question.md`/`protocol.json`/`delivered.json`/`plan.md`/`leads.md`/`findings.md`/`review/claims.json`）。

## 修复判据
1. `isCriticRestrictedTarget` 与真实 `tools.guard` 对上述文件全部阻断写入，同时放行 `review.md` 与 `review/readiness.json`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/guards/guards-effect.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-569：Critic 写入 question.md / protocol.json / delivered.json / findings.md / bare review.md 未被拦截"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/guards/guards-effect.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
