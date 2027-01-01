# issues/ · 还没结束的问题

一文件一张卡。先找已有问题，用户点名后再推敲；缺陷记在 [bugs](../bugs/README.md)。完整流程与关闭条件在 [backlog 入口](../README.md)；开卡与落地走 [默认闭环](../README.md#默认闭环)（需预研先 research、按 notes 准入写、同变更自归档）；本区子树指令 = [门牌](../AGENTS.md)。

## 活跃清单

已结卡见 [_archived/settled_issues](../_archived/settled_issues/README.md)。

## 最近归档

- 2027-01-01：[watch-run 将活跃原生 worker 视为 RUNNING，停止误唤醒](../_archived/settled_issues/2027-01-01-c1-native-subagent-liveness.md)（Task — C1 watcher；前缀重放不再 TIMEOUT/wake；去向 implemented — [Note](../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)）
- 2027-01-01：[hitl-answer 首答使用共享预览关闭与会话行就绪谓词](../_archived/settled_issues/2027-01-01-c2-hitl-answer-first-answer.md)（Task — C2 HITL 首答；共享 dialog 内关闭、行谓词等待、not-ready 诊断；去向 implemented — [Note](../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)）
- 2027-01-01：[run-e2e 自动交付闸在拍板前门红/未跑时硬停，并修交付后门顺序](../_archived/settled_issues/2027-01-01-c4-auto-hitl2-gate-hard-stop.md)（Feature — 拍板前可判定子集 + answer seam + 交付后完整门；去向 implemented — [Note](../../notes/implemented/bug-fix/2027-01-01-native-subagent-liveness-and-auto-delivery-guards.md)）
- 2027-01-01：[vendor/dsh 升 0.4.0-rc.2 — deep-research-pack 迁移适配](../_archived/settled_issues/2027-01-01-dsh-040rc2-vendor-pin-migration.md)（Task — workflow/Ralph/research-wave 退场、Lead 原生并行 research-worker、Workspace v3 身份/清理器、WorkspaceFiles、client-commands/input-trigger、compaction retainTail、MCP sdk-preset 与 0.5.4；L0/L1/L2/client-load/MCP T1–T3/五角色真模型快照/L4-lite 全绿，旧版回滚演练因无 DSH 0.3.0 环境未跑；去向 implemented — [Note](../../notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md)）

- 2027-01-01：[交付回执损坏后 Lead 没有可用的自愈通道](../_archived/settled_issues/2027-01-01-delivery-receipt-self-heal.md)（Feature — 交付回执旧形 `present.path` 不在终稿族 → 研究状态/研究档案红错面「修回执」按钮 + 跨面重扫 + Host `/research-repair-receipt` + Lead 窄工具 `repair_delivered_receipt`；只归一实际存在的 `final/vN.md`，不改 gate/acceptedAt，坏 JSON/缺 final 仍红；真实 `drt_thermo-fisher` 坏回执修复验证 + 全量门禁；去向 implemented — [Note](../../notes/implemented/feature/2027-01-01-delivery-receipt-self-heal.md)）

- 2026-12-31：[开题默认弹窗与方法库局部 UX/UI 精细化调优](../_archived/settled_issues/2026-12-31-defaults-and-methods-ux-polish.md)（Feature — `DefaultsModal` 440px+滚屏、`SegmentedControl` 4 档深度+悬停预读、来源「本地文件」消歧+轻描边+滑过回显、读者内联清空与 6s 清除撤销+人话回读、方法库全链去黑话+0px 跳动左栏+`↑/↓` 漫游+编辑直达表单+补填摘要直聚焦+`用此方法起题`+760px 编辑风与括号感知 `splitDisplayClauses`+760px 双列 8 视角弹窗、CSS hover 棘轮清零、双轴审查全闭环与全量 L0/383 单测/真浏览器验收全绿；业务验收待用户抽查；去向 implemented — [Note](../../notes/implemented/feature/2026-12-31-defaults-and-methods-ux-polish.md)）

- 2026-12-31：[空白首屏彻底减法（退役收件台与最近研究）及左栏收起态 HITL 全局感知（方案 3A）](../_archived/settled_issues/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md)（Feature — 完整退役 V6.0 S2 首屏收件台 `ResearchInboxCard`、`inbox-model.ts` 与 `StartCard` 最近研究/档案兜底条、瘦身 4 张起题卡并清零 `StartCard.module.css` 棘轮、补齐 `ResearchSidebarShell`/`ResearchHeaderLeading` 收起态右下角全局 HITL 琥珀点与双语提示、双轴审查 0/6/5 全闭环与全量 L0/真浏览器活 DOM/干净室/回放验收全绿；业务验收待用户抽查；去向 implemented — [Note](../../notes/implemented/feature/2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md)）

- 2026-12-31：[面向非 DSH 用户的 UX 细节打磨（Wave 1：上游工程面清零、方法库破版修复与聪明右栏引导）](../_archived/settled_issues/2026-12-31-non-dsh-ux-polish-wave1.md)（Feature — 禁用 `ui-session-panel` 与 DSH 0.3.0 `action-cards`/推荐 6 行并完成四方同步、修方法库「切换工作区」折行破版/短路径/去重标题、右栏 `🧭 开始` 升级为 5 态上下文聪明卡片且同源支持队友子会话、双轴审查 4 Major + 6 Minor 全闭环与全量 L0/真浏览器活 DOM/干净室验收全绿；业务验收待用户抽查；去向 implemented — [Note](../../notes/implemented/feature/2026-12-31-non-dsh-ux-polish-wave1.md)）

- 2026-12-30：[Sousa 品牌更名与侧栏/全局工作台导航腾挪（方案 A）](../_archived/settled_issues/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)（Feature — `Orca → Sousa` 全量更名、绿框左栏底部「研究档案」补位/全量抽屉 + 原生 `HoverCard`、红框平铺「方法库」+「开题默认」、退役蓝框 3-Tab 与 `RunsView.tsx`、统一 `DefaultsModal` 双作用域、双轴审查 14 项全闭环与全量 L0/真浏览器冒烟全绿；业务验收待用户抽查；去向 implemented — [Note](../../notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)）

- 2026-12-30：[Wave D 后续 — 跨厂商校准、人类盲审签字、`eval-ai-v3` 真实缺陷与收尾加固](../_archived/settled_issues/2026-12-29-waveD-followup-eval-and-delivery-gaps.md)（Task — 跨厂商 `critic-calibration`（OpenRouter `moonshotai/kimi-k3.2-flash`：`J=1.00`、四分类 `20/24`）与异源 `z-ai/glm-5.4` Semantic Rubric Judge 已实跑；7 个 subagent 盲审 v4 8/8 PASS；遗留 bug 留用户复核；去向 none）
- 2026-12-30：[驾驶舱全量 UI/UX 审计修复计划（Wave 1–4，53 项实证问题）](../_archived/settled_issues/2026-12-30-cockpit-ui-ux-remediation.md)（Task — `D1–D4=A`、零改 `vendor/dsh/`、`conversation.input.placeholder` 公开槽位、`Primary+Shift+S`、`readiness.json` 五态与 MCP 透传、`briefTargetOf` 单版回退、`isLegacyDeliveredReceipt`、双轴审查 0/10/15 全 10 P1 + 10 P2 修复、L0 与 5 冒烟/OBS-02 全绿、Round 2 复核通过；业务验收待用户抽查；去向 implemented — [Note](../../notes/implemented/bug-fix/2026-12-30-cockpit-ui-ux-remediation.md)）

- 2026-12-30：[Round 4 Wave H — 控制面清淤、`notes/` 归档、`triggers` 瘦身与 Matt Pocock 技能双 OS 融合](../_archived/settled_issues/2026-12-30-round4-waveH-control-plane-subtraction-and-matt-skills-fusion.md)（Task — L0 门禁 `45→39` 留 `root-layout`、删 4 死账本、归档 88 篇 Note + 337 封签、`triggers` `65→15`、3 技能薄化、`AGENTS.md` `6,068 B`（`-135 B`）；去向 implemented — [Note](../../notes/implemented/process/2026-12-30-round4-waveH-control-plane-subtraction-and-matt-skills-fusion.md)）
- 2026-12-30：[Round 4 Wave G — 跨面差分 Oracle、CI 单次执行与 `~10.5k` LOC 元资产安全切割](../_archived/settled_issues/2026-12-30-round4-waveG-differential-oracles-ci-and-verification-diet.md)（Task — `bundle-conformance` 抓修 4 真 bug、4 类 `fast-check` PBT、回滚故障注入、CI 去重与 `yaml@2` 替代 535L 解析器、`-10,168 LOC` 安全切割、保留 `gate-core-four-state.test.ts` 保 `M-DM1`/`M-PS1`；去向 implemented — [Note](../../notes/implemented/testing/2026-12-30-round4-waveG-differential-oracles-ci-and-verification-diet.md)）
- 2026-12-30：[Round 4 Wave F — 真 6 大深模块、MCP 安全与事件化、`mountCockpitBench` 与 Host 独占 Zod](../_archived/settled_issues/2026-12-30-round4-waveF-deep-modules-mcp-hardening-and-client-store.md)（Task — Host 独占 Zod/`yaml@2.9.1`、`reviewSha256`、6 大深模块、`domain.ts` `250L`、删 3 假 barrel、MCP 空格穿越/事件唤醒/`BUG-977`/`BUG-978`、`MethodLibraryStore` `useRef` `46→1`、51/52 `.tsx` 入 `internal/`、W1 seam、`src/` 非 seam 豁免 `52→4`、`Rule 7b`；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-30-round4-waveF-deep-modules-mcp-hardening-and-client-store.md)）
- 2026-12-30：[Round 4 Wave E — 智能体认知工具、双语门 C、窄工具闭环、提示词瘦身与诚实 Eval v4](../_archived/settled_issues/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md)（Feature — 双语门 C、`plan.md` 6 列、`artifact-codec` `7→4`、3 支认知窄工具与 PASS 前派生视图守卫、角色手册裁切与 8 技能打磨、Eval v4（去剧透 7+1 + `v4-e2e-01` `PASS`）、4 分类校准 `18/24 (75.0%)`、精简盲审简报 `34,273 B`、双轴审查修复、0 克隆与全量门禁/5 冒烟全绿；去向 implemented — [Note](../../notes/implemented/feature/2026-12-30-round4-waveE-agent-intelligence-tools-and-eval-v4.md)）

