---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-888：`watch-method-mutations.ts` 流正常结束 150ms 无界重订 + `session-stream-store.ts` 报错泄漏订阅器

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；clean-end 指数退避+上限、错误路径 finally cleanup；去向：none — 机械修复；审查：通过 — agent 自审，2 spec 25 passed）

## 抓法
读 `watch-method-mutations.ts` 的 cleanEnd 分支与 `session-stream-store.ts` 的 `failSub` / `next()` 抛错路径。

## 症状
- 挂载会话 follow 流正常结束（cleanEnded）后无退避、无上限每 150ms 重调 `sync()`（~6.7 次/秒 `follow` RPC）。
- `session-stream-store.ts` 在 `failSub` 或 `activeEntry.error` 抛错退出时从未 `cleanup()`（for await 遇 rejected next 不会自动 iterator.return）→ 死 `SubscriberQueue` 与 abort 监听器长期滞留。

## 分诊与授权
- 严重级：P1 — 无界 RPC 放大 + 长驻订阅器 / 监听器泄漏。
- 表面 / 边界：client（`src/client/defaults`、`src/client/contract`） / ② 行为
- DSH 不变量：资源生命周期 — 订阅必须可回收
- 触及面：pack 公共行为 — 客户端资源
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：未复现 — 读法协议：读 `watch-method-mutations.ts` 的 clean-end 分支（无退避的 150ms 重订）与 `session-stream-store.ts` 的 `failSub` / `next()` 抛错路径（无 cleanup）即可判定；实跑需构造 clean end / 抛错流。

## 根因（假设 → 已证）
clean-end 后未停止 / 退避重订；抛错路径缺 finally cleanup。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「重订策略缺 backoff / 终止；错误路径漏清理」。

## 修法
clean end 后停止重订 / 指数退避；抛错路径 finally cleanup 并移除 listener。

## 修复判据
clean-end 后不再重订；抛错后 activeCount 与 listener 归零；负控：正常重连仍工作。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；defaults-store / session-stream-store 两 spec 25 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/client/defaults/watch-method-mutations.ts", "packages/deep-research-pack/src/client/contract/session-stream-store.ts", "tests/cockpit/client/defaults/defaults-store.spec.ts", "tests/cockpit/client/session-stream-store.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts tests/cockpit/client/session-stream-store.spec.ts -t BUG-888", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/client/defaults/defaults-store.spec.ts tests/cockpit/client/session-stream-store.spec.ts -t BUG-888", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/defaults/defaults-store.spec.ts" }
}
```
