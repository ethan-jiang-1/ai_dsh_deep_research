# bugs/ · 活跃缺陷卡

> 一文件一张卡：`BUG-<NNN>-<slug>.md`。修完 `git mv` 到
> [`../_archived/fixed_bugs/`](../_archived/fixed_bugs/README.md)，文件名不变、内容不重写。
> **调查过、修复未确认**的缺陷 `git mv` 到
> [`../_archived/suspended_bugs/`](../_archived/suspended_bugs/README.md)（编号保留——暂停非
> 完成，重启需用户新的优先级决定）。**编号规则唯一权威 = 本页**：新号 = 活跃 ∪ 全部归档池
> （fixed + suspended）的已分配最大号 + 1（按盘上两区实算，不登记实值——登记 = 第二份手抄件必腐）。
> 规矩手册 = [`../README.md`](../README.md)；本区子树指令 = [`../AGENTS.md`](../AGENTS.md)；
> 方法 = [`../methods/bug-to-fix.md`](../methods/bug-to-fix.md)——先判表面/边界，再按状态翻转收证据（DSH 插件 = 多边界组合，低边界绿不算修好）。
> 2026-11-21 起的缺陷积压修复程序（20 张活跃分 5 簇，另有 11 张迁暂停池；不做旧产物兼容）= [修复计划](../_archived/settled_issues/2026-11-21-bug-stack-repair-program.md)。
> 2026-11-22 起的观察面真实性修复程序（5 张活跃 356–360：读失败三态 / 交付目标 / 交付×审查）= [修复计划](../_archived/settled_issues/2026-11-22-observation-truthfulness-program.md)。
> 2026-11-22 起的观察面工件真实性修复程序（8 张 361–368：空/坏工件 + 未登记读取点 + 回退可见）= [修复计划](../_archived/settled_issues/2026-11-22-observation-artifact-truth-program.md)。
> 2026-11-23 起的观察面残余与跨面事实一致性修复程序（8 张 369–376：跨面读取/审查冲突/显示件 watcher/默认值混合键）= [修复计划](../_archived/settled_issues/2026-11-23-observation-residuals-program.md)。
> 2026-11-23 起的观察面内容实质与英文文案修复程序（8 张 377–384：非空≠实质/失败登记计证据/英文计数与导航）= [修复计划](../_archived/settled_issues/2026-11-23-observation-substance-program.md)。

## 活跃列表

（2026-12-09 第五轮探索批：`BUG-727`–`BUG-757` 共 31 张；其中 20 张已修复归档，剩余 11 张 P1 仍在活跃池：）

- [BUG-735](BUG-735-duplicate-final-tab-from-file-tree.md)：文件树 final.md 产生重复终稿页签（P1，修复进行中）
- [BUG-741](BUG-741-hub-empty-on-default-workspace-no-affordance.md)：默认入口 Hub 为空且无工作区提示（P1，修复进行中）
- [BUG-742](BUG-742-escape-discards-dirty-method-draft.md)：Esc 丢弃脏方法草稿且不确认（P1，修复进行中）
- [BUG-743](BUG-743-cold-start-projection-misfiles-delivered-reports.md)：冷启动投影未热时已交付报告归入其他对话（P1，修复进行中）
- [BUG-748](BUG-748-hero-title-clipped-at-350.md)：350px Hero 标题被裁（P1，修复进行中）
- [BUG-749](BUG-749-status-member-counters-clipped-1024.md)：1024 队员计数裁到视口外（P1，修复进行中）
- [BUG-750](BUG-750-status-matrix-hidden-columns-1024.md)：1024 议题矩阵右列隐藏（P1，修复进行中）
- [BUG-751](BUG-751-status-unbound-contradictory-empty-state.md)：未绑定状态空态自相矛盾（P1，修复进行中）
- [BUG-753](BUG-753-header-pill-hover-promises-brief-opens-final.md)：胶囊 hover 与点击目标不一致（P1，修复进行中）
- [BUG-755](BUG-755-readiness-invalid-v1-shown-as-missing.md)：readiness invalid 当作 missing（P1，修复进行中）
- [BUG-756](BUG-756-citation-open-resplits-report-to-287px.md)：分屏引用把报告列再拆成 287px（P1，修复进行中）

---

## 最近归档

- 2026-12-09：第五轮 TS 对齐 + DSH 0.2.2 后 UI/UX 探索 P0/P1 修复批（20 卡全量先红后绿/实机复验，归档至 [fixed 池](../_archived/fixed_bugs/README.md)；剩余 11 卡活跃）
- 2026-12-07：DSH 0.2.2 工具链升级后第四轮 UI/UX 探索性测试 P1 修复批（BUG-714…726：13 卡全量先红后绿修复、真浏览器几何/亮暗对比度复测通过并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-07：DSH 0.2.2 UI/UX 第三轮探索性测试 P0/P1 修复批（BUG-703…713：11 卡全量先红后绿修复、真浏览器与 WS 断流恢复复测通过并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-07：DSH 0.2.2 UI/UX 第二轮探索性测试 P1 修复批（BUG-693…702：10 卡全量先红后绿修复、真浏览器复测通过并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-07：DSH 0.2.2 UI/UX 探索性测试 P0/P1 修复批（BUG-687…692：6 卡全量先红后绿修复、真浏览器复测通过并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-07：DSH 0.2.2 迁移回归、探索性测试与 Node 24 打包对齐批（BUG-680…686：7 卡全量先红后绿修复并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-05：第二轮驾驶舱 UI/UX 与跨面闭环批（BUG-657…679）（批 Note = [2026-12-05-cockpit-round2-23-bug-batch](../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)；23 卡全量红→绿修复并归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-05：[驾驶舱快捷键所有权、离场守卫、全屏/分屏、草稿安全与引用导航批（BUG-640…656）](../_archived/settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)（批 Note = [2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)；17 卡全部红→绿修复并归档至 [fixed 池](../_archived/fixed_bugs/README.md)，残余 = 646 桌面端四条命令的上游接管面、641/642/645 真机几何复测）

- 2026-12-05：[打包门禁、方法库并发、Host 生命周期、纯折算与驾驶舱全量批（BUG-595…639）](../_archived/settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)（批 Note = [2026-12-05-cockpit-host-gates-full-bug-batch](../../notes/archived/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)；全量 45 卡完成红→绿修复与归档至 [fixed 池](../_archived/fixed_bugs/README.md)）

- 2026-12-04：[方法库、默认指令、终稿雷达、图谱配置、侧栏 Hub 与 Host 守卫全量批（BUG-557…594）](../_archived/settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)（批 Note = [2026-12-04-cockpit-host-guards-full-bug-batch](../../notes/archived/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)；全量 38 卡完成红→绿修复与归档至 [fixed 池](../_archived/fixed_bugs/README.md)）
- 2026-12-04：[驾驶舱终稿、侧栏快捷键、状态轨道、方法库与冒烟缺陷批（BUG-532…556）](../_archived/settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)（批 Note = [2026-12-04-cockpit-final-sidebar-method-bug-batch](../../notes/archived/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)；全量完成红→绿修复与归档至 [fixed 池](../_archived/fixed_bugs/README.md)）
- 2026-12-03：[BUG-514](../_archived/fixed_bugs/BUG-514-cold-cache-miss-and-empty-sessions-render-untitled.md)（`已修` — Host 半插件启动冷对账（含历史 v4 `SESSION_QUERY_CORRUPT_SESSION` 多帧 zstd 原日志回退）+ 非空无标题重命名 + 活会话 `turn/end` 兜底，零修改 `vendor/dsh/`）、[BUG-512](../_archived/fixed_bugs/BUG-512-delivery-step-never-done-and-receipt-template.md)（`已修` — 交付后轨道终步推进 `done` + `delivered.json` 模板与定位指针校验）、[BUG-513](../_archived/fixed_bugs/BUG-513-status-retry-silent-and-stale-receipt-read.md)（`已修` — 重试在途禁用与双语结果反馈 + 过期中止扫描屏蔽）
（2026-12-01 单张〔508〕：[508](../_archived/fixed_bugs/BUG-508-silent-zone-broadcast-recurrence-after-fix.md) 机制（派发后写 journal、对话零可见文本）+ 守卫入树后 3 场复测 = 2×PASS 0 + 1×narration；按卡上裁定落 D65 （interactive RED / narration MAJOR，均 exit 1）；守卫 = template-contract + silent-zone-core 22 例。

（2026-12-01 单张〔504〕：[504](../_archived/fixed_bugs/BUG-504-r2-claim-round-missing-critical-verdicts.md) r2 轮 C1/C9 已由真实 critic child 重裁、raw 逐字入 `verdicts-r2.json`，`verdict-audit` PASS（claim 10 / critical 9 / covered 9）；类修 = synthesis §5 轮覆盖句 + 守卫。另同批立并修 [BUG-511](../_archived/fixed_bugs/BUG-511-silent-zone-audit-counts-zero-width-only-as-visible.md)（静默区审计剥 Cf 零宽占位后判空，真跑由 RED 转 PASS）。

（2026-12-01 归档批（4 张，506/507/509/510）：权限面收窄 + 沙箱升级 Host 守卫（D64）；停摆判据补悬空回合与 `turn/end.reason.error`；`run-e2e --instance` 凭据预置与无来源 exit 2。守卫 = `permission-surface.spec` / `guards-effect.spec` / `health.spec` / `run-e2e.spec`；全部 `pnpm test` 绿，无运行区实例证据缺口。）

