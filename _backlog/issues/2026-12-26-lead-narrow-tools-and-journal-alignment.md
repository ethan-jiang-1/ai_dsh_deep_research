---
status: 待落地
opened: 2026-12-26
---

# 推敲：[4/7] Lead 确定性双窄工具（`review_record_verdicts` + `bundle_freeze_delivery`）与 `journal.md` 尾部追加/单写者口径统一（M1.3 + M1.4）

> 立卡：2026-12-26 ｜ 状态：待落地 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md`（业务验收 owner：用户；交付时与 Note 同变更归档）

**问题与期望结果：** ① 研究角色无 bash，目前 Lead 必须手工把多个 Critic child 消息逐字抄写进 `review/verdicts-r<N>.json`（历史 BUG-493/504 温床）并手数四值分布，定稿时还需手吐整篇 `final/vN.md`、`readable-vN.md`（手动改首段指针）与 `brief-vN.json`；② `content/manual.md:23,52` 写着 `journal.md` 所有角色可写且“最新在上”，与 `CRITIC_ALLOWED_BUNDLE_REL_RE`（BUG-569/776）及代码侧（`hitl-provenance.ts` / `run-dashboard-core.ts` 全为尾部追加）自相矛盾。期望同批落地 2 个 Lead 专属确定性窄 Host 工具（同 diff 净删 ~900 字重复散文）并把 `journal.md` 正式定性为 `owner: lead` + 尾部追加，把所有需要动 `content/manual.md` 与 `lead.patch.yml` 的变更合在单次快照刷新/重录窗口内完成。
**当前情况：** 12 处包导出/守卫同步面、`ctx.sessionQuery.observeSession` 读面与 `journal.md` 全仓读写方均已源码级核实定性，见 [agent-schema-and-levers.md §三](../research/shape-data-and-evals-adoption/2026-12-26-agent-schema-and-levers.md)（研究题：[shape-data-and-evals-adoption](../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 执行序 **4/7**（依赖 1/7、2/7、3/7 完成后推进，复用 2/7 下沉的 `verdicts-schema` 与 `readable-schema`）→ 先红后绿实现并完成单次快照同步。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/approval-ux.md`（零审批 UX，不挂 bash）；`docs/architecture.md §6`（工具面最小暴露，复刻 `method-library-tool.ts`）；
  - 本轮研究明确否决 `bundle_append_log`（非 Lead 零写 `journal.md`、前端零消费、污染 6 profile）并延后 `bundle_stats`。
- **排除项：** 不新增 `bundle_stats` 或 `bundle_append_log`；不改动非 Lead 角色的工具列表。

## 方案与取舍

1. **新增独立子路径插件 `packages/deep-research-pack/src/research-tools.ts`（`dsh-deep-research-pack/research-tools`，仅挂 `presets/lead.patch.yml`）**：
   - **`review_record_verdicts({ bundle, round: 1|2, sessions })`**：顶层 Lead 鉴权 → 经 `getOptionalHostService(ctx, 'sessionQuery').observeSession(...)` 读每个 child 会话（live/cold 统一支持）→ 核验 `durableAgentPresetOf === 'critic'`、`delegationDepth >= 1`、`parentSession === exec.agent.session.id`（防跨 run 重放）、零 `VERIFIER_WRITE_TOOLS` 调用 → 无损抽取 `batches[].raw` 并复用 `verdicts-schema` 校验拆解 → `writeWorkspaceFileAtomic` 写不可覆写的 `review/verdicts-r<round>.json`，返回精确四值计数与 `missingCritical`。
   - **`bundle_freeze_delivery({ bundle, version? })`**：顶层 Lead 鉴权 → 复用 `validatePresentGuard` 同口径前置验盘（含 1/7 的 `finalSha256` 绑定校验）→ 原子冻结复制 `final/vN.md`、自动规范化 `final/readable.md` 首段 `对应 canonical: final/vN.md` 并过 `readable-schema` 后写 `final/readable-vN.md`、校验并复制 `final/brief-vN.json` → 返回排好序的 `presentFiles`（读者版首位）。
   - **完整 12 处接线面**：`package.json`（`exports`/`files`）、`locale-research-tools/{en,zh}.json`、`shipped-surface.ts` `ALLOWED_TOP_LEVEL`、`package-contract.spec.ts` `metaTargets.length`、`record-type-closure.ts`、`tsdown.config.ts` + `tsconfig.host.json`、`export-shape*.spec.ts`、`export-jsdoc`、`research.overlay.yml`、`lead` 侧车、`pack-lint`/`pack-deps`/`faces.json`、`presentCall: generic`。
