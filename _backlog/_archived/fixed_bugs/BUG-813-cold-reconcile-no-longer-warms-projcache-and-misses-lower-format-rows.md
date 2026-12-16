---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-813：0.3.0 冷对账不再回暖 session_projcache，且缓存读面恒 miss 低格式版本记录

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；走方案 B+C：miss 后回落 `acceptLowerFormatVersion: true` 读兼容缓存并校准日志为 `folded` 与注释合同；用户直派全面修复；去向：none — 对齐 0.3.0 只读冷对账与官方 list 回落语义；审查：agent — 单测与 `host-cold` 探针全绿）

## 症状

vendor pin 升到 0.3.0-rc.2 后，Host 启动冷对账（`reconcileColdSessions`）的「恢复缺失 session_projcache」职责静默失效：

1. **不再回暖缓存**：每个缺缓存行的冷会话每次启动都被完整 open + 全量 fold 一遍，缓存行永远不被写回。进程内装配 4 个冷会话跑两轮对账：第一轮 `warmed=4` 但 `getProjectionsFromCache` 对 4 个 header 全部 `undefined`；第二轮重挂 effect 仍 `newOpens=6`（与第一轮完全相同的全量冷读）。负对照：对一个活会话显式 `sessionProjectionCache.write()` 后，第三轮对账该会话 `controlOpens=0`（命中缓存零 open）——证明读面本身能命中，只是冷读路径从不写回。
2. **低格式版本记录恒 miss**：`getProjectionsFromCache(header, undefined, {})` 不传 `acceptLowerFormatVersion`，默认 `false`。把一条缓存记录的 `identity.formatVersion` 降为 3（header 仍为 4）后：严格读 `strictUndefined=true`，而 `{acceptLowerFormatVersion:true}` 读 `laxServed=true`。官方列表面（`session-controller/src/list.ts:293-294`）正是先严格读、miss 再回落 `{acceptLowerFormatVersion:true}` 读 `title`；本包没有这一回落，跨格式边界的记录永远走冷读。

证据：`runtime/explore/2026-12-16-030-sweep/host-cold/probe-h1-h3.result.json`（`run1.cacheAfter` 全 false、`run2.newOpens=6`、`run3.controlOpens=0`、`lowerFormat.strictUndefined=true/laxServed=true`）。

## 分诊与授权

- 严重级：P1 — 静默功能降级：缓存自愈职责丢失 + 每次启动对全部缺行冷会话做 O(全量历史) 的 open/fold；不丢数据、不阻断主路径（标题仍经冷读恢复），故非 P0。
- 表面 / 边界：host plugin / ② 行为（进程内真 `PersistedSessionDataService` + `JsonlSessionPersistence` + `SessionProjectionRegistry` + `SessionProjectionCache` + `SessionStore` 装配）。
- DSH 不变量：registrations are effects（缓存写回是 live 写路径的效果，冷读不再触发它）；fail-loud（`warmed` 计数与「恢复缓存」注释声称的效果未发生）。
- 触及面：pack 公共行为（BUG-514 冷对账合同）— 注释 `index.ts:569-570`「启动冷态对账：恢复缺失 session_projcache」现在为假。
- 授权：等人拍板（P1 但触及 pack 公共行为 / BUG-514 既有合同；修法可能改读面或补写回，需用户裁定方向）。
- 批：none。

## 复现

复现状态：稳定 — 命令。
边界：② 行为（真 vendor 原语进程内装配，keyless，零模型/零网络/无浏览器）。

```bash
source tools/env.sh
node --import tsx/esm runtime/explore/2026-12-16-030-sweep/host-cold/probe-h1-h3.mts
```

读 `probe-h1-h3.result.json`：
- `run1.infos` 含 `warmed=4`，但 `run1.cacheAfter` 四个会话全 `false`（冷读后缓存仍空）。
- `run2.newOpens=6`（第二轮重挂仍全量冷读，未暖）。
- `run3.controlCached=true / controlOpens=0`（负对照：显式写回后命中缓存）。
- `lowerFormat.strictUndefined=true / laxServed=true`（低格式记录严格读 miss、宽松读命中）。

## 根因（假设 → 已证）

已证（源码 + 探针双证）：

