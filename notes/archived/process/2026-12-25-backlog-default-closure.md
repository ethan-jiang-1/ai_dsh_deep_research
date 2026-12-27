# Agent Note: backlog 默认闭环：先 research 后 issue，完成即同变更归档

Status: implemented
Archived: 2026-12-27

## Problem

已落地的 issue 卡、已修好的 bug 卡仍留在活跃池，research 在其消费者归档后仍单独挂着；有的 issue 未先经过 research 就变成实现承诺，或者把“要不要成为 Note”当成一次要用户回答的流程问题。用户不得不反复提醒“归档 issue / bug / research”。

根因不是某张卡忘了动，而是默认路径没有写成执行者的义务：research 与 issue 的分工、issue 的 notes 准入、缺陷按机制成批修、归档与“收口”的触发，都只散在方法页或旧习惯里。

## Decision

把 backlog 的打扫卫生前移为默认闭环。正本是 [_backlog/AGENTS.md 默认闭环](../../../_backlog/AGENTS.md) 与 [_backlog/README.md 默认闭环](../../../_backlog/README.md)，根 [AGENTS.md](../../../AGENTS.md) 的“工作流速览”只留触发词与指针：

1. **先 research，后 issue。** 需要预研、调研或实验才有数的问题，缺省先起 `_backlog/research/<slug>/` 题名页（`消费者` 按题名页规矩写）；结论写进 `> 结论：` 并 `已定性` 后，要做的再 promote 成显性 issue，回填 `产出的卡` 并让 issue 回链题名页。清楚的小问题可直接开 issue；research 是默认路径，不是硬性前置。
2. **issue 按 notes 准入写。** 从开卡起按 notes 准入备齐问题、范围、排除项、核对过的 ADR/否决、真实备选、`## 验收标准`（现在做时）；到 `待落地` 时按 `issue-to-note` 选 `去向` 与载体；成不成 Note 按 notes 的准入三问判定，`none` 是合法结果——**不走 Note 不等于不走 notes 流程**。交付按 notes 生命周期同变更写/改 `implemented` Note（或 `proposed` RFC），不先销卡后补。
3. **同变更自归档，不候点名。** issue 落地 → `已结` 进 `_archived/settled_issues/`；bug 修好 → `已修` 进 `_archived/fixed_bugs/`；research 最后一个活跃消费者离开 → 整目录进 `_archived/research/`。用户说“收口”时扫全部活跃池，把已完结未归档的按此清掉并报告活口；它是兜底，不是日常归档的触发器。
4. **bug 先按机制聚类。** 修前扫活跃 bug 池，按机制归并，让一个 change 尽量承担同机制一组；每卡仍各有自己的 `fix-evidence`。只有产出类级规则/守卫且它是本批交付物时才写一篇批 Note，否则卡本身即批索引。
5. **归档不是批准点。** 已授权的交付一口气做完，不为归档、去向或写 Note 再向用户要批准；原授权边界照旧：`待落地` 不是授权，`等人拍板` 仅用户能翻，P0/触面等合同点仍按原规则。

## Alternatives considered

- **继续靠用户提醒或阶段“收口”再清扫**：这正是要消掉的用户负担；把执行者本来就该做的收尾变成用户记忆事项。
- **把 research 做成所有 issue 的硬前置**：清楚的小问题会被迫先造研究题；只在“需要预研、调研、实验才有数”时走 research，不设硬门。
- **每张 issue 都写 Note、每个 bug 都单独一个 change**：违反 notes 的边际价值准入，也重新拉高批修复的流程成本；`none` 与成批都是合法出口。
- **在根 AGENTS 重复全文**：常驻预算有限，重复必漂移；根只留触发词，细节归 `_backlog/` 两页。

## Consequences

- 完成项的归档不再等用户点名；issue 开卡即可被 notes 接收；失去消费者的 research 不再孤立悬挂。
- `_backlog/AGENTS.md` 常驻字节增加约 0.4 KB，仍留 ≥5% 预算余量；这条规则靠常驻条文与语义自审，不新增机械门禁（“需要预研”“可归并”是判断，不能机械判）。
- “收口”从口语变成有定义的兜底清扫；未完成项仍留在活跃池，不得用归档假造完成。
- 既有状态机、P0/触面授权边界、fix-evidence 与 Note 准入不变。

## Verification

- 文档面门禁（`node checks/verify/verify.ts`）：md-links / md-anchors / doc-paths / doc-budgets / doc-now-only / note-tree / note-format / note-owner / note-graduation-rewrite 等全绿；`_backlog/AGENTS.md` 5770/6144 B、根 `AGENTS.md` 14838/16384 B，均留 ≥5% 余量。
- 文档面聚焦回归：`node_modules/.bin/vitest run --project checks tests/checks/repo/{docs-consistency,note-owner,note-tree,note-paths,navigability-contract}.test.ts` —— 5 文件 / 47 用例全绿。
- `entry-chain-probe` 真模型复跑取到原文（首跑启动横幅超时，换端口重跑）：Q1/Q2 语义正确，但词面预过滤因「实行/审批」等近义词与 markdown 链接括注只判 Q3 PASS。按探针「词面预过滤 + 原文人工复核」的既定口径记语义通过，不改判据。
- 全仓 `pnpm verify` 在 `_dist` 重导出后全绿。工作树稳定后全量 `pnpm test` 实跑：427/429 文件、3607/3611 用例通过；余 4 个失败在本 diff 之外——`tests/checks/test-infra/layering.test.ts` 3 项（round8-wave2/3/6 新测试含 `spawn`，违反 tests 层禁子进程）+ `mutation-core.test.ts` 1 项（M-PA1 变异锚点在 waiver 改写后失效）。全量不记为通过。
- 本变更改根 `AGENTS.md`、`_backlog/{AGENTS,README}.md`、`_backlog/{issues,research,bugs}/README.md`、`_backlog/methods/bug-to-fix.md`，重导出 `_dist/安装手册.md` 的 sha，并新增本篇；无新门禁。

## Related

- 现行状态机与授权边界：[backlog 流程显性化 Note](2026-10-12-backlog-process-borrow.md)
- 归档池代谢（L0/L1/L2）：[Backlog 归档代谢 Note](2026-12-13-backlog-archive-metabolism.md)
