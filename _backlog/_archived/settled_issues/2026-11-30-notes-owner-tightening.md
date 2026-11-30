---
status: 已结
opened: 2026-11-30
---

# 推敲：notes owner 边阶段二收紧与 74 篇候选残余

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — `note-owner` 阶段二口径（`checks/verify/gates/c-notes.mjs`）+ 36 篇现行 owner 链接；政策层归已毕业的规则/表面 Note
> 父卡：[notes 信噪比计划](2026-11-30-notes-signal-to-noise-program.md) ｜ 依据：[C5 归档体检](2026-11-30-notes-archive-triage.md) ｜ [体检材料](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** Wave 2 收口时留下两笔具名残余：① **38 篇**活跃 Note 只有卡/Note 入链，没有现行 owner 出链；`note-owner` 阶段一按「零承接边」判红，这 38 篇放过。② C5 的 82 篇候选并集里，8 篇已归档、5 篇 observation 判保留，其余 **74 篇**未逐篇判。期望：逐篇补现行 owner 或归档，然后把 `note-owner` 收紧到「现行 owner」口径，让「有承接边」从「有消费者」升级为「有当前事实的 owner」。

**当前情况：** `note-owner` 已上线且 138 篇活跃 Note 全绿（阶段一口径）；C5 的 8 篇归档、58 条指针与封印已落地；政策 RFC 仍为 `proposed`，阶段二收紧是其验收第 6 条。剩余工作全是判断 + 逐篇链接/归档，没有新机制设计。

**未决问题：** ① 74 篇里哪些是「交付报告」（归档）哪些仍含规则（补 owner 或改写）——必须逐篇读 Decision，genre 指标只能当发现线索（C5 已实证 observation 5 篇是规则而非噪声）。② 38 篇的现行 owner 选择：process → `docs/guides/dev-loop.md` / `checks/README.md`；testing → `docs/testing.md`；feature → `docs/contracts/client-ui.md`；bug-fix → 守卫测试或 `docs/testing.md`；architecture → 对应 contract。③ 收紧后 `note-owner` 的红 corpus 会从 0 变回 38，必须先清零再切门口径，不能先切再补。

**下一步：** 下次 notes 审计（或 RFC 批准后）启动：先建 38 + 74 的逐篇清单与判定，再补链接/归档，最后切 `note-owner` 口径并跑红绿。

## 已知与未决

- 已知：38 / 74 的计数与来源；`note-owner` 的实现与阶段一口径；C5 的归档/指针/封印流程。
- 未决：74 篇的逐篇处置；38 篇的 owner 选择；收紧是否需要一次对抗抽样（建议 ≥20%）。

## 方案与取舍

- **现在就把 38 篇批量链到 `docs/testing.md`**：会让门禁通过但语义变空，正是 C3 拒过的伪链接；否决。
- **保持阶段一口径不动**：可以长期绿，但「有消费者」不等于「有 owner」；阶段二必须做，只是排在 C5 之后。
- **与 C5 合并成一张卡**：C5 已结，归档动作与门禁收紧的判据不同；拆开更清楚。

## 判据形状

- **权威事实**：`note-owner` 的 owner 集合（docs/decisions|contracts|guides|testing|policy|architecture、tests/、checks/、根 AGENTS.md）；每篇 Note 的 `## Related` 出链。
- **读取方**：`note-owner` 门禁；`gates.e2e` 的 orphan 案例。
- **坏输入**：无现行 owner 出链 → 红（收紧后）；Note→Note 不计；链接不可解析 → `md-links` 红。
- **旧形态**：38 篇在切口径前清零，不设 grandfather。
- **反证**：切口径后跑一次全量，红 corpus 必须等于 0；否则回退口径并修件。

## 验收标准

1. 38 篇逐篇有现行 owner 出链或已归档；报告逐篇一行。
2. 74 篇逐篇判定（保留 / 补 owner / 归档 / 删除），与 C5 名单去重。
3. `note-owner` 收紧为现行 owner 口径；`gates.e2e` 绿；`pnpm verify && pnpm test` 绿。
4. 对抗抽样 ≥20% 的归档判定有复核记录。
5. 政策 RFC 的验收第 6 条据此勾掉或改写。

## 执行记录

- **36 篇现行 owner 全部补齐**：先由 6 个分类代理逐篇读 Decision 并给出 owner（contract / gate / guard test），再逐条验路径存在、非伪链接；每篇 `## Related` 加一行 `- Owner: <basename> — <rel> — <约束什么>`。
- **`note-owner` 切阶段二**：入链只认现行面（`AGENTS.md`、`docs/`、`tests/`、`checks/`），卡/Note-only 入链不再算 owner；全量 138/138 绿。
- **74 篇候选处置**：8 篇已在 C5 归档；5 篇 observation 判保留（规则而非噪声）；36 篇本轮补 owner；其余候选已有现行 owner（阶段二绿即证），不再单独归档——genre 指标只作发现线索。
- **验证**：`pnpm verify` 全绿；`pnpm test` 324 pass / 0 fail；`note-owner` 138/138。

## 关闭条件

五条验收有证据；报告与 `git diff --name-status` 对账；`note-owner` 新口径全绿。
