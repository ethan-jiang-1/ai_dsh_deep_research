---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1116：provenance 孤儿记录将 MAJOR 降级为 INFO、裸 JSON.parse 拒合法 BOM 且放行空/javascript URL

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 门禁反审（`provenance.ts` × `evidence-audit-core.ts`）。

## 症状

当 `evidence/<id>.md` 不存在时，孤儿 `provenance/<id>.json` 未置 `valid=false` 且仍入 `records`，使 `evidence-audit-core:426` 将「语料窗零命中」从 `MAJOR` 降为 `INFO`；另裸 `JSON.parse` 拒合法 BOM、未防重复键、放行 `""` 与 `javascript:` URL。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（checks/lib/gates/provenance.ts:44-55,92-95 · evidence-audit-core.ts:426-429） / ② 行为
- DSH 不变量：fail-loud — 孤儿或伪造 provenance 不得削弱审计告警等级
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：孤儿分支遗漏 `valid = false` 且未跳过 `records.set`；未用 `parseStrictJson` 与 URL scheme 校验。

## 牵出的失败类

同机制第 2 次（BUG-1004 残留）｜处置：类修。

## 修法

孤儿记录置 `valid = false` 且不入有效 `records`；接入 `parseStrictJson` 与 `lstatSync`；校验 `rec.url` 为非空 `http:`/`https:` URL。

## 修复判据

- 孤儿 provenance 不再把 `MAJOR` 降级成 `INFO`；BOM 合法 JSON 正常解析；重复键与 `javascript:` URL 判无效。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/provenance.ts",
    "tests/run/gates/provenance.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1116\" tests/run/gates/provenance.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1116：孤儿 provenance 不得进入有效 records (true !== false)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1116\" tests/run/gates/provenance.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/provenance.spec.ts"
  }
}
```
