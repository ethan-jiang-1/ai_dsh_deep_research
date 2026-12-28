---
status: 已结
opened: 2026-12-28
---

# 推敲：[3/3] Layer-3 离线 Producer 忠实度评测、protocol_commit / evidence_write_card 窄工具与运行态 Prompt 瘦身

> 立卡：2026-12-28 ｜ 状态：已结（2026-12-28 owner 拍板修齐 1 Blocker + 4 Major 后交付并同变更归档） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [producer-fidelity-eval-narrow-tools-and-prompt-diet Note](../../../notes/implemented/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)（业务验收 owner：用户）

**问题与期望结果：** 此前仅有 Critic 端 24 题校准集（已达 `J=1.0` 天花板），Producer 端（Analyst 摘录/防错实体、Lead 综合与限定条件，对应 `cap-03/04/05/07/08/09`）全部停在 `headroom` 零真模型直测；同时 `protocol.json` + `question.md` 四处手工同步与 `evidence/*.md` 八字段/URL 核真（历史 60/75 场出错簇）仍全靠提示词散文约束，导致 `research-brief/SKILL.md` 逼近 `8,192 cp` 截断崖（`7,773 cp`）。期望结果：先建立离线冻结夹具的 Producer 忠实度评测与盲审抽检包，再将两类高错结构化记账收口为类型化 Host 窄工具（`protocol_commit` 与 `evidence_write_card`），并在改前/改后真模型评测护航下瘦身运行态 Prompt。
**当前情况：** 2026-12-28 用户授权 repo owner 自主裁定并完成闭环：保留 `protocol_commit` 与 `evidence_write_card` 两支窄工具，并已先红后绿修齐全部 **1 Blocker + 4 Majors**（YAML frontmatter 换行/控制字符/结构符注入拦截与八字段往返自检、`extractFetchedUrlsFromEvents` 接入 `ownSessionEventsOf` 与 `Fetched ` 头口径、`retrieved_at` 本地日期描述对齐、`protocol_commit` 禁原地回退 `draft` 与升版三文件写失败回滚、`producer-fidelity.ts` 复用 `checks/lib/shared/frontmatter.ts`），同步升至 dev `0.4.28`（不打 tag）并重导 `_dist/`。
**未决问题：** 无。
**下一步：** 已归档并同步决策 Note；提交后执行真挂载/安装/回放/真模型目标与对照探针及双轴隔离审查。

## 已知与未决

- **调研来源：** [what-and-eval-not-how 题名页](../research/what-and-eval-not-how/README.md) · [06 差距分析](../research/what-and-eval-not-how/2026-12-28-06-and-matt-skills-gap-analysis.md) · [第二轮源码深挖与执行计划](../research/what-and-eval-not-how/2026-12-28-deep-audit-and-execution-plan.md)。
- **历史 ADR 与否决边界核对：**
  - 受影响活合同与指南：[docs/contracts/roles.md](../../../docs/contracts/roles.md) · [docs/contracts/presets.md](../../../docs/contracts/presets.md) · [docs/contracts/approval-ux.md](../../../docs/contracts/approval-ux.md) · [docs/contracts/data-model.md](../../../docs/contracts/data-model.md) · [docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)。
  - 相关活跃 Note：[lead-narrow-tools-and-journal-alignment](../../../notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md) · [eval-decontamination-and-noise-floor](../../../notes/implemented/testing/2026-12-26-eval-decontamination-and-noise-floor.md) · [agent-eval-and-harness-evolution](../../../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md)（零重型外置 Eval 依赖）。
  - 既有否决件核对：[synthesizer-role](../../../notes/rejected/architecture/2026-09-24-synthesizer-role.md)（不增第 5 角色）· [workflow-adoption](../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md) · [frontmatter-caliber-gate](../../../notes/rejected/process/2026-09-24-frontmatter-caliber-gate.md)（`## 解读` 保持自由散文，不造伪口径字段）。
- **排除项（Out of Scope）：**
  - 不为 `plan.md`、`findings.md`、`leads.md`、`topics.md`、`final/brief.json`、`journal.md` 造 JSON 写工具；
  - 不为 `cap-06`（主动反搜）或 `cap-10`（多轮收敛）造假离线搜索；
  - 不改动 `vendor/dsh/`；
  - 未经发版确认不重打已打 tag `0.4.27` 的 `_dist/` tarball。

## 方案与取舍

