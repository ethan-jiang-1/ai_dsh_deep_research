---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1247：HITL2 写绑定取「最后一条 tool/call」而不看是否被拒/失败：一次被守卫拒掉的写会改掉绑定

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 A 修复，审查：agent，去向：none — 结构性批修）


## 抓法
contract 读法 + vendor 时机对照（vendor `core/tools/src/batch.ts`：tool/call 在 execute 前 append）；
`latestWriteBundleSlugOf` 只看 `tool/call`，不配对 `tool/result` 的 isError。

## 症状
多 bundle 下 Lead 误写 `drt_other/x.md`（被 ARTIFACT_OWNER_FORBIDDEN / READINESS_BARE_WRITE 等拒）→
`snapshotEvents()` 里这条 tool/call 仍在 → `latestWriteBundleSlugOf` 绑定 other。
随后对正确的 `drt_current` 发 HITL2：若 other 有 review 工件 → 漏审放行；否则误挡（提示「先写目标 bundle」但写了也没用）。
「先写入目标 bundle 建立可信绑定」的提示并不保证可信。

## 分诊与授权
- 严重级：P1 — 需要一次被拒/失败的写；但一旦发生绑定错乱。
- 表面 / 边界：pack guards / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — HITL2 写绑定
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 A P1 自授权
- 批：A — HITL2 守卫/写绑定（同批：BUG-1240…BUG-1247）

## 复现
复现状态：静态（vendor 时序 + 本仓代码路径）— 未用真实 ToolRuntime 走双调用序列（待复现）。
vendor `batch.ts:157 settlement.start → 247-249 append(tool/call)`；本仓 `journal-wire.ts:224-231` 无 result 配对。

## 根因（假设 → 已证）
`latestWriteBundleSlugOf` 只遍历 `type === 'tool/call'`，不看 `data.callId` 对应的 `tool/result` 的 `isError` / 是否被 guard 拒绝。
被拒工具调用在事件流里仍是成功形状的 tool/call。

## 牵出的失败类
- 同机制第 1 次｜处置：实例修 — 绑定应只信「已成功/未被拒」的写（配对 callId → tool/result）。
- 横切：`research-projection` 的 writeSlug 是否也吃被拒的写（会误标 run 已绑定）。

## 修法
用 `data.callId` 将 `tool/call` 与 `tool/result` 配对，只有结果非 error 的写才更新绑定；
或由 guard 自身在放行后记一笔。要能识别「被 guard 拒绝」的 result 形状。

## 修复判据
被拒的 write 不改绑定；成功的写改绑定；tool/result 缺失（旧日志/截断）时按 fail-closed 或最后成功判定——写清口径并同测。

## 修复关联

none — 批 A 结构性修复（无独立 Note）；同批卡：BUG-1240…BUG-1247。

## 修复落地（2026-12-27）

审查：agent — 批 A 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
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
