# bugs/ · 活跃缺陷卡

> 一文件一张卡：`BUG-<NNN>-<slug>.md`。修完 `git mv` 到
> [`../_archived/fixed_bugs/`](../_archived/fixed_bugs/README.md)，文件名不变、内容不重写。
> **调查过、修复未确认**的缺陷 `git mv` 到
> [`../_archived/suspended_bugs/`](../_archived/suspended_bugs/README.md)（编号保留——暂停非
> 完成，重启需用户新的优先级决定）。**编号规则唯一权威 = 本页**：日常建/修 BUG **不改也不必读 `_archived/ledger.json`**；热窗非空时新号 = `max(盘上现存卡) + 1`（通用安全下界 = `∪ ../_archived/ledger.json watermark.nextBugIdFloor`，直接运行 `pnpm backlog:gc --next-bug-id` 一步取号）。
> 规矩手册 = [`../README.md`](../README.md)；本区子树指令 = [`../AGENTS.md`](../AGENTS.md)；
> 方法 = [`../methods/bug-to-fix.md`](../methods/bug-to-fix.md)——先判表面/边界，再按状态翻转收证据（DSH 插件 = 多边界组合，低边界绿不算修好）。
> 早期修复程序冷归档索引：`_backlog/_archived/settled_issues/2026-11-21-bug-stack-repair-program.md` · `_backlog/_archived/settled_issues/2026-11-22-observation-truthfulness-program.md` · `_backlog/_archived/settled_issues/2026-11-22-observation-artifact-truth-program.md` · `_backlog/_archived/settled_issues/2026-11-23-observation-residuals-program.md` · `_backlog/_archived/settled_issues/2026-11-23-observation-substance-program.md`。

## 来源分类

每张卡的 frontmatter `source` 是来源的机器可读正本；`## 抓法` 写具体怎么抓到。每张卡只记一个主要来源，同一缺陷如由多个手段复现，在「抓法」里补充。

| `source` | 来源 | 定义 |
|---|---|---|
| runtime | 运行态报障 | 用户或运行中的页面/服务直接报告、或在真实使用状态中暴露 |
| e2e | 端到端测试 | 隔离 harness + 真实浏览器/探针/CDP，在真实页面状态上操作并观察 |
| contract | 合同定向探索 | 先读合同/源码，再针对边界输入直接调用引擎、工具或 route resource 的临时脚本 |
| audit | 验收/流程审计 | 对照已归档卡的验收标准、现行文档和生成物，发现声明与实现不一致 |
| toolchain | 工具链自测 | 对 harness、build-dist、打包等开发工具做隔离自测 |
| gate | 既有门禁 | 被现有 `pnpm test`/`verify`/`gate-negative`/probe 当场拦住 |

2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888，33 张，建卡原貌）：contract 19 · audit 9 · toolchain 5 · runtime / e2e / gate 0。

## 活跃列表

（2026-12-20 第一轮 classics 探索批：BUG-856–BUG-888 共 33 张〔P0×11 + P1×22〕；来源 contract 19 / audit 9 / toolchain 5。已修入库 33 张：856–888；余 0 张活跃，用户 2026-12-20 直派全面修复。）

