---
status: 已修
severity: P1
opened: 2026-12-09
closed: 2026-12-09
---

# BUG-737：「新研究」/⌥⌘N 复用并改写 Method Editor 的 `method-coach-*` 内部会话

> 严重级别：P1｜发现：2026-12-09｜状态：已修（探索性第 5 轮）｜表面：ResearchSidebarShell 新研究 / session.new 所有权

## 症状

点新研究后 `session/create` 的 sessionId=method-coach-…，主视图仍是方法编辑；无新行/高亮，coach 会话 preset 被从 method-editor 改写为 lead。已交付报告（工业自动化）就活在 `method-coach-97f74bfd…` 下。

## 复现

sb-repro / sb-new2：开过方法编辑器后点新研究，抓 session/create 请求/响应与 data-conversation-session。

## 根因（已证）

`startResearch` 走 `uiWorkspace.startSession`→`connectBlank` 复用工作区首个 blank；method-coach blank 的 agentPreset 投影缺失/不同时被选中并改写。

## 修法

新研究强制新会话（remote.session.create 无 sessionId + openSession）或先排除/关闭内部 coach blank；不得复用 method-coach。

## 修复判据

新研究产生新 session id、新 sidebar 行；coach 会话 preset 不被改写；复用 bug 有单测。

## 证据

runtime/exploratory/shots/sb-repro-1280x800.json；rows-1280x800.json

## 修复落地（2026-12-09）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/startup.ts",
    "packages/deep-research-pack/src/client/apply.ts",
    "tests/cockpit/client/product-startup.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/product-startup.spec.ts --test-name-pattern \"BUG-737\"",
    "exit": 1,
    "output": "shouldForceNewResearchSession(method-coach-*) 为 false"
  },
  "green": {
    "command": "pnpm test",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/product-startup.spec.ts"
  }
}
```
