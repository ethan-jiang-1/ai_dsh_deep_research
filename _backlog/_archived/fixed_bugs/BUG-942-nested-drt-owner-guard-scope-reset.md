---
status: 已修
severity: P2
opened: 2026-12-21
source: audit
---

# BUG-942：guards 的 owner/critic 作用域被嵌套 `drt_*` 目录重置——`drt_demo/final/drt_notes/v1.md` 对非 lead 变成可写（BUG-859 修复的反向洞）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/guards/policy.ts:313-320`：`bundleRelativeOf()` 取**最后一个** `drt_*` 段之后的
tail；`:383-398` `artifactOwnerRestriction()` 只比较该 tail 与 `LEAD_OWNED_DELIVERY_REL_RE`（`:322`）；`:371-382`
`isCriticRestrictedTarget()` 同样只比 tail。PoC
`node --import tsx/esm runtime/classics-round3/content-guards/poc-nested-drt-owner-bypass.ts`。

## 症状

```text
control  worker->drt_demo/final/v1.md      : {"owner":"lead","rel":"final/v1.md"}
nested   worker->drt_demo/final/drt_notes/v1.md: null
critic control evidence/e1.md restricted : true
critic nested evidence/drt_notes/review.md restricted: false
VERDICT BYPASS: non-lead write into final/** allowed
```

非 lead worker 可以写 `drt_demo/final/drt_notes/v1.md`（在 lead-owned `final/**` 内），guard 返回 null（允许）；
critic 可写 `drt_demo/evidence/drt_notes/review.md`（`isCriticRestrictedTarget` false）。同名但无嵌套 `drt_*`
的 control 路径被正确拦。

## 分诊与授权

- 严重级：P2 — 写边界被绕过（非 lead 写入 lead-owned final/**、critic 写 evidence 非白名单路径）；绕过的路径
  暂未被交付门当作交付物消费，未证到交付假绿。
- 表面 / 边界：pack lib（guards/policy.ts） / ② 行为
- DSH 不变量：fail-loud — owner 限制不能因目录名含 `drt_` 被重置
- 触及面：pack 公共行为 — guards 写边界
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/content-guards/poc-nested-drt-owner-bypass.ts`

边界：② 行为（纯函数直调）

```text
nested worker->drt_demo/final/drt_notes/v1.md : null
critic nested evidence/drt_notes/review.md restricted: false
```

## 根因（假设 → 已证）

已证：BUG-859 把祖先 `drt_*` 的漂移修成「从右往左找最后一个 `drt_*` 段」，任何位于受保护目录内部、名字为
`drt_*` 的目录就变成新的「bundle root」：guard 看到的 rel 变成 `v1.md` / `review.md`，不在 owner/restricted
集合里 → 放行。guard 从不把「cwd 下第一个 drt_* 段」的真实 bundle root 与门的 bundle root 对账。

## 牵出的失败类

- 同机制第 2 次（BUG-859 的 `drt_*` 作用域类，反向嵌套）｜处置：类修 — bundle root 取 workspace 相对路径的
  第一个 `drt_*` 段（或 canonical slug），并让 `final/**` 匹配整段 tail 而不是 last-drt 之后的后缀。

## 修法

`bundleRelativeOf` 从首个 `drt_*` 段（cwd 之下）起算；或校验最后一个 `drt_*` 段就是 bundle root；给嵌套
`drt_*`（final/ 与 evidence/ 内）补回归。

## 修复判据

- `drt_demo/final/drt_notes/v1.md` 对非 lead 仍判 lead-owned；critic 嵌套路径仍受限。
- 原 control 路径不变（负控）。
- BUG-859 的祖先 `drt_*` 正例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/guards/guards-effect.spec.ts` BUG-942 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-942",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-942",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
