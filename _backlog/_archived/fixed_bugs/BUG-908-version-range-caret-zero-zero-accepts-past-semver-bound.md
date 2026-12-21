---
status: 已修
severity: P1
opened: 2026-12-21
source: toolchain
---

# BUG-908：`satisfiesVersion` 的 caret 对 `^0.0.x` 只比 minor 不比 patch——`^0.0.3` 错误接受 `0.0.4`/`0.0.9`

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；caret ^0.0.x 同 patch（拒 0.0.4/0.0.9））

## 抓法

读 `packages/deep-research-pack/src/lib/shared/version-range.ts:60-65` 的 `^` 分支（`target.nums[0] === 0 ? v.nums[0]===0 && v.nums[1]===target.nums[1] : ...`）；SemVer caret 规则 `^0.0.3 := >=0.0.3 <0.0.4`；临时 node 直调 `satisfiesVersion` 并与 semver@7.8.6 对照。

## 症状

`satisfiesVersion('0.0.4','^0.0.3') === true`、`satisfiesVersion('0.0.9','^0.0.3') === true`（semver 应为 false）。该 helper 被 `doctor/profile-read.ts:127,151`、`checks/smoke/release.entry.ts:387`、`checks/verify/gates/b-pack.ts:131` 的 engines.dsh 版本约束消费 → 版本门可能接受超出 caret 上界的 DSH。

## 分诊与授权

- 严重级：P1 — 版本范围判据错：caret 上界被放宽（`^0.0.x` 家族），版本兼容门可能假绿。
- 表面 / 边界：pack lib（`src/lib/shared/version-range.ts`） / ② 行为
- DSH 不变量：fail-loud — 版本范围语义按 SemVer
- 触及面：pack 公共行为 — doctor / release 的 engines 判据
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm -e "…satisfiesVersion('0.0.4','^0.0.3')…"`

边界：② 行为（纯函数直调）

```text
0.0.4 ^0.0.3 => true | 0.0.9 => true
```

## 根因（假设 → 已证）

已证：caret 分支在 `nums[0]===0` 时只比较 `v.nums[1] === target.nums[1]`，没有在 `target.nums[1]===0` 时再比 patch。`^0.0.3` 应只接受 `0.0.3`（同 patch）。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修 + 补 `^0.0.x` / `^0.x.y` / `^x.y.z` 的 SemVer 对照表用例。

## 修法

`^` 分支：若 `target.nums[0] === 0`：若 `target.nums[1] === 0` → `v[0]===0 && v[1]===0 && v[2]===target[2]`；否则 `v[0]===0 && v[1]===target[1]`；否则 `v[0]===target[0]`。

## 修复判据

`^0.0.3` 拒绝 `0.0.4`/`0.0.9`、接受 `0.0.3`；`^0.1.2` 接受 `0.1.9` 拒 `0.2.0`；`^1.2.3` 接受 `1.9.0` 拒 `2.0.0`（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/pack/scripts/version-range.spec.ts BUG-908 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/version-range.ts",
    "tests/pack/scripts/version-range.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/scripts/version-range.spec.ts -t BUG-908",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/scripts/version-range.spec.ts -t BUG-908",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/version-range.spec.ts"
  }
}
```
