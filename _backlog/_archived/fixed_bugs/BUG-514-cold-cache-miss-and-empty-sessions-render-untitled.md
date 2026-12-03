---
status: 已修
severity: P2
opened: 2026-12-03
closed: 2026-12-03
---

# BUG-514：禁止侧栏出现「未命名」会话（冷读缓存缺失与历史零回合空壳显露）

> 严重级别：P2｜发现：2026-12-03｜状态：已修 — 本仓 smoke 隔离、空壳清理与下游 Host 半插件冷热对账兜底均已落地（零修改 `vendor/dsh/`），3083 实跑 218 条会话侧栏零「未命名 / Untitled / 未分组」；去向：none — 下游局部防御，审查：agent（2026-12-03）

## 症状

1. 在 3083 研究通道左侧栏「研究工作区」与「未分组」桶下出现大量「未命名」行（用户反馈："不管什么样，不许有什么未命名这种事情，否则根本没法用"）。
2. 本仓 2026-12-03 现场同时复现了三种路径：
   - 在飞通道与 `snapshot-replay.entry.mjs` 并发共用 `DSH_HOME=runtime/harness-home`，新写会话未进入在飞 3083 内存的 `workspace.json` 与 `session_projcache`，全部掉进「未分组 / 未命名」；
   - `session_projcache` 缺席的冷会话（实证样本 `session-e2e00001-0000-4000-8000-000000000001`，日志内实际存在 `session/title: "E2E 停摆横幅计时测试"`）在重启后仍显示为「未命名」；
   - `runtime/harness-home` 历史积累的 52 个零回合空壳会话（`seq <= 3`、`title: null`）在缓存失效或冷加载时会直接变成「未命名」。

## 分诊与授权

- 严重级：P2 — 导致侧栏会话清单失去可辨识性、无法定位历史研究与当前会话。
- 表面 / 边界：`checks/smoke/snapshot-replay.entry.mjs`、`tools/clean/runtime-clean.mjs`、`checks/lib/channel/runtime-clean-core.mjs`、`packages/deep-research-pack/src/{index.ts,session-log-fallback.ts,session-title-fallback.ts}`（严格下游扩展，零改只读 `vendor/dsh/`）
- DSH 不变量：never silently degrade identity — 历史会话不得退化成无区别的「未命名」，零回合废空壳不应进入可见历史列表。
- 触及面：本仓下游 `packages/deep-research-pack` + `checks/` + `tools/`（严格不修改 `vendor/dsh/`）。
- 授权：P2 缺陷按仓库流程自授权闭环。
- 批：none

## 复现与根因（已证）

1. **已在本仓定位并修掉的触发源**：
   - [snapshot-replay.entry.mjs](../../../checks/smoke/snapshot-replay.entry.mjs) 原先直写共享 `runtime/harness-home`，导致回放会话立即在在飞 3083 界面变成「未分组 / 未命名」；
   - [runtime-clean-core.mjs](../../../checks/lib/channel/runtime-clean-core.mjs) 与 [runtime-clean.mjs](../../../tools/clean/runtime-clean.mjs) 未将零回合空壳（`untitled-empty-session`）、repo 根探针组及 `runtime/` 内烟雾工作区纳入审计与 `--prune-home` 清理。
2. **下游冷热对账兜底原因（无需修改 `vendor/dsh`）**：
   - 上游 `vendor/dsh/packages/api/session-controller/src/list.ts`（L167-L181）在 `session_projcache` 缺失时设 `blank: metadata?.blank ?? false` 而不冷折叠日志；进一步地，历史 `Nov 11` 残留的 `session-ad99c7ef-78a2-428b-816f-e20a00a08326` 与 `session-bfe3a321-69e1-4d4e-a53c-ca2f4c9802e5` 因携带跨会话 `session-log-deepseek/delivery-accepted` 标记被 `inspect` 判为 `SESSION_QUERY_CORRUPT_SESSION`，也长期缺 `session_projcache` 并显露为「未命名」。
   - `packages/deep-research-pack/src/index.ts` 通过 DSH 原生 Cordis 服务接缝（`ctx.inject(['sessionQuery', 'sessionProjectionCache', 'sessionController'], ...)` 与 `ctx.inject(['sessionTitle'], ...)`）完全在下游接管启动冷态对账（常规 `inspect` + 历史 v4 校验失败的多帧 zstd 原日志只读回退 `readRawSessionFallback` → `coldSnapshot` + 非空无标题 `rename` + `api-session/added`）及活会话 `turn/end` / `session/disposed` 尾保底。

