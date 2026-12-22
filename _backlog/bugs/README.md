# bugs/ · 活跃缺陷卡

> 一文件一张卡：`BUG-<编号>-<slug>.md`（编号十进制不补零，3–5 位；999 之后直接 1000，无三位上限——机检闭集 = `BUG-\d{3,5}`）。修完 `git mv` 到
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

2026-12-21 第三轮 classics 探索批（BUG-910–BUG-944，35 张，建卡原貌）：contract 26 · audit 6 · toolchain 3 · runtime / e2e / gate 0。

2026-12-22 第四轮 classics 探索批（BUG-945–BUG-995，51 张，建卡原貌）：contract 39 · audit 10 · toolchain 2 · runtime / e2e / gate 0。

2026-12-22 第五轮 classics 探索批（post-MCP-V2，BUG-996–BUG-1078，83 张，建卡原貌）：contract 67 · audit 15 · toolchain 1 · runtime / e2e / gate 0。

## 活跃列表

（2026-12-22 classics 第四轮探索：BUG-945–BUG-995 共 51 张〔P1×32 + P2×19〕；来源 contract 39 / audit 10 / toolchain 2；已修入库 51 张：945–995；余 0 张活跃，用户 2026-12-22 直派全面修复。）

（2026-12-20 第一轮 classics 探索批：BUG-856–BUG-888 共 33 张〔P0×11 + P1×22〕；来源 contract 19 / audit 9 / toolchain 5。已修入库 33 张：856–888；余 0 张活跃，用户 2026-12-20 直派全面修复。）

（2026-12-21 classics 第三轮探索：BUG-910–BUG-944 共 35 张〔P1×16 + P2×19〕；来源 contract 26 / audit 6 / toolchain 3；已修入库 35 张：910–944；余 0 张活跃，用户 2026-12-21 直派全面修复。）

（2026-12-22 classics 第五轮探索〔post-MCP-V2 全仓深度扫描，C1–C8〕：BUG-996–BUG-1078 共 83 张〔P0×11 + P1×72〕；来源 contract 67 / audit 15 / toolchain 1；**83 张活跃排查中，只报不修**。）

