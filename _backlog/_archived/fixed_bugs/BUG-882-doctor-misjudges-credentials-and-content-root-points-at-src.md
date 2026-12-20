---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-882：`doctor` 对 0.3.0-rc.4 凭据/BOM 报假绿假红 + 源码态 `{{research_pack_root}}` 指向 `.../src`

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；doctor 凭据版本/权限/env 链、settings stripBom、content 源码态 PACK_ROOT；去向：none — 机械修复；审查：通过 — agent 自审，三 spec 22 passed）

## 抓法
读 `doctor/credentials-status.ts`、`doctor/doctor-core.ts` 的 `evaluateSettingsJson`、`content/index.ts` 的 `PACK_ROOT`，对照 vendor `credentials-local` 与 `app-boot`；用临时 node 脚本调 `credentialStatus` / `evaluateSettingsJson` / `content.apply`。

## 症状
- doctor 不查 `.credentials.yaml` `0600` 权限；对 `version:1` 顶层 `DEEPSEEK_API_KEY`（上游忽略）与崩启 `version:2` 报假绿；漏 `$DSH_HOME/.env`（上游会加载）；BOM `settings.json` 报假红。
- `content/index.ts` 源码执行时 `research_pack_root` = `.../packages/deep-research-pack/src`，`content/templates` 不存在（`12_PACK_ROOT: .../src TEMPLATES_EXISTS: false`）。

## 分诊与授权
- 严重级：P1 — 诊断误报假绿 / 假红；源码态的模板根变量指向错误目录。
- 表面 / 边界：doctor + content（`src/doctor`、`src/content`） / ② 行为
- DSH 不变量：fail-loud — doctor 必须对齐 vendor 的凭据加载链
- 触及面：pack 公共行为 — 诊断与内容注入
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`credentialStatus` / `evaluateSettingsJson` / `content.apply`）

```text
D5a_DOCTOR_FALSE_GREEN_CRED: {"ok":true,"source":"credentials",...}
D5b_DOCTOR_FALSE_RED_USER_ENV: {"ok":false,...}
D5c_DOCTOR_BOM: warning ... Unexpected token '﻿'
12_PACK_ROOT: .../packages/deep-research-pack/src TEMPLATES_EXISTS: false
```

## 根因（假设 → 已证）
doctor 手写 YAML / env 解析，未对齐 vendor 的加载链与权限要求；`PACK_ROOT` 的源码态回退缺失。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「诊断层自写 parser 与 vendor 加载链漂移」。

## 修法
doctor 对齐 vendor `credentials-local` 的加载链 / 权限；settings JSON 用 `stripBom`；content `PACK_ROOT` 区分构建 / 源码（像 `manualPathOf` 的回退）。

## 修复判据
上述四例正确；负控：正常凭据 / 设置通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；credentials-status / doctor-core / content-effect 三 spec BUG-882 项全过）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/doctor/credentials-status.ts", "packages/deep-research-pack/src/doctor/doctor-core.ts", "packages/deep-research-pack/src/content/index.ts", "tests/pack/scripts/credentials-status.spec.ts", "tests/pack/scripts/doctor-core.spec.ts", "tests/pack/content/content-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts tests/pack/scripts/doctor-core.spec.ts tests/pack/content/content-effect.spec.ts -t BUG-882", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/scripts/credentials-status.spec.ts tests/pack/scripts/doctor-core.spec.ts tests/pack/content/content-effect.spec.ts -t BUG-882", "exit": 0 },
  "guard": { "path": "tests/pack/scripts/doctor-core.spec.ts" }
}
```
