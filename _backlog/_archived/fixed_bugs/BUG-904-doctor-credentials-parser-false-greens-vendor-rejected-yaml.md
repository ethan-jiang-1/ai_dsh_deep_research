---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-904：doctor 的手写凭据解析器仍把 vendor 会拒绝的 YAML 判绿——重复键 / 非字符串标量 / 带额外键的平面布局

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；doctor 凭据判据对齐 vendor：重复键 / refs 非字符串标量 / 不可迁移平面布局 → invalid）

## 抓法

读 `packages/deep-research-pack/src/doctor/credentials-status.ts:107-121` 的 `credentialValueProblem`（自写行解析 `topLevelScalar` / `refsScalar`）；合同 = `docs/contracts/run-forms.md:58`「doctor 凭据口径 = DSH credentials-local 实际加载链」；`runtime/classics-round2/ui-toolchain-hunter/cred-flat-poc.mts` 对同一 YAML 同时调 doctor 与 vendor `parseCredentialsDocument` / `renderFlatLayoutMigration`。

## 症状

| 输入 | doctor | vendor |
|---|---|---|
| 重复键 | ok | THROW DUPLICATE_KEY |
| `refs:\n  DEEPSEEK_API_KEY: 123` | ok | THROW must be a string |
| 平面 `DEEPSEEK_API_KEY: sk-ok` + `other: {a: 1}` | ok | THROW pre-release flat layout（migrator 拒绝） |
| 控制 `DEEPSEEK_API_KEY: sk-ok` | ok | ok |

即 doctor 报凭据就绪、DSH 真启动时 vendor 抛错 → 假绿。

## 分诊与授权

- 严重级：P1 — doctor 对凭据加载链的判断与 vendor 真值相反（启动会崩，doctor 说没问题）。
- 表面 / 边界：pack doctor（`src/doctor/credentials-status.ts`） / ② 行为
- DSH 不变量：verify the world — 以 vendor `parseCredentialsDocument` 为 oracle，不手写影子解析器
- 触及面：pack 公共行为 — doctor / 安装诊断
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/ui-toolchain-hunter/cred-flat-poc.mts`

边界：② 行为（临时 home + doctor 判据 vs vendor parser）

## 根因（假设 → 已证）

已证：BUG-882 修了 0600/version/.env 链/BOM，但 `credentialValueProblem` 仍是手写行解析：不查重复键、不查 YAML 标量类型、不校验平面布局是否可被 migrator 接受。vendor `parseCredentialsDocument` 会抛这些错。

## 牵出的失败类

- 同机制第 2 次（BUG-882 的 doctor↔vendor parity 未做完）｜处置：类修 — 直接调用 vendor `parseCredentialsDocument`（+ `renderFlatLayoutMigration`）作 oracle。

## 修法

doctor 判据改为调用 vendor 的 `parseCredentialsDocument` / `renderFlatLayoutMigration`（或复刻其重复键/字符串标量/布局规则），不再自写行解析；补上表的四行负控。

## 修复判据

重复键、refs 非字符串、平面带额外 map → doctor 判 invalid（与 vendor 同判）；合法 flat / refs → ok（正控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/pack/scripts/credentials-status.spec.ts BUG-904 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/credentials-status.ts",
    "tests/pack/scripts/credentials-status.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts -t BUG-904",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts -t BUG-904",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/credentials-status.spec.ts"
  }
}
```
