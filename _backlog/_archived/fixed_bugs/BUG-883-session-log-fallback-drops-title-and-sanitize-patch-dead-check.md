---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-883：`session-log-fallback.ts` 吞兜底标题（缺 `encodeSegment`/坏帧丢全卷）+ `sanitizePatch` 死校验吞空对象

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；hasTitle 后置、encodeSegment、zstd 逐帧容错、sanitizePatch 空对象报错；去向：none — 机械修复；审查：通过 — agent 自审，2 spec 25 passed）

## 抓法
读 `session-log-fallback.ts` 的 `buildProjectionSafeEvents` 的 `hasTitle=true` 置位、`findSessionLogFile`、`decodeMultiFrameZstd`；读 `research-defaults.ts` 的 `normalizeOutput` / `normalizeSource` / `sanitizePatch`；用临时 node 脚本复跑。

## 症状
- `buildProjectionSafeEvents` 丢弃前置非法 `session/title` 前已置 `hasTitle=true` → 无法补兜底标题（`E7f_SESSION_LOG_DROPPED_TITLE: []`）。
- `findSessionLogFile` 未用上游 `encodeSegment`（`../` 越界 / 特殊 id 找不到）；`decodeMultiFrameZstd` 坏尾帧抛错丢前面全部有效帧。
- `normalizeOutput({})` / `normalizeSource({})` 返回 `undefined` → `sanitizePatch` 空校验死 → `E7e_SANITIZE_PATCH_EMPTY: {"patch":{"effort":"deep"},"problems":[]}`。

## 分诊与授权
- 严重级：P1 — 冷恢复丢标题 / 丢整卷；项目默认静默丢空对象。
- 表面 / 边界：pack host（`session-log-fallback.ts`、`lib/workspace/research-defaults.ts`） / ② 行为
- DSH 不变量：fail-loud — 恢复不得静默丢有效数据
- 触及面：pack 公共行为 — 冷恢复 / 默认设置
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`buildProjectionSafeEvents` / `sanitizePatch`）

```text
E7f_SESSION_LOG_DROPPED_TITLE: []
E7e_SANITIZE_PATCH_EMPTY: {"patch":{"effort":"deep"},"problems":[]}
```

## 根因（假设 → 已证）
`hasTitle` 在真正写入有效 title 前置位；缺 `encodeSegment`；zstd 多帧无逐帧容错；`normalize*` 对空对象返回 undefined。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「布尔标志早置位；空对象的归一返回 undefined」。

## 修法
`hasTitle` 只在真正写入有效 title 后置位；用 `encodeSegment`；逐帧容错；`normalize` 空对象返回空对象而非 undefined 或校验非空。

## 修复判据
上述四例正确；负控：正常恢复通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；host-title-state-machine / research-defaults 两 spec BUG-883 项全过）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/session-log-fallback.ts", "packages/deep-research-pack/src/lib/workspace/research-defaults.ts", "tests/pack/contract/host-title-state-machine.spec.ts", "tests/pack/defaults/research-defaults.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/pack/contract/host-title-state-machine.spec.ts tests/pack/defaults/research-defaults.spec.ts -t BUG-883", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/pack/contract/host-title-state-machine.spec.ts tests/pack/defaults/research-defaults.spec.ts -t BUG-883", "exit": 0 },
  "guard": { "path": "tests/pack/contract/host-title-state-machine.spec.ts" }
}
```