- 2026-12-29：[Round 3 Wave D — 诚实多层 AI Eval v3、探针 `10 → 5` 与运行态智能体加固](../_archived/settled_issues/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md)（Feature — 去 `seamScope` 泄题、修打分器、重造 24/24 `critic-calibration`（DeepSeek `J=1.00`）、探针 `10→5`、硬写守卫与 `artifact-codec` `11→7`、双轴审查修复 + `350×844` Hero 修复（`153b46a3`）、`analyst` `1/12→11/12`、`mutation.e2e` 40/40 与 `client-load --seed` 全绿；跨厂商 `exit 2` 与未完项转入活跃跟进卡；去向 implemented — [Note](../../notes/archived/feature/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md)）
- 2026-12-29：[Round 3 Wave C — 真 Replace-Don't-Layer 测试减负与真实边界补位](../_archived/settled_issues/2026-12-29-round3-waveC-real-replace-dont-layer-test-and-tooling-diet.md)（Task — 26 份脆 `readFileSync(pack/src)` 清零、4 簇零流失整合、4 条真边界 Oracle 核实并修 `team-preflight` 32 MiB zstd 上限、`client-load*` -75 L、豁免 `168→156`、`mutation.e2e` 40/40 并闭环双轴审查；去向 implemented — [Note](../../notes/archived/testing/2026-12-29-round3-waveC-replace-dont-layer-test-diet.md)）
- 2026-12-29：[Round 3 Wave B — 单源深模块收口、4 轨并行深化与边界/类型逃逸封口](../_archived/settled_issues/2026-12-29-round3-waveB-single-source-deep-seams-and-boundaries.md)（Task — 7 组单源解析/差分 Oracle、三座巨石拆解与死代码/8 微文件清理、Layer-0 `RunSessionStore` + `method-library-reducer`、`module-entrypoint-graph` 门禁 #45、`stubAs` `15→0`、豁免 `194→168` 并闭环双轴审查/真浏览器/23 变异；去向 implemented — [Note](../../notes/archived/architecture/2026-12-29-round3-waveB-single-source-deep-seams.md)）
- 2026-12-29：[Round 3 Wave A — P0 止血、0 冲突回退 `20375df4`、8 工具链路打通与反 Goodhart 守卫](../_archived/settled_issues/2026-12-29-round3-waveA-p0-repairs-revert-goodhart-and-guards.md)（Task — 还原 619 文件与 697 `负例留证`、删伪桶、恢复 8 lens/模板/技能、打通 8 工具 v1+v2、`pack-manifest.ts` 单源、落 `content-integrity` 与 **RS7**、清 8 处文档失实并闭环双轴审查；去向 implemented — [Note](../../notes/archived/process/2026-12-29-round3-waveA-p0-repairs-and-anti-goodhart-guards.md)）
- 2026-12-28：[Wave 2 深模块收口、运行目录私有化与 `stubAs` 批量清退](../_archived/settled_issues/2026-12-28-wave2-deep-modules-and-stubas-elimination.md)（Task — `OwnSessionJournal`、`ArtifactCodec`、`src/lib/run/internal/`、`status-scan` 与零强转夹具清空 `tests/cockpit/` `stubAs`（`54 → 14`）、豁免 `243 → 194` 并闭环双轴审查；去向 implemented — [Note](../../notes/archived/architecture/2026-12-28-wave2-deep-modules-and-stubas-elimination.md)）

- 2026-12-28：[Wave 1 治理文档与 L0 门禁真减负（68 → 45、退役双台账与失修逃逸账）](../_archived/settled_issues/2026-12-28-wave1-governance-docs-and-gates-diet.md)（Task — 退役三套旧台账、L0 门禁 `68 → 45`、`gates-cases.ts` 968 行、文档净减 >210 KB、纯代码净减 >4,000 LOC 并闭环双轴审查；去向 implemented — [Note](../../notes/archived/process/2026-12-28-wave1-governance-docs-and-gates-diet.md)）
- 2026-12-28：[Wave 0 解开反减法锁、立 AST 深模块入口门、删死代码并沉淀 HostToolBoundary](../_archived/settled_issues/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)（Task — 解除逐文件直引/镜像/双账本/dev-skill 哈希锁、零新依赖 AST 入口门、删 `receipt-fold.ts`、沉淀 `src/host/tool-tx.ts` 并闭环双轴审查；去向 implemented — [Note](../../notes/archived/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)）
- 2026-12-28：[Layer-3 离线 Producer 忠实度评测、`protocol_commit` / `evidence_write_card` 窄工具与运行态 Prompt 瘦身](../_archived/settled_issues/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)（Feature — 离线冻结评测 + 盲审包、两支窄工具与 1 Blocker / 4 Major 先红后绿修复、SKILL 瘦身与 `0.4.28` dev 同步；去向 implemented — [Note](../../notes/archived/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)）
- 2026-12-28：[驾驶舱状态与终稿公开 Seam 收口及脆源码正则测试退役](../_archived/settled_issues/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md)（Task — 共享 `receiptTargetPresenceOf`/`resolveReadinessWithFinalBinding`、状态/终稿/重开态缺陷修复与 JSDOM 行为测试替换；去向 implemented — [Note](../../notes/archived/bug-fix/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md)）
- 2026-12-28：[审查期判断标准、双轴隔离审查与跨树 Host/门禁深 Seam 收口](../_archived/settled_issues/2026-12-28-review-standards-and-host-seam-unification.md)（Task — `review-standards.md`、双轴隔离审查、左端对齐/词表双节、写绑定/交付前置/MCP v3/3 影子解析器收口；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-28-review-standards-and-host-seam-unification.md)）