（2026-12-01 单张〔505〕：[505](../_archived/fixed_bugs/BUG-505-run-kickoff-forges-hitl2-decision-row-when-turn-unwoken.md) run-kickoff 续跑注入的活等待拒绝（`timeout:-1`/历史 `wait:-1` 都在发送前 exit 2、bundle 零改动）+ §Decisions 记账改为「送达对账成立后落」；共享谓词补现行 `timeout` 形态；真通道对 live 会话实跑拒绝、守卫 = `resume-kickoff.spec`。

> 2026-12-01 归档批（13 张，491–503）：`drt_gaming-gpu-flagship-pick` 交付前全量体检（node-gate / schema-scan / evidence-audit / protocol-audit / verdict-audit / run-trajectory / silent-zone-audit 七面）+ 会话语料逐条定性的产物，全部实例修或类修落地并归档 [fixed 池](../_archived/fixed_bugs/README.md)；残余（C1/C9 轮覆盖、W2.4 Team task、run 交付）归 [BUG-504](../_archived/fixed_bugs/BUG-504-r2-claim-round-missing-critical-verdicts.md)。


（2026-11-30 单张〔490〕：[490](../_archived/fixed_bugs/BUG-490-method-editor-fixture-missing-manual-runtime-context.md) `replay-fixtures` 的手册面改为消费产品谓词 `shouldInjectManual(role)` 并双向钉住（该注入必须有、不该注入必须没有），根因 = `87c16fe8` 起产品刻意排除 `method-editor` 而守卫仍要求每个角色都有手册。）

## 最近归档

- 2026-12-09：第五轮 TS 对齐 + DSH 0.2.2 后 UI/UX 探索 P0/P1 修复批（20 卡全量先红后绿/实机复验，归档至 [fixed 池](../_archived/fixed_bugs/README.md)；剩余 11 卡活跃）
（2026-11-28 抓取回退超时归类与协议自定义节收口批〔2 张，488–489〕，批 Note = [2026-11-28-fetch-fallback-timeout-and-protocol-sections](../../notes/archived/bug-fix/2026-11-28-fetch-fallback-timeout-and-protocol-sections.md)：
[488](../_archived/fixed_bugs/BUG-488-fetch-fallback-local-timeout-misclassified-as-web-aborted.md) `fetch-fallback` 区分 `localSignal.aborted` 腿超时与 `callerAborted()`，归一 `WEB_FETCH_TIMEOUT`、补齐 URL 上下文并补真 `HttpFetchProvider` 零外网契约测试；
[489](../_archived/fixed_bugs/BUG-489-protocol-audit-full-report-custom-sections-still-red.md) `research-brief` 约定 `output.sections` 仅用 6 内置键或交付语言 H2 节名，`protocol-audit-core` 对中文报告自定义英文 slug 在剩余中文 H2 数足够时降级 `final-sections-unmapped` warning。
）

（2026-11-28 驾驶舱双端 Wire 契约与交互健壮性修复批〔13 张，470–482〕，批 Note = [2026-11-28-cockpit-wire-contracts-and-ux-fixes](../../notes/archived/bug-fix/2026-11-28-cockpit-wire-contracts-and-ux-fixes.md)：
[470](../_archived/fixed_bugs/BUG-470-research-defaults-popup-set-payload-mismatch-silent-fail.md) /research-defaults 弹窗补 {patch,expectedRevision}、修真 authority 枚举、显性报错与冷会话预热；
[471](../_archived/fixed_bugs/BUG-471-cross-session-open-final-status-race-and-openmember-address.md) 统一 whenSessionMounted(expectedSessionId) 与 buildMemberSessionTarget(parentSessionId)；
[472](../_archived/fixed_bugs/BUG-472-final-fullscreen-breaks-citation-hover-and-narrow-studio-dead-clicks.md) 终稿 callback ref 重绑悬停卡、容器宽 studioActive 单一真值与高卡翻转收起；
[473](../_archived/fixed_bugs/BUG-473-final-studio-async-races-cache-pollution-and-toc-freeze.md) 终稿 loadEpoch/inspectToken/sessionEpoch 代次隔离与 FinalToc 跳过 Infinity/滚底高亮；
[474](../_archived/fixed_bugs/BUG-474-research-turn-wrong-write-tool-names-never-triggers.md) research-turn 共享真实 DSH WRITE_TOOLS/TOOL_PATH_FIELDS 并校 drt_ 路径边界；
[475](../_archived/fixed_bugs/BUG-475-status-tab-member-btn-title-locale-freeze-and-feed-t-dep.md) 状态页队员钮迁 headerAccessory、活标题响应式 locale+复位、流 effect 脱离 t 依赖；
[476](../_archived/fixed_bugs/BUG-476-defaults-panel-blur-write-source-auto-selectmenu-and-config-tab.md) DefaultsPanel 失焦脏判/跨会话复位/信源自动仅清 families、SelectMenu 布局与配置页显性读错；
[477](../_archived/fixed_bugs/BUG-477-dagmap-cjk-overflow-global-marker-ids-and-narrow-wide-mode.md) DagMap 实例唯一 marker/clipPath 与 CJK 双宽截断，ResearchGraphTab 复位选中态与窄屏紧凑；
[478](../_archived/fixed_bugs/BUG-478-graph-child-state-vnull-trap-plan-diff-and-state-note.md) 图谱子节点真状态投影、缺图复位防 vnull、快照 try/catch、planDiff 一拆多与 state-note 校正；
[479](../_archived/fixed_bugs/BUG-479-cross-surface-draft-prefill-and-at-reference-roundtrip-breaks.md) 修复透镜 append 与当前工作区优先、图谱禁回退 setDraft、@W# 透传 nodeId 与全屏预填退全屏；
[480](../_archived/fixed_bugs/BUG-480-method-library-spurious-llm-turns-tab-loss-and-interview-lock.md) 方法库手改仅访谈态同步、Hub 切页签守卫在途写盘与草稿、访谈失败保持可重试；
[481](../_archived/fixed_bugs/BUG-481-method-library-cancel-deadlock-esc-autoscroll-and-toolcard.md) 修复取消读取卡死 loading、摘要页取消/Esc、Portal 滚底监听、新建防抢选与工具卡三态；
[482](../_archived/fixed_bugs/BUG-482-runsview-hitl2-gated-and-narrow-panel-layout-overflows.md) 解除 RunsView HITL2 门禁、新 slug 清旧交付、HeaderPill 读真回执与多面板容器响应式防溢。
）

