# Agent Note: Round 4 Wave H — 控制面清淤、`notes/` 归档、`triggers` 瘦身与 Matt Pocock 技能双 OS 融合

Status: implemented

## Problem

在 `HEAD eb66fdcd` 上，活跃控制面膨胀且存在显著信噪比腐烂：

1. **死账本与反减法底线阻碍清淤**：L0 门禁存在 6 道低信噪比规则（`doc-budgets`、`dev-skill-format`、`dev-parity`、`port-exclusive`、`hooks-active`、`call-surface`）；`test-path-redirects`（65/65 命中全在已豁免冻结区）、`waiver-metadata`、`no-unknown-casts-baseline` 与 `alignment-ledger` 已失去活面消费者；多处反减法底线（含 `noteCount < 50`）阻拦正常归档与减法。
2. **历史交付 Note 淤积**：`notes/implemented/` 膨胀至 150 篇，混有大量不再指导未来变更的一次性交付日志。
3. **触发索引腐烂与技能双 OS 重叠**：`_backlog/triggers.md` 膨胀至 65 行，其中大量项已过期或失活；3 支仓级技能（`reviewing-a-delivery`、`adding-a-test-asset`、`reproducing-a-failure`）与全局 Matt Pocock 技能内容重叠，多支仓特有技能存在过时路径与悬空指针。

## Decision

按 `38711e52`、`e5bd57ab`、`ad95a6f0` 与 `03476c83` 完成控制面减法与双 OS 技能融合：

- **门禁与死账本退役（`38711e52`）**：L0 门禁由 **45 → 39**（退役 `doc-budgets`、`dev-skill-format`、`dev-parity`、`port-exclusive`、`hooks-active`、`call-surface`，**保留 `root-layout` 且零改动 [root-layout.json](../../../checks/root-layout.json)**）；简化 `md-links`（移除搬家重定向账本）与 `doc-paths`（移除 `noteCount < 50` 反减法底线）；删除 4 份死账本并修复 55 处断链与 23 处反引号路径；同步更新 [gates-ledger.generated.md](../../../docs/reference/gates-ledger.generated.md) 与相关合同文档（`03476c83` 清除了 [architecture.md](../../../docs/architecture.md)、[testing.md](../../../docs/testing.md)、[code-discipline.md](../../../docs/contracts/code-discipline.md)、[runtime-layout.md](../../../docs/contracts/runtime-layout.md)、[policy.md](../../../docs/policy.md) 与 [discipline-matrix.md](../../../docs/reference/discipline-matrix.md) 中对退役门禁与账本的过时引用）。
- **一次性交付 Note 批量归档与封签（`e5bd57ab`）**：按"是否仍指导下次变更"的未来决策价值判据，以 `git mv` 归档 **88 篇**一次性交付 Note 至 `notes/archived/`（仅插入第 4 行 `Archived: 2026-12-30`），保留 **62 篇**活跃 ADR（含全部 3 篇 `root-layout.json` 强锁 Note、`2026-10-23-run-bundle-charter.md`、Wave E Note 与所有代码直引 Note）；重写 42 份活文档与 2 份归档池索引中的 150 处链接；通过 `record-archive-seal.ts --write` 封印 **337 篇**冻结件于 [manifest.json](../../../notes/archived/manifest.json)。本轮收口新增 Wave F/G/H 3 篇毕业 Note 后，活跃层为 **65 篇**。
- **`triggers.md` 瘦身、双 OS 技能融合与 `AGENTS.md` 零膨胀（`ad95a6f0`）**：
  - 将 [triggers.md](../../../_backlog/triggers.md) 由 65 行剪枝至 **15 条**活跃触发条件；
  - 将 [reviewing-a-delivery](../../../.agents/skills/reviewing-a-delivery/SKILL.md)、[adding-a-test-asset](../../../.agents/skills/adding-a-test-asset/SKILL.md) 与 [reproducing-a-failure](../../../.agents/skills/reproducing-a-failure/SKILL.md) 薄化为指向全局技能的仓内增量指针，保留并修复其余仓特有技能路径/锚点（含同步 [testing.md](../../../docs/testing.md) 锚点）；
  - 同步 [architecture.md](../../../docs/architecture.md) 与 [glossary.md](../../../docs/reference/glossary.md)；根 [AGENTS.md](../../../AGENTS.md) 字节数由 `6,203 B` 降至 **`6,068 B`（净减 `135 B`）**。
- **`.gitignore` 锚定修复（`ad95a6f0`）**：发现未锚定的 `runtime/` 误匹配 `mcp/src/runtime/`，改为 `/runtime/` 并同步更新 `runtime-layout.test.ts`。

## Alternatives considered

- **修改 `checks/root-layout.json` 或放宽 `root-layout` 门禁以扩大归档面**：明确否决——严格遵守红线，强锁 3 篇 Note 与 `root-layout.json` 零字节改动。
- **保留 4 份死账本的空 JSON 壳以维持旧引用**：明确否决——不留空壳或 compat shim，直接删除并清理全部活面引用。
- **在 `AGENTS.md` 中抄写新规程与 Wave F/G/H 细节**：明确否决——遵守 `AGENTS.md` 净增 `<= 0 B` 纪律，详情下沉至 `docs/` 与本 Note。

## Consequences

- **控制面显著减重且零死链**：L0 门禁 45 → **39**；活跃 `notes/implemented/` 150 → **62**（新增 Wave F/G/H 3 篇后 **65**），冻结封印 **337 篇**；`triggers.md` 65 → **15 条**；`AGENTS.md` **6,068 B**（`-135 B`）；`checks/root-layout.json` diff **0 行**；`vendor/dsh` 工作树 **0 改动**。
- **归档批与 `git diff --name-status` 对账**：`e5bd57ab`（133 文件）恰好包含 88 篇 `git mv` 归档 Note、42 份活面文档 + 2 份归档池索引 + 1 份 `manifest.json` 封印清单（共 133 项变更，全仓 `note-integrity` 与 `md-links` 校验一致；本轮收口将 Wave F/G/H 三张卡与 `what-and-eval-not-how-round4/` 研究目录一并归档）。
- **外部未决项**：Wave D 遗留的跨厂商 `exit 2 / NOT-RUN` 与人工盲审签字仍由活跃卡 [2026-12-29-waveD-followup-eval-and-delivery-gaps.md](../../../_backlog/issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md) 独立跟踪，未在本次冒充完成。

## Evidence

| 验证 | 结果 |
|---|---|
| `pnpm verify`（含 `note-integrity`、`md-links`、`md-anchors`、`doc-paths`、`root-layout`） | **39/39 PASS**（归档封印一致；收口后复验） |
| `record-archive-seal.ts` 封印核验 | **337 篇冻结件封印一致** |
| `checks/root-layout.json` 与 `vendor/dsh` 差异 | `git diff eb66fdcd..HEAD -- checks/root-layout.json` = **0 行**；`vendor/dsh` = **干净** |
| `AGENTS.md` 字节预算 | `6,203 B → 6,068 B`（**`-135 B`**） |
| `pnpm docs:gen` / `pnpm release:check` | **PASS**（`OK version=0.4.28`） |
