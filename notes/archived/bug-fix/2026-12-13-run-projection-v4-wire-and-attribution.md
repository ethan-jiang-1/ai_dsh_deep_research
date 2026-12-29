# Agent Note: 运行态投影按 v4 wire 与目标归属解读，补丁路径对齐 DSH parsePatch（BUG-803 / BUG-804）

Status: implemented
Archived: 2026-12-30

## Problem

运行态观察投影在两个地方把“事件形状/目标归属”当成了假设：

1. **BUG-803**：`health.ts` 把没有嵌字 `.error` 的 `turn/end reason=interrupted` 当成功收口，
   清空本回合已记录的 retry/工具失败，静默超阈值也不告警；`research-turn.ts` 的
   `toolResultOutcomeOf` 只读 `data.callId`/`source.callId` 与块级 `isError`，漏掉 DSH v4 标准的
   `message.toolCallId` / `message.isError`，失败写盘无法撤回里程碑；`apply_patch` 的
   `*** Delete File:` 被 `toolWritePathsOf` 当产物写，删除 `protocol.json` 反而点亮里程碑。
2. **BUG-804**：一次 `apply_patch` 可以同时写多个 `drt_<slug>`，而 `research-projection` 用全量
   写路径判 `hasSubstantiveWrite`、`writeSlug` 只取首个 slug——`drt_other/findings.md` 会把已交付的
   `drt_demo` 误标成 `reopenedAt`。同时 `patch-targets.ts` 对头部路径做 `trimUnicode`，而
   `vendor fs-patch parsePatch` 保留冒号后的额外前导空格（实际写入 `' drt_demo/...'`），两边目标漂移。

## Decision

1. **事件字段按 v4 canonical 解码**：`turn/end` 的 `reason.type|kind` 属
   `interrupted/aborted/cancelled/canceled` 时不清空既有错误，无既有错误则记 `turn interrupted`；
   `tool/result` 同时读 `message.toolCallId`、`message.isError` 与块级字段。
2. **按目标归属判重开**：`hasSubstantiveWrite` 只统计属于当前 `writeSlug` 的 `drt_<slug>/` 路径；
   其它 bundle 的写不触发本 bundle `reopenedAt`，同一 bundle 的实质写仍正常置位。
3. **apply_patch 删除不是里程碑**：里程碑路径改用 `extractApplyPatchOps`，过滤 `kind === 'delete'`，
   保留 add/update 与 `Move to` 目标。
4. **补丁路径与 DSH `parsePatch` 逐字对齐**：头部路径只 `trimEnd` 尾随空白，保留额外前导空格
   （与 vendor 写入目标一致）；`extractApplyPatchPaths`/fallback 扫描同规则。含前导空白的路径
   在守卫侧按真实目标判定，不再被错误规范化成另一个文件。

## Alternatives considered

- **在 UI 层把失败/删除“当作没发生”**：事件仍会进投影，下一次消费仍错；根因是解码与归属。
  否决。
- **只修 `health.ts` 的 stalled 判定**：`lastTurnError` 丢失去仍会让“为什么停了”无解释。否决。
- **按首个 slug 继续，忽略多 bundle**：正是 BUG-804 误伤；按 path 前缀归属才是事实。否决。
- **把 patch 路径异常空白一律拒绝**：guard 与 DSH 写入目标会继续分叉（DSH 实际写空格文件名）；
  逐字对齐 parsePatch 才能保证守卫看到的是会被写的那个路径。否决。

## Consequences

- 中断回合不再伪装成“已恢复”，停摆横幅能带出最后一次真实失败；v4 失败回执能撤回里程碑，
  `apply_patch Delete` 不再点亮产物卡。
- 跨 bundle 的补丁只影响各自 bundle；已交付报告不会因别的 run 写入被误翻“重跑中”。
- `patch-targets` 与 `parsePatch` 的差分守卫新增前导双空格样本；路径语义漂移立即红。
- 后续新增投影消费 `turn/end` / `tool/result` / `apply_patch` 时必须复用这些 canonical 解码与
  `extractApplyPatchOps`，不另写形状假设。

## Verification

- `node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/health.spec.ts tests/cockpit/client/research-turn.spec.ts tests/cockpit/lib/events/research-projection.spec.ts`
  与 `node_modules/.bin/vitest run --project vendor tests/vendor/patch-targets-parity.vendor.spec.ts`
  （注入旧行为后逐例转红，还原后绿）。
- `node checks/verify/verify.ts`、`pnpm test`、`pnpm test:vendor`。

## Related

- BUG-803（`_backlog/_archived/fixed_bugs/BUG-803-health-wipes-error-on-interrupted-turn-and-research-turn-ignores-v4-result-and-delete.md`）
- BUG-804（`_backlog/_archived/fixed_bugs/BUG-804-multi-file-apply-patch-triggers-false-reopened-and-drops-second-bundle.md`）
