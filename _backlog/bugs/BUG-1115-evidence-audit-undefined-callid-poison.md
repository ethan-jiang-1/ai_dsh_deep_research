---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1115：evidence-audit-core 中 undefined callId 碰撞污染 webChunks，击穿反自证边界

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 反自证绕过审计（`evidence-audit-core.ts`）。

## 症状

若任意 `web_fetch` `tool/call` 缺 `callId`，`callName.set(undefined, "web_fetch")` 后，任意后续无 `toolCallId` 的 `write`/`read` `tool/result` 会被误认为 `web_fetch` 写入 `webChunks`（agent 自写自证）；另 `callUrl` 取 `JSON.stringify(data)` 中首个 URL 而非 `arguments.url`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：run-gates（checks/lib/gates/evidence-audit-core.ts:283,289,429） / ② 行为
- DSH 不变量：fail-loud — 抓证来源只能是明确关联的真实 fetch 调用结果
- 触及面：门禁与验收合同
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`callName.set` 与 `callUrl.set` 未跳过 `callId === undefined`；URL 提取未读取结构化参数字段；line 429 用 `basename` 未对齐 `bundleBasenameOf`。

## 牵出的失败类

同机制第 1 次（反自证污染）｜处置：实例修。

## 修法

跳过非字符串/空 `callId`；仅从 `arguments.url` 提取 `callUrl`；统一 `bundleBasenameOf`。

## 修复判据

- 无 `callId` 的 `web_fetch` 不会把后续无 `toolCallId` 的 `write`/`read` 结果混入 `webChunks`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/evidence-audit-core.ts",
    "tests/run/gates/evidence-audit.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1115\" tests/run/gates/evidence-audit.spec.ts",
    "exit": 1,
    "output": "undefined callId collision polluted webChunks"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1115\" tests/run/gates/evidence-audit.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/evidence-audit.spec.ts"
  }
}
```
