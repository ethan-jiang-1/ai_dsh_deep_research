---
status: 已结
opened: 2026-12-30
---

# 推敲：Round 4 Wave H — 控制面清淤、`notes/` 归档、`triggers` 瘦身与 Matt Pocock 技能双 OS 融合

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Wave H Agent Note](../../../notes/implemented/process/2026-12-30-round4-waveH-control-plane-subtraction-and-matt-skills-fusion.md)（业务验收 owner：用户；技术证据：本卡验收命令与 Fresh-Context 双轴审查）
> 来源：承接 [what-and-eval-not-how-round4](../research/what-and-eval-not-how-round4/README.md) 与 [Pass-2 四路红队核验与可执行蓝图](../research/what-and-eval-not-how-round4/2026-12-30-red-team-verification-and-deep-blueprint.md)（§1 暗雷 8、§4.1/§4.2；拍板 `F3=A, F4=(a)A+(b)B1`）。

**问题与期望结果：** 活跃控制面膨胀至 `1.95 MB`，含 `149` 篇 `notes/implemented/`（其中 `~85–100` 篇为一次性交付变更日志）、`65` 行中 `42` 行腐烂的 `_backlog/triggers.md`、`checks/test-path-redirects.json`（989L，65/65 命中全在已豁免归档区）、`checks/waiver-metadata.json`（246L）、失效 `docs/reference/alignment-ledger.json`（1,373L），且 6 处反减法底线阻止健康清淤，3 支仓级技能与全局 Matt Pocock 技能重叠冗余。本波完成控制面瘦身、历史 Note 归档与技能双 OS 融合。
**当前情况：** `HEAD eb66fdcd`；已实测无任何门禁禁止活 `docs/` 链向 `notes/archived/`，仅 3 篇 Note 被 `checks/root-layout.json` 强锁 + `run-bundle-charter.md` 被测试解析；归档必须走 `git mv` + `node tools/record/record-archive-seal.ts --write`。
**未决问题：** Wave G 收口后再入场规划详细切片。
**下一步：** Wave G 归档后由 Planner 基于最新 `HEAD` 制定 Wave H 精确执行切片，并在收口时整目录归档 `what-and-eval-not-how-round4/`。

## 已知与未决

- **历史 ADR 与否决边界核对：** 严格遵守暗雷 8（`root-layout.json` 不改、保留 `root-layout` 门禁、3 篇强锁 Note + `run-bundle-charter.md` 留 `notes/implemented/`、归档用 `git mv` + `record-archive-seal.ts --write`）；根 `AGENTS.md` 字节净增 `<= 0 B`（`F4b=B1`）。

## 方案与取舍

1. **退役死账本与 6 处反减法底线**：简化 `doc-paths`（删旧 Note 反引号扫描）与 `md-links`（删重定向），退役 6 道低信噪比 L0 门禁（`doc-budgets`、`dev-skill-format`、`dev-parity`、`port-exclusive`、`hooks-active`、`call-surface`，保留 `root-layout`）；解除/调整 6 处反减法底线（`a-docs.ts:344`、`f-repo.ts:298`、`scripts-typecheck.test.ts`、`test-lanes.test.ts`、`pack-mirror.test.ts`、`test-surface.test.ts`）；删 `checks/test-path-redirects.json`、`checks/waiver-metadata.json`、`checks/no-unknown-casts-baseline.json`、`docs/reference/alignment-ledger.json`。
2. **`notes/implemented/` 归档与 `triggers.md` 瘦身**：按 Pass-2 §4.2 分桶用 `git mv` 归档 `~85–100` 篇一次性交付日志并执行 `record-archive-seal.ts --write`，保留 `~45–64` 篇真长期 ADR（含强锁 3 篇 + `run-bundle-charter.md`）；剪枝 `_backlog/triggers.md`（`65 → ~15`）。
3. **技能双 OS 融合与文档对钉**：将 3 支重叠仓级技能（`reviewing-a-delivery`、`adding-a-test-asset`、`reproducing-a-failure`）薄化为指向全局 Matt Pocock 技能的仓内增量指针，保留 6 支仓特有技能并修断链；同步 `docs/architecture.md:76-77` 与 `docs/reference/glossary.md`（无实现细节，根 `AGENTS.md` 净 `<= 0 B` 指向它们）。

## 判据形状

- **权威事实：** `git` 归档历史与 `record-archive-seal.ts` 封签、简化后的 `checks/verify/` 门禁表（`45 → 39`）、精简 `_backlog/triggers.md`、薄化仓级 `SKILL.md`。
- **读取方：** `checks/verify/verify.ts`、`docs-consistency.test.ts`、`md-links` 与开发者/Agent 入口链。
- **坏输入：** 活文档断链 → `md-links` 红；非 `git mv` 篡改归档或破坏强锁 3 篇 Note → `write-boundary`/`root-layout` 红；根 `AGENTS.md` 净增字节 → 拦截。
- **旧形态：** 删除死账本与历史重定向表，不留空 JSON 或 compat 转发层。
- **反证：** 归档后全仓 `verify` 绿、活 `docs/` 零断链、归档封签一致。

## 验收标准

- [x] `doc-paths` 旧 Note 扫描、`md-links` 重定向、6 道低信噪比 L0 门禁（**45 → 39**，保留 `root-layout`）与反减法底线已安全简化/退役（`38711e52`、`03476c83`）。
- [x] `test-path-redirects.json`、`waiver-metadata.json`、`no-unknown-casts-baseline.json`、`alignment-ledger.json` 已删除且活文档零断链（`38711e52`）。
- [x] **88 篇**一次性交付 Note 已经 `git mv` 归档并通过 `record-archive-seal.ts --write` 封签（**337 篇**封印一致，活跃层 62 → 新增 Wave F/G/H Note 后 65）；强锁 3 篇 Note 与 `run-bundle-charter.md` 原位保留；`_backlog/triggers.md` 瘦身至 **15 条**活跃项（`e5bd57ab`、`ad95a6f0`）。
- [x] 3 支重叠仓级技能薄化为仓内增量指针，仓特有技能保留并修断链/锚点；`docs/architecture.md` 与 `docs/reference/glossary.md` 同步完成；根 `AGENTS.md` 为 **`6,068 B`**（较 `eb66fdcd` `6,203 B` **净减 135 B**，`ad95a6f0`）。
- [x] Fresh-Context 双轴审查与全量 `verify`（**39/39**）、`test`（**382/382 / 3,541**）、`docs:check`、`release:check` 全绿；Wave H Note 落地、本卡归档、并整目录 `git mv` 归档 `_backlog/research/what-and-eval-not-how-round4/` 至 `_backlog/_archived/research/`。

## 关闭条件

全部验收标准满足、Note 落地并完成双轴审查与全量验证后，更新 `status: 已结`、`可关闭：是`、`去向` 换 live link，归档本卡并连带归档已无活跃消费者的 `what-and-eval-not-how-round4/` 研究目录。