2. **同 diff 删散文 + M1.4 `journal.md` 方案 ②**：
   - 删除 `synthesis/SKILL.md:25-32,42,46`、`reader-final/SKILL.md:45-47,102-112` 与 `lead.patch.yml:38` 约 900 字重复搬运/计数散文，并在 `lead.patch.yml:40` 同步补明 `id: "hitl2_delivery"`；
   - `content/manual.md:23,52,106-116`、`content/generic/state-and-recovery.md:18,21`、`checks/lib/shared/run-receipt.ts:123`、`content/templates/run/question.md:74`、`presets/lead.patch.yml:19`、`synthesis/SKILL.md:45` 统一将 `journal.md` 定性为 `owner: lead（+ ops 代答）` 且 `journal.md`/`## Decisions` 统一为尾部追加（最新在下），同时将 `journal.md` 并入 `LEAD_OWNED_DELIVERY_REL_RE`（同步更新 `guards-effect.spec.ts:1833` 与 `run-receipt.spec.ts:254`）。

## 判据形状

- 权威事实：`review_record_verdicts` 产出的 `review/verdicts-r<N>.json`（直接过 `auditClaimVerdicts`）、`bundle_freeze_delivery` 产出的冻结交付三件（过 `readerGate` 与门 A）以及 `journal.md` 顶层 Lead 独占写守卫。
- 读取方：`checks/run-gates/{verdict-audit,node-gate,run-accept}.ts`、`src/guards/policy.ts`、`src/client/`。
- 坏输入：非顶层 Lead 调两工具 / 非 critic child / 跨 run `parentSession` / child 调写工具 / 坏 JSON / 漏覆盖 critical / 覆写已有 `verdicts-rN` 或 `final/vN` / `readable.md` 门 C 违约 / symlink 越界 → 全部拒写且盘面零半成品残留。
- 旧形态：历史旧场 prepend `journal.md` 在恢复读序写明“尾部 3–5 条（旧场兼看顶部）”无损兼容。
- 反证：`tests/pack/contract/research-tools.spec.ts`（11 项负控 + 真 `auditClaimVerdicts`/`readerGate` 绿）+ `preset.e2e` + `pack.e2e` + `snapshot-replay.entry`。

## 验收标准

1. 先红后绿：`tests/pack/contract/research-tools.spec.ts` 全过（鉴权负控、`review_record_verdicts` 2 批 V4 日志拼装直过 `auditClaimVerdicts` + 6 项负控、`bundle_freeze_delivery` 标准/`quick_factual` 正例直过 `readerGate` + 5 项负控）；`guards-effect.spec.ts` 覆盖 `journal.md` 非 Lead 拦截；`run-receipt.spec.ts` 绿。
2. 生成物与快照单次窗口收口：`build` + `render-overlay` + `docs:gen` + `record-skill-golden` + `record-type-closure` + `snapshot-replay` 重录（因动了 `content/manual.md`）+ `--read-only --layers a,b` 全 5 角色绿；核实 `synthesis`/`reader-final`/`lead.patch.yml` 散文字节净降。
3. `pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`、`DSH_SMOKE_REAL=1 preset.e2e.ts`、`pack.e2e.ts`、`release.entry.ts --install-only` 全绿。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md` 并原地挂链至 `docs/contracts/roles.md` 与 `docs/contracts/data-model.md`，归档本卡并更新研究题 `产出的卡`。