- 2026-12-28：[冷会话投影补齐、左栏点击稳态与跨 profile 工作区作用域收口](../_archived/settled_issues/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)（Task — S1 Host 启动冷对账 8 处深坑根治与评审 P1 加固、S2 客户端 `migration-required` 出 `pending`/`prevSeenCurrentSessionRef`/多工作区 F5、S3 `registeredWorkspaceCwds` 跨 profile 隔离与 `side` 过滤、S4 W2 真实栈 + 动态 `stateVersion` + Chromium 过期 `ver:1` 夹具 + `0.4.27` `_dist/` + 活通道清理复验 `研究报告 5`/`pending=0`/`shifted=[]`；去向 implemented — [Note](../../notes/archived/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md)）

- 2026-12-28：[对外发布级根部 README、Orca 品牌识别统一与开源门面重塑](../_archived/settled_issues/2026-12-28-public-readme-and-brand-showcase.md)（Task — 纯中文根 README 13.5 KiB、`doc-budgets.json` 升顶 `16384 B`、Orca `icon.svg` + 明暗 Hero + 5 张脱敏 V7 实拍图、清零旧名与退役词、`0.4.26` patch bump 与 `_dist/` 重导出；去向 implemented — [Note](../../notes/archived/process/2026-12-28-public-readme-and-orca-brand-showcase.md)）

