---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-921：satisfiesVersion 把 `>= 0.3.0`（运算符后空格）与带 `+build` 的合法 semver 判 false

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/shared/version-range.ts:7`（VERSION 正则无 `+build`）与 `:79-87`
（按空白切 token，再把 `>=` 当独立 token 解析）。PoC
`runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`（case 4）直接调真实 `satisfiesVersion`。

## 症状

```text
satisfiesVersion('0.3.0', '>= 0.3.0') = false   (npm semver: true)
satisfiesVersion('0.3.0+build.1', '>=0.3.0') = false   (npm semver: true)
control satisfiesVersion('0.3.0', '>=0.3.0') = true
```

运算符与版本间有空格、或版本带 `+build` 元数据时，合法兼容版本被拒。doctor 的 engines.dsh / engines.node 判据
（以及任何调用 satisfiesVersion 的地方）会因此 FAIL。

## 分诊与授权

- 严重级：P2 — engines 范围判据假红（安装诊断误报），常见 npm semver 写法触发。
- 表面 / 边界：pack lib（lib/shared/version-range.ts） / ② 行为
- DSH 不变量：不适用（纯函数边界）
- 触及面：pack 公共行为 — `satisfiesVersion`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`

边界：② 行为（纯函数）

```text
satisfiesVersion('0.3.0', '>= 0.3.0') = false
satisfiesVersion('0.3.0+build.1', '>=0.3.0') = false
```

## 根因（假设 → 已证）

已证：先按 `/\s+/` 切 token，`>=` 成为独立 token → `op='>'`, target `'='` → `parseVersion('=') === null` → false；
`VERSION` 正则末尾没有 build metadata 组，`0.3.0+build.1` 整体解析失败。与 BUG-908（`^0.0.x` caret 边界）不同。

## 牵出的失败类

- 同机制第 2 次（version-range 语法边界，前次 BUG-908）｜处置：类修 — 用 comparator-aware 分词，parseVersion
  忽略 `+build`，并补 npm semver 语法表负控。

## 修法

先合并「独立比较符 token + 下一 token」再解析；`parseVersion` 在比较前剥离 `+...` build metadata（或正则补组）。

## 修复判据

- `>= 0.3.0`、`0.3.0+build.1` 对应组合 → true。
- `>=0.4.0` 对 0.3.0 → false（负控）。
- BUG-908 的 `^0.0.x` 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/scripts/version-range.spec.ts` BUG-921 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/shared/version-range.ts",
    "tests/pack/scripts/version-range.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/version-range.spec.ts -t BUG-921",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/version-range.spec.ts -t BUG-921",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/version-range.spec.ts"
  }
}
```
