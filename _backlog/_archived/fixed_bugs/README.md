# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-1078](BUG-1078-mcp-has-recommended-marker-negation-bypass.md) | 0f724974 修漏（BUG-965）：hasRecommendedMarker 被 "not the default" / "不是推荐" / "unrecommended" 绕过 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1077](BUG-1077-mcp-load-persisted-jobs-trusts-jobid-workspace.md) | loadPersistedJobs 轻信 job.json 的 jobId 与 workspaceDir——可覆写兄弟任务或越界读宿主目录 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1076](BUG-1076-mcp-sanitize-host-paths-leaks-file-unc-spaces.md) | 0f724974 修漏（BUG-985）：sanitizeHostPaths 原样泄漏 file:///、UNC 路径与含空格路径尾部 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1075](BUG-1075-mcp-wait-for-status-change-10hz-sync-fs-poll.md) | 0f724974 回归（BUG-954）：waitForStatusChange 每 waiter 10 Hz 同步全盘扫描阻塞事件循环 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1074](BUG-1074-mcp-report-vs-status-readiness-contradiction.md) | getReportView 混用实时磁盘 readinessDetails 与持久化 verified——同份 JSON 自相矛盾且背离 getStatusView | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1073](BUG-1073-mcp-stdio-client-crash-hang-leak.md) | StdioMcpClient 无 JSON try/catch 与 null 防护、子进程崩溃挂死 30s、stdin 未捕获错误且泄漏定时器 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1072](BUG-1072-mcp-resources-bypass-report-not-ready.md) | MCP Resources 直读绕过 REPORT_NOT_READY 门且对 running/failed/aborted 草案不贴未验证横幅 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1071](BUG-1071-mcp-mixed-hitl1-card-auto-answers-first.md) | 混有 research_type 与歧义澄清题的问卡被归为 hitl1_intake 并静默用 options[0] 替用户作答 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1070](BUG-1070-mcp-hitl2-rerun-matcher-negated-description.md) | MCP HITL2 自动补研正则扫否定式 description——错选「定稿（按现稿交付）」执行补研 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1069](BUG-1069-mcp-question-id-untrimmed-duplicate-deadlock.md) | 0f724974 修漏（BUG-966）：含首尾空白的重复 question.id 永久死锁 research_answer(reply_question) | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1068](BUG-1068-mcp-unicode-evidence-id-uri-roundtrip-break.md) | 0f724974 回归：Unicode/空格/#/?/% 证据 ID 未做 URI 编解码导致 resources/read 100% 404 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1067](BUG-1067-protocol-core-and-run-accept-parse-gaps.md) | protocol-core 未遮罩 lensScanOf/取首匹配版本号/等号空白分裂；run-accept 未剥 BOM 且提前跳过审查 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1066](BUG-1066-audit-header-split-slash-breaks-delivery-gate.md) | evidence-audit-core / verdict-audit 用 split("/").pop() 生成标题——尾斜杠/Windows 路径击穿 deliveryGate | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1065](BUG-1065-review-contract-prose-resolved-critical-waiver.md) | review-contract 让散文 "- 尚未 resolved-critical: all（待修）" 清零全部 CRITICAL，且高轮次标题遮蔽旧 CRITICAL | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1064](BUG-1064-review-contract-findings-drop-unicode-evidence.md) | review-contract 与 findings-core 用 ASCII 小写正则提取证据引用——静默丢弃中文/Unicode 与 .MD 卡片 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1063](BUG-1063-path-hygiene-win-forward-slash-and-wrap.md) | path-hygiene 漏检 C:/Users/... 正斜杠路径且把 C:\Users\alice\x.md 包成 drt_x/C:/Users/alice/x.md | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1062](BUG-1062-resolve-contained-path-enoent-symlink-win-abs.md) | resolveContainedPath 在 ENOENT 吞掉 symlink 父目录与悬空 symlink 逃逸，且放行 POSIX 下的 C:/ 路径 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1061](BUG-1061-write-boundary-env-example-case-archived-bypass.md) | write-boundary 与 secrets-untracked 可被 .env.example 后缀、大小写及直接 A 进 notes/archived/ 绕过 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1060](BUG-1060-schema-scan-hygiene-trailing-slash-corrupts-rel.md) | schema-scan hygieneOf 用 bundleDir.length + 1 切相对路径——尾斜杠 drt_foo/ 漏扫且误扫根文件 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1059](BUG-1059-hitl2-row-gate-missing-time-order-and-negation.md) | hitl2RowGate 漏检 reply.time >= ask.time，且 approvalLabelOf 放行 "no finalize"/暂缓/副题串扰 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1058](BUG-1058-node-gate-incomplete-bug897-and-lead-check.md) | hitlAskGate 漏检 isLeadLog，且 BUG-897 (workspaceRoot, slug) 隔离在 4 处门禁漏接 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1057](BUG-1057-hitl-fold-null-data-typeerror.md) | hitl-fold.ts findLastAsk 遇 event.data === null 抛未捕获 TypeError（BUG-926 同类漏网） | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1056](BUG-1056-research-projection-empty-call-id-wedged-hitl.md) | 缺/非串 callId 的 ask_user_question 将 ResearchRunProjection 永久锁死在 hitl_pending | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1055](BUG-1055-runs-catalog-dangling-delivered-receipt.md) | runs-catalog 未核验 delivered.json 声明版本在盘——指向缺失 v2 时错把 v1/草稿标为 delivered | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1054](BUG-1054-runs-view-status-feed-ignore-reopened-at.md) | RunsView 与 useStatusFeed 忽略 reopenedAt !== null——已重开研究的 run 仍显示绿 delivered | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1053](BUG-1053-research-final-tab-cross-doc-html-bleed.md) | ResearchFinalTab 切文档未重置 htmlViews/htmlView/setSigRef/staleFiles，且 watchTargetOf 漏传 htmlName | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1052](BUG-1052-defaults-panel-output-axis-stale-closure.md) | DefaultsPanel output 轴（shape+audience）仍读陈旧闭包——并发修改会覆盖兄弟字段或整轴 unset（BUG-934 漏网） | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1051](BUG-1051-client-observers-ignore-own-session-events.md) | createFollow 丢弃 frame.header 且 ownSessionEventsOf 在 pack/src 零调用——fork/rewind 历史污染全部客户端视图 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1050](BUG-1050-session-stream-store-end-sub-leak.md) | session-stream-store 的 endSub 完结未调 cleanup()——泄漏订阅者、abort 监听与全量 events[] | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1049](BUG-1049-follow-with-clean-end-retry-never-resets.md) | followWithCleanEndRetry 的 cleanEnds 收到健康帧后永不归零——长会话 4 次正常重连即永久失联 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1048](BUG-1048-history-events-after-unsorted-tail-append.md) | historyEventsAfter 将有界快照补回的旧事件 push 到末尾不按 seq 排序——倒置折叠时序 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1047](BUG-1047-research-projection-single-slot-pending-write.md) | research-projection 单槽 pendingWrite 被并发写覆盖——两次写全失败后 slug 仍被污染 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1046](BUG-1046-health-clears-blocked-by-guard-on-auto-turn-start.md) | health.ts 在自动 turn/start 或非人类 user/message 时清空 blockedByGuard | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1045](BUG-1045-citation-linkify-corrupts-urls-and-indented-code.md) | citation-linkify 改写链接 URL 目的地与缩进代码块，拒 foo..bar.md 且呈 O(N²) | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1044](BUG-1044-brief-schema-silent-coercion-and-column-shift.md) | brief-schema 静默强转损坏字段并错移表格列（cells:["x",42,"z"] → ["x","z"]） | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1043](BUG-1043-evidence-matrix-unmasked-gap-and-0indent-yaml.md) | evidence-matrix 未遮罩 # 缺口卡 误删合法卡，且拒绝零缩进 YAML supports 列表 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1042](BUG-1042-run-version-and-plan-index-unmasked-fences.md) | run-version.ts 与 plan-index.ts 未遮罩围栏——代码块内 rerun 声明与 图版本 篡改真实状态 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1041](BUG-1041-run-context-and-final-target-path-divergences.md) | run-context 放行 Windows 绝对路径；finalPathOf/finalPathOfWithin/isFinalAddress 存在四处边界分歧 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1040](BUG-1040-claims-verdicts-stale-r1-on-invalid-r2.md) | decodeClaimsAndVerdicts / mergeVerdictsDocuments 在 r2 损坏时仍沿用 r1 计 supported:1, unverified:0 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1039](BUG-1039-runs-catalog-delivered-with-invalid-readiness.md) | runs-catalog 在 review/readiness.json 损坏（invalid）时仍返回 status: "delivered" | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1038](BUG-1038-classify-hitl-card-finalize-misclassification.md) | classifyHitlCard 在整段 JSON 优先扫 finalize——将含否定/范围问的卡误判为 hitl2_delivery | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1037](BUG-1037-review-readiness-counts-template-heading-bugs.md) | review-readiness 三连缺陷：counts 放行非安全整数、ROUND_HEADING 空模板误判 PASS、Research Type 大小写敏感 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1036](BUG-1036-final-selection-bug992-drift-domain-catalog.md) | domain.ts 与 runs-catalog.ts 仍违背 BUG-992——丢弃合法 readable-v2 且选中孤儿 brief-v3/readable-v3 | 4be352fe（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1035](BUG-1035-method-library-no-unicode-nfc-normalization.md) | 方法库全子系统缺失 Unicode NFC/NFD 归一化——允许 Café(NFC) 与 Cafe\u0301(NFD) 同名共存 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1034](BUG-1034-method-library-coach-draft-overwrites-provenance-legacy.md) | MethodLibraryView coach 草稿合并静默覆盖 locked provenance 并注入只读不可删的 legacyText | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1033](BUG-1033-upsert-collapses-unrelated-fences-skips-update-survivors.md) | upsertMethodEntry 全篇压空行破坏无关围栏块，且 executeUpsertEntry update 路径漏检幸存者守恒 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1032](BUG-1032-is-completed-method-source-run-fenced-phase.md) | isCompletedMethodSourceRun 未遮罩围栏——代码块内 phase: accepted 冒充已验收 run（BUG-932 同类漏网） | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1031](BUG-1031-parse-method-draft-inline-backticks-truncates.md) | parseMethodDraft 用朴素正则匹配围栏——字段内含 ```json 直接截断草稿丢弃后续字段 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1030](BUG-1030-method-library-inline-html-comment-eats-field.md) | 方法字段内行内 HTML 注释被 UI 静默剥除，跨行注释直接吞掉下一字段（verify: null） | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1029](BUG-1029-clear-default-deadlock-comment-strips-provenance.md) | clearDefaultMethodEntry 对注释内 〔默认偏好〕 永久死锁且误删 provenance 括号内标记 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1028](BUG-1028-upsert-method-entry-unmasked-heading-loses-default.md) | upsertMethodEntry 用未遮罩标题重算 isDefault——含 HTML 注释的默认条目更新后静默丢默认/锁死 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1027](BUG-1027-method-library-watch-drop-unlocks-concurrent-write.md) | watchCoach 断流时 resetWatchStream 清空 pendingOperationRef 且不进 operationUnknown——允许并发双写 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1026](BUG-1026-method-library-lock-eisdir-deadlock-fd-leak.md) | withWorkspaceFileLock 遇目录占位锁永久 EISDIR 死锁，writeFileSync 抛错泄漏 fd 并锁死 30s | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1025](BUG-1025-method-library-reclaim-lock-aba-race.md) | tryReclaimStaleLock 无保护抢占 .reclaim 存在 ABA/TOCTOU——可删掉刚建的新活主锁 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1024](BUG-1024-agent-preset-selected-asymmetric-teams-toggle.md) | agent-preset/selected 仅离开 lead 关团队模式，切入 lead 不开启；冷对账跳过后切 lead 的旧会话 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1023](BUG-1023-build-projection-safe-events-drops-end-seed.md) | buildProjectionSafeEvents 丢弃 session/end-seed 并重编号 seq——fork/rewind 投影被清空 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1022](BUG-1022-reconcile-cold-sessions-force-migrates-v4.md) | reconcileColdSessions 未跳过 migration-required 就 write-open——仍强行迁移历史会话到 V4 且缺 liveness 复核 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1021](BUG-1021-doctor-credentials-status-false-green-vs-vendor.md) | doctor/credentials-status 与 vendor credentials-local 严格校验 5 处假绿漂移 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1020](BUG-1020-settings-write-symlink-toctou-lockless.md) | settings.ts writeRestrictedFile 缺 O_NOFOLLOW、quarantineCorrupt 存在 TOCTOU 删新配置、writeSettings 无锁 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1019](BUG-1019-resolve-startup-workspace-drops-env-and-untrimmed.md) | resolveStartupWorkspace 未把调用方 env 传给 workspaceProblem 且未 trim 环境变量路径 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1018](BUG-1018-fetch-fallback-unbounded-dns-and-config-bounds.md) | fetch-fallback DNS 解析无超时/取消边界，抛错与 5xx 分支错误码不一致，Config 缺预算/状态码校验 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1017](BUG-1017-detect-blocked-shell-fp-and-unclosed-script-bypass.md) | detectBlockedShell 误杀含 captcha/ray id 的正常短页，且未闭合 <script> 绕过真实挑战页检测 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1016](BUG-1016-visible-text-of-unclosed-script-redos.md) | visibleTextOf 对重复未闭合 <script>/<style> 标签呈 O(N²) ReDoS 阻塞主线程 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1015](BUG-1015-resolve-fetch-endpoint-missing-scheme-check.md) | resolveFetchEndpoint 漏检 HTTP(S) scheme 与 query/fragment/前导空白（漂移 vendor deepseek-auth） | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1014](BUG-1014-guards-windows-drive-path-incomplete-bug879.md) | BUG-879 修复不全：guards 仍有 6 处用 POSIX isAbsolute() / startsWith("/") 破坏 Windows 盘符路径 | c817efda（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1013](BUG-1013-guards-tool-closed-set-vendor-drift.md) | SANDBOX_ESCALATION_TOOLS 漏 run_code（PTC），WRITE_TOOLS 漏 str_replace_editor（且含不存在的 multiedit） | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1012](BUG-1012-present-guard-accepts-empty-and-stale-readiness.md) | validateSingleBundlePresent 放行空终稿、缺失 review.md 以及无 claims.json 时的过期 round:1 PASS | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1011](BUG-1011-post-execute-ignores-apply-patch-op-status.md) | collectPostExecuteNotices 忽略 apply_patch operations[].status——误检 skipped 文件且部分失败清零熔断 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1010](BUG-1010-workflow-depth-ignores-options-subagent-depth.md) | workflow-depth 守卫漏读 agent.options.subagentDepth——击穿 BUG-878 递归限制 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1009](BUG-1009-post-execute-block-resets-failure-streak.md) | tools/post-execute 返回 { kind: "block" } 时 ToolFailureStreakTracker 反被清零而非计失败 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1008](BUG-1008-own-session-events-slices-first-end-seed.md) | ownSessionEventsOf 在首个 session/end-seed { inherited: true } 处截断——违背 vendor 末位标记契约 | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1007](BUG-1007-scout-analyst-allowed-to-spawn-critic.md) | scout 与 analyst 的 allowedAgentPresets 均含 critic——子代理可绕过 Lead 派发权伪造 review.md/readiness.json | d853401d（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1006](BUG-1006-mcp-sdk-client-null-frame-crash.md) | SdkJsonRpcClient.handleLine 收到合法 JSON 行 null 直接抛未捕获 TypeError 击杀整个 MCP Server | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1005](BUG-1005-secret-scan-symlink-and-bearer-case.md) | secret-scan 交付物/过程文件穿透 symlink 读取宿主文件，且 bearer-token 正则大小写敏感 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1004](BUG-1004-provenance-escape-records-host-read-downgrade.md) | provenanceOf 将越界/无效 local-file 写入 prov.records——读取宿主任意文件并将缺语料降级为 INFO | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1003](BUG-1003-duplicate-json-key-fail-open-non-readiness.md) | readArtifact / domain / brief-schema 未复用 duplicateKeyOf——重复 JSON 键静默 last-wins 绕过 FAIL 判定 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1002](BUG-1002-delivered-receipt-traversal-slug-invalid-version.md) | decodeDeliveredReceipt 与 deliveryFromReceipt 接受 ../etc slug 与负数/小数 present.version | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1001](BUG-1001-workspace-problem-case-insensitive-bypass.md) | workspaceProblem 用大小写敏感 relative()——macOS/Windows 下改大小写即可绕过 HOME/DSH_HOME/packRoot 保护 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-1000](BUG-1000-safe-workspace-file-path-enoent-escape.md) | safeWorkspaceFilePath 在 ENOENT 时跳过 realpath containment——允许 ../ 穿越与 symlink 父目录越界创建文件 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-999](BUG-999-bundle-relative-of-nested-and-drt-workspace.md) | bundleRelativeOf 双重失效——cd drt_demo/review 后击穿 BUG-942，且 drt_* 命名工作区误拦非 bundle 文件 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-998](BUG-998-present-guard-symlink-final-dir-bypass.md) | validatePresentGuard 丢弃原始词法路径——drt_<slug>/final 为目录 symlink 时绕过 present-prereq 交付未审稿 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-997](BUG-997-is-repo-scaffold-path-cd-drt-bypass.md) | isRepoScaffoldPath 用可变 cwd 而非 workspaceRoot——cd drt_<slug> 后写 notes/ 或 docs/ 直接绕过 Critic/Method-Editor 只读守卫 | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-996](BUG-996-mask-markdown-lines-bom-bypass.md) | maskMarkdownLines 未剥离 UTF-8 BOM——围栏/注释/标题行首锚点全失效，review-readiness fail-open | dfbf98dc（2026-12-22 classics 第五轮批） | 2026-12-22 |
| [BUG-995](BUG-995-n19-stage-wakeup-assertion-too-loose.md) | N19 的「阶段跃迁即时唤醒」断言只是 dt<2000ms：删掉 liveStage 唤醒条件，原 24 个测试仍绿（任务 120ms 就结束） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-994](BUG-994-n15-absent-readiness-negative-control-vacuous.md) | N15「非 quick_factual 缺失/损坏 readiness 必须 fail-closed」的测试没有非 quick 的 absent 输入：放行所有 absent 后原 T0 24/24 仍绿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-993](BUG-993-contributing-version-stale.md) | 0.4.22 发布后 CONTRIBUTING.md 仍写 “not part of the 0.4.21 release” | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-992](BUG-992-select-preferred-final-diverges-canonical.md) | selectPreferredFinalFiles 的 >= 规则与 canonical finalTargetOf 相反：有 v2 审计时读到孤儿 readable-v3 而不是拒绝/取 v2 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-991](BUG-991-readiness-round-at-lax-validation.md) | readiness.json 的 round / at 校验过松：round:1e100、2^53 被接受，at:'banana'/'2026-99-99' 被接受并进 MCP readinessDetails | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-990](BUG-990-domain-dts-assertion-conditional-vacuous.md) | core-decoupling 对 ./domain 的 d.ts 闭包断言包在 if (existsSync) 里：lib 是 gitignored，没有 d.ts 时也照样去绿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-989](BUG-989-summary-meta-line-cjk-boundary.md) | 同款 CJK \b：extractExecutiveSummary 的「> 方法：…」中文元信息引用行永不跳过，摘要只剩元信息行 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-988](BUG-988-executive-summary-cjk-heading-regex.md) | extractExecutiveSummary 的中文结论标题永不命中：SUMMARY_SECTION_RE 末尾的 \b 对 CJK 不成立 → 摘要取到正文前言 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-987](BUG-987-mcp-contract-suite-dev-only-no-vendor-trigger.md) | T1–T3 的 mcp-contract 套件是 dev-only 且 mcp.yml 的 paths 无 vendor/dsh——DSH 升 pin 不会触发唯一真消费者契约；docs/testing 也没点名它 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-986](BUG-986-deals-firewall-oracle-copy-diverges.md) | T0 的 deals 写动词防火墙 oracle 是自抄的副本（漏 execute 与紧凑名/前缀规则）——research_execute 会通过 T0，却被真实下游防火墙拦 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-985](BUG-985-status-error-leaks-host-absolute-path.md) | bootstrap 失败的 error.message 经 research_status 泄漏宿主绝对路径（README/AGENTS 却承诺默认隐藏本机路径） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-984](BUG-984-abort-delivered-job-says-resumed.md) | 对已 delivered 的 job 调 research_answer(action='abort')：返回 successful + nextAction「Answer accepted and job ... resumed」 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-983](BUG-983-maxchars-exceeded-by-truncation-note.md) | schema 说 maxChars 是「单次返回字符上限」，实际 content 还在切片后追加 ~218 字的截断尾注：maxChars=256 → content 474 字 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-982](BUG-982-final-artifact-resourceuri-serves-readable.md) | research_report(artifact='final') 的 resourceUri/resource_link 是 /report，但 /report 模板服务的是 readable——链接读到的不是刚返回的审计终稿 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-981](BUG-981-inquire-idempotent-hint-false.md) | research_inquire 的 annotations.idempotentHint=true，但不带可选 idempotencyKey 时同参调用每次都开新 job | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-980](BUG-980-doctor-existence-only-false-green.md) | doctor 的 required 门只做 existsSync：文本文件当 pack-source、目录当 dsh-bin、目录名 .credentials.yaml 都 PASS/exit 0 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-979](BUG-979-doctor-node-version-gate-out-of-range.md) | doctor 的 node-version 只看 major≥24：24.0.0 / 24.22.2 / 25.0.0 都 PASS，但 package engines 是 ^24.22.3 \|\| >=26.13.1 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-978](BUG-978-cli-boolean-equals-flags-ignored.md) | `--http=true` / `--probe-mock=true` / `--fake-runner=true` 被静默忽略（parseArgs 存成字符串，代码用 === true） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-977](BUG-977-close-timer-keeps-event-loop-alive.md) | SdkJsonRpcClient.close() 的 graceMs setTimeout 从不 clear：close 返回后事件循环还被吊 3s（3s→共 6.2s 才 exit） | （2026-12-22 classics 第四轮批） | 2026-12-22 |
| [BUG-976](BUG-976-env-scrub-denylist-leaks-secrets.md) | buildScrubbedChildEnv 是 denylist 而非声明的白名单：DATABASE_URL / SSH_AUTH_SOCK / GOOGLE_APPLICATION_CREDENTIALS / KUBECONFIG 全透传给 SDK worker 子进程 | （2026-12-22 classics 第四轮批） | 2026-12-22 |
