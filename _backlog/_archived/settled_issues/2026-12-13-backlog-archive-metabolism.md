---
status: 已结
opened: 2026-12-13
---

# 推敲：Backlog 归档按池分治与自动化代谢（L0 / L1 / L2 + 冷账本固化）

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [notes/implemented/process/2026-12-13-backlog-archive-metabolism.md](../../../notes/implemented/process/2026-12-13-backlog-archive-metabolism.md)

**问题与期望结果：** 截至 2026-12-13，`_backlog/_archived/` 已膨胀至 1,219 个跟踪文件（12.38 MB，占全仓 2,995 个跟踪文件的 40.7%，是产品包 `packages/` 的 4 倍），其中 `fixed_bugs/` 759 张中 83.4% 产自近 30 天（仅按自然日窗口清不动），`research/` 63 题（271 文件 / 6.05 MB）占体积近半。`node checks/verify/verify.ts` 4.54s 中约 3.7s（~80%）消耗在 `md-links`、`md-anchors`、`backlog-liveness` 与 `archived-note-pointer` 对 `_backlog/_archived/` 的全量扫描；1,474 条 `md-links` 重定向与 449/547 条 `archived-note-pointers` 均来自归档卡。期望在不降低门禁严格度、零新增 `vendor/dsh` 或 `notes/archived` 改动、且浅克隆（`--depth=1`）完全零依赖的前提下，落地 **L0（有界热窗工作树）+ L1（单一 $O(1)$ 机读冷账本 `_backlog/_archived/ledger.json`）+ L2（Git 历史按需直读）** 与自动化 GC/查档工具，把 `_backlog/_archived/` 长期压定在 <= 250 文件。

**当前情况：** 本仓在 `ai_dsh_bsimulation` 同题方案（`2026-12-13-backlog-archive-metabolism.md`）基础上，实盘核实本仓独有 6 处耦合：① `guard-red-record` 校验 `tests/` 标题声明的 721 个 `BUG-nnn`（665 个 <= `BUG-712`）；② `backlog-liveness` 校验已修卡 `json fix-evidence` 的 `guard.path`（569 卡收敛为 159 个唯一守卫文件）与 `escape-ledger.ts` 的 `sampleBugIds`；③ `archived-note-pointers.json` 547 条中 449 条源在归档卡片/索引；④ `test-path-redirects.json` 33 条归档终点仅被归档卡内部引用（70/70）；⑤ `_backlog/bugs/README.md` 含 350 条归档链接墙及重复标题，`checks/lib/harness/gates-cases.ts` 硬编码改写真实老卡 `2026-10-18-research-method-config-ux.md`；⑥ `notes/implemented/`（79 篇 / 157 目标）与 `_backlog/triggers.md`（22 目标）大量以可点击相对链接指向 `_backlog/_archived/`。

**未决问题：** 无（Owner 于 2026-12-13 已授权按本卡 D1–D4 方案自主推进落地）。

**下一步：** 按 Slice 1（地基与 6 处门禁解耦）→ Slice 2（GC 引擎、CLI 与历史查档探针 + 全套先红后绿）→ Slice 3（首轮分池清理、还原实测、文档同步与闭环归档）两提交推进。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - [docs/policy.md](../../../docs/policy.md) & [docs/contracts/git-boundary.md](../../../docs/contracts/git-boundary.md)：遵守 `checks`（judge）/ `probes`（show）/ `tools`（operate）三面三分与根目录白名单冻结（零新增根目录）；`notes/archived/` 保持 `note-seal` sha256 封印完全不动。
  - [notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md](../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)：不改 `guard-ledger` / `guard-red-record` 的 `BUG-nnn` 入账键，仅在 `guard-red-record` 扩展 `活跃 ∪ 热窗 ∪ ledger.prunedIds` 查询面。
  - [notes/rejected/process/2026-10-23-gate-registry.md](../../../notes/rejected/process/2026-10-23-gate-registry.md)：不重排 `verify` 注册表框架，沿现有 A–F 域模块化接驳。

## 方案与取舍

1. **D1（三池热窗与挂起池）**：`fixed_bugs/` 按编号倒序留最新 60 张；`settled_issues/` 按文件名倒序留最新 30 张；`research/` 留归档后 30 天内（出树需显式 `--include-research`）；`suspended_bugs/` 与 `suspended_issues/` 常驻 L0 不参与自动 GC。
2. **D2（反向溯源与冷指针）**：默认 GC 对所有活面入链 Fail-Closed 跳过；提供显式 `--demote-provenance` 模式将 `notes/implemented/`、`notes/rejected/`、`_backlog/triggers.md` 中纯溯源历史链接降级为反引号冷指针（`` `_backlog/_archived/...` ``），由 `backlog-liveness` 的 `coldBacklogPointerProblems` 对照 `盘面 ∪ ledger.prunedIds` 校验；`.agents/`、`docs/`、`packages/`、`tests/`、`checks/`、`tools/`、`probes/`、`snapshots/` 与活跃 `_backlog/` 的入链无条件硬保护跳过。
3. **D3（`notes/archived/` 边界）**：本轮不动 `notes/archived/` 本体；仅同步清理 `checks/archived-note-pointers.json` 中已出树卡片与裁剪后索引失去的源条目。
4. **D4（守卫防删网与防回退）**：已出树卡 `guard.path` 去重沉淀进 `ledger.json` 的 `permanentGuards`，`backlog-liveness` 持续校验其在盘存活；`watermark.nextBugIdFloor` 由 `staged-change-pairing` 与 `backlog-liveness` 双向单调护卫；`epochs[]` 记父提交 SHA，零新增 Git Tag 污染。
5. **否决备选**：否决工作树内建 `_cold/` + `.rgignore`（污染 `git ls-files`、GitHub 与 IDE 索引，需交两遍迁移税）、按月拆 `YYYY-MM/` 子目录（83.4% bug 在近 30 天内且打散路径契约）、新增 `refs/tags/` 或 orphan 分支（增加 `git fetch` 握手开销）。

