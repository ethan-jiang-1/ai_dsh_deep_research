---
status: 已结
opened: 2026-12-20
---

# 推敲：classics 批复盘后的预防资产——judge 负控、ParseGap、装配、终态与 vendor parity

> 立卡：2026-12-20 ｜ 状态：已结（2026-12-20；C1–C5 与 C7 全量落地，全量 test/verify 绿） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [classics 预防资产 Note](../../../notes/implemented/testing/2026-12-20-classics-prevention-assets.md)（业务验收：用户）

**问题与期望结果：** 2026-12-20 第一轮 classics 探索批用约 28 分钟找到 33 个 P0/P1（BUG-856–888），但原有 397 个测试文件、3,000+ 测试与 `verify` 全绿；补救的 85 个新 `test()` 都是逐 bug 守卫，没有留下通用 harness。期望把复盘 C1–C5（judge 负控语料、ParseGap 同源差分、生产装配 wiring、异步终态矩阵、vendor 接缝 parity）做成真正跑在 `pnpm test` 的共享资产，并落实 C7 的 retro→issue 承接规则，避免下一轮再从同一类结构捡漏。

**当前情况：** [classics-batch-retro](../research/classics-batch-retro/README.md) 已读完本会话日志、修复提交 `161e5008` 与 33 张归档卡。可量事实：contract 19 / audit 9 / toolchain 5，runtime / e2e / gate 都是 0；发现约 28 分钟，修复归档约 6 小时；修复提交 199 files，59 个既有测试文件、85 个 `test(...)`、0 个新测试文件或通用 harness。C1–C5 的最小落点、验收与反证已在该研究正文写清。

**未决问题：** 无设计阻塞。C6（scope/identity 的一维一票矩阵）留在研究候选，留待本卡落地后按同类收益判断；本次不把它硬塞进 C1–C5 的验收。

**下一步：** 按 C1 → C2 → C3 → C4 → C5 → C7 落地新测试/小 helper、收紧两个 optional 能力声明，并把“探索/修复复盘须落有 owner 的预防候选”写入已有技能或测试合同；跑目标测试、`pnpm verify`、全量 `pnpm test` 后归档本卡。

## 已知与未决

- **历史决定与边界：** [质量架构 v2 Note](../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) 已落地真 DSH 夹具、类型棘轮与状态机；[旧逃逸复盘](../research/exploratory-bug-escape-postmortem/README.md) 已点名六类盲区。本次不重写测试运行器、不新增慢 E2E、不引入纯文档/元数据 L0 门禁；沿用当前 Vitest 4 三面与 `pnpm verify`。
- **不做的备选：** 不再按 bug 号加散装回归或再加一条 AGENTS 原则；不新增 gate registry / floor coverage 百分比；C6 不在本卡承诺。
- **读法：** 资产成立 = 新增一条真实入口差分的负控（攻击 → 具体红）和一条正常样本；不是仅把研究候选抄进测试。

## 方案与取舍

五项资产各只建一个可复用的“语料 + 真入口”文件；同一原则能覆盖现有 33 个案例的多个代表，不再让每个 bug 单独长一个框架：

1. **Judge 负控语料**（`tests/run/gates/prevention-negative-corpus.spec.ts`）：真实 `parseReadinessDeclaration` / `readinessOfSources` / `reviewVerdictOf`、`receiptProblems` / `decodeDeliveredReceipt`、`checkEvidenceThreshold`、`stripCitations` / `parseSessionFacts`。每个攻击都有“正常样本仍绿”的负控；自述矛盾、占位符与偏差维度都断言具体红/警告而非仅 `problems.length`。
2. **ParseGap 差分**（`tests/run/gates/prevention-parsegap-parity.spec.ts`）：HTML 文件名在 discovery / artifact policy / EOF reader 三处同判（含非 ASCII、大写），Windows 盘符/`..` 经 `finalPathOfWithin` 与 `normalizeGuardPath` 同判；`readRawSessionFallback` 的会话目录直接用 vendor `encodeSegment` 生成的目录验证。
3. **生产装配 wiring**（`tests/cockpit/client/browser-plugin.spec.ts` 新用例）：经真实 bench 的 `slots.entries(...).inject()`（不是直接组件 props）逐项验终稿、状态、HeaderPill、收件台、起题卡、活标题的关键注入；把 `ResearchFinalTabInjected.follow` 与 `ResearchInboxCardInjected.finalAvailability` 从 optional 收为 required，让未来实现漏一行先在类型检查红。
4. **异步终态矩阵**（`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`）：abort / return / dispose 三条退路、等待中的 rejected `next()`、正常帧与正常结束负控，统一断言 `activeCount()` 与 `node:events.getEventListeners(signal,'abort').length` 回零。
5. **vendor 接缝 parity**（`tests/vendor/prevention-seam-parity.vendor.spec.ts`）：直调 vendor `parseCredentialsDocument` 与 doctor `credentialStatus` 对同一版本文档同判（含顶层 ignored、version:2 崩启、空文档）；直调 vendor `foldUserQuestions` 与 pack `foldHitlPending` 对 `TOOL_OUTCOME_UNKNOWN` 同判继续活跃。
6. **retro→issue 承接**（`.agents/skills/exploratory-verification/SKILL.md` 的一小段 E6 毕业规则）：同轮 ≥3 条缺陷落在同类结构或复盘已经点名盲区时，必须把 `prevention candidate` 落 `_backlog/research/<slug>/` 并在关闭前转 issue/评测资产；不得只留在会话总结。该规则与本卡/研究题名页互链，写入 `docs/testing.md` 的说明/Note 指针，避免每次靠记忆重想。

