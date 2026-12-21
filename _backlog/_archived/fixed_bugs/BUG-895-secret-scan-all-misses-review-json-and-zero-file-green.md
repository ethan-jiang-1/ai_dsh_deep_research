---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-895：`secret-scan --all` 从不枚举 `review/*.json`（claims/readiness/verdicts），且 0 文件时仍 exit 0「干净」

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；secret-scan --all 递归全 bundle（含 review/*.json）+ 0 文件 fail-loud）

## 抓法

读 `checks/lib/shared/secret-scan.ts:74-105`：`PROCESS_FILES` 只有 8 个顶层 md，`--all` 只再加 `evidence/` 与 `provenance/` 两个目录，**没有 review/**；`evaluateSecretScan` 在 `fileCount===0` 时仍返回 exitCode 0。`runtime/classics-round2/parsegap-hunter/probe4.ts` 建只含 `review/claims.json`、`review/readiness.json`、`review/verdicts-r1.json` 的 bundle，内容含 `sk-proj-…`。

## 症状

`collectSecretScanFiles(dir, { all: true })` → `[]`（0 文件）；`evaluateSecretScan(dir, {all:true})` → `exitCode: 0, findings: 0, summary: 'secret-scan: 干净（0 个文件，含证据）'`。即 `--all` 扫描面漏掉 review 的 claim/verdict 工件（`review.md` 在 PROCESS_FILES，但 `review/claims.json`、`review/readiness.json`、`review/verdicts-r*.json` 不在任何 walk 里），高置信凭据原样通过。同时 0 文件算绿，违反 `checks/AGENTS.md` 的「扫到 0 个文件必须判红（防空语料）」。

## 分诊与授权

- 严重级：P1 — 凭据扫描的 `--all` 面有确定缺口 + 空语料假绿。
- 表面 / 边界：checks lib（`secret-scan.ts`） / ② 行为
- DSH 不变量：fail-loud — 扫描到 0 文件不得报「干净」
- 触及面：门禁与验收合同 — secret-scan
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe4.ts`

边界：② 行为（临时 bundle + `collectSecretScanFiles` / `evaluateSecretScan`）

```text
all files: []
all=true exit: 0 findings: 0 secret-scan: 干净（0 个文件，含证据）
default exit: 0 findings: 0
```

## 根因（假设 → 已证）

已证：`collectSecretScanFiles` 的 `--all` 分支只枚举 `PROCESS_FILES` + `evidence` + `provenance`，没有递归 `review/`（也没有 `plan/`、`protocol/`、`waves/`）；`evaluateSecretScan` 没有 `fileCount===0 → exit 1` 的防空语料分支。BUG-868 的 final 递归修复没有覆盖目录面。

## 牵出的失败类

- 同机制第 2 次（BUG-868 同族：secret-scan 的面不全）｜处置：类修 — 目录面用「walk 所有文本文件」而不是手抄清单；0 文件 fail-loud。

## 修法

`--all` 枚举走 bundle 递归（或至少 `review/**` 的 .json/.md，含 `claims.json`/`readiness.json`/`verdicts-r*.json`/`verdict-audit-r*.md`）；`fileCount === 0` 时 `exitCode 1` 并报「扫描面为空」。补含凭据的 review json 负控。

## 修复判据

`--all` 扫描包含 `review/claims.json` 等并命中 `sk-proj-…`（exit 1）；空 bundle 的 `--all` 不再 exit 0 说干净；`default` 面（不含 review json）仍按原契约。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/shared/secret-scan.spec.ts BUG-895 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/secret-scan.ts",
    "tests/run/shared/secret-scan.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/shared/secret-scan.spec.ts -t BUG-895",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/shared/secret-scan.spec.ts -t BUG-895",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/secret-scan.spec.ts"
  }
}
```
