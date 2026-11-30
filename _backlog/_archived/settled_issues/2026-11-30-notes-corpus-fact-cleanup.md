---
status: 已结
opened: 2026-11-30
---

# 推敲：C1 语料清账——死引用、第三态与 token 红集

> 立卡：2026-11-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：none — `checks/verify/gates/c-notes.mjs`（note-format 第三态 token）+ `notes/implemented/AGENTS.md`（退役条款）
> 父卡：[notes 信噪比计划](../../issues/2026-11-30-notes-signal-to-noise-program.md) ｜ 证据：[体检材料 §3.1](../../research/notes-signal-to-noise/2026-11-30-notes-signal-to-noise.md)

**问题与期望结果：** 活跃 Note 里有三类「已经为假」的事实，且门禁看不见：① 11 篇把 `docs/evaluation.md` 当现行文件引用（该文件已不存在，现为 `docs/testing.md`）；其中 2 处是链接（目标已改对、标签没改），9 篇是裸路径/散文。② 13 篇仍带 `> 历史注记（日期）` banner；宪章与两个开发技能都写明第三态已随 2026-11-30 退役，`note-format` 只拒 `> 状态：` 这个旧 token。③ 上述两类都没有回归案例，修完还会再长。期望：清掉已知为假的件，并把「第三态 token」变成红灯。

**当前情况：** 红 corpus 现成，可逐篇复跑（命令见体检材料 §7）。11 篇的处置方向已明确——现行事实改指 `docs/testing.md`；历史证据改写成带日期的证据句或删除。13 篇需要逐篇判断：现在时结论为假 → 原地改写为真；决定已被完整取代 → 吸收后归档。两类都不允许保留 banner。

**未决问题：** 13 篇里哪几篇其实应走「吸收后归档」而不是「原地改写」，只能在读过承接文件后定；本卡不预设名单。`docs/evaluation.md` 的 9 篇裸路径里，如有「当时跑过」的证据句，保留命令但改指现行文件，不追改历史结论。

**下一步：** 先跑一次全量扫描确认 11 / 13 的清单；逐篇处置并在卡上记一行（文件 / 判定 / 处置）；最后加 token 红集与 `gates.e2e` 案例。

## 已知与未决

- 已知：11 篇死引用、13 篇 banner 的计数与命令可复现；`note-format` 的 token 检查位置在 `checks/verify/gates/c-notes.mjs`。
- 未决：13 篇的逐篇去向；是否有第 14 篇在正文里以非行首形式保留第三态。

## 方案与取舍

- **只清 11 篇死引用、不加 token 红集**：会再长；否决。
- **把 `> 历史注记` 直接加入 `note-format` 的黑名单但不豁免引文**：会咬到「记录本门禁红证」的 Note（自指教训，`note-graduation-rewrite` 已有先例）；改为只拒行首 blockquote，反引号/围栏内的引文放行。
- **13 篇统一删除 banner、保留正文**：banner 往往标记的是一段已经为假的现在时；只删 banner 等于把假话留下。否决。

## 判据形状

- **权威事实**：`notes/implemented/**/*.md` 的行首 blockquote；`note-format` 的 token 集；`docs/testing.md` 作为 `docs/evaluation.md` 的现行承接。
- **读取方**：`note-format`、`gates.e2e`。
- **坏输入**：行首 `> 历史注记` → 红（`implemented` 层）；反引号/围栏内的同 token → 放行；`> 状态：` → 红（已有）。
- **旧形态**：13 篇在本次内清空，不设 grandfather；冻结层不扫。
- **反证**：`gates.e2e` 案例 `note-format-retired-third-state`：向 fixture 追加 banner → 红；删除 → 绿。

## 验收标准

1. `notes/implemented/` 零处把 `docs/evaluation.md` 当现行 owner 引用；历史改动清单与退役清单的提及各带日期或上下文，报告逐条列。
2. 零篇 `> 历史注记` banner；13 篇各有「原地改写 / 吸收后归档」判定与承接 owner。
3. `note-format` 对行首 `> 历史注记` 判红，且对引文形态放行；`gates.e2e --gate=note-format` 绿。
4. `pnpm verify && pnpm test` 绿；报告与 `git status --short notes/` 对账。

## 执行记录

- **13 篇第三态全部清零**：data-plane-hardening（「四个 preset」→「四个研究角色 preset」+ D37）、schema-debt-clearance（critic 轻量 ×1；契约期 → `schema` 整数；工具路径）、run-bundle-charter（D33 指针；测试路径）、research-config-explicitness（现行位置 = 方法库 tab）、observability-gui（毕业记录 scope；`client-ui §7`）、research-config-tab（现行位置；四偏好 → 现行五条）、research-method-config（Method Editor 写库，D25 修订）、rerun-version-face（终稿页签默认读者版，D29）、agent-ready-absorption（历史路径保留；LICENSE 已定）、note-lifecycle-absorption（六类闭集）、quality-evidence-loop（`schema` 整数；CLI/测试路径）、provider-malformed-response-retry（根因改判已入正文）、low-confidence-30（去重）。全部改为 `## Related` 的正常陈述或正文事实，未保留 banner。
- **9 篇死引用改指现行 owner**：preference-protocol-layer、claim-verdict-quality-loop、handoff-anchor、agent-ready-absorption、docs-decouple-backlog、t0-budget-two-tier、decisions-routing-ledger、bug-fix-red-green-evidence、protocol-audit-presence；同批修了旧标签（`docs/design/30`、`docs/design/70`、`docs/guides/60-dev-loop.md`、`docs/terms.md`、`docs/00-index.md`、`scripts/README.md`）。
- **2 处保留**：dsh-plugin-corpus-absorption 的「改动」清单是 2026-10-07 历史记录；docs-standard-alignment 的退役清单是决定本体。两处不冒充现行引用，列 C5 候选。
- **门禁**：`note-format` 新增行首 `> 历史注记` 判红；`gates.e2e` 案例 `note-format-retired-third-state` 先红后绿；`pnpm docs:gen` 刷新台账。
- **验证**：`pnpm verify` 全绿；`pnpm test` 324 pass / 0 fail。

## 关闭条件

三条验收全部有证据；报告列出 11 / 13 的逐项处置与残余；卡与 Note 同变更归档。
