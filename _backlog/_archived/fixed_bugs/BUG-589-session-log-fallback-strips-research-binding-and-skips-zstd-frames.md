---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-589：`buildProjectionSafeEvents` 丢弃全部 `tool/call` 事件且 `decodeMultiFrameZstd` 在跳帧处截断，冷恢复破坏 `researchRun` 绑定

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — session-log-fallback 跳过 Zstd skippable frames 并保留 tool/call、deliverables 与 preset 绑定事件，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`session-log-fallback.ts` 为损坏/超老版本会话做冷恢复与 `coldSnapshot` 安全重放时存在两处结构性截断：
1. `buildProjectionSafeEvents` 仅保留 `user/message`、`agent/inbox/spliced`、`assistant/message`、`turn/start`、`turn/end`、`session/title`，丢弃全部 `tool/call`（含对 `drt_<slug>/` 的 `write`/`edit`）、`tool/result`、`deliverables/presented`；`src/index.ts:171, 205` 将该结果直接喂入 `host.sessionProjectionCache.coldSnapshot(...)`，把原本已绑定/已交付的研究会话洗成 `slug: null, phase: 'idle'`（侧栏从「进行中/报告」退化为「其他对话」）；
2. `decodeMultiFrameZstd` 遇到 Zstandard 规范可跳过帧（`0x184D2A50..0x184D2A5F`）时因魔数不等 `0xFD2FB528` 直接提前终止，后续正常日志帧全部丢失返回 `""`。

## 分诊与授权
- 严重级：P1（冷重建命中回退路径后会把正式研究会话丢失归属并滑入普通聊天分组；带 skippable frame 的 `.zstd` 会整份读空）
- 表面 / 边界：`packages/deep-research-pack/src/session-log-fallback.ts`、`packages/deep-research-pack/src/index.ts`（第 171、205 行）
- DSH 不变量：冷投影重放应保留驱动 `researchRun` 归属的关键工具事件（至少 `write`/`edit`/`present` 摘要），Zstd 解码器应按帧头跳过标准 skippable frames
- 触及面：`session-log-fallback.ts`、`src/index.ts`
- 授权：待定（`buildProjectionSafeEvents` 仅用于兜底命名还是同时喂给 `coldSnapshot` 需统一语义）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch5.mjs` `K2_sessionFallbackStripsResearchBinding`。

实测输出（输入含 `write drt_ai-chips/question.md` 的合法事件序列 & 带 `0x184D2A50` 跳帧的多帧 Zstd）：
```json
{
  "trustBefore": { "kind": "bound", "slug": "ai-chips", "boundBy": "write" },
  "trustAfter": { "kind": "unbound" },
  "safeEventTypes": ["turn/start", "user/message", "turn/end", "session/title"],
  "decodedWithSkippable": ""
}
```

## 根因（假设 → 已证）
已证：`session-log-fallback.ts` 第 229–247 行白名单过滤丢弃所有 `tool/call`/`tool/result`；第 39 行 `bufMagicMismatch` 只认 `0xFD2FB528`，未按 Zstd 规范跳过 `0x184D2A50..0x184D2A5F` 跳帧。

## 牵出的失败类
用于提取“最小标题前缀”的事件筛选函数同时被 `coldSnapshot` 复用来重建完整投影缓存，导致投影所需的 tool/deliverable 状态被整类删空。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "tests/pack/contract/host-session-titles.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-589：zstd 含 skippable frame 截断后续帧或投影丢失 tool/call 研究绑定信号"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
