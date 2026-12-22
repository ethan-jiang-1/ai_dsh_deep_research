# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-1134](BUG-1134-export-dist-partial-publish-and-lock-blackbox-gaps.md) | export-dist 打包/清单失败仍覆写 _dist 元数据且误删 .github；session-lock-scan 部分报错 fail-open；dev-blackbox 脱敏漏项 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1133](BUG-1133-fetch-fallback-api-key-validation-and-budget.md) | fetch-fallback 缺 normalizeApiKey trim/CRLF 校验、单次调 3 次 resolve、未约束 totalBudgetMs > localTimeoutMs | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1132](BUG-1132-session-log-fallback-zstd-bomb-and-fake-completed.md) | session-log-fallback 解压 Zstd 无上限可 OOM、turn/end 丢错误并伪造 completed、首行 BOM 丢事件 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1131](BUG-1131-run-dashboard-xss-proto-and-stale-token.md) | run-dashboard HTML 未转义 XSS、javascript: URL、Invalid Date 崩溃、原型 in 污染与过期 web.log token | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1130](BUG-1130-mcp-sdk-and-stdio-client-hang-oom-leak.md) | sdk-client 断管挂死 30 分钟、exit 早于 close、id:null 误判请求、无界缓冲与仅杀直系 PID；stdio-client notify 抛错 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1129](BUG-1129-method-library-lock-finally-mask-and-reclaim-race.md) | method-library-io finally 无保护调 inspectLockFile 吞掉主异常/返回值，.reclaim 抢占仍有并发删新锁窗口 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1128](BUG-1128-run-lock-takeover-race-and-unsafe-release.md) | run-lock 接管两步非原子竞态可双进临界区，releaseRunLock 在 owner.json 短暂不可读时误删他人锁 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1127](BUG-1127-mcp-bootstrap-profile-traversal-and-symlink.md) | bootstrap.ensureSdkProfile 未校验 profileName 路径穿越，cpSync 保留 symlink 直进 dsh --patch；tar 无超时 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1126](BUG-1126-mcp-http-server-body-timeout-close-hardening.md) | http-server 存在 NaN maxBodyBytes 失效上限、Slowloris 无超时、413 连接未关、header 原样透传与 close() 竞态 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1125](BUG-1125-mcp-multiselect-and-smuggled-args.md) | assertSelectedLabelsAllowed 未校验 multiSelect: false，且 use_recommended/abort/JSON 工件静默丢弃多余参数 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1124](BUG-1124-mcp-resources-bypass-report-not-ready.md) | MCP Resources 仍放行 5/7 未就绪工件且无警示横幅（BUG-1072 未闭环） | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1123](BUG-1123-mcp-hitl-mixed-card-and-negated-recommended.md) | hitl-resolver 混合卡仍自动应答敏感澄清子题，且 BUG-1078 残留漏掉 isn't recommended 等否定 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1122](BUG-1122-mcp-hitl-resolver-negation-and-broad-regex.md) | hitl-resolver 否定词遗漏叠加 description 回退与宽泛正则，auto_all 会反向误选定稿/暂缓 | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1121](BUG-1121-mcp-sdk-runner-delivered-bypasses-idle-gates.md) | SdkResearchRunner 在 deliveredPath !== null 时跳过全部 4 道 idle 安全门，FAIL/报错仍标 delivered | e847164b（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1120](BUG-1120-write-boundary-cquote-secrets-vendor-case.md) | pre-commit write-boundary 被 C 转义文件名绕过、漏常见私钥/凭据文件、vendor/dsh 大小写敏感与缺失静默 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1119](BUG-1119-run-accept-receipt-silent-zone-gaps.md) | run-accept/run-receipt 存在未锚定 CRITICAL 正则、--sessions 参数碰撞、裸 readFileSync、漏 BOM；silent-zone 空白/BOM 前导绕过 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1118](BUG-1118-secret-scan-symlink-and-path-hygiene-empty.md) | secret-scan 跟随 final/ symlink 或 ENOTDIR 崩溃；path-hygiene 空语料 exit 0 且漏小写 /users/ | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1117](BUG-1117-schema-scan-case-cross-bundle-prose-bypass.md) | schema-scan-core 忽略小写指令文件名、漏扫 `](../drt_...)`、漏 `file:///Users/...`，且散文误过 readiness 检查 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1116](BUG-1116-provenance-orphan-downgrade-and-raw-json.md) | provenance 孤儿记录将 MAJOR 降级为 INFO、裸 JSON.parse 拒合法 BOM 且放行空/javascript URL | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1115](BUG-1115-evidence-audit-undefined-callid-poison.md) | evidence-audit-core 中 undefined callId 碰撞污染 webChunks，击穿反自证边界 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1114](BUG-1114-verdict-audit-dup-json-backslash-reparse.md) | verdict-audit-core 裸 JSON.parse、claim.evidence 漏防反斜杠与 symlink、raw-reparse 放行重复 ID 与额外撤回字段 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1113](BUG-1113-delivery-gate-and-review-contract-waivers.md) | node-gate-delivery-gate 否定句误豁免 Gate A1；review-contract 存在旧表回退、未遮罩脚注与历史轮豁免 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1112](BUG-1112-node-gate-cross-ws-and-hitl2-question-bypass.md) | 第 5 轮跨工作区漏修 + approvalLabelOf 将「定稿吗？/是否定稿/待定稿/finalize?」误判为批准定稿 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1111](BUG-1111-method-library-tool-skips-composed-preset.md) | method-library-tool.requireAuthorizedSession 漏调 agentPresets.composedPreset(agent.ctx)，与守卫身份判定分裂 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1110](BUG-1110-guards-artifact-owner-misses-question-protocol.md) | artifactOwnerRestriction 未锁定 question.md/protocol.json/delivered.json，worker 可篡改绕过 Critic 与 HITL2 门 | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1109](BUG-1109-guards-post-execute-streak-restore-race.md) | post-execute block 恢复 priorStreakOnSuccess 遇 guard/abort 仍清零、并发下双倍叠加，且漏检 str_replace_editor/multiedit（BUG-1009 未闭环） | 9aecd02e（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1108](BUG-1108-mcp-cross-surface-projection-drift.md) | MCP artifacts/service 与 domain 跨面分裂：summary 取陈旧稿、final symlink 遮蔽旧版、混拼活/持久化态、evidence symlink 报 ok | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1107](BUG-1107-citation-hover-async-retry-race.md) | CitationHoverLayer 缺请求序列号，慢请求 #1 晚于重试 #2 返回时覆写最新预览 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1106](BUG-1106-final-tab-html-blocked-and-cross-session-link.md) | ResearchFinalTab 在 displayed 为空时阻断合法 HTML 视图，且放行跨会话 dsh-resource:// 证据链接 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1105](BUG-1105-claims-audit-view-remount-clobbers-filter.md) | ClaimsAuditView 侧栏重挂时重置 userOverrodeRef 并覆写父组件受控 claimsFilter | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1104](BUG-1104-graph-feed-cross-bundle-stale-plan-diff.md) | useGraphFeed 切换同含 plan/v1.md 的 bundle 时残留旧 snapshotPlan，渲染跨 bundle 伪 planDiff | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1103](BUG-1103-status-feed-dangling-root-final-and-gap-cards.md) | useStatusFeed 对根 final.md 误报 danglingReceipt、将 gap 卡计作 empty，嵌入图忽略 finalMissing | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1102](BUG-1102-header-pill-stale-delivered-leak.md) | ResearchHeaderPill 切换 bundle/损坏回执/删终稿后不清零 diskDelivered，持续亮绿「已交付」 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1101](BUG-1101-runs-catalog-path-only-and-invalid-receipt.md) | scanRunsCatalog 对 path-only 已删终稿仍报 delivered，且将损坏 delivered.json 静默降级为 in_progress（BUG-1055 未闭环） | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1100](BUG-1100-claims-verdicts-sparse-round-and-dup-id.md) | readLatestVerdicts 无 list() 回退遇缺 r2 即 break 丢弃 r3，且同文件重复 claim_id 静默后值覆盖 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1099](BUG-1099-claims-verdicts-stale-r1-on-corrupt-r2.md) | verdicts-r2.json 损坏/截断时 UI 仍显示 r1 绿灯 supported 标签与统计 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1098](BUG-1098-evidence-matrix-hides-empty-cards.md) | foldEvidenceMatrix 存在损坏空卡（emptyCards > 0）仍报 state: ok，QualityRadar 静默隐藏 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1097](BUG-1097-source-tier-breakdown-drops-unknown.md) | sourceTierBreakdownOf 将 unknown 剔出分母，90% 未分级时虚报 100% 一手源 | b3387cfe（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1096](BUG-1096-doctor-patch-regex-and-defaults-cli-delimiters.md) | doctor expectedPackRowsOf 未锚定且吞双引号；defaults 命令仅认空格并允许重复/超大 revision | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1095](BUG-1095-bundle-path-fail-open-and-clean-room-shell.md) | bundle-path realpath 失败 fail-open、..foo 误判越界、clean-room wrapper 未转义 bash 变量 | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1094](BUG-1094-is-fallback-safe-public-host-noncanonical-ipv4.md) | 导出辅助函数 isFallbackSafePublicHost 对非规范 IPv4（0177.0.0.1/127.1/0x7f.0.0.1）返回 true | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1093](BUG-1093-hitl-fold-vs-projection-empty-call-id-split.md) | hitl-fold 将空 callId ask_user_question 判为永久 pending，与 research-projection 分裂（BUG-1056 残留） | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1092](BUG-1092-session-id-allows-encoded-slash.md) | sessionFileOf 与 parseEvidenceAddress 允许 sessionId 内含 %2f/%5c | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1091](BUG-1091-safe-workspace-file-path-dangling-parent-unc.md) | safeWorkspaceFilePath 在 ENOENT 时跳过悬垂父目录 symlink 且放行 Windows UNC / 盘符相对路径（BUG-1000 未闭环） | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1090](BUG-1090-method-library-incomplete-nfc-normalization.md) | method-library 多处漏做 Unicode NFC 归一化，macOS NFD 方法名删/设默认必报 ML_READBACK_MISMATCH（BUG-1033 未闭环） | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1089](BUG-1089-credentials-status-bom-flow-map-backslash.md) | doctor credentials-status 对 BOM 版 version:1 误报 FAIL、漏认 YAML flow map refs、尾反斜杠断引号 | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1088](BUG-1088-doctor-untrimmed-dsh-home-and-workspace.md) | doctor 未 trim DSH_HOME 与 DEEP_RESEARCH_WORKSPACE，与 startup/settings 解析分裂（BUG-1019 未闭环） | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1087](BUG-1087-raw-json-parse-duplicate-key-cluster.md) | pack 与 mcp 多处权威 JSON 解码器仍使用裸 JSON.parse（重复键走私与 revision 1e100） | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1086](BUG-1086-markdown-mask-list-quote-and-tab-fence.md) | markdown-mask 漏遮罩列表内嵌套引用 `- > ``` ` 与 `\t` 缩进续行围栏 | 98c8d645（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1085](BUG-1085-export-handoff-forbidden-regex-bypass.md) | export-handoff 禁入正则漏放 research-workspace/drt_* 与 sessions 直子目录 | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1084](BUG-1084-port-reclaim-cross-repo-sigkill.md) | port-reclaim 忽略 repoRoot/homeDir 跨仓误杀日用 DSH/Node 且缺少 pid > 1 守卫 | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1083](BUG-1083-mcp-abort-vs-reply-race-orphan-worker.md) | MCP abortJob 与 reply_question 竞态导致孤儿 SDK worker 失控且任务永久写死 aborted | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1082](BUG-1082-settings-write-lockless-fallback-aba.md) | writeSettings 锁超时/悬垂锁 symlink 时静默无锁覆写 + ABA 误删新锁（BUG-1020 未闭环） | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1081](BUG-1081-guards-policy-raw-json-parse-bypass.md) | guards/policy.ts 三处裸 JSON.parse 绕过 parseStrictJson（claims.json/protocol.json 重复键走私） | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1080](BUG-1080-guards-dangling-symlink-resolve-collapse.md) | resolvePhysicalAbsolute 对悬垂相对 symlink 调 path.resolve 词法折叠绕过 method-library/defaults 守卫 | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
| [BUG-1079](BUG-1079-evidence-matrix-proto-pollution-crash.md) | foldEvidenceMatrix 原型键污染 JS 内建函数并硬崩溃 | 5d4cde93（2026-12-23 classics 第六轮批） | 2026-12-23 |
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