- 2026-12-27：[三面散文卫生、评测真尺子与高信噪比治理](../_archived/settled_issues/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)（Task — S1 探针真尺子与 `eval-compare` CLI + dev `0.4.24`、S2a 假抑制/`@silent-catch`/`model.ts`/账本清理、S3 6 份预算文档减法与 EVOI 内化、S4 worker/manual/技能下放与独立复核 6 项 blocker 修复；去向 implemented — [Note](../../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)）
- 2026-12-26：[根 AGENTS 的 `src` 成员手抄清单改为目录指针](../_archived/settled_issues/2026-12-26-agents-src-member-list-pointer.md)（Task — 第 25 行 `src` 枚举漏 4 个现存入口；只替换为目录/生成参考指针并保留命令表；`pnpm verify`、`pnpm test` 415 files/3,606 tests 与入口链探针全绿；去向 `none`）

- 2026-12-26：[C4.4+C4.5 测试资产抗脆减负、`ResearchFinalTab` 状态机收口与研发轻流程](../_archived/settled_issues/2026-12-26-test-diet-and-final-tab-state-machine.md)（Task — 脆 CSS 正则与 19 个波次堆叠文件清零、净减 >2,500 LOC、`SELF_REFERENTIAL_BUDGET` `46 → 38`、`ResearchFinalTab` 判别联合状态机 + Loader Hook 重构过真 Chromium `client-load.entry`、C4.5 三处研发轻流程落地；去向 implemented — [Note](../../notes/archived/testing/2026-12-26-test-diet-and-final-tab-state-machine.md)）