（2026-11-28 真实长 Run 门禁准确度与模板契约修复批〔12 张，463–469 / 483–487〕，批 Note = [2026-11-28-run-fidelity-and-gate-accuracy-fixes](../../notes/archived/bug-fix/2026-11-28-run-fidelity-and-gate-accuracy-fixes.md)：
[463](../_archived/fixed_bugs/BUG-463-claims-verdicts-drops-earlier-batch-files.md) 多批 verdicts*.json 升序合并与真模板对齐；
[464](../_archived/fixed_bugs/BUG-464-review-contract-false-red-on-table-major-and-bold-waiver.md) review-contract 覆盖表首列、当轮 CRITICAL 节与加粗豁免对齐；
[465](../_archived/fixed_bugs/BUG-465-plan-template-suggests-check-kind-and-lead-skips-backfill.md) plan.md 模板对齐 PLAN_KINDS 闭集并强化 task_id/剩余工作回填；
[466](../_archived/fixed_bugs/BUG-466-evidence-audit-misses-web-fetch-spills-and-inline-noise.md) evidence-audit 追踪 web_fetch spill、剥 HTML/行内链接与省略号分段；
[467](../_archived/fixed_bugs/BUG-467-leads-gate-single-line-only-and-findings-contract-bypass.md) leadsGate 支持多行缩进支持来源，强化 findings.md 格式与核查护栏；
[468](../_archived/fixed_bugs/BUG-468-reader-final-reintroduces-critic-rejected-claim.md) readerGate 回查已闭合 CRITICAL 驳回表述/限定词防读者版复发；
[469](../_archived/fixed_bugs/BUG-469-long-run-compliance-drift-math-sections-and-batch-fetch.md) 补齐长 run 逐条点数、列表 API 禁替单页抓取、末节与时间戳技能护栏；
[483](../_archived/fixed_bugs/BUG-483-schema-scan-and-path-hygiene-catch22-on-evidence-quotes.md) path-hygiene/schema-scan 豁免 evidence/*.md 原文摘录块并收窄 /media/ 正则；
[484](../_archived/fixed_bugs/BUG-484-protocol-audit-section-mapping-and-lead-projection-drift.md) protocol-audit 放宽终稿节编号/别名映射并降级已记 deviations 证据门槛例外；
[485](../_archived/fixed_bugs/BUG-485-verdict-audit-not-verbatim-and-minified-template-trap.md) verdict-audit 剥除 child 围栏与零宽空格并接受等价 JSON 缩进差异；
[486](../_archived/fixed_bugs/BUG-486-protocol-web-family-confused-with-missing-web-lens.md) question-patterns 显式分隔 source_scope.families（web/local）与 content/lenses/*.md；
[487](../_archived/fixed_bugs/BUG-487-coverage-gate-xcheck-fanout-conflict-and-final-counts.md) review-contract 支持已脚注声明跨行 xcheck 卡独占计数，补全交付前盘面点数护栏。
）

（2026-11-27 第三轮 UX/UI 盲区修复批〔5 张，458–462〕，批 Note = [2026-11-27-cockpit-ux-ui-round3-fixes](../../notes/archived/bug-fix/2026-11-27-cockpit-ux-ui-round3-fixes.md)：
[458](../_archived/fixed_bugs/BUG-458-final-toc-truncates-markdown-links-with-nested-parens.md) 平衡括号链接剥离；
[459](../_archived/fixed_bugs/BUG-459-hub-runs-open-final-fails-expand-and-hardcodes-root-final.md) Hub 打开终稿顺序与真路径；
[460](../_archived/fixed_bugs/BUG-460-final-segmented-control-clips-active-tab-in-narrow-split.md) 窄分屏分段控件自适应；
[461](../_archived/fixed_bugs/BUG-461-runs-view-copy-path-shows-copied-on-clipboard-reject.md) 复制失败诚实反馈；
[462](../_archived/fixed_bugs/BUG-462-defaults-button-renders-double-tooltip-and-native-title.md) DefaultsButton 去重原生 title。
）

（2026-11-27 第二轮 UX/UI 深度盲区修复批〔7 张，451–457〕+ 遗留闭环〔435〕，批 Note = [2026-11-27-cockpit-ux-ui-blindspots-fixes](../../notes/archived/bug-fix/2026-11-27-cockpit-ux-ui-blindspots-fixes.md)：
[451](../_archived/fixed_bugs/BUG-451-hub-lens-start-research-drops-initial-prompt.md) startResearch prompt；
[452](../_archived/fixed_bugs/BUG-452-defaults-panel-method-library-link-non-interactive.md) 方法库按钮直达；
[453](../_archived/fixed_bugs/BUG-453-final-toc-exposes-raw-markdown-links-and-fails-scroll.md) FinalToc 剥链接；
[454](../_archived/fixed_bugs/BUG-454-config-switch-menu-clips-below-720p-viewport.md) 换一条 portal 限高；
[455](../_archived/fixed_bugs/BUG-455-config-ui-strings-render-raw-markdown-asterisks.md) 去纯文本星号；
[456](../_archived/fixed_bugs/BUG-456-method-summary-shows-empty-incomplete-fields-on-name-issue.md) 名称校验/防空补齐；
[457](../_archived/fixed_bugs/BUG-457-track-rail-rerun-arrow-misaligned-from-reentry-step.md) TrackRail ↺ 随步徽标；
另 [435](../_archived/fixed_bugs/BUG-435-channel-drift-recovery-full-rebuild-only.md) 镜像快速同步归档，Note = [2026-11-26-channel-mirror-sync-fast-path](../../notes/archived/process/2026-11-26-channel-mirror-sync-fast-path.md)。
）

（2026-11-27 驾驶舱 UX/UI 全量核查修复批〔15 张，436–450〕，批 Note = [2026-11-27-cockpit-ux-ui-audit-fixes](../../notes/archived/bug-fix/2026-11-27-cockpit-ux-ui-audit-fixes.md)：
[436](../_archived/fixed_bugs/BUG-436-run-context-40-line-cap-truncates-protocol-topics-claims.md) canonical EOF；
[437](../_archived/fixed_bugs/BUG-437-claims-verdicts-wrong-paths-and-verdict-enum-mismatch.md) review/ 路径与四值裁决；
[438](../_archived/fixed_bugs/BUG-438-final-split-pane-segmented-control-overlaps-button.md) 分屏换行防遮挡；
[439](../_archived/fixed_bugs/BUG-439-header-pill-hovercard-dark-text-on-dark-bg-light-mode.md) HoverCard inline 表面；
[440](../_archived/fixed_bugs/BUG-440-milestone-card-duplicates-delivered-row-for-multifile-present.md) 交付里程碑去重；
[441](../_archived/fixed_bugs/BUG-441-run-driver-up-red-status-pane-open-on-blank-session.md) 状态探针可重入展开；
[442](../_archived/fixed_bugs/BUG-442-cockpit-truth-residuals-s21-fails-on-selectmenu-button.md) SelectMenu data-value；
[443](../_archived/fixed_bugs/BUG-443-cockpit-truth-substance-trackrail-dot-prefix-breaks-4-checks.md) TrackRail 属性契约；
[444](../_archived/fixed_bugs/BUG-444-protocolcard-and-evidencetab-collapse-error-states.md) 异常状态拆分；
[445](../_archived/fixed_bugs/BUG-445-final-toc-headings-not-clickable-no-scroll.md) FinalToc button 跳转；
[446](../_archived/fixed_bugs/BUG-446-hub-search-input-narrow-intrinsic-width-clips-placeholder.md) Hub 搜索全宽；
[447](../_archived/fixed_bugs/BUG-447-evidence-tab-duplicates-question-list-and-hardcodes-quality-label.md) Question List 去重与质量本地化；
[448](../_archived/fixed_bugs/BUG-448-rapid-session-switch-logs-cancelled-rpc-as-console-error.md) cancelled RPC 静默；
[449](../_archived/fixed_bugs/BUG-449-english-quality-radar-prints-1-domains-plural.md) en 单数 1 domain；
[450](../_archived/fixed_bugs/BUG-450-env-sh-bash-source-breaks-under-zsh.md) env.sh zsh 兼容。
）

（2026-11-23 读面行数策略与 JSDOM DOMParser 底座批：
[385](../_archived/fixed_bugs/BUG-385-run-context-line-caps-truncate-real-artifacts.md) canonical EOF 读策略；
[395](../_archived/fixed_bugs/BUG-395-client-dom-helpers-missing-domparser-crashes-tex.md) JSDOM DOMParser。
）

（2026-11-23 观察面内容实质与英文批（8 张，377–384），批 Note = [2026-11-23-observation-substance](../../notes/implemented/bug-fix/2026-11-23-observation-substance.md)：
[377](../_archived/fixed_bugs/BUG-377-evidence-failed-log-counted-as-card.md) 失败登记；
[378](../_archived/fixed_bugs/BUG-378-empty-evidence-card-counted.md) 空证据卡；
[379](../_archived/fixed_bugs/BUG-379-english-plural-counts-no-singular.md) en 单复数；
[380](../_archived/fixed_bugs/BUG-380-english-method-library-tab-truncated.md) en tab；
[381](../_archived/fixed_bugs/BUG-381-empty-findings-step-done.md) 空 findings；
[382](../_archived/fixed_bugs/BUG-382-empty-leads-step-done.md) 空 leads；
[383](../_archived/fixed_bugs/BUG-383-headings-only-question-false-kickoff.md) 标题-only question；
[384](../_archived/fixed_bugs/BUG-384-empty-plan-status-silent.md) 空 plan。
）

（2026-11-23 观察面残余与跨面事实一致性批（8 张，369–376），批 Note = [2026-11-23-observation-residuals](../../notes/archived/bug-fix/2026-11-23-observation-residuals.md)：
[369](../_archived/fixed_bugs/BUG-369-status-readiness-mismatch-misdiagnosed.md) 审查冲突；
[370](../_archived/fixed_bugs/BUG-370-graph-empty-snapshot-blank-panel.md) 空快照；
[371](../_archived/fixed_bugs/BUG-371-final-reader-stale-watch-audit-only.md) 显示件 watcher；
[372](../_archived/fixed_bugs/BUG-372-config-adoption-question-read-failure-as-missing.md) config question；
[373](../_archived/fixed_bugs/BUG-373-status-final-dir-read-failure-no-warning.md) final 目录；
[374](../_archived/fixed_bugs/BUG-374-final-review-unconfirmed-silent.md) 终稿审查未定；
[375](../_archived/fixed_bugs/BUG-375-status-plan-read-failure-silent.md) plan 读取；
[376](../_archived/fixed_bugs/BUG-376-defaults-valid-field-lost-on-unknown-key.md) defaults mixed（P0 复核 not-a-bug）。
）

（2026-11-22 观察面工件真实性批（8 张，361–368），批 Note = [2026-11-22-observation-artifact-truth](../../notes/archived/bug-fix/2026-11-22-observation-artifact-truth.md)：
[361](../_archived/fixed_bugs/BUG-361-status-question-read-failure-as-pending.md) question 读失败；
[362](../_archived/fixed_bugs/BUG-362-status-receipt-read-failure-as-absent.md) 回执读失败；
[363](../_archived/fixed_bugs/BUG-363-status-readiness-missing-false-green.md) readiness 未定；
[364](../_archived/fixed_bugs/BUG-364-final-empty-reader-blank.md) 空读者版；
[365](../_archived/fixed_bugs/BUG-365-final-empty-body-blank.md) 空正文；
[366](../_archived/fixed_bugs/BUG-366-status-empty-review-false-green.md) 空 review；
[367](../_archived/fixed_bugs/BUG-367-status-empty-question-false-pending.md) 空 question；
[368](../_archived/fixed_bugs/BUG-368-final-reader-unreadable-silent-fallback.md) 读者版读失败。
）

（2026-11-22 观察面真实性批（5 张，356–360），批 Note = [2026-11-22-observation-truthfulness](../../notes/archived/bug-fix/2026-11-22-observation-truthfulness.md)：
[356](../_archived/fixed_bugs/BUG-356-final-tab-ignores-delivered-version.md) 终稿地址版本；
[357](../_archived/fixed_bugs/BUG-357-delivered-review-fail-contradiction.md) 交付×审查矩阵；
[358](../_archived/fixed_bugs/BUG-358-status-bundle-read-failure-as-progress.md) bundle 读取失败；
[359](../_archived/fixed_bugs/BUG-359-status-review-read-failure-false-green.md) review 读取失败；
[360](../_archived/fixed_bugs/BUG-360-status-evidence-read-failure-count-zero.md) evidence 读取失败。
）

（2026-11-21 不再修的 12 张迁入[暂停池](../_archived/suspended_bugs/README.md)：320/321/322/323/324/325/326/330/331/332/337/339——8 张被 `71010fef` 的新启动所有权取代、2 张实现已入树而最终反控未跑、1 张为获批合同取向、1 张（330）已由 BUG-313 修复；用户直派，不按缺陷修，也不为它们制造修复证据。）

（2026-11-19 批 N 第 8 轮（300–319），批 Note =
[2026-11-18-low-confidence-30](../../notes/archived/bug-fix/2026-11-18-low-confidence-30.md)：
[300](../_archived/fixed_bugs/BUG-300-plan-owner-role-missing.md) [301](../_archived/fixed_bugs/BUG-301-plan-kind-missing.md) [302](../_archived/fixed_bugs/BUG-302-plan-task-id-missing.md) [303](../_archived/fixed_bugs/BUG-303-plan-remaining-none-with-active.md) [304](../_archived/fixed_bugs/BUG-304-plan-wave-section-nodes-unchecked.md) [305](../_archived/fixed_bugs/BUG-305-plan-snapshot-content-version-only.md) [306](../_archived/fixed_bugs/BUG-306-plan-plan-only-outside-wave.md) [307](../_archived/fixed_bugs/BUG-307-method-library-entry-undefined-na.md) [308](../_archived/fixed_bugs/BUG-308-probe-cache-mcp-omitted.md) [309](../_archived/fixed_bugs/BUG-309-run-driver-no-up-lock.md) [310](../_archived/fixed_bugs/BUG-310-boot-run-no-start-lock.md) [311](../_archived/fixed_bugs/BUG-311-review-coverage-count-evidence-only.md) [312](../_archived/fixed_bugs/BUG-312-evidence-threshold-all-evidence.md) [313](../_archived/fixed_bugs/BUG-313-output-length-heuristic.md) [314](../_archived/fixed_bugs/BUG-314-cold-start-not-nightly.md) [315](../_archived/fixed_bugs/BUG-315-cold-start-fixed-port.md) [316](../_archived/fixed_bugs/BUG-316-snapshot-fixed-port.md) [317](../_archived/fixed_bugs/BUG-317-client-load-fixed-port.md) [318](../_archived/fixed_bugs/BUG-318-channel-cache-symlink-ignored.md) [319](../_archived/fixed_bugs/BUG-319-probe-cache-write-nonatomic.md)。
）

（2026-11-18 批 M 低置信区第 7 轮（280–299），批 Note =
[2026-11-18-low-confidence-20-round2](../../notes/archived/bug-fix/2026-11-18-low-confidence-20-round2.md)：
[280](../_archived/fixed_bugs/BUG-280-plan-gate-malformed-table-pass.md) [281](../_archived/fixed_bugs/BUG-281-plan-gate-version-absent.md) [282](../_archived/fixed_bugs/BUG-282-plan-gate-columns-unchecked.md) [283](../_archived/fixed_bugs/BUG-283-plan-gate-wave-task-unchecked.md) [284](../_archived/fixed_bugs/BUG-284-plan-gate-remaining-content-shallow.md) [285](../_archived/fixed_bugs/BUG-285-plan-gate-snapshot-content-unchecked.md) [286](../_archived/fixed_bugs/BUG-286-claims-critical-exemption-any-string.md) [287](../_archived/fixed_bugs/BUG-287-protocol-critic-light-no-behavior.md) [288](../_archived/fixed_bugs/BUG-288-review-coverage-structural-only.md) [289](../_archived/fixed_bugs/BUG-289-method-library-path-bundle-parent.md) [290](../_archived/fixed_bugs/BUG-290-skill-golden-pack-only.md) [291](../_archived/fixed_bugs/BUG-291-snapshot-c-only-lead.md) [292](../_archived/fixed_bugs/BUG-292-client-load-role-picker-only.md) [293](../_archived/fixed_bugs/BUG-293-agents-skill-golden-missing.md) [294](../_archived/fixed_bugs/BUG-294-snapshot-render-cases-only-lead.md) [295](../_archived/fixed_bugs/BUG-295-client-load-method-editor-missing.md) [296](../_archived/fixed_bugs/BUG-296-probe-cache-profile-omitted.md) [297](../_archived/fixed_bugs/BUG-297-probe-cache-bootstrap-omitted.md) [298](../_archived/fixed_bugs/BUG-298-channel-cache-mtime-size-only.md) [299](../_archived/fixed_bugs/BUG-299-probe-cache-workspace-omitted.md)。
）

（2026-11-18 批 L 低置信区 20 卡闭环（260–279），批 Note =
[2026-11-18-low-confidence-20](../../notes/archived/bug-fix/2026-11-18-low-confidence-20.md)：
[260](../_archived/fixed_bugs/BUG-260-findings-support-evidence-existence-skips-without-lens.md) [261](../_archived/fixed_bugs/BUG-261-findings-lens-gaps-presence-file-global.md) [262](../_archived/fixed_bugs/BUG-262-findings-lens-gaps-empty-file-global-false-red.md) [263](../_archived/fixed_bugs/BUG-263-findings-duplicate-f-id.md) [264](../_archived/fixed_bugs/BUG-264-topics-duplicate-t-id-overwrite.md) [265](../_archived/fixed_bugs/BUG-265-topics-depends-on-no-consumer.md) [266](../_archived/fixed_bugs/BUG-266-topics-must-answer-count-ungated.md) [267](../_archived/fixed_bugs/BUG-267-plan-graph-issues-ui-only.md) [268](../_archived/fixed_bugs/BUG-268-plan-fields-owner-kind-lifecycle-ungated.md) [269](../_archived/fixed_bugs/BUG-269-run-state-phase-field-cross-checks.md) [270](../_archived/fixed_bugs/BUG-270-claims-verdict-urls-not-validated.md) [271](../_archived/fixed_bugs/BUG-271-protocol-evidence-threshold-unenforced.md) [272](../_archived/fixed_bugs/BUG-272-protocol-output-length-unenforced.md) [273](../_archived/fixed_bugs/BUG-273-protocol-gates-claim-verification-unused.md) [274](../_archived/fixed_bugs/BUG-274-verdict-duplicate-conflict-warn-only.md) [275](../_archived/fixed_bugs/BUG-275-claims-zero-critical-warn-only.md) [276](../_archived/fixed_bugs/BUG-276-method-library-sha-unverified.md) [277](../_archived/fixed_bugs/BUG-277-topics-lenses-unknown-id.md) [278](../_archived/fixed_bugs/BUG-278-protocol-waves-max-warn-only.md) [279](../_archived/fixed_bugs/BUG-279-evidence-supports-unknown-topic.md)。
）

（2026-11-18 批 K 模型可见语义闭环（10 张，250–259），批 Note =
[2026-11-18-model-visible-semantics](../../notes/archived/bug-fix/2026-11-18-model-visible-semantics.md)：
[250](../_archived/fixed_bugs/BUG-250-evidence-lens-field-not-audited.md) [251](../_archived/fixed_bugs/BUG-251-evidence-quality-tier-value-domains.md) [252](../_archived/fixed_bugs/BUG-252-findings-gap-four-states-ungated.md) [253](../_archived/fixed_bugs/BUG-253-topics-scope-role-unknown-escapes-coverage.md) [254](../_archived/fixed_bugs/BUG-254-review-lens-coverage-table-ungated.md) [255](../_archived/fixed_bugs/BUG-255-protocol-output-sections-not-in-final.md) [256](../_archived/fixed_bugs/BUG-256-findings-lens-gaps-no-consumer.md) [257](../_archived/fixed_bugs/BUG-257-review-severity-not-cross-checked-with-audit.md) [258](../_archived/fixed_bugs/BUG-258-snapshot-skill-body-not-covered.md) [259](../_archived/fixed_bugs/BUG-259-probe-cache-key-excludes-driver.md)。
）

（2026-11-18 批 J 搬家残差 II 闭环（10 张，240–249），批 Note =
[2026-11-18-move-residuals-ii](../../notes/archived/bug-fix/2026-11-18-move-residuals-ii.md)：
[240](../_archived/fixed_bugs/BUG-240-clean-room-module-leak-base-home-root.md) [241](../_archived/fixed_bugs/BUG-241-clean-room-leak-names-hardcoded.md) [242](../_archived/fixed_bugs/BUG-242-run-driver-profile-flag-bypasses-guard.md) [243](../_archived/fixed_bugs/BUG-243-boot-run-direct-profile-guard-bypass.md) [244](../_archived/fixed_bugs/BUG-244-pack-client-bundle-src-path-comments.md) [245](../_archived/fixed_bugs/BUG-245-shipped-surface-misses-src-packages-roots.md) [246](../_archived/fixed_bugs/BUG-246-pack-deps-host-row-prefix-skips-dead-peers.md) [247](../_archived/fixed_bugs/BUG-247-pack-deps-dynamic-import-blind.md) [248](../_archived/fixed_bugs/BUG-248-test-owner-mirror-helper-indirection.md) [249](../_archived/fixed_bugs/BUG-249-tarball-dev-scripts-in-published-manifest.md)。
）

（2026-11-17 批 I 运行时依赖/安装边界闭环（11 张，229–239），批 Note =
[2026-11-17-runtime-deps-install-boundary](../../notes/archived/bug-fix/2026-11-17-runtime-deps-install-boundary.md)：
[BUG-229](../_archived/fixed_bugs/BUG-229-client-bundle-react-peer-missing.md) [BUG-230](../_archived/fixed_bugs/BUG-230-shipped-surface-devref-lookbehind-bypass.md) [BUG-231](../_archived/fixed_bugs/BUG-231-shipped-surface-source-scan-gaps.md) [BUG-232](../_archived/fixed_bugs/BUG-232-row-deps-scope-no-lib-types.md) [BUG-233](../_archived/fixed_bugs/BUG-233-cold-start-inside-repo-not-clean-room.md) [BUG-234](../_archived/fixed_bugs/BUG-234-release-entry-pins-dev-dsh-home.md) [BUG-235](../_archived/fixed_bugs/BUG-235-lifecycle-uses-global-dsh.md) [BUG-236](../_archived/fixed_bugs/BUG-236-tarball-workspace-dev-dependencies.md) [BUG-237](../_archived/fixed_bugs/BUG-237-stale-dev-home-profiles.md) [BUG-238](../_archived/fixed_bugs/BUG-238-peer-range-wider-than-engines.md) [BUG-239](../_archived/fixed_bugs/BUG-239-public-type-entry-relative-imports-unshipped.md)。
）

（2026-11-17 批 H 发布面自足闭环（10 张，219–228），批 Note =
[2026-11-17-shipped-boundary-self-contained](../../notes/archived/process/2026-11-17-shipped-boundary-self-contained.md)：
[BUG-219](../_archived/fixed_bugs/BUG-219-pack-types-unexported-dts-overshipped.md) [BUG-220](../_archived/fixed_bugs/BUG-220-pack-readme-user-section-dev-smokes.md) [BUG-221](../_archived/fixed_bugs/BUG-221-runtime-skill-references-dev-check-file.md) [BUG-222](../_archived/fixed_bugs/BUG-222-runtime-skill-references-dev-design-doc.md) [BUG-223](../_archived/fixed_bugs/BUG-223-runtime-skill-hardcodes-dev-workspace.md) [BUG-224](../_archived/fixed_bugs/BUG-224-pack-client-bundle-dev-path-comments.md) [BUG-225](../_archived/fixed_bugs/BUG-225-pack-dts-dev-path-comments.md) [BUG-226](../_archived/fixed_bugs/BUG-226-runtime-scripts-config-dev-path-comments.md) [BUG-227](../_archived/fixed_bugs/BUG-227-pack-boundary-no-shipped-dev-ref-gate.md) [BUG-228](../_archived/fixed_bugs/BUG-228-pack-files-broad-allowlist-no-set-assertion.md)。
）

（2026-11-17 批 G 命名空间搬家残差闭环（10 张，209–218），批 Note =
[2026-11-17-namespace-move-residual-fixes](../../notes/implemented/bug-fix/2026-11-17-namespace-move-residual-fixes.md)：
[209](../_archived/fixed_bugs/BUG-209-asset-ledger-canonical-libs-stale-helper-names.md) 分类表旧名；
[210](../_archived/fixed_bugs/BUG-210-call-surface-line-start-command-forms.md) call-surface 命令形态；
[211](../_archived/fixed_bugs/BUG-211-doc-paths-prose-fence-retired-roots.md) doc-paths 形态台账；
[212](../_archived/fixed_bugs/BUG-212-live-methods-excluded-retired-roots.md) 活指令面；
[213](../_archived/fixed_bugs/BUG-213-usage-exit-code-inconsistent.md) usage 退出码；
[214](../_archived/fixed_bugs/BUG-214-cost-baseline-108-stale-count-free-vocabulary.md) 计数词表；
[215](../_archived/fixed_bugs/BUG-215-ci-tier-nightly-required-semantics.md) tier 拆分；
[216](../_archived/fixed_bugs/BUG-216-test-placement-support-module-ts-blind.md) 扩展名闭集；
[217](../_archived/fixed_bugs/BUG-217-run-lane-no-match-lacks-all-hint.md) 修正入口；
[218](../_archived/fixed_bugs/BUG-218-run-lane-all-skip-exit-zero.md) 全 SKIP 退出码。
）

（2026-11-16 批 F 守卫契约加固闭环（10 张，199–208），批 Note =
[2026-11-16-guard-contract-hardening](../../notes/implemented/bug-fix/2026-11-16-guard-contract-hardening.md)：
[199](../_archived/fixed_bugs/BUG-199-offline-gate-promises-resolver-bypass.md) promises Resolver；
[200](../_archived/fixed_bugs/BUG-200-test-placement-unknown-depth-not-enforced.md) 落点深度；
[201](../_archived/fixed_bugs/BUG-201-guard-ledger-closed-set-stops-at-190.md) 守卫台账；
[202](../_archived/fixed_bugs/BUG-202-asset-ledger-claim-path-check-tests-prefix-only.md) claim 前缀；
[203](../_archived/fixed_bugs/BUG-203-gates-e2e-empty-and-bare-flag-shapes.md) flag 形状；
[204](../_archived/fixed_bugs/BUG-204-live-doc-prose-stale-paths-ungated.md) 散文路径；
[205](../_archived/fixed_bugs/BUG-205-mirror-shared-escape-hatch.md) shared 准入；
[206](../_archived/fixed_bugs/BUG-206-offline-preload-source-substring-test-and-smoke-only.md) 离线闸回归；
[207](../_archived/fixed_bugs/BUG-207-tests-symlink-directory-passes-placement-never-runs.md) symlink；
[208](../_archived/fixed_bugs/BUG-208-test-index-tsx-spot-check-nonempty-only.md) 索引集合。
）

（2026-11-16 批 E 搬家副作用修复闭环（8 张，191–198），批 Note =
[2026-11-15-move-side-effect-guards](../../notes/archived/bug-fix/2026-11-15-move-side-effect-guards.md)：
[191](../_archived/fixed_bugs/BUG-191-placement-gates-unknown-subtree-unruled.md) 位置门禁补集；
[192](../_archived/fixed_bugs/BUG-192-snapshot-replay-offline-preload-stale-path.md) 离线预载路径；
[193](../_archived/fixed_bugs/BUG-193-cdp-ask-spawns-moved-probe-path.md) 探针路径；
[194](../_archived/fixed_bugs/BUG-194-test-index-drops-tsx-importers.md) 索引 `.tsx`；
[195](../_archived/fixed_bugs/BUG-195-gates-e2e-adhoc-jobs-value-fake-failures.md) `--jobs`；
[196](../_archived/fixed_bugs/BUG-196-test-surface-cjs-coverage-blind.md) `.cjs` 覆盖；
[197](../_archived/fixed_bugs/BUG-197-repo-conventions-hooks-surface-no-gate-case.md) `dev/hooks` 案例；
[198](../_archived/fixed_bugs/BUG-198-spec-header-stale-path-frozen-into-ledger-claim.md) claim 路径。
）

（2026-11-14 第七轮/类级残差修复闭环（9 张，168–176）：
[168](../_archived/fixed_bugs/BUG-168-legacy-present-payload-substring-false-positive.md) 旧场 present 路径；
[169](../_archived/fixed_bugs/BUG-169-readiness-fenced-code-verdict.md) readiness 围栏；
[170](../_archived/fixed_bugs/BUG-170-readiness-bold-label-not-recognized.md) readiness 加粗标签；
[171](../_archived/fixed_bugs/BUG-171-protocol-version-chain-only-previous-snapshot.md) protocol 版本链；
[172](../_archived/fixed_bugs/BUG-172-smoke-registry-if-false-step-counted.md) CI step 跳过；
[173](../_archived/fixed_bugs/BUG-173-client-effect-bracket-access-escapes-return-gate.md) client effect 方括号；
[174](../_archived/fixed_bugs/BUG-174-lifecycle-stale-dist-tarball.md) tarball 新鲜度；
[175](../_archived/fixed_bugs/BUG-175-note-gates-fenced-code-and-hidden-md.md) notes 围栏/隐藏 md；
[176](../_archived/fixed_bugs/BUG-176-smoke-symlink-invisible-to-registry.md) smoke symlink。
）
（2026-11-14 第六轮批 A 修复闭环（8 张，160–167）：
[160](../_archived/fixed_bugs/BUG-160-smoke-registry-mention-not-execution.md) CI 执行面；
[161](../_archived/fixed_bugs/BUG-161-ci-jobs-job-id-regex-skips-underscore.md) CI job 清单；
[162](../_archived/fixed_bugs/BUG-162-nested-smoke-invisible-to-registry-and-lane.md) 嵌套 smoke；
[163](../_archived/fixed_bugs/BUG-163-model-workflow-pull-request-target-trigger.md) with-key 触发面；
[164](../_archived/fixed_bugs/BUG-164-snapshot-why-accepts-flag-as-carrier.md) snapshot --why；
[165](../_archived/fixed_bugs/BUG-165-note-format-quoted-status-and-negated-evidence.md) note-format；
[166](../_archived/fixed_bugs/BUG-166-note-tree-hidden-directory-bypass.md) note-tree；
[167](../_archived/fixed_bugs/BUG-167-method-heading-invisible-format-chars-duplicate.md) 方法标题 Cf。
）
（2026-11-13 交付门/证据面复查批（11 张，149–159）：
[149](../_archived/fixed_bugs/BUG-149-hitl2-pending-vocabulary-holes.md) HITL2 pending 词表；
[150](../_archived/fixed_bugs/BUG-150-readiness-keyword-window-still-hijacked.md) readiness 范围仲裁；
[151](../_archived/fixed_bugs/BUG-151-client-hitl-click-count-false-red.md) 盘侧 answer；
[152](../_archived/fixed_bugs/BUG-152-client-load-unhealthy-host-assertion-red.md) 不健康主机 NOT-RUN；
[153](../_archived/fixed_bugs/BUG-153-protocol-snapshot-presence-only-not-content.md) 协议快照内容；
[154](../_archived/fixed_bugs/BUG-154-manifest-roles-missing-new-artifacts.md) manifest 新件；
[155](../_archived/fixed_bugs/BUG-155-manual-evidence-known-titles-are-table-labels.md) 人工走查边界；
[156](../_archived/fixed_bugs/BUG-156-hitl2-gate-no-version-pairing-pending-filtered.md) HITL2 版本仲裁；
[157](../_archived/fixed_bugs/BUG-157-verdicts-missing-session-only-warning.md) verdict session 缺失；
[158](../_archived/fixed_bugs/BUG-158-verdict-audit-review-missing-only-warning.md) verdict review 缺失；
[159](../_archived/fixed_bugs/BUG-159-claims-evidence-topics-not-validated.md) claims 证据/主题对账。
）
（2026-11-13 真模型/一致性复查批（13 张，136–148）：
[136](../_archived/fixed_bugs/BUG-136-defaults-probe-port-self-lock.md) probe 端口退避；
[137](../_archived/fixed_bugs/BUG-137-defaults-probe-language-merged-into-defaults-option.md) 语言不冒充默认；
[138](../_archived/fixed_bugs/BUG-138-method-heading-unrecognized-suffix-ghost-entry.md) 幽灵条目；
[139](../_archived/fixed_bugs/BUG-139-defaults-bom-parse-failure.md) BOM；
[140](../_archived/fixed_bugs/BUG-140-hitl2-vocabulary-two-way-misclassification.md) HITL2 词表；
[141](../_archived/fixed_bugs/BUG-141-readiness-inline-context-keyword-gap.md) readiness 行内仲裁；
[142](../_archived/fixed_bugs/BUG-142-client-load-selects-method-editor-session.md) client-load 选 lead；
[143](../_archived/fixed_bugs/BUG-143-method-editor-root-has-team-lead-tools.md) method-editor 边界；
[144](../_archived/fixed_bugs/BUG-144-kickoff-provenance-rows-not-counted-as-hitl2.md) 代理记账行；
[145](../_archived/fixed_bugs/BUG-145-manual-evidence-subheading-truncation.md) 人工走查标题；
[146](../_archived/fixed_bugs/BUG-146-hitl-signatures-chinese-only-bilingual.md) HITL 双语；
[147](../_archived/fixed_bugs/BUG-147-client-hitl-zero-answers-false-green.md) 0 题假绿；
[148](../_archived/fixed_bugs/BUG-148-evidence-short-quotes-not-audited.md) 短引文审计。
）
（2026-11-13 [BUG-135](../_archived/fixed_bugs/BUG-135-slug-charset-unwritten-binding-silent.md) slug 字符集成文并放宽为 `[A-Za-z0-9][A-Za-z0-9._-]*`；绑定/门/CLI 共用。）
（2026-11-13 边界复查批（8 张，127–134）：
[127](../_archived/fixed_bugs/BUG-127-library-halfwidth-parens-provenance-default.md) 半角括号；
[128](../_archived/fixed_bugs/BUG-128-method-heading-ideographic-space-duplicate.md) U+3000；
[129](../_archived/fixed_bugs/BUG-129-final-path-drops-absolute-root-alias.md) 绝对路径根；
[130](../_archived/fixed_bugs/BUG-130-method-lock-live-pid-reuse-permanent-block.md) 锁恢复入口；
[131](../_archived/fixed_bugs/BUG-131-defaults-unknown-key-warnings-unsurfaced.md) 未知键提示；
[132](../_archived/fixed_bugs/BUG-132-defaults-expected-revision-race-lost-update.md) CAS 锁；
[133](../_archived/fixed_bugs/BUG-133-sanitize-patch-nested-unknown-keys-silent.md) 子键校验；
[134](../_archived/fixed_bugs/BUG-134-gate-witness-bound-slugs-scans-content.md) 门侧绑定路径字段。
）
（2026-11-13 复查批（14 张，113–126）：
[113](../_archived/fixed_bugs/BUG-113-port-own-listener-overmatch.md) 端口身份精确化；
[114](../_archived/fixed_bugs/BUG-114-method-lock-release-stale-owner.md) 锁释放 token；
[115](../_archived/fixed_bugs/BUG-115-name-placeholder-invalid-after-fix.md) 名称占位符合法；
[116](../_archived/fixed_bugs/BUG-116-present-version-last-unversioned.md) 末条无版本 present；
[117](../_archived/fixed_bugs/BUG-117-status-feed-trust-stale.md) status trust 复位；
[118](../_archived/fixed_bugs/BUG-118-status-leads-findings-directory.md) leads/findings hasFile；
[119](../_archived/fixed_bugs/BUG-119-config-feed-adoption-stale.md) config adoption 复位；
[120](../_archived/fixed_bugs/BUG-120-method-library-hardlink-read-escape.md) hardlink 拒绝；
[121](../_archived/fixed_bugs/BUG-121-source-phase-trailing-comment.md) phase 尾注释；
[122](../_archived/fixed_bugs/BUG-122-final-path-nested-non-bundle.md) 终稿路径前缀；
[123](../_archived/fixed_bugs/BUG-123-default-marker-in-provenance.md) 默认标记位置；
[124](../_archived/fixed_bugs/BUG-124-heading-whitespace-between-segments.md) heading 段间空白；
[125](../_archived/fixed_bugs/BUG-125-plan-no-heading-version-last.md) 无 heading 版本；
[126](../_archived/fixed_bugs/BUG-126-method-lock-stale-live-pid.md) 活 pid 锁。
）
（2026-11-13 探索协议批（32 张，081–112）：
[081](../_archived/fixed_bugs/BUG-081-method-name-parenthesis-provenance-collision.md) 名称全角括号校验；
[082](../_archived/fixed_bugs/BUG-082-default-marker-substring-false-positive.md) 默认标记精确判定；
[083](../_archived/fixed_bugs/BUG-083-tab-heading-default-inconsistency.md) tab heading 读写同口径；
[084](../_archived/fixed_bugs/BUG-084-source-phase-bullet-mismatch.md) run phase 列表形态；
[085](../_archived/fixed_bugs/BUG-085-marker-provenance-order-duplicate.md) marker/provenance 反序；
[086](../_archived/fixed_bugs/BUG-086-config-feed-session-race.md) config reload 会话 epoch；
[087](../_archived/fixed_bugs/BUG-087-status-feed-session-stale.md) status 切会话清投影；
[088](../_archived/fixed_bugs/BUG-088-config-library-1000-line-truncation.md) 库读分页；
[089](../_archived/fixed_bugs/BUG-089-list-runs-partial-unreadable.md) listRuns 缺口；
[090](../_archived/fixed_bugs/BUG-090-bundle-bind-content-false-positive.md) 绑定只认路径字段；
[091](../_archived/fixed_bugs/BUG-091-turn-completed-any-turn.md) 末回合 completed；
[092](../_archived/fixed_bugs/BUG-092-defaults-double-read-failure-auto.md) defaults 不可达；
[093](../_archived/fixed_bugs/BUG-093-library-section-bullet-variants.md) 四字段变体；
[094](../_archived/fixed_bugs/BUG-094-hitl2-anchor-final-vs-present.md) HITL2 锚点 present；
[095](../_archived/fixed_bugs/BUG-095-boot-web-timer-leak.md) boot timer 清理；
[096](../_archived/fixed_bugs/BUG-096-hitl2-counts-as-kickoff.md) HITL2 非 kickoff；
[097](../_archived/fixed_bugs/BUG-097-method-library-lost-update.md) 库写锁；
[098](../_archived/fixed_bugs/BUG-098-method-library-non-atomic-write.md) 原子写；
[099](../_archived/fixed_bugs/BUG-099-run-source-list-error-as-empty.md) run source 读失败；
[100](../_archived/fixed_bugs/BUG-100-final-md-directory-as-delivered.md) final.md 文件谓词；
[101](../_archived/fixed_bugs/BUG-101-present-version-non-bundle.md) present 版本族；
[102](../_archived/fixed_bugs/BUG-102-plan-version-body-overrides-header.md) plan 头范围；
[103](../_archived/fixed_bugs/BUG-103-present-version-max-vs-last.md) 最后 present；
[104](../_archived/fixed_bugs/BUG-104-port-reclaim-kills-any-listener.md) 端口身份；
[105](../_archived/fixed_bugs/BUG-105-rerun-kind-suffix-match.md) rerun kind 边界；
[106](../_archived/fixed_bugs/BUG-106-sentinel-any-history.md) 哨兵当前回合；
[107](../_archived/fixed_bugs/BUG-107-defaults-pending-drop.md) defaults 写队列；
[108](../_archived/fixed_bugs/BUG-108-config-feed-interaction-state-stale.md) config 交互态复位；
[109](../_archived/fixed_bugs/BUG-109-run-source-delivered-dir-eligible.md) 回执 file 谓词；
[110](../_archived/fixed_bugs/BUG-110-run-source-symlink-escape.md) run symlink 边界；
[111](../_archived/fixed_bugs/BUG-111-method-library-symlink-write-escape.md) 库 symlink 拒绝；
[112](../_archived/fixed_bugs/BUG-112-plan-recorded-slash-false-positive.md) recorded 上下文。
）
（2026-11-12 交付门/回归链修整：
[BUG-074](../_archived/fixed_bugs/BUG-074-readiness-inline-quote-hijack.md) readiness 同行多判定取真实终局；
[BUG-075](../_archived/fixed_bugs/BUG-075-hitl2-pending-row-counted-as-decision.md) HITL2 未决行不再当成拍板 + 最新 ask 见证；
[BUG-076](../_archived/fixed_bugs/BUG-076-schema-scan-whitelist-missing-protocol-artifacts.md) schema-scan 白名单补协议/复核/wave 新件；
[BUG-077](../_archived/fixed_bugs/BUG-077-protocol-audit-write-reference-error.md) protocol-audit `--write` 补 import；
[BUG-078](../_archived/fixed_bugs/BUG-078-portable-bundle-path-relative-escape.md) portableBundlePath 相对 `..` 逃逸拒绝；
[BUG-079](../_archived/fixed_bugs/BUG-079-user-env-smoke-dead-import-seed-core.md) user-env.entry 死 import 复活。
）
（2026-11-11 同批协议审计 / 收活契约 fail-loud 收口，去向 = [Note](../../notes/implemented/bug-fix/2026-11-11-protocol-audit-presence-and-depth-codec.md)：
[BUG-048](../_archived/fixed_bugs/BUG-048-protocol-depth-projection-first-pair-only.md) 深度集合单一编解码（deep 生成器 / 单值 / 非连续不再假红或漏检）；
[BUG-049](../_archived/fixed_bugs/BUG-049-protocol-projection-lines-absent-silent.md) §Protocol 三行缺席改 warning；
[BUG-050](../_archived/fixed_bugs/BUG-050-strategy-channel-absent-and-workflow-null-workers.md) 通道缺席 warning + workflow 无 Wave 拓扑 red；
[BUG-052](../_archived/fixed_bugs/BUG-052-protocol-epoch-day-granularity-retro-red.md) 断代认交付回执时刻，同日早场不再追溯；
[BUG-053](../_archived/fixed_bugs/BUG-053-plan-header-claims-first-match-anywhere.md) plan 头抽 `headerBlockOf`，正文提及不冒充；
[BUG-054](../_archived/fixed_bugs/BUG-054-cells-cap-count-only-canonical-bullet.md) lens 行单一解析（`-`/`*`/`+`/缩进/大小写），读不出 = red；
[BUG-056](../_archived/fixed_bugs/BUG-056-protocol-projection-unreadable-values-silent.md) §Protocol 数值/分节读不出 = red；投入数字按上限语义；
[BUG-057](../_archived/fixed_bugs/BUG-057-acceptance-check-exit-code-contradicts-verdict-contract.md) acceptance-check 退出码收回全仓 verdict 契约（FAIL/UNVERIFIED/零判据 = 1）；
[BUG-058](../_archived/fixed_bugs/BUG-058-plan-cycle-has-no-mechanical-check.md) 有环 plan → red `plan-cycle`，`planIssuesOf` 增 cycle 并抑制误导性 wave-prefix；
[BUG-060](../_archived/fixed_bugs/BUG-060-host-health-freemem-macos-underreports.md) host-health 改平台可用内存口径（macOS vm_stat / Linux MemAvailable），client-load 不再常态 NOT-RUN；
[BUG-062](../_archived/fixed_bugs/BUG-062-acceptance-manual-evidence-overwritten-by-regeneration.md) `acceptance.md` 的人工走查节在重跑验收 / `--repair` 时保留，不再静默丢失；
[BUG-063](../_archived/fixed_bugs/BUG-063-web-ui-nav-chrome-copy-english-only.md) web-ui-nav 的 sidebar/preview chrome 常量改双语，cdp-probe 展开未命中显式报错；
[BUG-055](../_archived/fixed_bugs/BUG-055-mixed-language-ui-half-i18n.md) 驾驶舱 UI 全部走 locale（521 键、组件 + 数据面 fold；en 零 CJK，源码 CJK 扫描守卫）；
[BUG-051](../_archived/fixed_bugs/BUG-051-replay-smoke-panerows-undeclared.md) 回放 C3/C5 的 `paneRows` 崩溃修复；真机 C0–C5 全 PASS（B·persona 快照红另计）；
[BUG-059](../_archived/fixed_bugs/BUG-059-replay-locator-hardcodes-zh-locale-owned-labels.md) 回放浏览器钉 zh-CN + 双语定位；lead C2/C3/C5 PASS；
[BUG-061](../_archived/fixed_bugs/BUG-061-replay-c2-guide-capsule-missing-after-locale-pin.md) 右栏展开/收起 chrome 双语 + C2 结构化诊断；
[BUG-065](../_archived/fixed_bugs/BUG-065-run-driver-cache-key-omits-dev-overlay.md) run-driver 缓存键纳入 dev 外壳指纹。）
（BUG-047 已于 2026-11-11 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-047-method-library-selection-invisible.md)——`var()` 后拼十六进制 alpha 的声明被浏览器整条丢弃 → `LibraryRow` + `color-mix` 选中态（tint/边线/accent bar/名字加重）+ 焦点环分离 + 源码扫描契约测试；真机隔离档 computed 值与截图双证）
（BUG-046 已于 2026-11-10 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-046-readiness-parenthetical-unparsed.md)——`## readiness（终局）` 短括号标签窄放宽；红先 2 例 → 18/18，全量 1107/1107 + verify 绿；未动手册/snapshot）
（2026-10-23 宪章复核发现的历史偏差按 **grandfather** 处理：只读证据、不建卡、不修、不追改；它们只用于约束新 run 的契约，记录 = [复核证据](../_archived/research/run-bundle-charter/2026-10-23-issue-review-verification.md)。）
（BUG-045 已于 2026-10-28 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-045-client-load-graph-assert-flakes-on-stream-drop.md)——图面区分「读失败」与「未绑定」+ 有界重试，冒烟改轮询并自解释；
BUG-044 已于 2026-10-27 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-044-delivery-receipts-leak-absolute-paths.md)——present 归一化 + 写前/写后校验 + `--repair`；
BUG-043 已于 2026-10-23 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-043-graph-unmapped-task-shows-unexecuted.md)——图谱映射五态 + 覆盖率，证据 = `graph-model` 单测 + client-load 覆盖率行断言。）

更早归档与两池索引 = [暂停](../_archived/suspended_bugs/README.md) · [已修](../_archived/fixed_bugs/README.md)；
新卡编号 = 活跃 ∪ 全部归档池取最大号 + 1，规则唯一权威 = 本页。

## 缺陷通道（卡怎么走到已修）

1. **建卡（排查中）**：先写症状，再写 `## 分诊与授权`（严重级 + 表面/边界 + DSH 不变量 + 触及面 + 授权），然后写复现、根因**假设**、牵出的失败类。边界 = 能看见该症状的最低真实面（② 行为 / ③ 注册 / ④ 真挂载 / L1 / L2 / 浏览器 / snapshot B/C / L4-lite / 真 run；表 = [方法](../methods/bug-to-fix.md)）；低边界的绿不算修好。根因是假设，直到证据确认（session bundle、git 历史、对照实验、真实入口）；被证伪的假设连撤回记录一起留在卡上——撤回是证据，不是噪声。
2. **修复就绪**：复现状态 + 根因证据 + 类决策（同机制第 N 次 / 类修或实例修 + why）+ 修法 + `## 修复判据` 写就 + 分诊授权。该翻转是入口票（正本 = [入口](../README.md)）**也是修复授权**（用户裁定 2026-10-12）：P1/P2 修理型修复凭卡自授权落地，当轮交付记录即落地凭证；P0 缺陷，或修复触及入口链、门禁与验收合同、文档合同、pack 公共行为或已记录决定（D 号）的，不自授权——卡转 `等人拍板`，修复按用户指示或随 issue RFC 落地。`## 修复判据` 可写明验证搭车的工作（复跑、他卡落地）——搭车依赖写进该段，不用即兴散文。
3. **修复落地**：红证（同边界、exit≠0、红因正确）→ 绿证（同一命令 exit 0）→ 守卫（同边界；纯函数守卫不守 L1/L2），修复已进树；`## 修复判据`、验收证据与审查尚未过——这是 bug 的审查/证据位，不新增 `待审`。卡内 `## 修复落地` 必须有一个 `json fix-evidence` 块（`changes` + `red{command,exit,output?}` + `green{command,exit}` + `guard{path|notMechanizable,trigger}`；`exit` 是 oracle；红证不可重放时 `changes` 须含测试/门禁资产；guard 缺 = 红）；旧卡（opened < 2026-11-15）无块时 grandfather。翻 `修复落地` 即由 `backlog-liveness` 检查；归档时 `changes` 与代码/测试变更同暂存集（`staged-change-pairing`；决定理由 = [红绿证据 Note](../../notes/archived/process/2026-11-14-bug-fix-red-green-evidence.md) 的历史注记 + [oracle issue](../_archived/settled_issues/2026-11-14-verification-oracle.md)）。
4. **已修**：修复判据满足、证据已记录、审查或跳过已记，且四分离对账（能加载 / 有行为证据 / 能安装 / 已获批准各归其面）——状态行追加结论，`git mv` 进 fixed 池，同次变更。修复后回归 = 引用旧卡的新卡，不重开已修卡。

**批修复。** 多张活跃卡同批修时，先做批聚类（卡 → 症状 → 表面/边界 → 共同根因候选），按根因决定一次修/拆修；共同根因或共享决定 → 一篇批 Note，每卡记 `去向：implemented — 批 Note`，卡与 Note 同变更归档；每卡仍有自己的 `fix-evidence` 与复现例，共享守卫不能替代单卡证据（细则 = [方法 §批模式](../methods/bug-to-fix.md)）。

## 状态生命周期

frontmatter `status` 是当前阶段的唯一家；状态行 `状态：` 记号镜像它并拥有历史。沉默不翻转；每次翻转带守卫与记录；退出值（已修/待修）只在归档的同次变更里翻转；已修永不重开（回归 = 引用旧卡的新卡）。法则正本 = [入口](../README.md)。

| 从 | 守卫 | 到 | 谁 |
|---|---|---|---|
| （建卡） | 分流后——决定不当场修才建档 | 排查中 | agent |
| 排查中 | 复现状态 + 根因证据 + 类决策 + 修法 + `## 修复判据` + 分诊授权；P1/P2 修理型 | 修复就绪 | agent |
| 排查中 | 同上就绪，但 P0 或修复触及入口链/门禁与验收合同/文档合同/pack 公共行为/已记录决定 | 等人拍板 | agent |
| 修复就绪 | 红证（同边界，exit≠0）+ 绿证（同一命令，exit 0）+ 守卫；修复进树 | 修复落地 | agent |
| 修复落地 | 修复判据满足、证据已记录、审查或跳过已记 + 四分离 + 去向 | 已修（同次变更归档） | agent |
| 排查中/修复就绪/修复落地 | 下一步是用户选择 | 等人拍板 | agent |
| 等人拍板 | 用户的明确答复 | 等答前状态，或退出 | 仅用户 |
| 修复就绪/修复落地 | 根因或修法被证伪（验收失败/新证据）——撤回记录留卡 | 排查中（回退） | agent |
| 任意活跃值 | 用户叫停、无判断 | 待修（归档） | 仅用户 |
| 待修 | 用户明确的复活决定 | 排查中 | 仅用户 |
| 已修 | 永不重开——回归 = 引用旧卡的新卡 | — | — |

## frontmatter

文件以 `---` 开头，字段按下面顺序，`status` 在首位：

```yaml
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
---
```

| 字段 | 值 |
|---|---|
| `status` | `排查中`（根因待证）· `修复就绪`（入口票 + P1/P2 授权）· `修复落地`（修复进树，判据/证据/审查未过）· `等人拍板`（下一步是用户选择） |
| `severity` | `P0`（阻断）/ `P1`（重要）/ `P2`（次要）——分诊标签**也是通道边界**：P0 永不自授权 |
| `opened` | 发现日 `YYYY-MM-DD`，与正文一致 |

离开本目录只改 `status`：修好 → `已修`（fixed 池）；查清未修 → `待修`（suspended 池）。`severity` 与 `opened` 不动；正文长说明不复制进 frontmatter。`修复就绪/修复落地` 的 `## 修复判据` 必须非空（`pnpm verify` 检查）；初始 frontmatter 模板 = 本页 `## 卡片模板`。

## 卡片模板

````markdown
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：<P0｜P1｜P2>｜发现：YYYY-MM-DD｜状态：排查中

## 症状
观察到什么错误行为（现场、报错、复现路径）。

## 分诊与授权
- 严重级：<P0｜P1｜P2> — <为什么是这个级别；P0 = 阻断主路径/发布>
- 表面 / 边界：<pack lib｜client｜host plugin｜preset｜content｜startup｜install｜run｜vendor seam> / <② 行为｜③ 注册｜④ 真挂载｜L1｜L2｜浏览器｜snapshot B/C｜L4-lite｜真 run>
- DSH 不变量：<fail-loud｜model-visible ⟺ logged｜registrations are effects｜plugins not loop changes｜host read-only｜不适用>
- 触及面：<none｜入口链｜门禁与验收合同｜文档合同｜pack 公共行为｜D 号> — <证据>
- 授权：<自授权（P1/P2 修理型修复）｜等人拍板（用户 YYYY-MM-DD 放行）>
- 批：<none｜cluster id — 同批卡：<links>；批 Note：<link>>

## 复现
复现状态：<稳定 — 命令｜间歇 — 证据包 + 读法｜未复现 — 读法协议 + 为什么仍可修>
边界：<同一表面/边界> — <命令或捕获>
最小复现步骤 / 命令 / 输入。

## 根因（假设 → 已证）
机制层原因——越到契约/结构层越好，避免只描述表象；证据确认前是假设，证伪的假设连撤回记录留在卡上。
根因证据：<command / contrast / trace> — <证明了什么>
DSH 不变量：<上面的不变量在机制里怎么被违反；不适用则写「不适用」>

## 牵出的失败类
- 同机制第 <N> 次｜处置：<类修 — <card link>｜实例修 — <why>>
这个 bug 是哪类失败的探针，是否值得横切排查（契约探针纪律的落点）。

## 修法
选定的修法与所属层（pack 源 / 生成物 / 安装形态 / vendor seam）；为什么不是其他方案；拆 follow-up 的话链接。

## 修复判据
做成什么样算修好：报告例 + 邻接变体（类修时至少一个；实例修时写明为什么不需要）+ 负控/互补态；只写报告里的那一个字符串 = 回归，不是类判据。可写明验证搭车的工作；翻到修复就绪前写就且非空（门禁检查）。产品可接受性与业务验收归用户；严重级分诊、根因与修复证据归 agent（P0/触面例外由用户拍板）。

## 修复关联
落地方式（修复 commit / 拆窄 follow-up / 搁置池行 / 上游 seam）；同批修复时链接批 Note；修完归档时补。若修复承载持久决定理由，按 [结论去向](../methods/issue-to-note.md) 记 `去向`；机械或局部修复记 `none`。

## 修复落地（YYYY-MM-DD）

```json fix-evidence
{
  "changes": ["<仓内文件路径>", "<对应测试/门禁资产，如 tests/…>"],
  "red": { "command": "<同一判据命令：pnpm exec vitest run … / pnpm verify / gates.e2e，或 L1/L2/浏览器/模型真入口（changes 须含测试/门禁资产）>", "exit": 1, "output": "not ok …" },
  "green": { "command": "<同一命令>", "exit": 0 },
  "guard": { "path": "<tests/… 或 checks/smoke/… 下的永久守卫>" }
}
```

红证先在旧实现/注入回归上跑出 `exit≠0`；绿证 = 同一命令 `exit 0`；`guard` 必须与缺陷同边界（纯函数守卫不守 L1/L2）。散文只作人读副本（可选）；`exit` 是 oracle，不从 output 里找“失败/通过”子串；红证不可重放时
`changes` 必须含测试/门禁资产。`guard` 必填：永久守卫路径，或 `{ "notMechanizable": "…", "trigger": "…" }`（缺 = 红）。
````

**状态行追写法**（状态行镜像 frontmatter；位置只表达粗段：活跃区/归档池）：卡在本目录时 `状态：` 记号镜像 frontmatter（`pnpm verify` 互查），随翻转更新；判断、去向与审查**追加**在记号之后，既有记录不删除——翻到 `已修` 时形如 `状态：已修 — <结论，去向：implemented — Note / none — 机械修复，审查：agent/跳过 — 理由>（YYYY-MM-DD）`；进暂停池**不加任何判断**（没有判断落地）。

**边界**：当场修掉的缺陷不建档（轮次 Note 照旧）；建档 = 发现时决定不当场修。把每个 bug 当**契约探针**——一个具体缺陷往往牵出一类失败，顺藤摸瓜值得横切排查。
（BUG-073 已于 2026-11-12 修复归档到 [fixed 池](../_archived/fixed_bugs/BUG-073-run-lock-creation-window-race.md)——原子建锁 + 创建窗口宽限 + 写后复核 + 释放守卫；client-load 迁移共享锁；`run-lock.test` 4 例。）