| 编号 | 严重级 | 来源 | 标题 | 状态 |
|---|---|---|---|---|
| [BUG-889](BUG-889-runtype-fenced-field-and-template-placeholder-quick-factual.md) | P1 | contract | runType 把代码围栏字段与未填模板默认值判成 quick_factual | 排查中 |
| [BUG-890](BUG-890-lead-log-and-run-state-ignore-agent-preset-selected.md) | P1 | contract | isLeadLog / runStateOf 只看 header agentPreset，不认 selected 事件 | 排查中 |
| [BUG-891](BUG-891-parse-session-facts-ignores-selected-after-header.md) | P1 | contract | parseSessionFacts 在 header 非空时忽略 agent-preset/selected | 排查中 |
| [BUG-892](BUG-892-markdown-structure-predicates-accept-fenced-headings-and-decisions.md) | P1 | contract | Markdown 结构判据不过 mask：围栏标题/决策行冒充真实结构 | 排查中 |
| [BUG-893](BUG-893-home-path-regex-misses-json-escaped-windows-paths.md) | P1 | contract | HOME_PATH 不认 JSON 转义后的 Windows 路径与 `<`/`[` 边界 | 排查中 |
| [BUG-894](BUG-894-portable-bundle-path-symlink-realpath-basename-label.md) | P1 | contract | portableBundlePath 对 symlink bundle 用 realpath basename 当标签 | 排查中 |
| [BUG-895](BUG-895-secret-scan-all-misses-review-json-and-zero-file-green.md) | P1 | contract | secret-scan --all 漏 review/*.json，0 文件仍报干净 | 排查中 |
| [BUG-896](BUG-896-hygiene-abs-path-regex-misses-windows-forward-slash.md) | P1 | contract | hygieneOf ABS_PATH_RE 不认 Windows 正斜杠绝对路径 | 排查中 |
| [BUG-897](BUG-897-witness-scan-binds-slug-without-cwd-cross-workspace-hitl2-pass.md) | P1 | contract | witness 只按 slug 绑定，另一工作区同名 bundle 可借 HITL2 答复 PASS | 排查中 |
| [BUG-898](BUG-898-eof-name-case-sensitive-evidence-md-truncated-unreadable.md) | P1 | contract | EOF_NAME 大小写敏感：.MD 证据被 40 行截断成 unreadable | 排查中 |
| [BUG-899](BUG-899-final-path-of-within-dot-slash-absolute-bypass.md) | P1 | contract | finalPathOfWithin 的 ./ 前缀绝对路径绕过 cwd containment | 排查中 |
| [BUG-900](BUG-900-hitl-fold-late-user-question-reply-never-clears-pending.md) | P1 | contract | HITL 折叠器只认 source.kind=user：迟到 user-question-reply 不清 pending | 排查中 |
| [BUG-901](BUG-901-event-summary-reads-pre-v4-field-paths.md) | P1 | toolchain | eventSummary 读 v3 字段路径：isError / user 文本 / preset 全错 | 排查中 |
| [BUG-902](BUG-902-run-trajectory-tool-errors-reads-pre-v4-iserror.md) | P1 | toolchain | run-trajectory 的 toolErrors 读 data.isError（v4 在 message.isError） | 排查中 |
| [BUG-903](BUG-903-seeded-fork-inherited-hitl-ask-lead-candidate.md) | P1 | contract | seeded fork 继承的 HITL ask 仍被当本会话挂起候选 | 排查中 |
| [BUG-904](BUG-904-doctor-credentials-parser-false-greens-vendor-rejected-yaml.md) | P1 | contract | doctor 手写凭据解析器把 vendor 会拒的 YAML 判绿 | 排查中 |
| [BUG-905](BUG-905-final-path-of-within-windows-containment-case-sensitive.md) | P1 | contract | finalPathOfWithin 的 Windows containment 大小写敏感 | 排查中 |
| [BUG-906](BUG-906-finalmissing-gate-only-partial-other-status-projections-say-delivered.md) | P1 | audit | finalMissing 门控只补了一部分，其余状态投影仍说已交付 | 排查中 |
| [BUG-907](BUG-907-graph-5s-poll-plan-loading-blanks-loaded-plan.md) | P1 | audit | 研究图 5s 轮询 plan-loading 把已加载 plan 清空 | 排查中 |
| [BUG-908](BUG-908-version-range-caret-zero-zero-accepts-past-semver-bound.md) | P1 | toolchain | caret ^0.0.x 只比 minor 不比 patch，越界接受 | 排查中 |
| [BUG-909](BUG-909-follow-clean-end-silently-stops-multiple-client-consumers.md) | P1 | audit | follow 流 clean-end 后多路 client 消费者静默停更 | 排查中 |

（2026-12-21 classics 第二轮探索：BUG-889–BUG-909 共 21 张〔P1×21〕；来源 contract 15 / audit 3 / toolchain 3；只报不修，用户 2026-12-21 直派。）

（2026-12-16 DSH 0.3.0 升级探索批：`BUG-813/814/822–824/827–829/832–833/847–848/850–855` 共 18 张〔P0×1 + P1×14 + P2×3〕**全部修复归档**。）

（2026-12-13 第七轮探索批：`BUG-789`–`BUG-812` 共 24 张 P0/P1；W1–W13 已收 789–794/796–801/803–812，全部 24 张已归档；待 W14 全量收尾——覆盖 Stored XSS、V4 标题落盘、路径守卫、隔离索引门禁、`fetch-fallback` 外泄、客户端状态机与 `run-gates`/`channel`/仓库门禁。）


（2026-12-13 第六轮探索批：`BUG-773`–`BUG-788` 共 16 张 P0/P1 **全部修复归档**；聚焦 Goal A / Goal B / `guards` / `defaults` / `method-library-tool` / `run-gates` / `_backlog` 代谢与入口契约。）

（2026-12-09 第五轮探索批：`BUG-727`–`BUG-767` 共 41 张；**40 张 P0/P1 全部修复归档**；`BUG-748` P2 证据不足挂起，不计入 P1 目标。）

## 最近归档

- 2026-12-20：[BUG-888](../_archived/fixed_bugs/BUG-888-method-watcher-clean-end-loop-and-stream-store-subscriber-leak.md)（P1 — clean-end 退避/上限、stream-store 错误路径 cleanup）
- 2026-12-20：[BUG-887](../_archived/fixed_bugs/BUG-887-inbox-hub-sidebar-status-drift-on-version-and-workspace.md)（P1 — brief 版本排序/收件台过滤、sidebar cwd+slug、Hub 版本状态、悬空回执与 finalMissing）
- 2026-12-20：[BUG-886](../_archived/fixed_bugs/BUG-886-final-html-view-unreachable-in-studio-and-policy-split.md)（P1 — Studio HTML 分支、发现/policy 同源、按版本选 HTML/watch）
- 2026-12-20：[BUG-885](../_archived/fixed_bugs/BUG-885-final-tab-hitl-notice-never-wired-and-header-pill-misses-cwd.md)（P1 — final tab 注入 follow、HeaderPill 折事件传 cwd）
- 2026-12-20：[BUG-884](../_archived/fixed_bugs/BUG-884-nonhuman-user-message-and-tool-outcome-unknown-clear-hitl.md)（P1 — 真人 source、unknown pending、失败 write 回滚、dot isLiveRunning）
- 2026-12-20：[BUG-883](../_archived/fixed_bugs/BUG-883-session-log-fallback-drops-title-and-sanitize-patch-dead-check.md)（P1 — hasTitle 后置、encodeSegment、zstd 逐帧容错、sanitizePatch 空对象）
- 2026-12-20：[BUG-882](../_archived/fixed_bugs/BUG-882-doctor-misjudges-credentials-and-content-root-points-at-src.md)（P1 — 凭据版本/权限/env 链、settings stripBom、源码态 PACK_ROOT）
- 2026-12-20：[BUG-881](../_archived/fixed_bugs/BUG-881-startup-boot-orphans-sessions-and-cold-reconcile-leaks-agents.md)（P1 — workspaceId、inject wait、冷对账 no-resume/cache/summaryKeys、preset 清 team/mode）
- 2026-12-20：[BUG-880](../_archived/fixed_bugs/BUG-880-method-library-remove-corrupts-neighbor-entry-and-cf-blocks-default.md)（P1 — 边界 parseMethodHeading 同源、Cf 默认清除、survivor verify）
- 2026-12-20：[BUG-879](../_archived/fixed_bugs/BUG-879-windows-paths-break-guard-owner-and-final-path.md)（P1 — 先转 / 再 expand、盘符根物理解析、finalPathOfWithin Windows 绝对路径）
- 2026-12-20：[BUG-878](../_archived/fixed_bugs/BUG-878-research-wave-recursive-workflow-and-failure-streak-brick.md)（P1 — workflow 深度≥2 拒递归；熔断后回话工具可回报）
- 2026-12-20：[BUG-877](../_archived/fixed_bugs/BUG-877-hitl-answer-ignores-readiness-json-and-pairing-rename-bypass.md)（P1 — hitl-answer readinessOfBundle、pairing R/C、schema-scan --workspace）
- 2026-12-20：[BUG-876](../_archived/fixed_bugs/BUG-876-verdict-audit-cross-run-replay-and-citation-strip-gaps.md)（P1 — 引用剥离中英全角、selected preset、Lead 写绑 slug 归属）
- 2026-12-20：[BUG-875](../_archived/fixed_bugs/BUG-875-protocol-evidence-threshold-deviation-filter-is-dead-code.md)（P1 — checkEvidenceThreshold 解析结构化 gates deviation 对象）
- 2026-12-20：[BUG-874](../_archived/fixed_bugs/BUG-874-question-type-detection-misclassifies-quick-factual.md)（P1 — runType 只认中英文字段/节，去全文子串兜底）
- 2026-12-20：[BUG-873](../_archived/fixed_bugs/BUG-873-delivery-gate-escalation-and-negative-hitl2-bypass.md)（P1 — HITL2 否定句、escalation 只认 Decisions、all 整值、approvalLabelOf 否定词表）
- 2026-12-20：[BUG-872](../_archived/fixed_bugs/BUG-872-readiness-pass-accepts-nonzero-critical-and-unverified-counts.md)（P1 — PASS ⇒ critical/unverified 必须为 0（present/deliveryGate 同源））
- 2026-12-20：[BUG-871](../_archived/fixed_bugs/BUG-871-runtime-clean-symlink-escape-and-run-driver-kills-unowned-pid.md)（P1 — runtime-clean realpath+活锁、hitl-provenance safeWriteFile、run-driver 归属 PID）
- 2026-12-20：[BUG-870](../_archived/fixed_bugs/BUG-870-llm-socket-isolation-drops-redirect-and-skips-tools-endpoints.md)（P1 — redirect 透传、/v1/tools 隔离、代理 dispatcher、定时器清理）
- 2026-12-20：[BUG-869](../_archived/fixed_bugs/BUG-869-fetch-fallback-ipv6-and-url-boundary-bypasses.md)（P1 — IPv6 保留/6to4/Teredo、双尾点、userinfo、HTML soft_blocked）
- 2026-12-20：[BUG-868](../_archived/fixed_bugs/BUG-868-secret-scan-path-hygiene-skip-html-brief-and-uppercase.md)（P1 — secret-scan/path-hygiene/schema-scan 补 final HTML、JSON、.MD 扫描面）
- 2026-12-20：[BUG-867](../_archived/fixed_bugs/BUG-867-provenance-local-file-traversal-and-acceptance-gate-escape.md)（P1 — provenance/reader-gate/acceptance-check 的 bundle 路径 containment）
- 2026-12-20：[BUG-856](../_archived/fixed_bugs/BUG-856-workflow-vm-escape-bypasses-all-write-guards.md)（P0 — guards workflow 固定配方 allowlist，任意 script 在工具体前被拒）
- 2026-12-20：[BUG-866](../_archived/fixed_bugs/BUG-866-run-driver-rebuild-wipes-user-profile-patch.md)（P0 — rebuild 不再 rmSync profile，走 DSH_RUN_REBUILD 备份重建、restore 先 mkdir 且失败保备份）
- 2026-12-20：[BUG-865](../_archived/fixed_bugs/BUG-865-vendor-pin-gate-drops-plus-prefix-and-write-boundary-skips-old-path.md)（P0 — submodule pin 走 --cached index 且拒 +/-/U、write-boundary 覆盖 oldPath）
- 2026-12-20：[BUG-864](../_archived/fixed_bugs/BUG-864-delivered-receipt-null-sha-and-placeholder-path-bypass.md)（P0 — receipt sha256 必填比对、placeholder 只认模板形状）
- 2026-12-20：[BUG-863](../_archived/fixed_bugs/BUG-863-evidence-audit-spill-self-attestation-and-path-traversal.md)（P0 — spill 路径限真 locator、final 引用 containment+realpath+isFile、slug 窗 token 边界）
- 2026-12-20：[BUG-862](../_archived/fixed_bugs/BUG-862-protocol-gates-self-waiver-disables-review-and-claim-gates.md)（P0 — quick 豁免改由 question runKind 证，protocol-audit CLI 对 {} 返回结构红）
- 2026-12-20：[BUG-860](../_archived/fixed_bugs/BUG-860-host-plane-tool-present-leaks-to-non-lead-presets.md)（P0 — 移除 host 根 bundle 的 tool-present insert，只在 lead preset 声明）
- 2026-12-20：[BUG-861](../_archived/fixed_bugs/BUG-861-run-anchor-never-registers-in-real-cordis-boot.md)（P0 — ctx.inject 等 systemPrompt、run-anchor 消费 reopenedAt）
- 2026-12-20：[BUG-857](../_archived/fixed_bugs/BUG-857-critic-identity-escalation-via-loaded-skills-and-teammate-name.md)（P0 — critic 身份只认 preset，删 loadedSkills/teamMemberName 提权路径）
- 2026-12-20：[BUG-858](../_archived/fixed_bugs/BUG-858-present-guard-cwd-split-bypasses-delivery-prereqs.md)（P0 — present 前置守卫按会话 cwd 解析并用 workspaceRoot 判 bundle 归属）
- 2026-12-20：[BUG-859](../_archived/fixed_bugs/BUG-859-ancestor-drt-path-breaks-artifact-owner-guard.md)（P0 — bundle 相对路径取最末 `drt_` 段，祖先 drt_* 不再夺权）
- 2026-12-16：[BUG-822](../_archived/fixed_bugs/BUG-822-coach-watch-clean-end-deaf-coach-never-resubscribes.md)（P1 — `watchCoach` clean end 复位句柄与在途操作并给出失败回执）
- 2026-12-16：[BUG-823](../_archived/fixed_bugs/BUG-823-mutation-watcher-clean-end-no-resubscribe-same-session.md)（P2 — `watchMethodLibraryMutations` clean end 在同会话在屏下自动去抖重订）
- 2026-12-16：[BUG-824](../_archived/fixed_bugs/BUG-824-sidebar-shell-panel-trailing-row-dom-contract-drift.md)（P2 — `ResearchSidebarShell` 面板行补齐 `aria-describedby` 与 `.panelTrailing` DOM/CSS）
- 2026-12-16：[BUG-813](../_archived/fixed_bugs/BUG-813-cold-reconcile-no-longer-warms-projcache-and-misses-lower-format-rows.md)（P1 — 冷对账 miss 回落 `acceptLowerFormatVersion` 并校准 `folded` 日志/注释）
- 2026-12-16：[BUG-814](../_archived/fixed_bugs/BUG-814-cold-snapshot-lastpromptat-counts-non-human-messages.md)（P1 — `coldSnapshotFromEvents` 过滤 `source.kind === 'user'` 对齐 `lastPromptAt`）
- 2026-12-16：[BUG-852](../_archived/fixed_bugs/BUG-852-fork-child-inherits-delivery-events-outclaims-and-duplicates-bookshelf-row.md)（P1 — `isSeeded`/rewind 继承会话让出认领、退入 `other` 且跳过 Teams）
- 2026-12-16：[BUG-827](../_archived/fixed_bugs/BUG-827-guards-cwd-get-vs-tool-ensure-drift-on-deleted-dir.md)（P0 — deleted `cwd` 时写守卫回退 `header.cwd` 对齐 0.3.0 `ensure()`）
- 2026-12-16：[BUG-853](../_archived/fixed_bugs/BUG-853-abort-results-count-into-failure-streak-circuit.md)（P1 — `ToolFailureStreakTracker` 排除 caller abort 类错误，`WorkflowTimeoutError` 仍计）
- 2026-12-16：[BUG-854](../_archived/fixed_bugs/BUG-854-failure-streak-guard-check-lags-post-execute-in-parallel-dispatch.md)（P2 — `pre-execute` 在飞等清 + `execute` `finally` 即时记账，并发批当步触达熔断）
- 2026-12-16：[BUG-855](../_archived/fixed_bugs/BUG-855-noncritic-identities-can-write-critic-owned-delivery-artifacts.md)（P1 — `[guard:artifact-owner]` 单调守护 critic 审查件与顶层 lead 交付族）
- 2026-12-16：[BUG-828](../_archived/fixed_bugs/BUG-828-fetch-fallback-credential-env-fallback-violates-service-authority.md)（P1 — `resolveCredential` 对齐 vendor「服务在场即权威」，无值/空串不回落 env）
- 2026-12-16：[BUG-829](../_archived/fixed_bugs/BUG-829-fetch-fallback-endpoint-construction-skips-vendor-baseurl-guard.md)（P1 — `resolveFetchEndpoint` 复刻 `baseURL` parse/origin/userinfo 守卫防凭据外泄）
- 2026-12-16：[BUG-832](../_archived/fixed_bugs/BUG-832-retry-closed-set-misses-invalid-tool-arguments.md)（P1 — `INVALID_TOOL_ARGUMENTS` 并入 `llm-deepseek` 重试集与 `STREAM_FAILURE_CODES`）
- 2026-12-16：[BUG-833](../_archived/fixed_bugs/BUG-833-fetch-fallback-closed-set-misses-web-fetch-transport-codes.md)（P1 — `fallbackForError` 改开集语义覆盖 `WEB_FETCH_*` 运输码并守住 `NEVER` 黑名单）
- 2026-12-16：[BUG-847](../_archived/fixed_bugs/BUG-847-method-library-smoke-still-drives-removed-working-directory-tool.md)（P1 — `method-library-tool` 夹具迁移 0.3.0 `workingDirectory.set()` 并禁止已删工具）
- 2026-12-16：[BUG-848](../_archived/fixed_bugs/BUG-848-stream-fault-smoke-composition-missing-deepseekauth.md)（P1 — `stream-fault.e2e` 补挂 `DeepSeekAuth` 与 `deepseek-official` 前置断言）
- 2026-12-16：[BUG-850](../_archived/fixed_bugs/BUG-850-boot-composition-check-wipes-profile-patch-and-vacuous.md)（P1 — `boot-run-body.sh` 改 plain `--dump-config`、禁静默重建并备份恢复用户 patch）
- 2026-12-16：[BUG-851](../_archived/fixed_bugs/BUG-851-team-preflight-tdz-kills-real-model-team-lane.md)（P1 — `team-preflight` 消除 `isUnknownArray` 顶层 TDZ + 全 smoke AST TDZ 守卫）
- 2026-12-13：[BUG-810](../_archived/fixed_bugs/BUG-810-llm-socket-isolation-misses-request-lowercase-method-and-spaced-root.md)（P1 — Fetch 全形态 + 精确 URL + 纯 fs 路径 + NODE_OPTIONS 引号）
- 2026-12-13：[BUG-801](../_archived/fixed_bugs/BUG-801-method-library-ignores-agent-preset-selected-transitions.md)（P1 — 投影与工具统一认运行期预设，header 只回落）
- 2026-12-13：[BUG-802](../_archived/fixed_bugs/BUG-802-startup-settings-clobbers-saved-on-env-override-and-misses-tilde.md)（P1 — env 试用不覆写持久设置；`~/` 统一展开）
- 2026-12-13：[BUG-809](../_archived/fixed_bugs/BUG-809-defaults-command-skips-dangling-symlink-and-doctor-credentials-false-green.md)（P1 — lstat 先行拒悬空 symlink；doctor 对齐 DSH 凭据加载链）
- 2026-12-13：[BUG-796](../_archived/fixed_bugs/BUG-796-final-tab-dedupe-collides-on-parent-drt-substring.md)（P1 — 段锚定 run 分组，父目录 `drt_` 子串不碰撞）
- 2026-12-13：[BUG-799](../_archived/fixed_bugs/BUG-799-research-final-misses-brief-json-and-receipt-allows-cross-bundle-path.md)（P1 — `brief*.json` 认领 + 回执路径同 slug 终稿族强校）
- 2026-12-13：[BUG-795](../_archived/fixed_bugs/BUG-795-watch-method-mutations-skips-reconnect-and-deadlocks-after-stream-end.md)（P1 — watcher finally 复位 + history 增量高水位）
- 2026-12-13：[BUG-797](../_archived/fixed_bugs/BUG-797-defaults-store-pending-stuck-loading-drop-and-dispose-leak.md)（P1 — pending 单调计数、loading 写等待、dispose 终态）
- 2026-12-13：[BUG-798](../_archived/fixed_bugs/BUG-798-session-stream-store-yields-after-abort-and-leaks-listener.md)（P1 — abort/dispose 先于缓冲、监听器移除）
- 2026-12-13：[BUG-803](../_archived/fixed_bugs/BUG-803-health-wipes-error-on-interrupted-turn-and-research-turn-ignores-v4-result-and-delete.md)（P1 — interrupted turn 保留错误；v4 tool/result 撤回与 delete 不算里程碑）
- 2026-12-13：[BUG-804](../_archived/fixed_bugs/BUG-804-multi-file-apply-patch-triggers-false-reopened-and-drops-second-bundle.md)（P1 — 跨 bundle 补丁按 path 归属；patch 路径与 parsePatch 对齐）
- 2026-12-13：[BUG-805](../_archived/fixed_bugs/BUG-805-node-gates-reject-dotted-slug-and-hitl-ask-gate-misses-apply-patch-or-cross-session.md)（P1 — 点号 slug 与 HITL writer 结构化路径）
- 2026-12-13：[BUG-806](../_archived/fixed_bugs/BUG-806-protocol-audit-crashes-on-missing-method-and-skips-tampered-fields-or-blank-quality.md)（P1 — method 缺失、哈希下明文、空白评级与 deviations 边界）
- 2026-12-13：[BUG-807](../_archived/fixed_bugs/BUG-807-schema-scan-fails-delivered-quick-factual-and-frontmatter-drops-yaml-list.md)（P1 — quick_factual 交付豁免贯穿 + YAML 块列表）
- 2026-12-13：[BUG-808](../_archived/fixed_bugs/BUG-808-verdict-audit-accepts-citation-only-claim-non-critic-preset-and-missing-final.md)（P1 — 空壳 claim、非 critic 验证批、交付态缺终稿）
- 2026-12-13：[BUG-789](../_archived/fixed_bugs/BUG-789-research-final-blob-window-open-xss.md)（P0 — 终稿 HTML 删除同源 blob 开窗，改 `<a download>` + sandbox iframe）
- 2026-12-13：[BUG-794](../_archived/fixed_bugs/BUG-794-fetch-fallback-exfiltrates-non-public-urls-to-api.md)（P0 — 回退外发前校验 URL 主机名与 DNS 全部 IP，非公网目标绝不出站）
- 2026-12-13：[BUG-790](../_archived/fixed_bugs/BUG-790-fallback-session-title-breaks-v4-relationships.md)（P0 — fallback title 引用真实 user/message seq，V4 restore 可恢复）
- 2026-12-13：[BUG-800](../_archived/fixed_bugs/BUG-800-projection-safe-events-emits-dataless-turn-start-crashing-projections.md)（P1 — 冷恢复合成 canonical turn/title 事件并修补旧日志破损形状）
- 2026-12-13：[BUG-791](../_archived/fixed_bugs/BUG-791-guards-fail-to-expand-tilde-home-prefix.md)（P0 — `~/` 展开对齐 DSH `fs-local`，四项写守卫全线收口）
- 2026-12-13：[BUG-792](../_archived/fixed_bugs/BUG-792-guards-collapse-dotdot-lexically-before-symlink.md)（P0 — `symlink/..` 逐段物理解析，不再先词法折叠）
- 2026-12-13：[BUG-812](../_archived/fixed_bugs/BUG-812-playwright-enotdir-guard-red-prefix-bypass-and-ledger-unhashed-epoch-injection.md)（P1 — 浏览器缓存只遍历真实目录、历史 epoch 整组冻结、留证只认连续注释块与完整编号）
- 2026-12-13：[BUG-793](../_archived/fixed_bugs/BUG-793-staged-change-pairing-strips-git-index-file-env.md)（P0 — 索引面保留 `GIT_INDEX_FILE`、worktree/子模块面全剥的单一正本 + 隔离索引回归）
- 2026-12-13：[BUG-811](../_archived/fixed_bugs/BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md)（P1 — `md-utf8-newline` Buffer roundtrip 与 `pin-agreement` 子模块 env 隔离）
- 2026-12-13：[BUG-788](../_archived/fixed_bugs/BUG-788-browser-entries-exit-1-instead-of-2-when-chromium-missing.md)（P1 — `BrowserPrerequisiteError` + 5 条浏览器入口与 `session-replay` 缺 Chromium 统一 `NOT-RUN` exit 2）
- 2026-12-13：[BUG-786](../_archived/fixed_bugs/BUG-786-protocol-audit-skips-method-library-check-when-sha256-is-null.md)（P1 — `kind=library`（含 `sha256=null`）全量核对库/条目/四字段，非 `library` 禁带库字段）
- 2026-12-13：[BUG-779](../_archived/fixed_bugs/BUG-779-goal-a-quick-factual-readback-fails-silent-zone-audit.md)（P1 — `quick_factual` 首个派工前至多 1 条 ≤6 行/≤360 字 `narration` 约束回读有界豁免）
- 2026-12-13：[BUG-787](../_archived/fixed_bugs/BUG-787-lead-method-library-tools-missing-client-toolview-and-i18n.md)（P1 — `keys.ts` 收口 6 工具卡槽，`MethodLibraryToolCard` 双语适配与英文 `presentCall`）
- 2026-12-13：[BUG-783](../_archived/fixed_bugs/BUG-783-method-library-tool-lead-mode-deadlocks-without-session-projections.md)（P1 — `method-library-tool` 顶层 `inject` 收窄 `['tools']` 并在 `method-editor` 延迟绑定）
- 2026-12-13：[BUG-782](../_archived/fixed_bugs/BUG-782-official-method-guide-demo-heading-violates-library-syntax.md)（P1 — `DEMO_ENTRY`、示范 guide 与中英 locale 同源规范化为无括号写法）
- 2026-12-13：[BUG-781](../_archived/fixed_bugs/BUG-781-defaults-store-stale-after-lead-method-library-mutation.md)（P1 — `defaultsStore` 强制刷新 + `watchMethodLibraryMutations` + `onLibraryMutated` 工作区同步）
- 2026-12-13：[BUG-780](../_archived/fixed_bugs/BUG-780-method-library-readback-runs-after-commit-no-rollback-and-cf-mismatch.md)（P1 — 锁内 verify 回滚、`buildLeadEntry` provenance `\p{Cf}` 剥除与本地日期）
- 2026-12-13：[BUG-785](../_archived/fixed_bugs/BUG-785-defaults-context-conflict-silence-corrupt-drop-and-stale-cache.md)（P1 — `resolveMethodDefaultState` 多默认冲突警示、坏 JSON 保留库默认与 `ino` 缓存穿透）
- 2026-12-13：[BUG-784](../_archived/fixed_bugs/BUG-784-research-defaults-prompt-leaks-lead-hitl1-to-all-presets.md)（P1 — `assembly-preset.ts` 单源收口，`research:defaults` 仅向 top-level `lead` 注入）
- 2026-12-13：[BUG-776](../_archived/fixed_bugs/BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md)（P1 — Critic / Method Editor 写守卫结合 `cwd` 还原绝对与真实路径）
- 2026-12-13：[BUG-775](../_archived/fixed_bugs/BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md)（P1 — 全预设禁止裸写工作区根 `method-library.md` 与 `research-defaults.json`）
- 2026-12-13：[BUG-774](../_archived/fixed_bugs/BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md)（P1 — `WRITE_TOOLS` / `toolWritePathsOf` / `post-execute` / `verdict-audit` 全链路适配 `apply_patch`）
- 2026-12-13：[BUG-773](../_archived/fixed_bugs/BUG-773-apply-patch-leading-whitespace-bypasses-guards.md)（P0 — `patch-targets.ts` 对齐 DSH `parsePatch` 剪枝/heredoc/Move-to 并 fail-closed）
- 2026-12-13：[BUG-778](../_archived/fixed_bugs/BUG-778-pruned-bug-pointer-ignores-slug.md)（P1 — 冷归档 `ledger.json` 增记 `fixed_bug_hashes` 精确核对 slug 哈希并 fail-closed）
- 2026-12-13：[BUG-777](../_archived/fixed_bugs/BUG-777-three-digit-bug-regex-breaks-bug-1000-pairing-and-liveness.md)（P1 — 全仓 BUG 编号与暂存配对正则统一收口为 `BUG-\d{3,5}` 正本）
- 2026-12-09：[BUG-772](../_archived/fixed_bugs/BUG-772-delivered-final-missing-still-shows-report-ready.md)（P1 — 终稿文件已不在盘的交付仍亮「报告已就绪」并占书架：终稿可用性收敛成客户端单一事实（宿主 `workspaceFiles` 三值）+ 五面同源消费）
- 2026-12-09：[BUG-771](../_archived/fixed_bugs/BUG-771-delivered-rerun-still-shows-report-ready.md)（P1 — 交付过报告被重跑时侧栏/圆点/胶囊同源显示「重跑中」：投影 `reopenedAt` 单一事实 + 红→绿守卫）

完整热窗归档目录与暂停债务池分别维护在 [fixed_bugs 索引](../_archived/fixed_bugs/README.md) 与 [suspended_bugs 索引](../_archived/suspended_bugs/README.md)；日常建卡与修 bug **不读取也不改动** [冷归档账本](../_archived/ledger.json)，仅需查已出树历史时运行 `pnpm backlog:history <BUG-NNN>`。

## 缺陷通道（卡怎么走到已修）

1. **建卡（排查中）**：frontmatter 必须写 `source`（来源分类六值闭集，见上），并写 `## 抓法` 记怎么抓到；然后写症状、`## 分诊与授权`（严重级 + 表面/边界 + DSH 不变量 + 触及面 + 授权），再写复现、根因**假设**、牵出的失败类。边界 = 能看见该症状的最低真实面（② 行为 / ③ 注册 / ④ 真挂载 / L1 / L2 / 浏览器 / snapshot B/C / L4-lite / 真 run；表 = [方法](../methods/bug-to-fix.md)）；低边界的绿不算修好。根因是假设，直到证据确认（session bundle、git 历史、对照实验、真实入口）；被证伪的假设连撤回记录一起留在卡上——撤回是证据，不是噪声。
2. **修复就绪**：复现状态 + 根因证据 + 类决策（同机制第 N 次 / 类修或实例修 + why）+ 修法 + `## 修复判据` 写就 + 分诊授权。该翻转是入口票（正本 = [入口](../README.md)）**也是修复授权**（用户裁定 2026-10-12）：P1/P2 修理型修复凭卡自授权落地，当轮交付记录即落地凭证；P0 缺陷，或修复触及入口链、门禁与验收合同、文档合同、pack 公共行为或已记录决定（D 号）的，不自授权——卡转 `等人拍板`，修复按用户指示或随 issue RFC 落地。`## 修复判据` 可写明验证搭车的工作（复跑、他卡落地）——搭车依赖写进该段，不用即兴散文。
3. **修复落地**：红证（同边界、exit≠0、红因正确）→ 绿证（同一命令 exit 0）→ 守卫（同边界；纯函数守卫不守 L1/L2），修复已进树；`## 修复判据`、验收证据与审查尚未过——这是 bug 的审查/证据位，不新增 `待审`。卡内 `## 修复落地` 必须有一个 `json fix-evidence` 块（`changes` + `red{command,exit,output?}` + `green{command,exit}` + `guard{path|notMechanizable,trigger}`；`exit` 是 oracle；红证不可重放时 `changes` 须含测试/门禁资产；guard 缺 = 红）；旧卡（opened < 2026-11-15）无块时 grandfather。翻 `修复落地` 即由 `backlog-liveness` 检查；归档时 `changes` 与代码/测试变更同暂存集（`staged-change-pairing`；决定理由 = [红绿证据 Note](../../notes/archived/process/2026-11-14-bug-fix-red-green-evidence.md) 的历史注记 + `_backlog/_archived/settled_issues/2026-11-14-verification-oracle.md`）。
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

文件以 `---` 开头，字段按下面顺序，`status` 在首位、`source` 在 `opened` 之后：

```yaml
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
source: contract
---
```

| 字段 | 值 |
|---|---|
| `status` | `排查中`（根因待证）· `修复就绪`（入口票 + P1/P2 授权）· `修复落地`（修复进树，判据/证据/审查未过）· `等人拍板`（下一步是用户选择） |
| `severity` | `P0`（阻断）/ `P1`（重要）/ `P2`（次要）——分诊标签**也是通道边界**：P0 永不自授权 |
| `opened` | 发现日 `YYYY-MM-DD`，与正文一致 |
| `source` | 来源：`runtime` / `e2e` / `contract` / `audit` / `toolchain` / `gate`（定义见 [`## 来源分类`](#来源分类)）——与 `## 抓法` 配套，只记一个主要来源 |

离开本目录只改 `status`：修好 → `已修`（fixed 池）；查清未修 → `待修`（suspended 池）。`severity` 与 `opened` 不动；正文长说明不复制进 frontmatter。`修复就绪/修复落地` 的 `## 修复判据` 必须非空（`pnpm verify` 检查）；初始 frontmatter 模板 = 本页 `## 卡片模板`。

## 卡片模板

````markdown
---
status: 排查中
severity: P1
opened: YYYY-MM-DD
source: contract
---

# BUG-<NNN>：<一句话标题>

> 严重级别：<P0｜P1｜P2>｜发现：YYYY-MM-DD｜状态：排查中

## 抓法
怎么抓到的（命令 / 脚本 / 读法 / 触发状态）；对应 frontmatter `source` 的来源分类。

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
（历史归档样例参见 [fixed_bugs 索引](../_archived/fixed_bugs/README.md) 与 `_backlog/_archived/ledger.json`。）
