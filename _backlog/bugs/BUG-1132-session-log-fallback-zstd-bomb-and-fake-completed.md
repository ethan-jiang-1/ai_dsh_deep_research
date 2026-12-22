---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1132：session-log-fallback 解压 Zstd 无上限可 OOM、turn/end 丢错误并伪造 completed、首行 BOM 丢事件

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.02/03 畸形输入与解压炸弹审计。

## 症状

`decodeMultiFrameZstd` 调 `zstdDecompressSync` 无 `maxOutputLength`（339 B 实测解出 10 MB）；`buildProjectionSafeEvents` 剥除 `turn/end` 错误详情并在缺省时伪造 `{ kind: "completed" }`；首行含 UTF-8 BOM 时 `JSON.parse` 失败静默丢弃 `inheritedEventCount`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack host（src/session-log-fallback.ts:103,195,221,314） / ② 行为
- DSH 不变量：fail-loud / 投影不编 — 未知终止原因不得伪造为 completed，解压必须有界
- 触及面：pack 公共行为 / 冷启动稳定性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（Track A 实测 339 B → 10,485,760 chars）。

## 根因（假设 → 已证）

已证：缺失 `maxOutputLength` 与累计字节上限；`turn/end` 默认 fallback 为 `completed`；未剥 BOM。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

配置单帧与累计 `maxOutputLength`；保留 `turn/end.reason` 原错误字段且缺省标 `unknown`；入口 `stripBom`。

## 修复判据

- 高膨胀 Zstd 炸弹有界中止不 OOM；`turn/end` 保留错误信息不伪造 `completed`；BOM JSONL 正常保留 `inheritedEventCount`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "tests/run/shared/session-log.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1132\" tests/run/shared/session-log.spec.ts",
    "exit": 1,
    "output": "AssertionError: Zstd 解压无 maxOutputLength 限制 (10485760)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1132\" tests/run/shared/session-log.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/session-log.spec.ts"
  }
}
```
