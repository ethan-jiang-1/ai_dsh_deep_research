---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1239：present 守卫对历史 v2 PASS 无断代豁免：pre-contract 的 bundle 被拒，与门 A / hitl-answer 的 PRE-CONTRACT 口径冲突

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）

## 抓法
contract 定向：读 `docs` 断代合同 + 同一判据的三个消费者对比（`node-gate` / `hitl-answer` / `guards`），
再用 `validatePresentGuard` 构造临时 bundle 直接调用验证（脚本 `runtime/story-e2e-round2/probe-08-readiness-v2-present.ts`）。

## 症状
一个历史（`run.md` `created: 2026-12-20`）的 bundle，`review/readiness.json` 为 v2 `PASS`（v3 内容哈希绑定契约日
= 2026-12-26 之前），调用 `present` 被守卫拒：

```
[guard:present-prereq] 交付前置未满足，拒绝 present：review/readiness.json 为未绑定内容哈希的 v2 声明——
新 run 须由 Critic 调用 review_submit_readiness 签发 v3 声明以绑定 final/v1.md SHA-256；…
```

同一份 v2 PASS 在其它两个消费者均放行：
- `node-gate` 的 `deliveryGate`：`isPreReadinessBindingContract(bundleDir)` → `PRE-CONTRACT`（`checks/lib/gates/node-gate-delivery-gate.ts:114-133`）；
- `tools/channel/hitl-answer.ts:259` 显式排除 `legacy_unbound`；
- `mcp` 只看 v3（v2 豁免）。
→ 一个跨契约日仍在飞的历史 run：门 A 判可交付，guard 拦 present，用户无路可走。

## 分诊与授权
- 严重级：P1 — 门与门之间口径冲突，历史在飞 run 的交付被确定的假红挡住。
- 表面 / 边界：pack guards / ① 判据核（`validateSingleBundlePresent` 直接调用）
- DSH 不变量：fail-loud（此处是误报，不是静默）
- 触及面：pack 公共行为（present 守卫） — 同 commit 的 node-gate/hitl-answer 都已断代
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定 — `node --import tsx/esm runtime/story-e2e-round2/probe-08-readiness-v2-present.ts`
边界：① 判据核 — `validatePresentGuard({ args, cwd, workspaceRoot, io })` 真盘临时 bundle（非 mock）。
最小输入：`drt_old/` 有 `question.md` standard、`final.md`、`final/v1.md`、`final/readable-v1.md`
（`对应 canonical: final/v1.md` + `以 canonical 为准`）、`review.md` PASS 判定行、`review/readiness.json`
= `{"version":2,"readiness":"PASS",...}`、`run.md` `created: 2026-12-20`（< `READINESS_BINDING_CONTRACT_DATE`）。
输出：`review/readiness.json 为未绑定内容哈希的 v2 声明——…`（其余检查项全过）。
`probe-08` 实测输出（同一条 message 里还报 `question.md §Decisions 缺 HITL2` 是临时夹具未补的项，不影响本条主诉）。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts` 的 `validateSingleBundlePresent` 在 `readinessOfSources(...).pass === true`
后无条件调 `verifyReadinessFinalBinding(...)`（约 734-746 行），只判断 `!binding.ok → missing.push(binding.detail)`，
**没有**像 `checks/lib/gates/node-gate-delivery-gate.ts:114-133` 那样对 `legacy_unbound` 走
`isPreReadinessBindingContract(bundleDir)` 断代；policy.ts 全文无 `READINESS_BINDING_CONTRACT_DATE` 引用。
对照 `git show 30735b71^:…/policy.ts`：旧版仅判 `readinessOfSources(...).pass !== true` → v2 PASS 原本通过。
根因证据：源码路径 + probe-08 直调实测 + 三消费者断代码对照。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「同一判据多消费者，契约日断代只落了一两家」。
- 同一类：`isPreReadinessBindingContract` 只被 node-gate 调；guard 的 `verifyReadinessFinalBinding` 调用点没有拿到 bundle 断代日期。
- 横切方向：其它 `date`-gated 契约（TOPICS/PLAN 契约日）是否也在 guards 侧遗漏。

## 修法
让 `validateSingleBundlePresent` 把 `legacy_unbound` 交给与门 A 同一的断代函数
（`isPreReadinessBindingContract(bundleDir, …)`，或注入相当于 `epochDateOf` 的 `bundleEpoch`），
只在「非 pre-contract」才报红；**v3 失配永不豁免**。不要用放宽 `verifyReadinessFinalBinding` 的办法
（那会拆掉 v3 的 binding 核）。

## 修复判据
- pre-contract（`run.md created` < 2026-12-26）的 v2 PASS：present 放行（与门 A PRE-CONTRACT 同判）；
- 契约日后的 v2 PASS：present 拒（同现状，不倒退）；
- v3 hash/version 失配：任何日期都拒；
- 邻接变体：无 run.md 的历史场按同一 `epochDateOf` 回退，不能一刀切为「不等于 pre」。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；复核补洞：`hitl-answer` 的 legacy_unbound 也走同一 PRE-CONTRACT 断代。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/host/bundle-date.ts",
    "checks/lib/gates/schema-scan-core.ts",
    "checks/lib/shared/node-gate-contracts.ts",
    "tools/channel/hitl-answer.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1239 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
