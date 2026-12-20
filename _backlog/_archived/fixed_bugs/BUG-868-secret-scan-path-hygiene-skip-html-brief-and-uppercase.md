---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-868：`secret-scan`/`path-hygiene`/`schema-scan` 漏扫 `final/*.html`、`final/brief*.json` 与 `.MD`

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；secret-scan final 递归、path-hygiene 扩 html、hygieneOf final 文本/OPS 相对路径/全角冒号；去向：none — 机械修复；审查：通过 — agent 自审，三 spec 57 passed）

## 抓法
读 `checks/lib/shared/secret-scan.ts` 的 `collectSecretScanFiles`（只 final/*.md）、`checks/run-gates/path-hygiene.ts` 的 `TEXT_EXT` 与 `checks/lib/gates/schema-scan-core.ts` 的 `hygieneOf`；用临时 bundle 写入含 `sk-...` 和 `/Users/alice/...` 的 `final/report.html`、`final/brief.json`、`final/NOTES.MD`，跑 `secret-scan.ts` 与 `path-hygiene.ts` CLI 观察 exit 0。

## 症状
正式交付物 `final/*.html`、`final/brief*.json` 与 `.MD` 都不在 secret-scan / path-hygiene / schema-scan 的扫描面；`hygieneOf` 还按 basename `OPS_ARTIFACTS.has(ent.name)` 跳过子目录同名件，且只认 ASCII `[来源:]`。

## 分诊与授权
- 严重级：P1 — 凭据 / 本机路径可随正式交付物漏出。
- 表面 / 边界：run gates（`checks/lib/shared` + `checks/run-gates`） / ② 行为
- DSH 不变量：fail-loud — 交付物卫生门不得按后缀漏面
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 bundle + CLI
边界：② 行为（`secret-scan.ts` / `path-hygiene.ts`）

```text
6_CLI_SECRET_EXIT: 0 secret-scan: 干净（0 个文件，交付物面）
6_CLI_HYGIENE_EXIT: 0 path-hygiene: 干净（3 个文件）
```

## 根因（假设 → 已证）
扫描面枚举只列 `.md` / 固定 ext 白名单，大小写敏感且不递归 `final/` 全文件；`OPS_ARTIFACTS` 按 basename 判。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「交付物面按后缀白名单漏掉 HTML / JSON / 大写后缀」。

## 修法
交付物扫描面补齐 `final/**` 所有文本 / HTML / JSON（含大小写不敏感后缀）；`hygieneOf` 用相对路径匹配 `OPS_ARTIFACTS`、支持全角 / 英文引用。

## 修复判据
上述三文件被扫到并红；负控：正常 `final/*.md` 通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`secret-scan.spec.ts` / `path-hygiene.spec.ts` / `schema-scan.spec.ts` 57 passed）

```json fix-evidence
{
  "changes": ["checks/lib/shared/secret-scan.ts", "checks/lib/shared/path-hygiene.ts", "checks/run-gates/path-hygiene.ts", "checks/lib/gates/schema-scan-core.ts", "tests/run/shared/secret-scan.spec.ts", "tests/run/gates/path-hygiene.spec.ts", "tests/run/gates/schema-scan.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/shared/secret-scan.spec.ts tests/run/gates/path-hygiene.spec.ts tests/run/gates/schema-scan.spec.ts -t BUG-868", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/shared/secret-scan.spec.ts tests/run/gates/path-hygiene.spec.ts tests/run/gates/schema-scan.spec.ts -t BUG-868", "exit": 0 },
  "guard": { "path": "tests/run/gates/schema-scan.spec.ts" }
}
```
