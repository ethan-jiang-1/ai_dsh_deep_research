---
status: 已结
opened: 2026-11-30
---

# 推敲：C3 owner 边门禁——每篇活跃 Note 必须有一条可解析的承接边

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — `note-owner` 门禁（`checks/verify/gates/c-notes.mjs`）+ `notes/implemented/AGENTS.md`（承接边条款）
> 父卡：[notes 信噪比计划](../../issues/2026-11-30-notes-signal-to-noise-program.md) ｜ 证据：[体检材料 §2/§3.3](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** 一篇活跃 Note 是否还有主，今天只能靠人读。实测：13 篇既没有出链到 `docs/`/`tests/`/`checks/`，也没有被任何现行面链回；67 篇没有出链（严格口径）。没有主，就没有「这篇的现在时结论由谁负责保持为真」，归档判断也失去锚。期望：新增 `note-owner` 门禁——每篇 `implemented` Note 至少有一条**可解析的承接边**，方向不限；红 corpus 是这 13 篇，逐篇 link 或 archive 后转绿。

**当前情况：** `notes/implemented/` 的双向 owner 边覆盖 133 / 146；出链覆盖 79 / 146；`archived-note-pointer` 已证明「活面→冻结件」的链接对账可行，本卡是它的镜像（活 Note→现行 owner）。`md-links` 已保证活跃层链接可解析，门禁可以直接复用它的解析结果。

**已定（owner，2026-11-30）：** ① 承接边 = **双向**（出链或现行面入链），D 台账的反向拥有计入；只认 `docs/`、`tests/`、`checks/`、根 `AGENTS.md`，不认 Note→Note。② 本卡只对 Markdown 链接开门禁，不追反引号散文路径；把 `doc-paths` 扩到 notes 另卡。③ 13 篇逐篇 link/archive，本卡执行；严格 67 篇清单作为 C5 残余，不要求本卡清零。**未决：** 无；实现细节按判据形状。

**下一步：** 先写门禁与 `gates.e2e` 案例（红 corpus = 13）→ 逐篇补 owner 边或归档 → 台账与 `pnpm verify` 绿。

## 已知与未决

- 已知：13 / 67 / 79 / 133 的口径与复现命令；`md-links`、`archived-note-pointer`、`gates.e2e` 的模式可复用。
- 未决：双向口径的最终实现（出链集合 + 现行面入链集合的并集）；13 篇的逐篇去向；是否需要同时列 67 的严格清单作为后续候选。

## 方案与取舍

- **只做出链、不做双向**：67 篇红，其中多数由 D 台账或合同从反向拥有；会逼出为了过门禁而加的伪链接。否决。
- **双向，但只扫 `docs/` 入链**：漏掉 `checks/` / `tests/` 的反向承接；口径不完整。改为扫 `docs/`、`tests/`、`checks/`、根 `AGENTS.md`。
- **把 Note→Note 链接也算 owner**：两篇无主件互链就能骗过门禁。否决：只认现行面（docs/tests/checks/AGENTS）。
- **扩展 `doc-paths` 到 notes**：参照系不统一，假红会淹掉真红；本卡不做。

## 判据形状

- **权威事实**：`notes/implemented/**/*.md` 的 Markdown 链接；现行面（`docs/decisions.md`、`docs/contracts/`、`docs/guides/`、`docs/testing.md`、`tests/`、`checks/`、根 `AGENTS.md`）反向链入的集合。
- **读取方**：新门禁 `note-owner`；`gates.e2e` 案例；`docs/reference/gates-ledger.generated.md`（`pnpm docs:gen`）。
- **坏输入**：两条方向都无 → 红；链接不可解析 → `md-links` 先红；只连 Note→Note / Note→archived → 不计；围栏内示例 → 不计。
- **旧形态**：13 篇在本卡内逐篇处置，不设 grandfather（否则门禁空转）。
- **反证**：`gates.e2e --gate=note-owner` 案例——删掉一篇 fixture 的 owner 链接 → 红；补回 → 绿。

## 验收标准

1. `note-owner` 上线并在 `context.mjs` 的 gates 数组登记；`pnpm docs:gen` 刷新台账，`gate-ledger-sync` 绿。
2. 13 篇零主件全部有 owner 边或已归档；报告逐篇一行（文件 / 方向 / 承接 owner / 处置）。
3. `gates.e2e --gate=note-owner` 有红 → 绿案例；案例表与 `gates-cases.mjs` 同 diff。
4. 67 篇严格无出链的清单作为残余列出，不要求本卡清零。
5. `pnpm verify && pnpm test` 绿。

## 执行记录

- **门禁**：`note-owner` 上线（`checks/verify/gates/c-notes.mjs`、`context.gates`、`verify.mjs` 域映射）；判据 = 现行 owner 出链（docs/decisions|contracts|guides|testing|policy|architecture、tests/、checks/、根 AGENTS.md）或任何 live `.md` 入链；Note→Note 不计。
- **阶段一红 corpus = 13 篇零承接边**，逐篇补 owner（不制造伪链接）：data-model / client-ui / roles / release / presets / testing / checks 等现行 owner，或具体守卫测试；
- **阶段二残余 = 38 篇**：只有卡/Note 入链、无现行 owner 出链；阶段一放过，C5 归档体检后收紧为「现行面 owner」。
- **红绿**：`note-owner` 注入案例 `note-owner-orphan` 先红后绿；`pnpm docs:gen` 刷新台账。
- **验证**：`pnpm verify` 全绿；`pnpm test` 324 pass / 0 fail。

## 关闭条件

五条验收有证据；报告与 `git diff --name-status` 对账；残余清单与下一张卡（C5）的切分写明。