- **Slice 3A · 离线冻结 Producer 忠实度评测（Layer-3）：** 新增纯核 `checks/lib/probes/producer-fidelity.ts`、6 条冻结夹具 `tests/fixtures/producer-fidelity/cases.json`（`cap-03/04/05/07/08/09`，Analyst + Lead）、真模型探针 `probes/behavior/producer-fidelity-probe.ts`（含盲审抽检 Markdown 包，自动评分沉底附录避免锚定人读）及单测 `tests/run/probes/producer-fidelity.spec.ts`；不引入外部 Eval 框架。
- **Slice 3B · 两支类型化窄 Host 工具：**
  - `protocol_commit`（挂入 `packages/deep-research-pack/src/research-tools.ts`，仅限顶层 Lead）：自动填 `BAND_TABLE`、时间戳与真实 `library_fields_sha256`，校验完整 Schema 与审批门，升版前归档 `protocol/v<old>.json`，并幂等同步 `question.md §Protocol` 与可选 `§Decisions`。
  - `evidence_write_card`（独立子路径插件 `packages/deep-research-pack/src/evidence-tool.ts` + `packages/deep-research-pack/locale-evidence-tool/{en,zh}.json`，严格隔离挂载于 `presets/analyst.patch.yml`、`workers/research-worker.patch.yml`、`workers/research-wave.patch.yml`，绝不进根 `cordis.patch.yml`）：核验 `source_url` 已在当前会话成功 `web_fetch` 或工作区内 `file://` 已成功 `read`，自动推导 `publisher`，校验八字段与 `topics.md` `supports`/`lens` 后原子落盘；单测 `tests/pack/contract/evidence-tool.spec.ts`。
- **Slice 3C · 运行态 Prompt 减法与派生面同步：** 精简 `research-brief/SKILL.md`（`7,773 → 6,478 cp`）、`adversarial-review/SKILL.md`、`question-patterns/SKILL.md` 与 `evidence-extraction/SKILL.md` 冗余散文并接线窄工具；同步更新 `type-closure.json`、`research.overlay.yml`、`skill-golden`、`docs/reference/`、`tests/INDEX.generated.md`、`probes/INDEX.generated.md`、`asset-ledger` 与隔离临时 home 回放侧车。
- **被拒绝的替代方案：**
  - **继续纯靠散文叮嘱模型手写 `protocol.json` 与 8 字段证据卡**：历史 60/75 场出错证明纯散文不可靠，且把 `research-brief/SKILL.md` 顶向 `8,192 cp` 截断崖。
  - **把 `evidence_write_card` 挂入根 `cordis.patch.yml`**：破坏角色工具物理隔离红线（跨 preset 泄漏）。
  - **为 `cap-06` / `cap-10` 编写离线假搜索 mock**：违背 verify the world，保留在真模型/live 评测面。

### 当前工作树审查待修清单（已于 2026-12-28 先红后绿修复）

1. **[Blocker] `evidence_write_card` / `formatEvidenceCardMarkdown` YAML frontmatter 换行注入**：`found_by`、`source_url`、`title` 未拒绝 `\r`/`\n` 控制字符，可能注入伪造 YAML 键或破坏 frontmatter 结构。
2. **[Major] `extractFetchedUrlsFromEvents` 缺会话边界隔离与抓取成功口径对齐**：未调 `ownSessionEventsOf(events, session.header)`（seeded/fork 会话可跨会话继承 `web_fetch`/`read` 凭证），且未与 `evidence-audit-core` 的真实成功抓取口径对齐。
3. **[Major] `protocol_commit` 允许 `approved → draft` 回退且三文件写无回滚**：`coreDesignBodyStringOf` 未涵盖 `status`，已批准协议可在不升版时被退回 `draft`；且 `protocol/v<old>.json`、`protocol.json`、`question.md` 顺序写缺乏失败回滚。
4. **[Major] `evidence-tool.ts` 工具描述与实现漂移**：描述写「戳写 UTC 日期 `retrieved_at`」，实际实现为本地日期（应统一为本地日并修正描述）。
5. **[Major] `producer-fidelity.ts` 复用缺口**：局部 `splitBodyFromFrontmatter` 重复 `checks/lib/shared/frontmatter.ts`；待与 Spec 轴审查意见一并收口并重跑全量回归。

## 判据形状