| 编号 | 严重级 | 来源 | 标题 | 状态 |
|---|---|---|---|---|
| [996](BUG-996-mask-markdown-lines-bom-bypass.md) | P0 | contract | maskMarkdownLines 未剥离 UTF-8 BOM——围栏/注释/标题行首锚点全失效，review-readiness fail-open | 排查中 |
| [997](BUG-997-is-repo-scaffold-path-cd-drt-bypass.md) | P0 | contract | isRepoScaffoldPath 用可变 cwd 而非 workspaceRoot——cd drt_<slug> 后写 notes/ 或 docs/ 直接绕过 Critic/Method-Editor 只读守卫 | 排查中 |
| [998](BUG-998-present-guard-symlink-final-dir-bypass.md) | P0 | contract | validatePresentGuard 丢弃原始词法路径——drt_<slug>/final 为目录 symlink 时绕过 present-prereq 交付未审稿 | 排查中 |
| [999](BUG-999-bundle-relative-of-nested-and-drt-workspace.md) | P0 | contract | bundleRelativeOf 双重失效——cd drt_demo/review 后击穿 BUG-942，且 drt_* 命名工作区误拦非 bundle 文件 | 排查中 |
| [1000](BUG-1000-safe-workspace-file-path-enoent-escape.md) | P0 | contract | safeWorkspaceFilePath 在 ENOENT 时跳过 realpath containment——允许 ../ 穿越与 symlink 父目录越界创建文件 | 排查中 |
| [1001](BUG-1001-workspace-problem-case-insensitive-bypass.md) | P0 | contract | workspaceProblem 用大小写敏感 relative()——macOS/Windows 下改大小写即可绕过 HOME/DSH_HOME/packRoot 保护 | 排查中 |
| [1002](BUG-1002-delivered-receipt-traversal-slug-invalid-version.md) | P0 | contract | decodeDeliveredReceipt 与 deliveryFromReceipt 接受 ../etc slug 与负数/小数 present.version | 排查中 |
| [1003](BUG-1003-duplicate-json-key-fail-open-non-readiness.md) | P0 | contract | readArtifact / domain / brief-schema 未复用 duplicateKeyOf——重复 JSON 键静默 last-wins 绕过 FAIL 判定 | 排查中 |
| [1004](BUG-1004-provenance-escape-records-host-read-downgrade.md) | P0 | contract | provenanceOf 将越界/无效 local-file 写入 prov.records——读取宿主任意文件并将缺语料降级为 INFO | 排查中 |
| [1005](BUG-1005-secret-scan-symlink-and-bearer-case.md) | P0 | contract | secret-scan 交付物/过程文件穿透 symlink 读取宿主文件，且 bearer-token 正则大小写敏感 | 排查中 |
| [1006](BUG-1006-mcp-sdk-client-null-frame-crash.md) | P0 | contract | SdkJsonRpcClient.handleLine 收到合法 JSON 行 null 直接抛未捕获 TypeError 击杀整个 MCP Server | 排查中 |
| [1007](BUG-1007-scout-analyst-allowed-to-spawn-critic.md) | P1 | audit | scout 与 analyst 的 allowedAgentPresets 均含 critic——子代理可绕过 Lead 派发权伪造 review.md/readiness.json | 排查中 |
| [1008](BUG-1008-own-session-events-slices-first-end-seed.md) | P1 | contract | ownSessionEventsOf 在首个 session/end-seed { inherited: true } 处截断——违背 vendor 末位标记契约 | 排查中 |
| [1009](BUG-1009-post-execute-block-resets-failure-streak.md) | P1 | contract | tools/post-execute 返回 { kind: "block" } 时 ToolFailureStreakTracker 反被清零而非计失败 | 排查中 |
| [1010](BUG-1010-workflow-depth-ignores-options-subagent-depth.md) | P1 | contract | workflow-depth 守卫漏读 agent.options.subagentDepth——击穿 BUG-878 递归限制 | 排查中 |
| [1011](BUG-1011-post-execute-ignores-apply-patch-op-status.md) | P1 | contract | collectPostExecuteNotices 忽略 apply_patch operations[].status——误检 skipped 文件且部分失败清零熔断 | 排查中 |
| [1012](BUG-1012-present-guard-accepts-empty-and-stale-readiness.md) | P1 | contract | validateSingleBundlePresent 放行空终稿、缺失 review.md 以及无 claims.json 时的过期 round:1 PASS | 排查中 |
| [1013](BUG-1013-guards-tool-closed-set-vendor-drift.md) | P1 | contract | SANDBOX_ESCALATION_TOOLS 漏 run_code（PTC），WRITE_TOOLS 漏 str_replace_editor（且含不存在的 multiedit） | 排查中 |
| [1014](BUG-1014-guards-windows-drive-path-incomplete-bug879.md) | P1 | contract | BUG-879 修复不全：guards 仍有 6 处用 POSIX isAbsolute() / startsWith("/") 破坏 Windows 盘符路径 | 排查中 |
| [1015](BUG-1015-resolve-fetch-endpoint-missing-scheme-check.md) | P1 | contract | resolveFetchEndpoint 漏检 HTTP(S) scheme 与 query/fragment/前导空白（漂移 vendor deepseek-auth） | 排查中 |
| [1016](BUG-1016-visible-text-of-unclosed-script-redos.md) | P1 | contract | visibleTextOf 对重复未闭合 <script>/<style> 标签呈 O(N²) ReDoS 阻塞主线程 | 排查中 |
| [1017](BUG-1017-detect-blocked-shell-fp-and-unclosed-script-bypass.md) | P1 | contract | detectBlockedShell 误杀含 captcha/ray id 的正常短页，且未闭合 <script> 绕过真实挑战页检测 | 排查中 |
| [1018](BUG-1018-fetch-fallback-unbounded-dns-and-config-bounds.md) | P1 | contract | fetch-fallback DNS 解析无超时/取消边界，抛错与 5xx 分支错误码不一致，Config 缺预算/状态码校验 | 排查中 |
| [1019](BUG-1019-resolve-startup-workspace-drops-env-and-untrimmed.md) | P1 | contract | resolveStartupWorkspace 未把调用方 env 传给 workspaceProblem 且未 trim 环境变量路径 | 排查中 |
| [1020](BUG-1020-settings-write-symlink-toctou-lockless.md) | P1 | contract | settings.ts writeRestrictedFile 缺 O_NOFOLLOW、quarantineCorrupt 存在 TOCTOU 删新配置、writeSettings 无锁 | 排查中 |
| [1021](BUG-1021-doctor-credentials-status-false-green-vs-vendor.md) | P1 | contract | doctor/credentials-status 与 vendor credentials-local 严格校验 5 处假绿漂移 | 排查中 |
| [1022](BUG-1022-reconcile-cold-sessions-force-migrates-v4.md) | P1 | audit | reconcileColdSessions 未跳过 migration-required 就 write-open——仍强行迁移历史会话到 V4 且缺 liveness 复核 | 排查中 |
| [1023](BUG-1023-build-projection-safe-events-drops-end-seed.md) | P1 | contract | buildProjectionSafeEvents 丢弃 session/end-seed 并重编号 seq——fork/rewind 投影被清空 | 排查中 |
| [1024](BUG-1024-agent-preset-selected-asymmetric-teams-toggle.md) | P1 | audit | agent-preset/selected 仅离开 lead 关团队模式，切入 lead 不开启；冷对账跳过后切 lead 的旧会话 | 排查中 |
| [1025](BUG-1025-method-library-reclaim-lock-aba-race.md) | P1 | contract | tryReclaimStaleLock 无保护抢占 .reclaim 存在 ABA/TOCTOU——可删掉刚建的新活主锁 | 排查中 |
| [1026](BUG-1026-method-library-lock-eisdir-deadlock-fd-leak.md) | P1 | contract | withWorkspaceFileLock 遇目录占位锁永久 EISDIR 死锁，writeFileSync 抛错泄漏 fd 并锁死 30s | 排查中 |
| [1027](BUG-1027-method-library-watch-drop-unlocks-concurrent-write.md) | P1 | contract | watchCoach 断流时 resetWatchStream 清空 pendingOperationRef 且不进 operationUnknown——允许并发双写 | 排查中 |
| [1028](BUG-1028-upsert-method-entry-unmasked-heading-loses-default.md) | P1 | contract | upsertMethodEntry 用未遮罩标题重算 isDefault——含 HTML 注释的默认条目更新后静默丢默认/锁死 | 排查中 |
| [1029](BUG-1029-clear-default-deadlock-comment-strips-provenance.md) | P1 | contract | clearDefaultMethodEntry 对注释内 〔默认偏好〕 永久死锁且误删 provenance 括号内标记 | 排查中 |
| [1030](BUG-1030-method-library-inline-html-comment-eats-field.md) | P1 | contract | 方法字段内行内 HTML 注释被 UI 静默剥除，跨行注释直接吞掉下一字段（verify: null） | 排查中 |
| [1031](BUG-1031-parse-method-draft-inline-backticks-truncates.md) | P1 | contract | parseMethodDraft 用朴素正则匹配围栏——字段内含 ```json 直接截断草稿丢弃后续字段 | 排查中 |
| [1032](BUG-1032-is-completed-method-source-run-fenced-phase.md) | P1 | contract | isCompletedMethodSourceRun 未遮罩围栏——代码块内 phase: accepted 冒充已验收 run（BUG-932 同类漏网） | 排查中 |
| [1033](BUG-1033-upsert-collapses-unrelated-fences-skips-update-survivors.md) | P1 | contract | upsertMethodEntry 全篇压空行破坏无关围栏块，且 executeUpsertEntry update 路径漏检幸存者守恒 | 排查中 |
| [1034](BUG-1034-method-library-coach-draft-overwrites-provenance-legacy.md) | P1 | audit | MethodLibraryView coach 草稿合并静默覆盖 locked provenance 并注入只读不可删的 legacyText | 排查中 |
| [1035](BUG-1035-method-library-no-unicode-nfc-normalization.md) | P1 | contract | 方法库全子系统缺失 Unicode NFC/NFD 归一化——允许 Café(NFC) 与 Cafe\u0301(NFD) 同名共存 | 排查中 |
| [1036](BUG-1036-final-selection-bug992-drift-domain-catalog.md) | P1 | contract | domain.ts 与 runs-catalog.ts 仍违背 BUG-992——丢弃合法 readable-v2 且选中孤儿 brief-v3/readable-v3 | 排查中 |
| [1037](BUG-1037-review-readiness-counts-template-heading-bugs.md) | P1 | contract | review-readiness 三连缺陷：counts 放行非安全整数、ROUND_HEADING 空模板误判 PASS、Research Type 大小写敏感 | 排查中 |
| [1038](BUG-1038-classify-hitl-card-finalize-misclassification.md) | P1 | contract | classifyHitlCard 在整段 JSON 优先扫 finalize——将含否定/范围问的卡误判为 hitl2_delivery | 排查中 |
| [1039](BUG-1039-runs-catalog-delivered-with-invalid-readiness.md) | P1 | audit | runs-catalog 在 review/readiness.json 损坏（invalid）时仍返回 status: "delivered" | 排查中 |
| [1040](BUG-1040-claims-verdicts-stale-r1-on-invalid-r2.md) | P1 | contract | decodeClaimsAndVerdicts / mergeVerdictsDocuments 在 r2 损坏时仍沿用 r1 计 supported:1, unverified:0 | 排查中 |
| [1041](BUG-1041-run-context-and-final-target-path-divergences.md) | P1 | contract | run-context 放行 Windows 绝对路径；finalPathOf/finalPathOfWithin/isFinalAddress 存在四处边界分歧 | 排查中 |
| [1042](BUG-1042-run-version-and-plan-index-unmasked-fences.md) | P1 | contract | run-version.ts 与 plan-index.ts 未遮罩围栏——代码块内 rerun 声明与 图版本 篡改真实状态 | 排查中 |
| [1043](BUG-1043-evidence-matrix-unmasked-gap-and-0indent-yaml.md) | P1 | contract | evidence-matrix 未遮罩 # 缺口卡 误删合法卡，且拒绝零缩进 YAML supports 列表 | 排查中 |
| [1044](BUG-1044-brief-schema-silent-coercion-and-column-shift.md) | P1 | contract | brief-schema 静默强转损坏字段并错移表格列（cells:["x",42,"z"] → ["x","z"]） | 排查中 |
| [1045](BUG-1045-citation-linkify-corrupts-urls-and-indented-code.md) | P1 | contract | citation-linkify 改写链接 URL 目的地与缩进代码块，拒 foo..bar.md 且呈 O(N²) | 排查中 |
| [1046](BUG-1046-health-clears-blocked-by-guard-on-auto-turn-start.md) | P1 | contract | health.ts 在自动 turn/start 或非人类 user/message 时清空 blockedByGuard | 排查中 |
| [1047](BUG-1047-research-projection-single-slot-pending-write.md) | P1 | contract | research-projection 单槽 pendingWrite 被并发写覆盖——两次写全失败后 slug 仍被污染 | 排查中 |
| [1048](BUG-1048-history-events-after-unsorted-tail-append.md) | P1 | contract | historyEventsAfter 将有界快照补回的旧事件 push 到末尾不按 seq 排序——倒置折叠时序 | 排查中 |
| [1049](BUG-1049-follow-with-clean-end-retry-never-resets.md) | P1 | contract | followWithCleanEndRetry 的 cleanEnds 收到健康帧后永不归零——长会话 4 次正常重连即永久失联 | 排查中 |
| [1050](BUG-1050-session-stream-store-end-sub-leak.md) | P1 | contract | session-stream-store 的 endSub 完结未调 cleanup()——泄漏订阅者、abort 监听与全量 events[] | 排查中 |
| [1051](BUG-1051-client-observers-ignore-own-session-events.md) | P1 | audit | createFollow 丢弃 frame.header 且 ownSessionEventsOf 在 pack/src 零调用——fork/rewind 历史污染全部客户端视图 | 排查中 |
| [1052](BUG-1052-defaults-panel-output-axis-stale-closure.md) | P1 | contract | DefaultsPanel output 轴（shape+audience）仍读陈旧闭包——并发修改会覆盖兄弟字段或整轴 unset（BUG-934 漏网） | 排查中 |
| [1053](BUG-1053-research-final-tab-cross-doc-html-bleed.md) | P1 | audit | ResearchFinalTab 切文档未重置 htmlViews/htmlView/setSigRef/staleFiles，且 watchTargetOf 漏传 htmlName | 排查中 |
| [1054](BUG-1054-runs-view-status-feed-ignore-reopened-at.md) | P1 | audit | RunsView 与 useStatusFeed 忽略 reopenedAt !== null——已重开研究的 run 仍显示绿 delivered | 排查中 |
| [1055](BUG-1055-runs-catalog-dangling-delivered-receipt.md) | P1 | audit | runs-catalog 未核验 delivered.json 声明版本在盘——指向缺失 v2 时错把 v1/草稿标为 delivered | 排查中 |
| [1056](BUG-1056-research-projection-empty-call-id-wedged-hitl.md) | P1 | contract | 缺/非串 callId 的 ask_user_question 将 ResearchRunProjection 永久锁死在 hitl_pending | 排查中 |
| [1057](BUG-1057-hitl-fold-null-data-typeerror.md) | P1 | contract | hitl-fold.ts findLastAsk 遇 event.data === null 抛未捕获 TypeError（BUG-926 同类漏网） | 排查中 |
| [1058](BUG-1058-node-gate-incomplete-bug897-and-lead-check.md) | P1 | audit | hitlAskGate 漏检 isLeadLog，且 BUG-897 (workspaceRoot, slug) 隔离在 4 处门禁漏接 | 排查中 |
| [1059](BUG-1059-hitl2-row-gate-missing-time-order-and-negation.md) | P1 | contract | hitl2RowGate 漏检 reply.time >= ask.time，且 approvalLabelOf 放行 "no finalize"/暂缓/副题串扰 | 排查中 |
| [1060](BUG-1060-schema-scan-hygiene-trailing-slash-corrupts-rel.md) | P1 | contract | schema-scan hygieneOf 用 bundleDir.length + 1 切相对路径——尾斜杠 drt_foo/ 漏扫且误扫根文件 | 排查中 |
| [1061](BUG-1061-write-boundary-env-example-case-archived-bypass.md) | P1 | toolchain | write-boundary 与 secrets-untracked 可被 .env.example 后缀、大小写及直接 A 进 notes/archived/ 绕过 | 排查中 |
| [1062](BUG-1062-resolve-contained-path-enoent-symlink-win-abs.md) | P1 | contract | resolveContainedPath 在 ENOENT 吞掉 symlink 父目录与悬空 symlink 逃逸，且放行 POSIX 下的 C:/ 路径 | 排查中 |
| [1063](BUG-1063-path-hygiene-win-forward-slash-and-wrap.md) | P1 | contract | path-hygiene 漏检 C:/Users/... 正斜杠路径且把 C:\Users\alice\x.md 包成 drt_x/C:/Users/alice/x.md | 排查中 |
| [1064](BUG-1064-review-contract-findings-drop-unicode-evidence.md) | P1 | contract | review-contract 与 findings-core 用 ASCII 小写正则提取证据引用——静默丢弃中文/Unicode 与 .MD 卡片 | 排查中 |
| [1065](BUG-1065-review-contract-prose-resolved-critical-waiver.md) | P1 | contract | review-contract 让散文 "- 尚未 resolved-critical: all（待修）" 清零全部 CRITICAL，且高轮次标题遮蔽旧 CRITICAL | 排查中 |
| [1066](BUG-1066-audit-header-split-slash-breaks-delivery-gate.md) | P1 | contract | evidence-audit-core / verdict-audit 用 split("/").pop() 生成标题——尾斜杠/Windows 路径击穿 deliveryGate | 排查中 |
| [1067](BUG-1067-protocol-core-and-run-accept-parse-gaps.md) | P1 | contract | protocol-core 未遮罩 lensScanOf/取首匹配版本号/等号空白分裂；run-accept 未剥 BOM 且提前跳过审查 | 排查中 |
| [1068](BUG-1068-mcp-unicode-evidence-id-uri-roundtrip-break.md) | P1 | contract | 0f724974 回归：Unicode/空格/#/?/% 证据 ID 未做 URI 编解码导致 resources/read 100% 404 | 排查中 |
| [1069](BUG-1069-mcp-question-id-untrimmed-duplicate-deadlock.md) | P1 | contract | 0f724974 修漏（BUG-966）：含首尾空白的重复 question.id 永久死锁 research_answer(reply_question) | 排查中 |
| [1070](BUG-1070-mcp-hitl2-rerun-matcher-negated-description.md) | P1 | contract | MCP HITL2 自动补研正则扫否定式 description——错选「定稿（按现稿交付）」执行补研 | 排查中 |
| [1071](BUG-1071-mcp-mixed-hitl1-card-auto-answers-first.md) | P1 | contract | 混有 research_type 与歧义澄清题的问卡被归为 hitl1_intake 并静默用 options[0] 替用户作答 | 排查中 |
| [1072](BUG-1072-mcp-resources-bypass-report-not-ready.md) | P1 | audit | MCP Resources 直读绕过 REPORT_NOT_READY 门且对 running/failed/aborted 草案不贴未验证横幅 | 排查中 |
| [1073](BUG-1073-mcp-stdio-client-crash-hang-leak.md) | P1 | audit | StdioMcpClient 无 JSON try/catch 与 null 防护、子进程崩溃挂死 30s、stdin 未捕获错误且泄漏定时器 | 排查中 |
| [1074](BUG-1074-mcp-report-vs-status-readiness-contradiction.md) | P1 | audit | getReportView 混用实时磁盘 readinessDetails 与持久化 verified——同份 JSON 自相矛盾且背离 getStatusView | 排查中 |
| [1075](BUG-1075-mcp-wait-for-status-change-10hz-sync-fs-poll.md) | P1 | audit | 0f724974 回归（BUG-954）：waitForStatusChange 每 waiter 10 Hz 同步全盘扫描阻塞事件循环 | 排查中 |
| [1076](BUG-1076-mcp-sanitize-host-paths-leaks-file-unc-spaces.md) | P1 | contract | 0f724974 修漏（BUG-985）：sanitizeHostPaths 原样泄漏 file:///、UNC 路径与含空格路径尾部 | 排查中 |
| [1077](BUG-1077-mcp-load-persisted-jobs-trusts-jobid-workspace.md) | P1 | audit | loadPersistedJobs 轻信 job.json 的 jobId 与 workspaceDir——可覆写兄弟任务或越界读宿主目录 | 排查中 |
| [1078](BUG-1078-mcp-has-recommended-marker-negation-bypass.md) | P1 | contract | 0f724974 修漏（BUG-965）：hasRecommendedMarker 被 "not the default" / "不是推荐" / "unrecommended" 绕过 | 排查中 |

（2026-12-21 classics 第二轮探索：BUG-889–BUG-909 共 21 张〔P1×21〕；来源 contract 15 / audit 3 / toolchain 3。已修入库 21 张：889–909（含 BUG-907 复核证伪——无产品代码变更，补反证守卫）；余 0 张活跃，用户 2026-12-21 直派全面修复。）

（2026-12-16 DSH 0.3.0 升级探索批：`BUG-813/814/822–824/827–829/832–833/847–848/850–855` 共 18 张〔P0×1 + P1×14 + P2×3〕**全部修复归档**。）

（2026-12-13 第七轮探索批：`BUG-789`–`BUG-812` 共 24 张 P0/P1；W1–W13 已收 789–794/796–801/803–812，全部 24 张已归档；待 W14 全量收尾——覆盖 Stored XSS、V4 标题落盘、路径守卫、隔离索引门禁、`fetch-fallback` 外泄、客户端状态机与 `run-gates`/`channel`/仓库门禁。）


（2026-12-13 第六轮探索批：`BUG-773`–`BUG-788` 共 16 张 P0/P1 **全部修复归档**；聚焦 Goal A / Goal B / `guards` / `defaults` / `method-library-tool` / `run-gates` / `_backlog` 代谢与入口契约。）

（2026-12-09 第五轮探索批：`BUG-727`–`BUG-767` 共 41 张；**40 张 P0/P1 全部修复归档**；`BUG-748` P2 证据不足挂起，不计入 P1 目标。）

## 最近归档

逐卡索引见 [`_archived/fixed_bugs/README.md`](../_archived/fixed_bugs/README.md)（归档 pool 表按编号倒序；最近一轮的 21 张为 BUG-889–909）。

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

# BUG-<编号>：<一句话标题>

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
