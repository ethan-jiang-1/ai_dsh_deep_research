# Agent Note: Worker profiles：把 bounded 角色执行移出 Lead 克隆（D47）

Status: implemented

## Problem

省略 `agent_preset` 的 subagent 会落成 Lead 克隆，于是 scout/analyst/claim 这类一次性取证会带上 Lead 的 Team / goal / ask-user / present / subagent 全套工具面与角色人格。若不设薄 worker profile，bounded 角色执行就没有默认落点，深度预算与工具面继续靠人记。DSH 0.4.0-rc.2 删除了 workflow/Ralph 原语，原先挂在 `research-wave` 上的脚本扇出随之退场；worker profile 的现行形态只保留 `research-worker`，决定与迁移证据见 [0.4 迁移 Note](../process/2027-01-01-vendor-pin-bump-040rc2.md)。

## Decision

保留一个**非研究角色**的 worker profile，住 `packages/deep-research-pack/workers/`：

- `research-worker`：fs / fs-search / skill / todo / web / evidence（`evidence_write_card`）与 `research-tools` 的 worker 窄模式；无 Team / goal / ask-user / present / subagent。一次性取证、写卡、检索的默认叶子。
- Lead 的 `tool-subagent` 设 `agentPreset: research-worker`、`allowedAgentPresets: [scout, analyst, critic, research-worker]`；Scout / Analyst 默认 `research-worker`，允许 `scout` / `analyst` / `research-worker`，不再有任何 `research-wave` 路由。
- **路由矩阵**（`team-assembly`）：多轮协作走具名 `subagent(agent_preset=scout|analyst|critic)` 或 Team；单点取证与同质 cell 走 `research-worker`，由 Lead 一 cell 一个并行派发，按文件事实逐卡对账。没有脚本 executor、typed per-cell receipt 或 `waves/` 报告。
- **角色 skill 载体**：Lead 的 `customSkillDirs` 含 scout/analyst/critic 技能目录；`research-worker` 也挂 scout/analyst 技能目录。teammate composeFrom Lead 后可用 `skill` 加载角色方法论，raw `read` 只作 fallback。
- **研究角色仍是 4 个**（D2）；`workers/` 不计入 `presets/` 角色清单。D47 登记在
  [roles.md §0.1](../../../docs/contracts/roles.md) 与 [architecture.md §3](../../../docs/architecture.md)。

## Alternatives considered

- **只做合同纠偏、不加 worker**：G3/G4 仍靠文本，bounded 角色执行没有默认落点。不选。
- **砍 Team，全部走 subagent**：多轮 teammate 会丢持久协作与共享任务板。不选。
- **给 `spawn_teammate` 加 preset / 自定义 provider**：需要 vendor seam 或第二引擎，违反“不发明”；复活条件 = DSH 给 `spawn_teammate` 加 `agentPreset`。
- **第六个 preset 藏起来**：DSH 无 hidden 标志；选择器会显示。接受并命名清楚，不造 client 过滤层。
- **自写 workflow 替代引擎保住脚本扇出**：会变成新产品编排与真模型验收，超出兼容迁移；另开票（本轮否决）。

## Verification

以下为 2026-11-11 当时的验证记录（当时仍有 `research-wave`）；0.4.0-rc.2 后的现行证据见 [迁移 Note](../process/2027-01-01-vendor-pin-bump-040rc2.md)。

- `node dev/render-overlay.mjs`：overlay 含 workers；`overlay-fresh` 绿。
- `DSH_SMOKE_REAL=1 node scripts/smoke/preset.e2e.mjs`：5 角色 + 2 worker 真挂载
  ALL PASS；Lead 看见角色 skills；worker/wave 看见角色 skills；研究角色仍只看见自己的。
- `node scripts/smoke/release.entry.mjs --install-only`：安装域 7 个 preset 全挂；
  `dsh plugin remove` 后无残留。
- `node scripts/smoke/l4-lite.e2e.mjs`：全角色响应 + scout 工具调用 ALL PASS。
- 真模型 `request/header`（production overlay）：
  - `research-worker` = edit/glob/grep/present/read/read_image/skill/todo_write/
    web_fetch/web_search/working_directory/write；无 ask/goal/team/spawn/subagent/workflow。
  - `research-wave` = 同上 + `workflow`；无 ask/goal/team/spawn/subagent。
  - `analyst`（L4 真会话）= `present` / `subagent`；**无 workflow**（SHA 误用的工具面
    已消失）。
- `SubagentPresetSelection` keyless 检查：`agentPreset: research-worker` 时
  `resolve({}) = research-worker`；无默认时仍继承父。
- `pnpm test`：1165 pass / 0 fail（含 `tests/pack/workers.spec.mjs` 六条、
  `presets-wiring` 的 Lead 多技能例外、`presets.test` 的“研究角色不挂 workflow”）。
- `node scripts/dist/export-dist.mjs`：0.3.1 tarball 含 workers；`dist-tarball` 绿。

## Related

- [0.4.0-rc.2 vendor pin 迁移](../process/2027-01-01-vendor-pin-bump-040rc2.md)
- [Wave 执行归档](../../archived/architecture/2026-11-10-wave-execution-lens-fanout.md)（历史实现，已冻结）
- Oracle: [presets.spec.ts](../../../tests/pack/scripts/presets.spec.ts)

## Consequences

- **代价 = 选择器里多一个非研究条目**：`research-worker` 住 `workers/`、不计入 `presets/` 的四个研究角色；DSH 没有 hidden 标志，会出现在用户选择器里。换来的是省略 `agent_preset` 不再落 Lead 克隆，bounded 角色执行有默认落点。
- **代价 = 失去 typed per-cell receipt 与单 executor 对账**：上游删除了 workflow engine 与 `research-wave`；同质 cell 的并行、完成等待和证据文件核对改由 Lead 原生 subagent + 文件事实承担。历史会话可读，记录已删除 preset 的旧会话不可续。
- **代价 = 角色 skill 的挂载面变宽**：Lead 与 worker 都挂角色技能目录；换来的是 teammate composeFrom Lead 后可用 `skill` 加载角色方法论，raw `read` 只作 fallback。
- **残留风险**：`present` 是 host 层工具、worker 仍看得到，preset 无法移除；`c91d1525` 的 SHA 误用根因是 provenance 合同，由 provenance-hash-contract 修，worker 只是把 workflow 从普通 analyst 上拿走。
