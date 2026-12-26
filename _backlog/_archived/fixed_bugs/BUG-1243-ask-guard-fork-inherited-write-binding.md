---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1243：fork/rewind 继承前缀未过滤：父会话的最后一次写被当成本会话写绑定 → HITL2 查错 bundle

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 A 修复，审查：agent，去向：none — 结构性批修）

## 抓法
contract 纯判据核 + vendor 源码对照：`sessionWriteBundleSlug` 把 `session.snapshotEvents()` 全量传给 `latestWriteBundleSlugOf`；
`ownSessionEventsOf`（journal-wire.ts:361-379，BUG-852/903/929/940 的 shared 正本）没被用。

## 症状
fork（或 rewind）出的 Lead 会话：`snapshotEvents()` 从 seq 0 开始、含继承前缀。
父会话最后写的是 `drt_A`（A 有 `review.md`）。fork 后本会话没向 B 写过（B 的工件全是子代理写的），
对 `drt_B` 发 HITL2 → `latestWriteBundleSlugOf` 从继承前缀取到 `A` → `sessionBundleSlug='A'` →
`drt_A` 有 review → 放行未审的 `drt_B`。反向（A 无工件）则误挡 B。
与 `research-projection` 的 BUG-929「fork 继承前缀不是本会话事实」口径冲突。

## 分诊与授权
- 严重级：P1 — HITL2 审查守卫漏放 / 误挡（门禁失真）。
- 表面 / 边界：pack guards / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — HITL2 写绑定
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 A P1 自授权
- 批：A — HITL2 守卫/写绑定（同批：BUG-1240…BUG-1247）

## 复现
复现状态：静态确定（代码路径）+ 可用合成 events 复现：
`const events = [{type:'tool/call', seq:1, data:{name:'write', arguments:'{"file_path":"drt_A/topics.md"}'}}, {type:'session/end-seed', data:{inherited:true}}, {type:'tool/call', seq:5, data:{name:'read', ...}}]`；
header `isSeeded:true`。`latestWriteBundleSlugOf(events, RUN_SLUG)` 返回 `A`（应为 undefined）。
边界：guards/index.ts 的 `sessionWriteBundleSlug` 入口。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/index.ts:208-213` 直接 `toSessionEventLikes(session.snapshotEvents())`；
`latestWriteBundleSlugOf`（journal-wire.ts:222-231）不看 `seq`/继承边界。
vendor `session.d.ts`：`snapshotEvents()` 含继承前缀（`ownEvents` 才按 inheritedEventCount 切）；
`ownSessionEventsOf(events, header)` 已是本仓 shared 正本（journal-wire.ts:361）。
根因证据：源码对照 + 上述合成序列（未跑工具 runtime；确定性）。

## 牵出的失败类
- 同机制第 2 次（BUG-929）｜处置：类修 — 所有会话事件折算入口必须先过 `ownSessionEventsOf`。
- 横切：`hitl-fold`、`activity-fold` 是否也吃 snapshotEvents 全量（本轮未核）。

## 修法
`sessionWriteBundleSlug` 用 `ownSessionEventsOf(snapshotEvents(), session.header)`；
`latestWriteBundleSlugOf` 可加可选 inherited 边界参数防再犯。

## 修复判据
seeded/fork 会话的继承前缀里出现写事件 → 不计为写绑定；
本会话自有写（end-seed 之后）→ 仍绑定；
负控：普通非 seeded 会话的行为不变（测试用 events 无 session 头时不应被当 seeded）。

## 修复关联

none — 批 A 结构性修复（无独立 Note）；同批卡：BUG-1240…BUG-1247。

## 修复落地（2026-12-27）

审查：agent — 批 A 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "packages/deep-research-pack/src/lib/run/bundle-bind.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/run/gates/bundle-bind.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 3 failed | 58 passed (61) — HITL2 bundle 身份/内容/写绑定矩阵与 BUG-1241 symlink 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
