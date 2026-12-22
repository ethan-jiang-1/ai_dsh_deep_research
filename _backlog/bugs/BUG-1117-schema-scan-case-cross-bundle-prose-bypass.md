---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1117：schema-scan-core 忽略小写指令文件名、漏扫 `](../drt_...)`、漏 `file:///Users/...`，且散文误过 readiness 检查

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.05 正则边界探针。

## 症状

`INSTRUCTION_FILES` 大小写敏感放过 macOS `agents.md`/`claude.md`；跨 bundle 正则漏掉 `[` `(` `"` `\`` 前缀；`ABS_PATH_RE` 漏 `file:///Users/...`；未锚定 `hasReadinessVerdict` 命中 `"We have not achieved readiness to PASS yet"`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（checks/lib/gates/schema-scan-core.ts:149,173,190,204,263-267,313） / ② 行为
- DSH 不变量：fail-loud — hygiene 与 readiness 判据不得被大小写、标点前缀或否定散文绕过
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：集合未小写归一、正则边界字符集不全、`hasReadinessVerdict` 未复用 `readinessOfSources`。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

指令文件名小写归一比较；跨 bundle 正则扩展前导边界并复用 `path-hygiene`；`hasReadinessVerdict` 改用结构化声明或锚定 verdict 行。

## 修复判据

- `agents.md`、`](../drt_other/final.md)`、`file:///Users/a/b` 均命中；否定散文不再通过 `hasReadinessVerdict`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/schema-scan-core.ts",
    "tests/run/gates/schema-scan.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1117\" tests/run/gates/schema-scan.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1117：应拦截 file:///Users/ (false !== true)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1117\" tests/run/gates/schema-scan.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/schema-scan.spec.ts"
  }
}
```
