---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-990：core-decoupling 对 ./domain 的 d.ts 闭包断言包在 if (existsSync) 里：lib 是 gitignored，没有 d.ts 时也照样去绿

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `tests/pack/contract/core-decoupling.spec.ts:260-267`：if (existsSync(domainDtsPath)) { ...@deepseek-ai/import 断言... }。PoC：`runtime/classics-round4/lead/poc-domain-dts-vacuous.sh`。

## 症状

把已构建的 packages/deep-research-pack/lib/types/domain.d.ts 临时移走（lib 被 gitignore）：vitest run tests/pack/contract/core-decoupling.spec.ts -t 'N15/N22' → 1 passed | 4 skipped、exit 0。

## 分诊与授权

- 严重级：P2 — 公开 ./domain 子路径的唯二约束（单文件、无 @deepseek-ai/* 泄漏）在缺少构建产物时静默不跑；fresh clone/无 build 场景下这个 gate 空转。
- 表面 / 边界：tests/pack/contract / ② 行为
- DSH 不变量：fail-loud — 公开类型入口缺席应是失败（或先做 build 的必需前置），不能静默跳过
- 触及面：门禁与验收合同 — `tests/pack/contract/core-decoupling.spec.ts:260-267`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `bash runtime/classics-round4/lead/poc-domain-dts-vacuous.sh  (临时移走并 trap 复原 d.ts)`

```text
Test Files  1 passed (1)
     Tests  1 passed | 4 skipped (5)
(above: exit status ignored — gate stays green without the d.ts)
```

## 根因（假设 → 已证）

已证：断言块被 if (existsSync(domainDtsPath)) { 包住（core-decoupling.spec.ts:260-267）；lib/ 是 gitignored，fresh checkout 没有该文件时块整段不执行，测试仍绿。

## 牵出的失败类

- 同机制第 1 次（C7 假绿 / 条件断言）｜处置：类修 — 把「文件缺席」改成显式失败（或用 assert 存在）。

## 修法

把 existsSync 条件换 assert.ok(existsSync(domainDtsPath), 'run pnpm build first')，或在该 test 的 suite 层先要求 build 产物存在；让缺 d.ts 时 rank 红。

## 修复判据

- 移走 d.ts 后该测试红（有明白提示先 build）。
- 有 d.ts 时闭包断言照常执行并绿。
- 其他 4 个跳过分支不影响。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/pack/contract/core-decoupling.spec.ts` 的 BUG-990 用例红→绿）

```json fix-evidence
{
  "changes": [
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "bash runtime/classics-round4/fixes/poc-990-gate.sh",
    "exit": 1,
    "output": "FALSE GREEN: BUG-990 test passed with domain.d.ts hidden"
  },
  "green": {
    "command": "bash runtime/classics-round4/fixes/poc-990-gate.sh",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
