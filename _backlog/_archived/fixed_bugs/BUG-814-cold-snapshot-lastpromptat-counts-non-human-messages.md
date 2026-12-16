---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-814：coldSnapshotFromEvents 把非人类 user/message 计入 lastPromptAt，冷摘要 updatedAt 漂移

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；`coldSnapshotFromEvents` 对 `lastPromptAt` 增加 `source.kind === 'user'` 过滤对齐官方 `sessionListMetadataDefinition.apply`；去向：none — 局部谓词对齐；审查：agent — 黄金基准对照单测与 `probe-h1-h3.mts` 4001===4001 全绿）

## 症状

0.3.0 迁移新增的本地冷折 `coldSnapshotFromEvents`（`index.ts:314-338`）对 `lastPromptAt` 的判定与官方投影不一致：

- 官方 `sessionListMetadata` 投影（0.2.2 与 0.3.0 同形）只在 `event.type === 'user/message' && event.data.source.kind === 'user'` 时更新 `lastPromptAt`（`vendor/.../session-query/src/list-metadata.ts:19`；0.2.2 `git show dsh-v0.2.2-rc.5:packages/api/session-controller/src/list.ts` 的 `applySessionListMetadata` 同判据）。
- 本包 `coldSnapshotFromEvents` 对 **任何** `user/message` 都 `lastPromptAt = event.time`（`index.ts:327`），不看 `source.kind`。

后果：当冷会话走 fallback 折（损坏日志 / 持久化缺席 → raw fallback → `coldSnapshotFromEvents`）时，末尾的 `time-context` / `runtime-context` / `hook` 等非人类注入消息会把 `lastPromptAt` 抬到注入时刻，`buildColdSessionSummary` 的 `updatedAt = Math.max(header.createdAt, lastPromptAt)`（`session-title-fallback.ts:309`）随之漂移，客户端会话列表排序按错误时间排。

探针红证：种一个末尾含 `source.kind:'hook'` 的 `user/message`（time=9000）+ 未知事件（使严格读拒读、走 raw fallback）的会话，官方 fold `lastPromptAt=4001`（最后人类消息），本包冷摘要 `updatedAt=9000`。

真实样本发生率：免费样本（0.2.2 时代真实会话，只读复制）79 个中 **73 个** 末条 `user/message` 的 `source.kind` 为 `time-context`/`runtime-context`（非人类）——即一旦走 fallback，约 92% 真实会话的 `updatedAt` 会被抬高。

证据：`runtime/explore/2026-12-16-030-sweep/host-cold/probe-h1-h3.result.json` 的 `h2`（`officialLastPromptAt=4001` vs `packSummaryUpdatedAt=[9000,…]`）；发生率 = `runtime/explore/2026-12-16-030-sweep/host-cold/sample-incidence.result.json`（`total:79, nonUserLast:73`，`kinds:{time-context,runtime-context}`）。

## 分诊与授权

- 严重级：P1 — 静默做错：fallback 路径上冷摘要 `updatedAt` 与官方语义漂移，影响列表排序；不丢数据/不阻断主路径，非 P0。
- 表面 / 边界：host plugin / ② 行为（真装配 + 纯函数官方 fold 对照）。
- DSH 不变量：model-visible ⟺ logged 的下游一致性（同一事实「最后人类提问时刻」两份副本须逐字段一致）；fail-loud（静默选错值无诊断）。
- 触及面：pack 公共行为（冷摘要 `updatedAt` 经 `api-session/added` 进客户端列表）。
- 授权：自授权（P1 修理型：把 `lastPromptAt` 判定对齐官方 `source.kind === 'user'` 谓词，纯局部、不改读面结构）。
- 批：none。

## 复现

复现状态：稳定 — 命令。
边界：② 行为（keyless 进程内真装配 + 官方 `sessionListMetadataDefinition.apply` 对照）。

```bash
source tools/env.sh
node --import tsx/esm runtime/explore/2026-12-16-030-sweep/host-cold/probe-h1-h3.mts
```