- 2026-12-26：[C4.2+C4.3 MCP Schema 单源化、删 V1 `getReport()`、四组重复解析收口与原子写补齐](../_archived/settled_issues/2026-12-26-mcp-single-source-schema-and-atomic-io.md)（Task — `zodToDshWireSchema()` 单源派生全 10 Wire Schema、删 V1 `getReport()`、`src/host/zstd-frames.ts` + `run-dashboard-core` 修多 topic `[T1, T2]` + `domain.ts` `satisfiesVersion` + `isRecord` 统一收口 + `atomic-fs`/`atomicWriteFile` 补齐 10 写点；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-26-mcp-single-source-schema-and-atomic-io.md)）

- 2026-12-26：[E3.2–E3.4 行为探针去考场痕、Transcript 核真、`explain-the-number` 噪底、过触发负控与 `cap-01/02`](../_archived/settled_issues/2026-12-26-eval-decontamination-and-noise-floor.md)（Task — `e2e-sandbox` `neutralWorkspace` 落 `os.tmpdir()`、零 IO `transcript-audit.ts`、8 探针净化 + 3 条原地过触发负控、Newcombe-Wilson 噪底与消融协议、`cap-01/02` 离线审计回归与 5 支真模型实跑全绿；去向 implemented — [Note](../../notes/archived/testing/2026-12-26-eval-decontamination-and-noise-floor.md)）

- 2026-12-26：[M1.3+M1.4 Lead 确定性双窄工具与 `journal.md` 尾部追加/单写者口径统一](../_archived/settled_issues/2026-12-26-lead-narrow-tools-and-journal-alignment.md)（Feature — `review_record_verdicts` + `bundle_freeze_delivery` 窄工具、净删 ~900 字散文、`journal.md` 归顶层 Lead 且统一尾部追加、单次快照同步全绿；去向 implemented — [Note](../../notes/implemented/feature/2026-12-26-lead-narrow-tools-and-journal-alignment.md)）
- 2026-12-26：[M1.2a+c `ask_user_question` 四条零误伤硬守卫与 Lead 独占工件扩展](../_archived/settled_issues/2026-12-26-ask-user-and-lead-owner-guards.md)（Feature — `validateAskUserGuard` 4 条零误伤硬守卫 + `topics.md`/`plan.md`/`plan/**`/`findings.md` 并入顶层 Lead 独占 + 5 红 6 绿防误伤验证；去向 implemented — [Note](../../notes/implemented/feature/2026-12-26-ask-user-and-lead-owner-guards.md)）
- 2026-12-26：[M1.2d 五类工件纯校验核下沉 `src/lib/` 与运行期写后纠偏口径全对齐](../_archived/settled_issues/2026-12-26-artifact-guard-single-source-schemas.md)（Task — 五类工件纯校验核下沉 `src/lib/` 供运行期与离线门禁单源共用、拆出 `plan-core.ts` 销账 1 条类型逃逸豁免、净删 ~800 行重复代码；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-26-artifact-guard-single-source-schemas.md)）
- 2026-12-26：[M1.1 `review/readiness.json` v3 内容哈希绑定与 Critic 窄工具 `review_submit_readiness`](../_archived/settled_issues/2026-12-26-readiness-content-hash-binding.md)（Feature — Critic 专属 `review_submit_readiness` 原子落盘 v3 + `READINESS_BARE_WRITE` + 五面内容哈希闭环 + `READINESS_BINDING_CONTRACT_DATE` 断代，100% keyless 全绿；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-26-readiness-content-hash-binding.md)）
- 2026-12-26：[Critic 校准仪器去顺序/同会话污染、去考场 ID 与接通 Rubric 反转](../_archived/settled_issues/2026-12-26-critic-calibration-decontamination.md)（Task — 确定性洗牌 + 每批独立 Critic 会话 + 中性 `item-XX` + `--rubric-inversion` 接线与真模型 24 题实测 `J=1.0 / rubricInversion=PASS`；去向 `none`）
- 2026-12-26：[清零 `mcp/src/` 类型逃逸、纳管零豁免守卫并补齐持久化 `job.json` 边界校验](../_archived/settled_issues/2026-12-26-mcp-type-escape-and-job-boundary-closure.md)（Task — `mcp/src/` 9 处逃逸清零并永久零豁免纳管 `type-escape-ledger`、`parsePersistedJobRecord` 编译期穷举边界解析；去向 `none`）
- 2026-12-24：[让缺陷预防链在真实变更中生效](../_archived/settled_issues/2026-12-23-agentic-defect-prevention.md)（Task — 三类风险链试点、预防措施落地、真实回放/浏览器/干净室验证与残余边界；去向 implemented — [Note](../../notes/archived/testing/2026-12-23-defect-prevention-boundaries.md)）
- 2026-12-22：[MCP V2：企业级接口暴露、深研领域能力零影子透出与协议/安全缺陷根治](../_archived/settled_issues/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md)（Feature — `dsh-deep-research-pack/domain` 零影子导出、5 安全工具 + 8 只读 MCP Resources 镜像、有界长轮询与分层分页、D1–D8 根治、N15–N26 负控与 T0–T4 实证；去向 implemented — [Note](../../notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md)）
- 2026-12-21：[Phase 1：根目录 `mcp/` 独立服务包与零人工测试台](../_archived/settled_issues/2026-12-21-phase1-root-mcp-service-and-auto-testbed.md)（Feature — `dsh-deep-research-mcp`、三级 `HitlResolver`、消费者沙箱、T0–T4 零人工测试与 N1–N14 负控；去向 implemented — [Note](../../notes/archived/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md)）
- 2026-12-21：[Phase 0：壳核分离与 `sdk-preset` 拆弹 HITL2 自动化 Pilot](../_archived/settled_issues/2026-12-21-phase0-core-shell-decoupling-and-sdk-pilot.md)（Feature — 白名单隔离、无头 `core.patch.yml`、`./hitl` 分类器与 keyless `deep-research-sdk` C1–C5 Pilot；去向 implemented — [Note](../../notes/archived/architecture/2026-12-21-core-shell-decoupling-and-sdk-pilot.md)）

