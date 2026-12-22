---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1106：ResearchFinalTab 在 displayed 为空时阻断合法 HTML 视图，且放行跨会话 dsh-resource:// 证据链接

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 / 安全边界审计。

## 症状

`view === "html" && htmlView !== null` 未豁免于 `displayed === null` 守卫，导致 markdown 缺失时合法 HTML 不可达；报告 Markdown 中的 `dsh-resource://file/session/OTHER_SESSION/drt_foo/evidence/e1.md` 链接未校验会话归属即可打开他人会话证据。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（ResearchFinalTab.tsx:417,480 · ResearchEvidenceTab.tsx:173） / ② 行为
- DSH 不变量：fail-loud — 报告外链不得越权打开非当前绑定会话资源
- 触及面：驾驶舱资源隔离与视图可达性
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：第 480 行漏判 `view !== "html"`；`isEvidenceAddress` 未传入/比对当前 `sessionId`。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

第 480 行补充 `&& view !== "html"`；打开证据链接前强制校验 `parsed.sessionId === currentSessionId`。

## 修复判据

- 无 markdown 但有 HTML 时正常渲染 HTML；指向其他会话 ID 的 `dsh-resource://` 链接被拒绝或提示越权。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1106\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 1,
    "output": "AssertionError: view=html && htmlView!==null blocked by finalUnread / missing sessionId check"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1106\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  }
}
```