- **权威事实：** Producer 离线评测 = 冻结夹具 `cases.json` + 目标产物正文与 `parseEvidenceMeta` / 逐字引文覆盖率 / 引用路径真实存在性；`protocol_commit` = `protocol.json` 严格 Schema、不可变已批准版本快照 `protocol/v<old>.json` 与 `question.md §Protocol` 投影；`evidence_write_card` = 当前会话自有（`ownSessionEventsOf`）已配对成功的 `web_fetch` / `read` 事件 + `topics.md` 声明的 topic/lens 集合 + 八字段单行安全 YAML frontmatter。
- **读取方：** `producer-fidelity-probe.ts` 与人工盲审抽检包、`checks/run-gates/`（`protocol` / `evidence-audit` / `node-gate`）、`src/guards/policy.ts`、`src/client/` 矩阵与态势投影。
- **坏输入：** `found_by` / `source_url` / `title` 含换行控制字符 → 拒写；未抓取或失败抓取的 `http(s)` URL、跨会话继承凭证、未读或越界 `file://` → 拒写；`approved` 协议未升版改正文或退回 `draft` → 拒写且三文件零半写；缺目标产物、伪造引文或断链 `[来源: evidence/...]` → 评测判红。
- **旧形态：** 原先手工写 `protocol.json` + `question.md` 与手工写 `evidence/*.md` 的散文流程随窄工具接管下放瘦身；`cap-03/04/05/07/08/09` 从零真模型覆盖迁入冻结离线探针。
- **反证：** `tests/pack/contract/evidence-tool.spec.ts`、`tests/pack/contract/research-tools.spec.ts`、`tests/run/probes/producer-fidelity.spec.ts`（须补齐上述 1 Blocker + 4 Majors 的先红后绿负控）、`tests/vendor/loader-composition.vendor.spec.ts`、`preset.e2e.ts` 与 `producer-fidelity-probe.ts`。

## 验收标准

1. 待修清单中全部 **1 Blocker + 4 Majors**（及待汇总的 Spec 轴意见）修复完毕，并补齐先红后绿负控测试（覆盖换行注入、fork/seeded 跨会话凭证继承、`approved → draft` 回退、三文件写失败回滚与 `frontmatter.ts` 复用），Fresh-Context Spec + Standards 双轴复审零未决 Blocker/Major。
2. 包面与全部派生面同步且校验绿：`pnpm build`、`record-type-closure`、`render-overlay`、`record-skill-golden`、`docs:gen`、`record-asset-ledger`、`probes/_index.ts --write`、隔离临时 home `snapshot-replay --refresh-sidecars` 与全 5 角色 A+B PASS。
3. 全量验证绿：`pnpm verify`（除发版前刻意未重打包的 `dist-tarball` 外全绿）、四工程 `pnpm test` 100% 绿、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、L1 `DSH_SMOKE_REAL=1 preset.e2e.ts`、L2 `pack.e2e.ts`（若新工具变更包面）、以及修复后复跑真模型 `producer-fidelity-probe.ts`（附盲审抽检包结果与如实记录 `n` 与噪底）。

## 关闭条件

用户裁定批准保留范围 → 翻 `待落地` → 修齐全部审查 Blocker/Major 并补齐上述验收全绿 → 同变更落 `notes/implemented/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md`（原地挂链至 `docs/contracts/roles.md`、`docs/contracts/data-model.md` 与 `docs/guides/probe-playbook.md`）并归档本卡；若用户决定撤回窄工具或整批，按裁决撤回对应文件与派生面并转 `已结`（`rejected`/`none`）或 `叫停`。

## 交付与审查记录

- **Owner 裁决（2026-12-28）**：批准保留 Slice 3A/3B/3C 与两支窄工具；修齐 1 Blocker + 4 Majors 并升 dev `0.4.28`（不打 tag）以保持 `_dist/` 与 `release-version` 一致。
- **红→绿验证**：`evidence-tool.spec.ts`、`research-tools.spec.ts`、`freeze-transaction.spec.ts` 先跑出 3 处实红，修复后连同 `producer-fidelity.spec.ts` 4 文件 21/21 全绿。
- **载体与归档**：同变更写入 [producer-fidelity-eval-narrow-tools-and-prompt-diet Note](../../../notes/implemented/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md) 并挂链至 `docs/contracts/roles.md`、`docs/contracts/data-model.md`、`docs/testing.md` 与 `docs/guides/probe-playbook.md`。