- 2026-12-20：[classics 批预防资产](../_archived/settled_issues/2026-12-20-prevention-assets-from-classics-batch.md)（Task — judge 负控语料、ParseGap 差分、装配 wiring、终态矩阵、vendor seam parity 与 retro 承接；去向 implemented — [Note](../../notes/archived/testing/2026-12-20-classics-prevention-assets.md)）
- 2026-12-19：[vendor/dsh 升 0.3.0-rc.4 — deep-research-pack 迁移适配](../_archived/settled_issues/2026-12-18-dsh-030rc4-vendor-pin-migration.md)（Task — CUA 默认开启 opt-out、pin/范围/tsconfig 适配与全档证据；去向 implemented — [Note](../../notes/archived/process/2026-12-18-vendor-pin-bump-030rc4.md)）
- 2026-12-17：[启动与运行正常路径零审批 UX 铁律](../_archived/settled_issues/2026-12-17-approval-free-normal-path-ux.md)（Task — 正常启动/运行不触发 DSH 审批弹窗；权限面与升级守卫保留、极端例外明示、模型可见面与源码契约扫描；去向 implemented — [Note](../../notes/implemented/process/2026-12-17-approval-free-normal-path-ux.md)）
- 2026-12-15：[vendor/dsh 升 0.3.0-rc.2 — deep-research-pack 迁移适配](../_archived/settled_issues/2026-12-15-dsh-030-vendor-pin-migration.md)（Task — 宿主预检/冷投影读面/凭据-auth 面/客户端 `/client` 与 React 19/设置与组合/快照重录；去向 implemented — [0.3.0 升 pin Note](../../notes/archived/process/2026-12-15-vendor-pin-bump-030rc2.md)）
- 2026-12-15：[V7 驾驶舱交互架构、统一方法 Top-3 推荐与状态容错收口](../_archived/settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)（Feature — 方法与档案三分页签、协议未锁弹窗与快照隔离、6 字段方法 Meta/Top-3、M1–M13 断续容错与 `client-vocab` 禁词门禁；去向 implemented — [V7 Note](../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)）
- 2026-12-13：[运行态极简定制闭环（Goal A）](../_archived/settled_issues/2026-12-13-runtime-customization-closure.md)（Feature — 同轮 `≤6` 行回读 + `method.kind=library`、Lead 独占安全窄写库工具 + 抗 `cd` 漂移 R1 守卫、`method-library.md` 读错显性告警与内置起步只改差异；去向 implemented — [Goal A Note](../../notes/implemented/feature/2026-12-13-runtime-customization-closure.md)）
- 2026-12-13：[开发态研究思路显性化与大技能渐进披露（Goal B）](../_archived/settled_issues/2026-12-13-research-thinking-explicitness.md)（Task — 权威定制地图、`SKILL.md ≤ 8,192` + `references/` 双向接线、内置打法三方对钉与第 0 层实测；去向 implemented — [Goal B Note](../../notes/implemented/architecture/2026-12-13-research-thinking-explicitness.md)）
- 2026-12-10：[V6.1 终稿文件面健壮化](../_archived/settled_issues/2026-12-10-v61-final-file-surfacing.md)（Feature — final/ 文件全集即事实，补 HTML 自动呈现 + 刷新两级；去向 implemented — [V6.1 Note](../../notes/implemented/feature/2026-12-10-v61-final-file-surfacing.md)）
- 2026-12-09：[V6.0 回来不费劲](../_archived/settled_issues/2026-12-09-v60-calm-return-experience.md)（Feature — 稳态阅读/收件台/推理脉络直达/不打断，四切片落地；去向 implemented — [V6.0 Note](../../notes/implemented/feature/2026-12-09-v60-calm-return-experience.md)）
逐卡一行 = [_archived/settled_issues](../_archived/settled_issues/README.md)；研究证据 = [_archived/research](../_archived/research/README.md)。本区不维护第二份归档清单（重复清单必然漂移，见 [backlog 入口](../README.md)）。

