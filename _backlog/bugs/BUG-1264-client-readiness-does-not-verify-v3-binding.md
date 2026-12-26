---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1264：驾驶舱不核 v3 哈希：Critic PASS 后 final.md 改 1 字节，客户端仍显示 reviewVerdict=pass（guards/MCP 已经 conflict）

> 严重级别：P1｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2
## 复现
复现状态：静态确定（源码对照）；需构造「PASS 后 final.md 改动且 hash 不匹配」bundle 看 UI。
## 根因（假设 → 已证）
客户端只读 v3 声明的 readiness 字段；没算 final.md 哈希（客户端有 runSource 读面可算）。
## 修法
把 verifyReadinessFinalBinding 接入 readFinalBundle/useStatusFeed 的 reviewVerdict 计算（复用同一纯核）；
取不到 final 文本 → 显式 unknown，不得当 pass。
## 修复判据
hash 失配 → 显示 conflict/审查未定（与 guards 同判）；匹配 → PASS；无法读 → unknown。
