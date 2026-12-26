---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1264：驾驶舱不核 v3 哈希：Critic PASS 后 final.md 改 1 字节，客户端仍显示 reviewVerdict=pass（guards/MCP 已经 conflict）

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 读法：`useStatusFeed.ts:390-394`、`research-final/brief-status.ts:226-258` 只调 readinessOfSources，
未调 `verifyReadinessFinalBinding`；对照 guards 与 mcp 均已拦。
## 症状
Critic 签过 v3 PASS 后改 final.md 一字节 → 客户端工具栏仍「审查通过」；guards present / MCP / node-gate 都 conflict/red。
驾驶舱是用户的「审查是否可信」主要窗口 → 展示面（假 PASS）与门禁（真 conflict）相反。
## 分诊与授权
- 严重级：P1 — 展示面失真（无写盘），用户会误信 PASS。
- 表面 / 边界：client / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 终稿 toolbar / 研究状态的审查徽标
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）
## 复现
复现状态：静态确定（源码对照）；需构造「PASS 后 final.md 改动且 hash 不匹配」bundle 看 UI。
## 根因（假设 → 已证）
客户端只读 v3 声明的 readiness 字段；没算 final.md 哈希（客户端有 runSource 读面可算）。
## 修法
把 verifyReadinessFinalBinding 接入 readFinalBundle/useStatusFeed 的 reviewVerdict 计算（复用同一纯核）；
取不到 final 文本 → 显式 unknown，不得当 pass。
## 修复判据
hash 失配 → 显示 conflict/审查未定（与 guards 同判）；匹配 → PASS；无法读 → unknown。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；独立复核 blocker 已修：客户端改走 `readBytes` 原始字节，不再对行分页文本算哈希（末尾换行回归已补）。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "packages/deep-research-pack/src/lib/run/run-context.ts",
    "packages/deep-research-pack/src/client/contract/run-source-browser.ts",
    "checks/lib/gates/run-source-node.ts",
    "tests/cockpit/client-dom-helpers.ts",
    "tests/cockpit/client/run-source-browser.spec.ts",
    "tests/run/gates/readiness-declaration.spec.ts",
    "tests/cockpit/client/research-final/final-bundle-state.spec.ts",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.ts",
    "tests/cockpit/lib/workspace/runs-catalog.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 9 failed | 1 passed (10); Tests 9 failed | 216 passed (225) — BUG-1264 v3 哈希失配用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts tests/pack/contract/research-tools.spec.ts tests/pack/contract/host-tool-pipeline.spec.ts tests/run/gates/verdict-audit.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/run/gates/readiness-declaration.spec.ts tests/cockpit/client/research-final/final-bundle-state.spec.ts tests/cockpit/client/research-status/status-feed-behavior.spec.ts tests/cockpit/lib/workspace/runs-catalog.spec.ts tests/cockpit/client/run-source-browser.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/research-final/final-bundle-state.spec.ts" }
}
```
