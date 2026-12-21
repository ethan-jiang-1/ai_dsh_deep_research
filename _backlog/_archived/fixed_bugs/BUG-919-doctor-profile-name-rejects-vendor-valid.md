---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-919：doctor 的 validateProfileName 比 vendor 严——合法 profile 名（含空格/中文/_ 开头）直接 exit 2，且反向接受 node_modules

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/doctor/profile-read.ts:48-50` 的 `/^[a-z0-9][a-z0-9._-]*$/i` 与
`doctor/cli.ts:78-82`（失败即 exit 2）；对照 vendor `vendor/dsh/packages/boot/app-boot/src/profile.ts:195-204`
的 `resolveProfileDir`（只拒空、含 `/` 或 `\`、`.`、`..`、`node_modules`）。PoC
`runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`（case 2）与 `doctor-entry.ts --profile 'research 2'`。

## 症状

```text
doctor exit=2 stderr=doctor: --profile 非法名称 "research 2"
CONFIRMED — doctor exits 2 on a name vendor resolveProfileDir accepts
```

`research 2`、`研究`、`_work`、`-x`、`.hidden` 都被 doctor 拒绝，但 vendor 接受；反向 doctor 正则接受
`node_modules`，vendor 拒绝。

## 分诊与授权

- 严重级：P2 — 对合法 profile 名 doctor 直接 exit 2，用户无法诊断；反向可能接受 vendor 不接受的路径名。
- 表面 / 边界：pack lib（doctor/profile-read.ts） / ② 行为
- DSH 不变量：fail-loud — 机制权威是 vendor 的 profile 解析，pack 不应更窄/更宽
- 触及面：pack 公共行为 — doctor profile 名校验
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`

边界：② 行为（spawn doctor + 读 vendor `resolveProfileDir`）

```text
doctor exit=2 stderr=doctor: --profile 非法名称 "research 2"
```

## 根因（假设 → 已证）

已证：doctor 自写的 ASCII alnum-first 正则比 vendor 的 `resolveProfileDir` 严；vendor 只禁路径分隔符与
`.`/`..`/`node_modules`。`profileDirectory` 使用同一校验，可能拒绝合法 profile 目录。

## 牵出的失败类

- 同机制第 1 次（profile 名校验与 vendor 分叉）｜处置：类修 — 移植 vendor 的校验规则为唯一判据。

## 修法

doctor 使用与 vendor `resolveProfileDir` 同构的判据（或直接调用 vendor 原语）；拒空、`/`、`\`、`.`、`..`、
`node_modules`，其余允许。

## 修复判据

- `research 2` / `研究` / `_work` → doctor 不因名称 exit 2（继续正常诊断）。
- `..` / `a/b` / `node_modules` → 仍拒绝（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/scripts/doctor-cli.spec.ts` BUG-919 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/profile-read.ts",
    "tests/pack/scripts/doctor-cli.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-919",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-919",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/doctor-cli.spec.ts"
  }
}
```