## 判据形状

- 权威事实：`tools/clean/backlog-gc.ts --apply` 确定性写出 `_backlog/_archived/ledger.json`（`schema: 1`、`watermark.nextBugIdFloor`、`prunedIds.{fixed_bugs,settled_issues,research}`、`permanentGuards`、`epochs[]`）。
- 读取方：`backlog-liveness`（`checks/lib/repo/backlog-liveness.ts` + `f-repo.ts`）、`guard-red-record`（`f-repo.ts`）、`escape-ledger`（`checks/lib/repo/escape-ledger.ts`）、`md-links`（`a-docs.ts`）、`staged-change-pairing`（`checks/lib/repo/staged-change-pairing.ts`）、`probes/analyze/backlog-history.ts`。
- 坏输入：缺 `ledger.json` 合法存在但 JSON/schema 损坏 → 红；`nextBugIdFloor` 小于已出树最大 BUG 号或在暂存区回退 → 红；`permanentGuards` 路径被删 → 红；已出树 ID 与盘上目录/卡重复 → 红；冷指针/热窗拼错假 ID → 红。
- 旧形态：无 `ledger.json` 时各门禁保持原有行为（`loadBacklogLedger` 返回 `exists: false`，兼容所有合成小夹具单测）；`_backlog/bugs/README.md` 350 条历史墙与 `gates-cases.ts` 真实卡硬编码在 Slice 1 同步替换。
- 反证：`tests/checks/repo/backlog-archive-ledger.test.ts`、`tests/checks/repo/backlog-gc-core.test.ts`、扩展后的 `escape-ledger.test.ts` / `staged-change-pairing.test.ts` / `backlog-liveness.test.ts`，以及 `gates.e2e` 新增注入案例。

## 验收标准

- AC1（冷账本与单调防回退）：`ledger.json` 具备严格 schema 校验与盘上/暂存区单调守卫；`computeNextBugId` 取盘上最大号与 `nextBugIdFloor` 之上界 + 1，永不回退。
- AC2（6 处门禁完整闭环不降级）：`guard-red-record`、`backlog-liveness`（含 `permanentGuards` 存活与冷指针拼写校验）、`escape-ledger`、`md-links`（含冻结卡互引与重定向终点）、`staged-change-pairing`、`gates-cases.ts` 全部接入 `ledger.json` 并具负测证明假 ID/删守卫/回退必红。
- AC3（Fail-Closed GC 与幂等性）：`pnpm backlog:gc` 默认 `--dry-run` 不写盘；硬链接源无条件跳过；`--demote-provenance` 安全改写纯溯源引用并同步更新 `archived-note-pointers.json` 与各池 `README.md`；重复 `--apply` 幂等且不追加空 epoch。
- AC4（按需还原与浅克隆独立）：`pnpm backlog:history <id>` 可从 `epochs[].parentSha` 原文还原已出树 BUG/Issue/Research；`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware` 在浅克隆下 100% 仅靠 L0 + L1 通过。
- AC5（首轮代谢实测与收口）：首轮清理后 `_backlog/_archived/` 常驻文件 <= 250；`pnpm verify` 耗时显著下降；`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm docs:check` 与定向 `gates.e2e` 全绿。

## 关闭条件

- 完成 Commit 1（地基与工具）与 Commit 2（首轮清理、还原实证、文档与决策 Note 同变更交付）且全部门禁与测试全绿后，状态翻为 `已结`、`可关闭：是` 并归档至 `_backlog/_archived/settled_issues/`。

## 执行与验证汇总

- **Commit 1（`ac561218`）**：落地 `_backlog/_archived/ledger.json`、纯核 `checks/lib/repo/backlog-archive-ledger.ts` 与 `backlog-gc-core.ts`、6 处门禁/夹具接入、CLI `tools/clean/backlog-gc.ts`、还原探针 `probes/analyze/backlog-history.ts` 与单测/门禁负例，全量校验通过后落锚。
- **首轮 GC 与还原实测**：`pnpm backlog:gc --pool all --include-research --demote-provenance --apply` 出树 1,002 文件（`_backlog/_archived/` 由 1,219 文件降至 217 文件），降级 60 份溯源文档 157 条链接、收敛 `checks/archived-note-pointers.json` 433 条条目、沉淀 142 个永久守卫、`nextBugIdFloor=711`、硬保护跳过 7 项；`--dry-run` 验证 100% 幂等，`pnpm backlog:history` 完成 L2/L0 原文还原；`verify.ts` 耗时由 4,541 ms 降至 2,389 ms（65/65 全绿）。
- **审查**：已完成两提交全量门禁、测试与自审收口，同步补齐 `_backlog/_archived/AGENTS.md` 与 `_backlog/` 内部自足规则及容错速查表（`checks/doc-budgets.json` + `docs-consistency` 守卫均绿），状态翻为 `已结` 并随 [归档代谢 Note](../../../notes/implemented/process/2026-12-13-backlog-archive-metabolism.md) 同变更归档。
