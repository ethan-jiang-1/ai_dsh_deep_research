---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-897：门③ witness 扫描只按 slug 绑定、不按 cwd/工作区——另一工作区同名 `drt_x` 的 lead HITL2 答复可给本 bundle 判 PASS

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；witness 按 workspaceRoot（header.cwd）绑定；gateBundle 传 workspaceRoot）

## 抓法

读 `checks/lib/shared/node-gate-session-gates.ts:177-183`（`isLeadLog` 不读 header.cwd）、`:242-253`（`boundSlugsOf` 只按 slug 归并）、`:334`（`boundSlugsOf(events).has(bare)`），与 294–297 行的绑定合同（「本 bundle **绑定 lead 会话**…别的 run 的会话…不构成见证」）；`runtime/classics-round2/parsegap-hunter/probe6.ts` 造 wsA 的 lead 会话（写过 `wsA/drt_x/question.md`、有 HITL2 ask + 定稿答复），对 **wsB 从未审批的 `drt_x`** 调 `hitl2RowGate`。

## 症状

wsA 的 lead 会话（header `cwd: wsA`）给 wsA 的 `drt_x` 做了 HITL2 定稿答复；对 wsB 的 `drt_x`（无任何答复、从未审批）调门③：

```text
boundSessions: [ 's1' ] replies: 1 latestReply label: 定稿（按现稿交付）(Recommended)
gate3 on workspace B (never approved there): {"status":"PASS","detail":"HITL2 事件链在场：最新 ask callId a1 选定「定稿（按现稿交付）(Recommended)」"}
```

门② 的 `portableBundlePath(hit.path, bundleDir)` 会因路径不在 wsB 内兜住跨工作区 present；门③ 的见证没有任何路径/工作区校验 → 同名 slug 跨工作区串证。

## 分诊与授权

- 严重级：P1 — 交付门③（HITL2 拍板）可被另一工作区同名 bundle 的旧答复误判 PASS（假绿）。
- 表面 / 边界：checks lib（`node-gate-session-gates.ts`） / ② 行为
- DSH 不变量：verify the world — 见证归属键必须含工作区（cwd × slug），不能只有 slug
- 触及面：门禁与验收合同 — 门②/③ witness
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe6.ts`

边界：② 行为（临时 sessions 根 + 临时 bundle）

## 根因（假设 → 已证）

已证：`scanWitnessLogs(sessionsRoot, slug)` 的绑定判据是 `boundSlugsOf(events).has(bare)`，只比 slug；`isLeadLog` 只认 `agentPreset`/`delegationDepth`，不读 `header.cwd`，`boundSlugsOf` 也不看写入路径的 cwd。门② 的 present 路径 containment 兜住了跨工作区，但门③ 的 reply 只有 callId 绑定 ask（同一会话内），没有任何 cwd 约束。这是 BUG-887（sidebar 的 `cwd+slug`）同族的剩余面。

## 牵出的失败类

- 同机制第 2 次（BUG-887 / BUG-876 的跨 run 重放类）｜处置：类修 — witness 归属键 = (workspaceRoot, slug)，`scanWitnessLogs` 接 workspace/cwd 过滤。

## 修法

`scanWitnessLogs`/`hitl2RowGate`/`presentGate` 接 workspace root（或从 bundleDir 推）：只采信 header.cwd 在该 workspace 内的 lead 会话（或写路径落在该 workspace 的 `drt_<slug>/`）；`boundSlugsOf` 保留带路径的写入事实用于过滤。

## 修复判据

wsA 的答复不得为 wsB 的同名 `drt_x` 判 PASS；wsA 自己的 `drt_x` 仍 PASS（正控）；header 无 cwd 的旧夹具按现状的兼容路径显式处理（不能默认全信）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/node-gate-witness.spec.ts BUG-897 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/node-gate-session-gates.ts",
    "checks/lib/gates/node-gate-core.ts",
    "tests/run/gates/node-gate-witness.spec.ts",
    "tests/run/gates/node-gate-helpers.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-witness.spec.ts -t BUG-897",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/node-gate-witness.spec.ts -t BUG-897",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/node-gate-witness.spec.ts"
  }
}
```