- 0.2.2 的 `sessionProjectionCache.coldSnapshot(meta, inheritedEventCount, events)` 在冷读后 **fire-and-forget 写回** checkpoint 行（`git show dsh-v0.2.2-rc.5:packages/session/session-projection-cache/src/index.ts` 的 `coldSnapshot`：`void this.put(meta.id, identity, restored.checkpoint)`），所以首次冷读建行的、后续读从行种子——这正是本包 BUG-514「恢复缺失 session_projcache」依赖的机制。
- 0.3.0 删除了 `coldSnapshot`；本包改用 `sessionData.open(id,{mode:'read'})` + `sessionProjections.getProjections(data)`（`index.ts:118-124`）。该读面 **只读不写**：`PersistedSessionDataService.openRead`（`vendor/.../session-data-persisted/src/index.ts:96-125`）读日志、`states.restoreFromCheckpoint` 种子内存 cell，`getProjections`（`session-projection/src/index.ts:561-579`）在内存 fold，全程无 `put`。
- 0.3.0 缓存写回只挂在 **live 写路径**：`SessionProjectionCache.write(session)`（`session-projection-cache/src/index.ts:214`）+ `installWritePath` 的 `session/event`/`session/created`/detach 三个强制点（L240+）。冷会话不在 store，永不触发。
- 因此冷对账的 `warmed` 只是「本次内存 fold 过」，不落盘；下次启动重复全量冷读。注释声称的「恢复缺失 session_projcache」不再成立。
- 低格式 miss：`getProjectionsFromCache` 的 `options.acceptLowerFormatVersion` 默认 false（`session-projection/src/index.ts:645-668` → `checkpointRowsForHeader` L189-197 `currentLifecycleMatches`）；官方列表面有 `{acceptLowerFormatVersion:true}` 回落（`session-controller/src/list.ts:293-294`），本包 `{}` 没有。

根因证据：probe-h1-h3.result.json 的 run1/run2/run3/lowerFormat 四组计数 + 上述 vendor 源码行。
DSH 不变量：registrations are effects — 写回是 live 效果，冷读路径迁移后未补等价效果；fail-loud — `warmed` 与注释声称的持久效果未发生却无诊断。

## 牵出的失败类

- 同机制第 1 次（0.3.0 读面迁移遗漏写回语义）｜处置：类修 — 冷读面迁移时须逐条核对旧 API 的副作用（写回/身份/格式回落），不能只换「读」等价面。
- 这是「迁移把带副作用的旧 API 换成纯读新 API，副作用静默丢失」类的探针；横切排查其它 0.3.0 迁移点是否也丢了旧 API 的写回/注册副作用。

## 修法

候选（需用户裁定方向，故本卡不自授权）：
- A. 冷读后由本包显式补写回：对冷会话 `sessionProjectionCache.write()` 需要 live Session，冷态不可直接用；可评估经 `sessionController` 短暂 resume 或官方提供的冷写回面（若无则记上游 seam 缺口）。
- B. 读面回落对齐官方：`getProjectionsFromCache(header, undefined, {})` miss 后回落 `{acceptLowerFormatVersion:true}`（至少对 `title`/`sessionListMetadata` 键），与 `session-controller/src/list.ts:293-294` 同形。
- C. 若官方有意取消冷写回（缓存只由 live 路径暖），则更新本包注释与 BUG-514 合同，去掉「恢复缺失 session_projcache」声称，并把 `warmed` 语义改为「本次 fold」而非「暖缓存」，避免误导。
- 不选「自造缓存写回绕过 Host 投影所有权」（迁移 Note 已否决自造缓存）。

## 修复判据

- 报告例：缺缓存行的冷会话经一轮对账后，`getProjectionsFromCache(header,undefined,{})` 不再恒 undefined（若走 A/B 暖缓存路线）；或注释/合同/`warmed` 语义与真实行为一致（若走 C 路线）。
- 邻接变体：低格式版本记录（identity.formatVersion < header.version）经回落读能命中（B）；第二轮重挂对账对已暖会话零 open。
- 负控/互补态：live 会话仍由 live 写路径暖缓存（run3 负对照保持）；损坏日志会话仍经 raw fallback 恢复标题（不因写回改动而回归 BUG-514/589/633）。
- 守卫落点：进程内真装配 spec（`tests/pack/contract/host-session-titles.spec.ts` 同范式），断言冷读后缓存状态与第二轮 open 计数。

## 修复关联

已修进树（`packages/deep-research-pack/src/index.ts` + `tests/pack/contract/host-session-titles.spec.ts`）；采用 B 读面 `acceptLowerFormatVersion` 回落 + C 校准 `folded` 日志/注释合同（vendor 0.3.0 缓存仅在 live 路径写回）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts",
    "exit": 1,
    "output": "AssertionError: openCalls=['s-lower-fmt', 's-miss-fmt'] !== ['s-miss-fmt'] (BUG-813：低格式版本缓存命中时不得重复 open；日志仍报 warmed)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.ts"
  }
}
```

同批 `probe-h1-h3.mts` 已实证 `lowerFormat: { strictUndefined: true, laxServed: true }` 与 `folded=4 renamed=1`。