## 本仓已落地缓解（2026-12-03）

1. [snapshot-replay.entry.mjs](../../../checks/smoke/snapshot-replay.entry.mjs) 改为独立 `runtime/smoke-workspace/snapshot-replay-home`（复制 profile 隔离，结束清理），并发运行不再向持久 `runtime/harness-home` 注入任何未分组/未命名会话。
2. [runtime-clean-core.mjs](../../../checks/lib/channel/runtime-clean-core.mjs) 与 [runtime-clean.mjs](../../../tools/clean/runtime-clean.mjs) 新增 `isUntitledEmptyProjcache`、`pruneOrphanSessionIds`、repo 根会话组与 `runtime/` 内路径工作区裁剪及 `--audit` 告警（回归守卫：[runtime-clean.spec.mjs](../../../tests/run/channel/runtime-clean.spec.mjs)）。

## 下一步与修复判据

1. Host 半插件启动冷对账自动将缺失 `session_projcache` 的冷会话（含常规与历史 v4 `SESSION_QUERY_CORRUPT_SESSION` 样本 `session-ad99c7ef` / `session-bfe3a321`）回填投影缓存，非空无标题会话持久化补写语义标题并广播 `api-session/added`，零回合 `blank` 空壳保持隐藏不误改。
2. 活会话在 `turn/end`（或已开回合的 `session/disposed`）若仍无 `sessionTitle.get(session)`，确定性补写（`user/message` → `agent/inbox/spliced` → `assistant/message` → `preset · 工作区`）；不干涉已有标题与 subagent。
3. 3083 真通道重启加载并展开全部溢出分组后，`/api/session/list`（218 条）与浏览器渲染行「未命名 / Untitled / 未分组」计数均为 `0`。

## 修复落地（2026-12-03）

1. 新增纯函数兜底模块 [session-title-fallback.ts](../../../packages/deep-research-pack/src/session-title-fallback.ts) 与只读多帧 zstd 原日志回退解析 [session-log-fallback.ts](../../../packages/deep-research-pack/src/session-log-fallback.ts)，并登记至 [tsconfig.host.json](../../../packages/deep-research-pack/tsconfig.host.json)。
2. 在 [index.ts](../../../packages/deep-research-pack/src/index.ts) 保持顶层 `inject = []` 头不变下，通过 `ctx.inject(['sessionQuery', 'sessionProjectionCache', 'sessionController'], ...)` 与 `ctx.inject(['sessionTitle'], ...)` 完成冷态对账与活会话尾保底，零侵入 `vendor/dsh/`。
3. 3083 实跑复核：启动自动回填 `session_projcache/sessions/session-ad99c7ef-78a2-428b-816f-e20a00a08326.json`（8845B）与 `session-bfe3a321-69e1-4d4e-a53c-ca2f4c9802e5.json`（22410B）；Playwright 全量展开侧栏并核验 `/api/session/list` 共 218 条会话，`badListItems = 0`、`UI untitled/Untitled/未分组 = 0`。

```json fix-evidence
{
  "changes": [
    "_backlog/_archived/fixed_bugs/BUG-514-cold-cache-miss-and-empty-sessions-render-untitled.md",
    "_backlog/bugs/README.md",
    "_backlog/_archived/fixed_bugs/README.md",
    "_dist/安装手册.md",
    "docs/reference/cockpit-registry.generated.md",
    "packages/deep-research-pack/src/index.ts",
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "packages/deep-research-pack/src/session-title-fallback.ts",
    "packages/deep-research-pack/tsconfig.host.json",
    "tests/INDEX.generated.md",
    "tests/pack/contract/session-title-fallback.spec.mjs",
    "tests/pack/contract/host-session-titles.spec.mjs",
    "tests/fixtures/asset-ledger/ledger.json",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 1,
    "output": "ERR_MODULE_NOT_FOUND session-title-fallback.ts; host-session-titles ① actual=[], ② actual=[]"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/pack/contract/session-title-fallback.spec.mjs tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.mjs"
  }
}
```

## 修复关联

去向：none
审查：agent（2026-12-03）
