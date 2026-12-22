---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1089：doctor credentials-status 对 BOM 版 version:1 误报 FAIL、漏认 YAML flow map refs、尾反斜杠断引号

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-51 Ch.04 跨实现对比（`credentials-status.ts` vs vendor `credentials-local`）。

## 症状

合法 `\uFEFFversion: 1` `.credentials.yaml` 被误判缺 `version:1`；合法 flow map `refs: { DEEPSEEK_API_KEY: "sk-1" }` 漏检假阴性；`stripInlineHash` 未计连续反斜杠导致 `"sk-a\\" # comment` 吞掉注释。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack doctor（src/doctor/credentials-status.ts:28-44,58-66,77-86,138-190） / ② 行为
- DSH 不变量：fail-loud — doctor 凭据判据不得与 vendor YAML 解析器背离
- 触及面：doctor / 启动诊断一致性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 传入 `\uFEFFversion: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-test-123"` 返回 `{ ok: false }`；传入 `refs: { DEEPSEEK_API_KEY: "sk-1" }` 返回 `{ ok: false }`。

## 根因（假设 → 已证）

已证：`readText` 未调用 `stripBom`；`refsScalarCheck` 仅认块级缩进；`stripInlineHash` 仅判 `raw[i - 1] !== "\\"`。

## 牵出的失败类

同机制第 2 次（BUG-1021 残留）｜处置：类修。

## 修法

入口剥除 BOM；补齐 flow map 解析或直接校验（含重复键检查）；反斜杠转义改为奇偶计数。

## 修复判据

- BOM `version:1`、flow map `refs`、含 `\\"` 尾缀的凭据文件均与 vendor 同判。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/credentials-status.ts",
    "tests/pack/scripts/credentials-status.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/credentials-status.spec.ts -t \"BUG-1089\"",
    "exit": 1,
    "output": "BOM version:1 / flow map refs failed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/credentials-status.spec.ts -t \"BUG-1089\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/credentials-status.spec.ts"
  }
}
```
