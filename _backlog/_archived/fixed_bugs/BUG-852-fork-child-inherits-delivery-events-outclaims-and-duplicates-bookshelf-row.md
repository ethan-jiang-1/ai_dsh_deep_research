---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-852：fork 子会话继承交付事件后夺走书架认领并把同一 run 折成两行

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；投影带出 `isSeeded`，`resolveRunSessionMatch` 非继承会话严格胜过 fork/rewind 继承会话，`partitionSidebarSessions` 将 fork 退入 `other` 并按 `slug` 对 `delivered` 去重，且 `agent/created` 对 `isSeeded` fork 跳过 Teams 自动开启；去向：none — fork/rewind 归属与分区收口；审查：agent — 投影/分区/宿主装配三面 42 项单测全绿）

## 症状

0.3.0 起，用户可以在聊天 UI 对一条已交付的研究会话做「分支」（fork；`ui-chat` 页脚动作
`forkAt` → `uiWorkspace.forkSession(sessionId, …, { atSeq })`，`branch_session_click`）。fork 子会话
携带 `isSeeded: true` 并**继承父会话的事件前缀**（vendor `core/session/src/types.ts:140`「Whether this
Session contains a fork-inherited event prefix」；`ui-chat/MessageItem.tsx:434`「a forked Session's
inherited history」）。子会话 origin 缺席 = 0.3.0 普通 fork 的规范形状（`types.ts:120`「Ordinary forks
omit this field」）。于是：

1. `resolveRunSessionMatch`（`src/lib/events/research-projection.ts:487`）只排除
   `origin === 'subagent'`，fork 子会话的继承投影（同 slug、`phase: delivered`）参与认领竞争，
   `score = Math.max(projection.updatedAt, row.updatedAt)`（`:493`）让 row.updatedAt 更新的子会话
   **夺走归属**——书架「进入会话 / 打开会话 / 打开终稿」全部改判到 fork 子会话；
2. `partitionSidebarSessions`（`src/lib/workspace/sidebar-partition.ts:151`）同样只排 `subagent`，
   父子两个会话对同一 `drt_<slug>` **折成两行「研究报告」**，且子会话按更新时间排在前；
3. 邻接面：`index.ts:552` Lead 自动开 Teams 只排 `subagent`——fork 子会话（origin 缺席、继承
   `agentPreset: 'lead'` 头）被当根会话自动开启 Agent Teams。

同机制在 rewind origin 上的变体已由同一探针证明（`h1_match_rewind_only` → `s-rewind` 夺认领）；
但 0.3.0-rc.2 本包组合内**没有产品入口创建 `origin:'rewind'` 会话**（全 vendor 只有类型/校验/
list 元数据/渲染面引用 rewind，无创建点），故本卡以产品可达的 fork 为正主，rewind 记为同判据
前置观察（证据文件 §H1）。

## 分诊与授权

- 严重级：P1 — 静默做错：一次 UI 分支动作即改判 run 归属 + 书架重复行 + 双会话共用同一 bundle
  的认领竞争；不丢数据、不阻断主路径，非 P0。
- 表面 / 边界：pack lib（`research-projection` 认领折算 + `sidebar-partition` 分区）/ host+client
  plugin / ② 行为（keyless 进程内真折算对照，负控齐）。
- DSH 不变量：表示层差分（「哪个会话拥有 drt_x」一份事实两份副本——认领折算 vs 分区折算——必须
  一致，且不得随 UI 分支动作静默翻转）；fail-loud（归属改判无任何诊断）。
- 触及面：pack 公共行为（书架认领、导航、重复行、Teams 自动开启）。
- 授权：自授权（P1 修理型：认领/分区面对继承前缀会话的判据收口，纯局部）。
- 批：none。session-compat2 留下的两条 P2 前瞻之一由本卡升级证实（fork 变体产品可达）；
  另一条（rewind 当根会话 → Teams）降为观察——产品不可达，见证据文件。

## 复现

复现状态：稳定 — 命令。
边界：② 行为（keyless 进程内：官方 wire 形状事件 × 真 `foldResearchRunEvents` /
`resolveRunSessionMatch` / `partitionSidebarSessions`）。

```bash
source tools/env.sh
node --import tsx/esm runtime/explore/2026-12-16-030-sweep/archive-claim/probe-archive-claim.mts
```

读 `probe-archive-claim.result.json`：