读 `probe-h1-h3.result.json` 的 `h2`：`officialLastPromptAt=4001`，`packSummaryUpdatedAt=[9000,9000,9000]`（s-drift 会话经 raw fallback + coldSnapshotFromEvents 后广播的 `updatedAt`）。
发生率：`node --import tsx/esm runtime/explore/2026-12-16-030-sweep/host-cold/sample-incidence.mts` → `sample-incidence.result.json` 的 `nonUserLast=73/79`。

## 根因（假设 → 已证）

已证：`coldSnapshotFromEvents` 是 0.3.0 迁移为替代已删 `coldSnapshot` 新增的本地最小折（迁移 Note Decision 2 / `index.ts:313` 注释）。它手写 `title`/`blank`/`lastPromptAt` 判定，其中 `blank` 与官方一致（只认 `turn/start`，`index.ts:326` vs `list-metadata.ts:18`），但 `lastPromptAt` 漏掉了官方的 `source.kind === 'user'` 过滤（`index.ts:327`）。0.2.2 走官方 `coldSnapshot` → 注册投影 fold，天然带该过滤；迁移到本地折后过滤丢失。

根因证据：probe h2 官方 fold vs 本包摘要对照 + 源码行（`index.ts:327` 无 source 过滤 / `list-metadata.ts:19` 有）+ 79 真实样本 73 个非人类末条。
DSH 不变量：同一事实两份副本（官方投影 vs 本地冷折）逐字段对账漂移 = 表示层差分 bug。

## 牵出的失败类

- 同机制第 1 次（本地折替代官方投影时漏抄谓词）｜处置：类修 — 凡本地重折官方投影键，须逐谓词对照官方 `apply`（blank/lastPromptAt/title 三键全核）。
- 横切：`coldSnapshotFromEvents` 的 `title` 判定（取最后非空 trim 标题）与官方 `titleProjectionDefinition.apply`（无条件取最后 `session/title.data.title`，含空串）也有边界差异——空标题尾事件时本包保留旧标题、官方置空；本卡聚焦 lastPromptAt（发生率高、红证明确），title 边界差异记为邻接观察，修复时一并核对。

## 修法

pack 源局部修：`coldSnapshotFromEvents` 的 `lastPromptAt` 分支加 `source.kind === 'user'` 守卫，与 `list-metadata.ts:19` 同形：
`if (event.type === 'user/message' && (event.data as {source?:{kind?:string}})?.source?.kind === 'user') lastPromptAt = event.time`。
所属层 = pack 源（`src/index.ts`）。不选「改官方投影」或「让 fallback 走官方 getProjections」（fallback 正是官方读面拒读时才触发）。修复时同 diff 核对 title 谓词边界。

## 修复判据

- 报告例：末尾非人类 `user/message`（hook/time-context/runtime-context）的冷会话经 fallback 后，`lastPromptAt`/`updatedAt` 等于最后 **人类** 消息时刻（探针 s-drift 应回到 4001 而非 9000）。
- 邻接变体：纯人类消息会话不变；只有非人类消息（无人类 user/message）的会话 `lastPromptAt=null`（官方 init 语义）；`blank` 判定不受影响（仍只认 turn/start）。
- 负控/互补态：官方 `sessionListMetadataDefinition.apply` 对同一事件序列的 fold 与本包冷折逐字段一致（lastPromptAt + blank）。
- 守卫落点：进程内 spec（`tests/pack/contract/host-session-titles.spec.ts` 同范式）或纯函数对照 spec，断言本包冷折与官方 apply 在含非人类末条消息时一致。

## 修复关联

已修进树（`packages/deep-research-pack/src/index.ts` + `tests/pack/contract/host-session-titles.spec.ts`）；去向：none。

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
    "output": "AssertionError: emitted[0].updatedAt=9500 (time-context) !== officialMeta.lastPromptAt=4001"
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

同批 `probe-h1-h3.mts`：`h2.officialLastPromptAt=4001` 与 `packSummaryUpdatedAt=[4001, 4001, 4001]` 完全对齐。
