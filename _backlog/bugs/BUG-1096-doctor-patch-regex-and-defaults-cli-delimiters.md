---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1096：doctor expectedPackRowsOf 未锚定且吞双引号；defaults 命令仅认空格并允许重复/超大 revision

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 解析边缘审计。

## 症状

`expectedPackRowsOf` 匹配注释行 `# name: dsh-deep-research-pack-old` 且在双引号场景把 `"` 吃进名称；`/research-defaults` 在 `set\t...` / `unset\t...` 时报错，重复 `revision=1 revision=2` 静默取末值，超大 `revision` 丢精度。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack doctor/defaults（doctor-core.ts:77 · defaults/command.ts:142,154,284） / ② 行为
- DSH 不变量：fail-loud — 解析边界不得因引号/空白/重复 token 产生歧义
- 触及面：doctor / defaults CLI
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：正则缺行首锚定与双引号剥除；命令拆词写死字面空格；`revisionToken` 无重复检查与 `Number.isSafeInteger` 校验。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

`expectedPackRowsOf` 锚定行首非注释并支持单/双引号；`runDefaultsCommand` 用 `/\s+/` 拆动词，`revisionToken` 拒绝重复与非安全整数。

## 修复判据

- 注释行不被提取、双引号名正确去引号；`set\t{...}` 正常执行、重复/超大 `revision=` 报错。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "packages/deep-research-pack/src/defaults/command.ts",
    "tests/pack/scripts/doctor-core.spec.ts",
    "tests/pack/defaults/defaults-command.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/doctor-core.spec.ts -t \"BUG-1096\"",
    "exit": 1,
    "output": "expectedPackRowsOf / defaults delimiters failed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/doctor-core.spec.ts -t \"BUG-1096\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/defaults-command.spec.ts"
  }
}
```
