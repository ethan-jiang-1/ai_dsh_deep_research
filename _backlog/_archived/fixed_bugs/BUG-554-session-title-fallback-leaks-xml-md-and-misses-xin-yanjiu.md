---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-554：`session-title-fallback` 保留原始 `# ` 与 `<system_notice>` XML 标签进标题，且 `shouldRenameColdUntitled` 不识 `'新研究'` 占位标题

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — session-title-fallback 剥离 <system_notice> 与 Markdown `# ` 并将「新研究/未命名研究」等纳入通用占位集，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
1. 当用户的首条消息以 Markdown 标题开头（如 `# 请帮我深度调研：AI Agent 基准测试现状`）或开头夹带框架 XML 标记（如 `<system_notice>ignored</system_notice> 真正想问的问题`）时，`deriveFallbackSessionTitle()` 会原封不动把 `# ` 或整段 `<system_notice>...</system_notice>` 截进会话标题，导致侧栏出现带 `#` 号或尖括号工程标记的乱标题。
2. `shouldRenameColdUntitled()` 对新版侧栏默认占位标题 `'新研究'` 返回 `false`，遇到头标题仍为 `'新研究'` 的冷未命名会话时不会触发回退重命名。

## 分诊与授权
- 严重级：P2（侧栏出现原始 `# ` / `<system_notice>` XML 标签污染标题，且新版占位词未纳入冷对账重命名判定）
- 表面 / 边界：`packages/deep-research-pack/src/session-title-fallback.ts`
- DSH 不变量：会话标题清洗与占位词单一正本同步
- 触及面：`packages/deep-research-pack/src/session-title-fallback.ts:73-100, 182-244`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — 直接调用导出函数（`explore-lib-probe-3.mjs` `titleFallback`）
边界：keyless

实测输出（`explore-lib-probe-3.mjs`）：
```json
"titleFallback": {
  "qMarks": "？？？",
  "urlOnly": "https://example.com/very/long/report/pa…",
  "mdHeading": "# 请帮我深度调研：AI Agent 基准测试现状 具体看 SWE-bench",
  "xmlTag": "<system_notice>ignored</system_notice>…",
  "coachPlaceholder": false
}
```

## 根因（假设 → 已证）
已证：`deriveFallbackSessionTitle` 仅做基础空白压缩，未剥离前导 Markdown ATX 标题前缀（`#{1,6}\s+`）与包裹 `<...>` 系统上下文块；`isPlaceholderCoachTitle` / `shouldRenameColdUntitled` 未收录 `'新研究'` / `'New Research'` 等新版主钮占位名。

## 牵出的失败类
- 同机制第 1 次｜处置：核对常见系统块标签（`<system-reminder>` 等）与 Markdown 格式前缀剥离

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在标题派生前剥离首行 `#` 标题符、常见 `<...>` 系统块与多余标点，并把 `'新研究'` / `'New Research'` 纳入可回退重命名的占位集合。

## 修复判据
1. `# 调研...` 派生后不含前导 `# `；`<system_notice>...</system_notice> 真正问题` 派生出 `'真正问题'` 而非标签文本。
2. 标题为 `'新研究'` 且含真实 `user/message` 的冷会话，`shouldRenameColdUntitled` 返回 `true`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-title-fallback.ts",
    "tests/pack/contract/session-title-fallback.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-554 (actual='<system_notice>已切换至深度研究角色</system_notic…', expected='2026 GPU 推理成本对比')"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/contract/session-title-fallback.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/session-title-fallback.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