## 判据形状

- **权威事实**：既有 gate/evaluator 真实返回值 + pack `artifactPolicyOf` / `readPolicyOf` / `finalPathOfWithin` / `readRawSessionFallback` + vendor `encodeSegment` / `parseCredentialsDocument` / `foldUserQuestions` 的公开导出。
- **读取方**：`pnpm test` 三条 keyless 面（`tests/run`、`tests/cockpit`、`tests/vendor`）、`pnpm typecheck:noemit`、真实 slot bench 的 `inject()`。
- **坏输入**：攻击必须产生具体红/错误；共享语料不允许只有“像 bug 的名字”而没有可复算输入；差分必须同时断言 side 与 vendor 的负控正常输出；错误/取消终态必须使 listener/active 数回零。
- **旧形态**：C3 的 optional `follow?` / `finalAvailability?` 视为缺口，改为 required；不再以直接 `stubAs<ComponentProps>` 作为生产装配证明。
- **反证**：每条语料先从复审前代码/旧分支构造会绿的红（现有归档卡 `fix-evidence` 可复跑）；新测试在旧逻辑会红、在当前逻辑绿；无 `BUG` 标题借 guard ledger（它们不是单 bug 守卫，是类级资产）。

## 验收标准

1. 上述四个新 spec 文件与 `browser-plugin.spec.ts` 新用例全部在默认 `pnpm test` 中通过（目标测试数增加 13+），且在旧实现/陈旧假设下会红（至少 C1–C5 各有一条真实旧输入反证；历史 red 可在对应 BUG 卡 `fix-evidence` 复核）。
2. `pnpm typecheck:noemit` 通过：`ResearchFinalTabInjected.follow` 与 `ResearchInboxCardInjected.finalAvailability` 为 required 后，`apply.ts` 注入完整；真实 slot wiring 用例从 `slots.entries().inject()` 通过。
3. 写出一份 `notes/implemented/testing/2026-12-20-classics-prevention-assets.md`，把 C1–C5 的落点、C6 暂缓、C7 的流程规则与实测命令挂链；`docs/testing.md` 指向该 Note；`exploratory-verification` 技能新增一句可执行的复盘承接规则。
4. `node checks/verify/verify.ts` 与全量 `pnpm test` 回到全绿（HEAD 已越过 0.4.20 tag，已按 release contract 做 0.4.21 patch 版本 bump + 重导出；未移动/未新建 tag）。
5. 完成独立上下文对抗评审（`reviewing-a-delivery`），把发现的问题同批修完；本卡与 `classics-batch-retro` 研究目录一并归档、卡片状态 `已结`、`可关闭：是`、去向 `implemented`。

## 关闭条件

- C1–C5 和 C7 的资产/测试/文档全部进入 `pnpm test` 或 `verify` 的常规面，无新增慢 E2E、无 `as unknown` 逃逸、无未归账测试；目标测试、`typecheck:noemit`、`pnpm test` 与 `verify` 证据实际跑过。
- Note 落地并挂链；`reviewing-a-delivery` 完成；本卡与相关研究题同 diff 归档，研究题名页填 `> 产出的卡`、`> 消费者` 指向本卡或仍有活跃消费者。

## 交付记录（2026-12-20）

- 实现见 [classics 预防资产 Note](../../../notes/implemented/testing/2026-12-20-classics-prevention-assets.md)，研究证据见 [classics-batch-retro](../../../_backlog/_archived/research/classics-batch-retro/README.md)。
- 新资产：`tests/run/gates/prevention-negative-corpus.spec.ts`（4）、`tests/run/gates/prevention-parsegap-parity.spec.ts`（3）、`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`（3）、`tests/vendor/prevention-seam-parity.vendor.spec.ts`（2）与 `browser-plugin.spec.ts` 装配表（1）；`ResearchFinalTabInjected.follow` / `ResearchInboxCardInjected.finalAvailability` 已收为 required。
- C6（scope/identity 一维一票矩阵）仍留在复盘候选，未在本卡承诺；C7 的 retro 承接规则写入 `exploratory-verification` 技能与 `docs/testing.md` §2.10。
- 证据：`pnpm exec vitest run ... -t prevention` → 5 files / 13 tests passed；`pnpm typecheck:noemit` 通过；`pnpm test` → 401 files / 3,125 tests passed；`node checks/verify/verify.ts` → 全绿。
- 独立上下文 review（`prevention-review` subagent，2026-12-20）：只读复核 29 文件 diff，确认六个必需资产齐全、测试 keyless/ledger/index/skill-golden 一致、无新增 `as unknown`、required 类型改动编译与运行时安全；3 个 blocker（research 题名页的消费者/产出的卡字段仍为占位、Note 的负控表述、issue 交付记录缺 review 结果）已修；另采纳文档过期路径、真实 mismatch 样本、vendor 凭据迁移说明、BUG-885 关联与技能示例回链建议。blockers 已全部清除；review verdict：可提交。
- 版本：0.4.20 tag 在父提交导致 `release-version-tag-already-used`；已 bump root/pack 至 0.4.21、`pnpm docs:gen`、`export-dist` 重新生成并重跑全量，未动 tag。