## 写一张卡

文件名为 `YYYY-MM-DD-<slug>.md`。开头先让下一位读者知道：解决什么、现在什么情况、还缺什么、下一步是什么。讨论中的事实、假设和建议分别写清，历史推演放在当前情况之后。

开卡起就按 [notes 准入](../../notes/README.md#何时写一篇) 准备卡面：问题、范围、排除项、核对过的 ADR/否决、真实备选与取舍、`## 验收标准`（现在做时）。到 `待落地` 时再按 [结论去向](../methods/issue-to-note.md) 选 `去向` 与载体；是否成为 Note 由准入判定，`none` 也须走准入。

新卡参考下面的骨架；简单问题可以简写。`Feature` 表示可观察行为会变，`Task` 表示要交出代码、文档、配置或结论；还分不清就写 `未定`，旧卡不回填类型。

```markdown
---
status: 推敲中
opened: YYYY-MM-DD
---

# 推敲：<标题>

> 立卡：YYYY-MM-DD ｜ 状态：推敲中 ｜ 类型：未定 ｜ 结论倾向：未定 ｜ 可关闭：否

**问题与期望结果：** 什么情况引出问题，用户应得到什么，怎么算完成。
**当前情况：** 已经确定什么。
**未决问题：** 还缺什么事实或选择。
**下一步：** 谁来做什么，或等待什么具体条件。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页（`docs/contracts/...` 或 `docs/{architecture,testing,policy}.md`）· `notes/rejected/` · 相关活跃 `notes/implemented/` 核对结果

## 方案与取舍

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：<谁写、写成什么结构化形式：JSON 字段 / 会话事件 / 文件字段>
- 读取方：<gate / UI / 审计>
- 坏输入：缺 → <红 / unknown>；非法 → <红>；互斥 → <红>
- 旧形态：<迁移方式 / 删除条件>
- 反证：<变异矩阵或不变量的位置>

方法 = [设计判据](../methods/judgment-design.md)。缺这节 = 设计未完成，不翻 `待落地`（评审判据）。

## 验收标准

## 关闭条件
```

**结论倾向**是状态行上的闭集头（`pnpm verify` 检查）：`未定 | 现在做 | 以后做 | 不做 | 并入已有`，头后可跟自由说明。它把推敲期的出口先命名，是倾向不是状态——frontmatter `status` 仍是当前阶段的唯一家。各倾向关闭时要落的东西：

| 倾向 | 关闭时在场 | 典型去向 |
|---|---|---|
| 现在做 | `## 验收标准`（[方法](../methods/README.md)）+ 方案与取舍 | `proposed`（需实施前评审）或 `implemented`（交付时） |
| 以后做 | 延后理由 + 可观察的重议条件 | `deferred`（owner = [triggers](../triggers.md) / owning note / 明确 none；若同时实证否决了诱人错路，回写 owning Note 或另出 `rejected`） |
| 不做 | 理由与适用范围 | `rejected`（有防复犯价值 → 写 `notes/rejected/<class>/` 并挂入所属活 `docs/`）或 `none` |
| 并入已有 | 指向已有决定或当前合同的链接 | `none`（若推敲实证否决了诱人错路，改选 `rejected` 或回写既有 owning Note `## Alternatives considered`） |
| 未定 | 推敲未到出口时的常态 | 不可关闭 |

`## 验收标准` 描述下游做成什么样算合格；backlog 关闭不要求这些未来检查已执行。业务验收归用户，技术证据归 agent——去向只决定理由住哪，不转移质量责任。具体选择与记录格式 = [结论去向](../methods/issue-to-note.md)。**`现在做` 且票齐 → `待落地`**：准备进开发，不是授权；交付/载体成立后归档。

## 入口两张票

与 bugs 共用同一道加工入口票（正本 = [入口](../README.md)）：**问题清楚** + **验收手段在场**——结论倾向为「现在做」时 `## 验收标准` 必写，翻 `待落地` 前必须非空。

## 状态生命周期

frontmatter `status` 是当前阶段的唯一家；状态行 `状态：` 记号镜像它并拥有历史（结论追加、退出时记去向）。沉默不翻转；每次翻转带守卫与记录；退出值（已结/叫停）只在归档的同次变更里翻转；已结永不重开（复发 = 引用旧卡的新卡）。法则正本 = [入口](../README.md)。

| 从 | 守卫 | 到 | 谁 |
|---|---|---|---|
| （开卡） | 分流后——卡只在路由后存在 | 推敲中 | agent |
| 推敲中 | `现在做` + 非空 `## 验收标准` + `去向` + 方案 | 待落地 | agent |
| 待落地 | 范围/验收变化，票不齐 | 推敲中 | agent |
| 任意活跃值 | 下一步是用户选择（`下一步：` 写明具体问题） | 等人拍板 | agent |
| 等人拍板 | 用户的明确答复 | 等答前状态，或退出 | 仅用户 |
| 待落地 | 交付/去向载体成立 + 审查/验收 + 归档同变更 | 已结（归档） | agent |
| 推敲中 | 判断落地 + `去向` 已记录（不做/以后做/并入） | 已结（同次变更归档） | agent |
| 任意活跃值 | 用户叫停、无结论 | 叫停（归档） | 仅用户 |
| 叫停 | 用户明确的复活决定 | 推敲中 | 仅用户 |
| 已结 | 永不重开——复发 = 引用旧卡的新卡 | — | — |

## 范围与粒度

每张卡写清本轮讨论什么、哪些不讨论、期望结果和推敲完成条件。大而模糊的目标先在同卡画粗粒度决策依赖图：目标、已决、精确问题/前置、未展开范围和排除项。每个 session 推进一个需要人判断的分支，独立查证可并行。候选实施步骤留在同卡，只有可独立验证且确有必要时才列出，写结果、验收和真实前置；小问题不硬拆，步骤不是执行队列。

## 关闭或叫停

按 [入口的关闭条件](../README.md) 检查。结论确定后在 `待落地`/关闭时按 [结论去向](../methods/issue-to-note.md) 选一种去向，在状态行下记一行 `去向：<none|rejected|proposed|implemented|deferred> — <target>`，`implemented` 另记业务验收 owner；是否成为 note 由载体准入决定，不由“申请”决定。**`implemented` 卡留到交付，Note 与卡关闭同一变更，不得先关后补；`proposed` 卡在 RFC 成立时关闭（RFC 接着走）。** 交接期目标写计划路径（inline code），关闭/载体成立时换 live link。满足条件后，头部写 `可关闭：是` 并在同次改动中归档，不留在活跃清单。

- 有结论：用 `git mv` 进 [settled_issues](../_archived/settled_issues/README.md)，`status` 改为 `已结`，状态行补结论与去向。
- 被用户明确叫停、尚无结论：进 [suspended_issues](../_archived/suspended_issues/README.md)，`status` 改为 `叫停`。重新讨论需要用户明确的新决定。

搬迁保留文件名和讨论正文，修相对链接，更新两边清单。`pnpm verify` 检查清单、frontmatter、状态行镜像与结论倾向头，`待落地` 的非空 `## 验收标准`/`去向`，以及已声明可以关闭却仍留在活跃区的卡；旧字段保持兼容。

## frontmatter

新卡第一行是 `---`，字段按下面顺序：

```yaml
---
status: 推敲中
opened: YYYY-MM-DD
---
```

| 字段 | 内容 |
|---|---|
| `status` | 活跃区用 `推敲中`；票齐、准备进开发时用 `待落地`（不是授权）；等用户作选择时用 `等人拍板`。旧卡不追补 |
| `opened` | 立卡日，与正文一致 |

离开目录时只改 frontmatter 的 `status`，其他字段保留。不把正文长说明复制进 frontmatter。

## 🔒 只有用户能判定触发

状态行带 🔒 的卡，agent 只报告和建议，不自行判定触发、删卡或实施。
