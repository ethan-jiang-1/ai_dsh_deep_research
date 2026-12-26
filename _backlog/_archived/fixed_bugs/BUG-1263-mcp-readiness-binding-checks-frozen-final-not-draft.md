---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1263：MCP 的 v3 readiness 哈希校验对象接错：签的是 final.md，MCP 却校验最新 final/vN.md → rerun（v2）时假 conflict

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 B 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 判据核 + 源码对照（子代理 audit-mcp-schema 用本地构 bundle 复现，`resolveHitlQuestion(...auto_all)` → finalize_partial）：
`mcp/src/artifacts.ts:487-500` 对 `finalFiles.audit`（最新冻结 final/vN.md）算 sha 并传 `targetVersion: finalFiles.latestFinalVersion`；
而 `review-readiness-tool.ts:180-186` 把 `finalSha256` 签的是 **final.md**（HITL2 前、freeze 之前）。
`tools/channel/hitl-answer.ts:256` 用 final.md 校验（正确侧）。

## 症状
第二版（rerun）流程：已有 `final/v1.md`，Lead 更新 `final.md`、Critic 调 review_submit_readiness（finalSha256 = 新 final.md，finalRef=2）。
此时 HITL2 还尚未拍板（freeze 在 HITL2 后）→ 最新 `final/vN.md` 还是 v1（旧内容）。
`inspectWorkspaceReadiness` → `verdict=conflict`（hash_mismatch + version_mismatch）→ MCP `auto_all` 不 finalize，落 `finalize_partial`（不等待 HITL2）。
等价于：每次「补研究会出新版本」的 rerun，MCP 交付闸都被误判 conflict。

## 分诊与授权
- 严重级：P1 — 支持路径（rerun/v2）的 MCP HITL2 自动定稿被假 conflict 阻断（门禁失真）。
- 表面 / 边界：mcp / ② 行为（inspectWorkspaceReadiness + HitlResolver）
- DSH 不变量：fail-loud（此处误报）
- 触及面：MCP HITL 消费者 — readiness v3 绑定判据
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 B P1 自授权
- 批：B — readiness/verdicts 判据同源（同批：BUG-1239、1250–1254、1257、1263、1264）

## 复现
复现状态：稳定（子代理本地构 bundle 实测）。也可直接对比：v3 声明对应 final.md 哈希，而 MCP 用 final/v1.md 的哈希去比。
## 根因（假设 → 已证）
`mcp/src/artifacts.ts:487-500` 在「当前要过 HITL2 的稿」应是 final.md，却取了 `finalFiles.audit`（最近冻结副本）；
`targetVersion: finalFiles.latestFinalVersion` 同样取错（应为 declaration.finalRef / final.md 的目标版本）。
## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 「v3 绑定对象 = final.md」在客户端的四处消费者（mcp / hitl-answer / guards / node-gate）要同一对象；
  此处与 hitl-answer 的口径相反，说明判据没单源。
## 修法
对 v3：`actualFinalSha256 = sha256(final.md)`、`targetVersion = declaration.finalRef ?? null`（或读 claims finalRef）；
或直接复用 hitl-answer 的同一 helper（`checks/lib/channel/ask-drive.ts` 的 binding 核）。
## 修复判据
rerun：final.md 更新 + v3 readiness(finalRef=2) → MCP 判 pass（不再 conflict）；
非 rerun 现状不变；
负控：final.md 真被改而 readiness 哈希没重签 → conflict（不放宽）。

## 修复关联

none — 批 B 结构性修复（无独立 Note）；同批卡：BUG-1239、1250–1254、1257、1263、1264。

## 修复落地（2026-12-27）

审查：agent — 批 B 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/src/fake-runner.ts",
    "mcp/tests/unit/hitl-resolver.spec.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed | 4 passed (5); Tests 2 failed | 113 passed (115) — BUG-1263 rerun v3 绑定对象用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "mcp/tests/unit/hitl-resolver.spec.ts" }
}
```
