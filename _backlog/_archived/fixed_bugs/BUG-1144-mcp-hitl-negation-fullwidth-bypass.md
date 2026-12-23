---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1144：hitl-resolver 漏检中文否定后缀、后置否定与全角 ＮＯＴ 导致误选反对选项

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 文本变形与 Unicode NFKC 探索（BUG-1122 残差，Node v24.23.0 动态复现）

## 症状
`resolveHitlQuestion` 自动批准了「不要按计划开跑」「确认不执行」「ＮＯＴ proceed」「不能定稿（按现稿交付）」「无需补研究」，并将 `Risky (ＮＯＴ recommended)` 标为 `recommendedAnswers`。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-hitl；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调 `resolveHitlQuestion`
边界：mcp / ② 行为
传入上述 6 个选项文本（`hitlMode: "auto_all"`）；全部返回 `action: "reply"` 或非空 `recommendedAnswers`。

## 根因（假设 → 已证）
`mcp/src/hitl-resolver.ts:90-95` 的正则缺失「要/能/需/用/允许/应该」否定后缀、缺失后置否定（`不执行`）、缺失 `not yet` 等英文修饰语，且匹配前未执行 Unicode `NFKC` 归一化。
根因证据：Node v24.23.0 动态复现 6/6 全中：`{"c1":"auto_hitl1_plan_approved: 不要按计划开跑","c2":"auto_hitl1_plan_approved: 确认不执行","c3":"auto_hitl1_plan_approved: ＮＯＴ proceed","c4":"auto_hitl2_finalize_pass: 不能定稿（按现稿交付）","c5":"auto_hitl2_rerun_1: 无需补研究","c6rec":[{"id":"scope","selected":["Risky (ＮＯＴ recommended)"]}]}。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1122/1123）｜处置：类修 — NFKC 归一 + 否定后缀/后置否定矩阵

## 修法
先对选项标签执行 `.normalize("NFKC")` 与零宽剥离，补齐否定后缀/后置否定/高危冲突词（`不执行`/`终止`/`拒绝`/`否决`/`not yet`），并建正负矩阵测试。

## 修复判据
上述 6 例及邻接变体（`不必`/`不应`/`不得`/`ＮＥＶＥＲ`/`not​recommended`）均拒绝自动选中或推荐；肯定标签仍正常匹配。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/hitl-resolver.ts",
    "mcp/tests/unit/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1144\"",
    "exit": 1,
    "output": "AssertionError: negated option auto-selected"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-p0.spec.ts -t \"BUG-1144\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-p0.spec.ts"
  }
}
```