- `h2_match_all.sessionId = "s-fork"`（fork 子会话夺走认领；期望 `s-parent`）；
- `h2_partition = { deliveredIds: ["s-fork","s-parent"], duplicateDeliveredRows: 2 }`（同一 run
  两行「研究报告」，子会话在前）；
- 负控全绿：`neg_subagent_only = s-parent`（subagent 排除有效）、`neg_fork_other_cwd = s-parent`
  （cwd 不匹配排除有效）、`neg_no_projection = orphan`（无投影不编造认领）。

## 根因（假设 → 已证）

已证：0.3.0 会话构造语义改为「fork 子会话 origin 缺席 + `isSeeded: true` + 事件前缀继承」
（vendor `core/session/src/types.ts:120-142`）。本包三处消费面在 0.2.2 时代只需区分「subagent vs
根会话」，迁移后未引入「继承前缀（`isSeeded`）」维度：

1. `resolveRunSessionMatch` 的候选过滤只有 `origin === 'subagent'`（`research-projection.ts:487`），
   继承投影原样进竞争；tie-break 只有 isActive（`:497`），没有「非继承优先」。
2. `partitionSidebarSessions` 只排 `subagent`（`sidebar-partition.ts:151`），同 slug 双会话各自成行。
3. `index.ts:552` Teams 自动开启同判据缺口（邻接）。

根因证据：探针红证（fork/rewind 子会话均夺认领、重复行 2）+ 源码行 + vendor 语义行
（`types.ts:120`「Ordinary forks omit this field」/`:140` `isSeeded` 定义/`ui-chat apply.ts:322`
产品 fork 入口）。
DSH 不变量：表示层差分违例（认领面与分区面对「同一 run 的 owner」给出两行事实）。

## 牵出的失败类

- 同机制第 1 次（0.3.0 origin/`isSeeded` 新维度未进消费面判据）｜处置：类修候选 — 凡按
  `origin === 'subagent'` 收窄候选的会话消费面（认领、分区、Teams 自动开启），须同时决定
  `isSeeded` 继承会话的位次（排除或次序靠后），逐面核对。
- 横切：`session-title-fallback.ts:280` 与 `index.ts:147` 的 `parentSession !== undefined` 跳过
  谓词在 rewind 语义下反向失配（0.3.0 rewind 子会话「listed and used like an ordinary Session」
  却因 parentSession 指向归档源被跳过标题对账）——产品当前不可达，记观察不立卡（证据文件 §H1）。

## 修法

候选（排查中，待收敛）：认领面给继承会话让位——`resolveRunSessionMatch` 的 tie-break 在
`score` 相等链上加「非 `isSeeded` 会话优先」，或候选过滤直接跳过继承投影与在册 owner 同 slug 的
子会话；`partitionSidebarSessions` 对同 slug 投影去重（保留 owner 行）。选层与邻接面
（Teams 自动开启、rewind 前瞻判据）收口方式在排查中定，不预设。

## 修复判据

- fork 继承交付事件（`deliverables/presented` 前缀）的子会话不改变原会话的
  `resolveRunSessionMatch` 归属，书架对同一 `drt_<slug>` 只折一行；
- 邻接变体：rewind origin 子会话同判据（探针 `h1_match_rewind_only` 场景）；Teams 自动开启面
  同收口或显式记录为何不改；
- 负控保持绿：subagent 排除、cwd 不匹配排除、无投影 orphan 不回退；
- 探针三键（认领 / 分区行数 / 负控）下沉为进程内 spec（`tests/` 车道），不留慢速 E2E。

## 修复关联

已修进树（`src/index.ts` + `src/lib/events/research-projection.ts` + `src/lib/workspace/sidebar-partition.ts` + 对应 3 份单测）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "tests/pack/contract/host-projection-plugin.spec.ts",
    "tests/pack/detached-session-helpers.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts",
    "tests/cockpit/lib/workspace/sidebar-partition.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/pack/contract/host-projection-plugin.spec.ts",
    "exit": 1,
    "output": "AssertionError: fork 子会话 (isSeeded=true) 夺走 resolveRunSessionMatch 归属、delivered 出现 s-fork+s-parent 两行且 fork 子会话被误开 Agent Teams"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/lib/workspace/sidebar-partition.spec.ts tests/pack/contract/host-projection-plugin.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-projection.spec.ts"
  }
}
```

兼容校验：`host-projection ③` stateSchema/viewSchema 旧样本（不含 `isSeeded`）与新 `isSeeded` 布尔样本均严格通过且不回归 `crash-recovery-replay`。
