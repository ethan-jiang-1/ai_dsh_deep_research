---
status: 已修
severity: P1
opened: 2026-12-27
source: audit
---

# BUG-1268：readiness v2 legacy 断代信任可编辑 run.md created，日期回拨可跳过 v3 哈希绑定

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 审计修复，审查：独立子代理，去向：none — 审计修复）

## 抓法

`isPreReadinessBindingContract` 走 `epochDateOf(bundleDir)` → `createdDateOf(run.md)`；
`run.md` 是 Lead 可用通用写工具编辑的文件。`schema:2` 不阻止该路径。

## 症状

schema:2 新 run 把 `created` 回拨到 2026-12-26 前，旧 v2 PASS 即可被 `present` 与
`deliveryGate` 当作 PRE-CONTRACT 放行，跳过 v3 `finalSha256` 内容绑定；Critic PASS 后
改 final 仍可能交付。与 2026-12-14 已修的“created 回拨让 verdict/protocol 门不适用”
属同一根因。

## 分诊与授权

- 严重级：P1 — 内容哈希绑定可被可编辑元数据绕过，交付终稿可信度失效。
- 表面 / 边界：pack host / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为（present / node-gate）
- 授权：用户 2026-12-27 直派“set up goal 补 gap”；P1 自授权

## 复现

只读内存 IO 探针：schema:2 v2 PASS、`created: 2026-12-20` → 旧逻辑 present 放行；
`created: 2026-12-27` → 拒绝。修复后改为看交付文件 mtime，created 回拨不再改变判定。

## 根因

legacy 豁免使用可写 run.md 的 `created`，没有使用工具写面无法直接回拨的交付事实；
该假设曾在其他门的 created 回拨修复中被淘汰，但 readiness 新豁免未复用结论。

## 修法

`isPreReadinessBindingContract` 改为 `deliveryDate(bundleDir)`（final.md mtime 族），
保留测试用 `asOf` 注入；`created` 不再作为豁免凭据。历史 schema:2 v2 且 final mtime
早于契约日的 bundle 仍兼容。

## 修复判据

created 写旧日期但 final mtime 在契约日后 → present/deliveryGate 拒绝；final mtime
在契约日前 → 历史 v2 仍 PRE-CONTRACT；v3 哈希失配永远拒绝；不新增 prompt-only 规则。

## 修复落地（2026-12-27）

审查：独立子代理 — 代码/测试/台账复核；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/host/bundle-date.ts",
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/run/gates/node-gate-delivery.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-27-delivery-claim-coverage-and-readiness-legacy-date.md",
    "notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md",
    "docs/contracts/data-model.md"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/run/gates/node-gate-delivery.spec.ts -t 'BUG-1239|M1.1 deliveryGate' --reporter=dot",
    "exit": 1,
    "output": "Test Files 2 failed (2); Tests 2 failed | 109 skipped (111) — 恢复 created/epoch 断代后 mtime 晚于契约日的 v2 PASS 仍放行"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/run/gates/node-gate-delivery.spec.ts -t 'BUG-1239|M1.1 deliveryGate' --reporter=dot",
    "exit": 0,
    "output": "Test Files 2 passed (2); Tests 2 passed | 109 skipped (111)"
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
