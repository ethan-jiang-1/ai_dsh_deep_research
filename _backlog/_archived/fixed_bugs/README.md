# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-1198](BUG-1198-extract-fenced-false-closed.md) | extractFencedBlocks 按末行 endsWith 围栏字符误报 closed，截断 body 并让未闭合围栏过门禁 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1197](BUG-1197-markdown-mask-inline-html-in-inline-container.md) | markdown-mask 把 emphasis/strong/link 内的行内 HTML 注释当块级遮罩，整行清空并静默截断 plan 表 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1217](BUG-1217-run-accept-repair-no-write-mutates.md) | run-accept --repair --no-write 仍删 acceptance.md、重写 delivered.json 后才 exit 1（只读旗标名不副实） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1216](BUG-1216-run-accept-sessions-missing-value.md) | run-accept 的 --sessions 缺值时静默回退 $DSH_HOME/sessions，用错语料做验收（无 exit 2） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1215](BUG-1215-protocol-decisions-version-newest-on-top.md) | §Decisions 模板「最新在上」但 decisionsProtocolVersionOf 取最后一条：合法 v2 协议修订一律 protocol-audit 红 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1214](BUG-1214-review-readiness-backtick-scanner-quadratic.md) | review-readiness 的「线性」反引号扫描器实际 O(N²)：不同长度反引号 run 321KB 需 ~9.4s，整条 verdictAnalysisOf ~38s | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1212](BUG-1212-delivery-gate-escalation-negation-overmatch.md) | deliveryGate 新否定正则过度匹配：真升级声明带「尚未解决/未经确认/不得不」被误判为否定而假红 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1211](BUG-1211-protocol-audit-evidence-waiver-mention.md) | protocol-audit 的 evidence_threshold 豁免仍被普通提及带过（仅引用/不允许豁免/禁止对…豁免） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1210](BUG-1210-review-contract-partial-critical-waiver.md) | review-contract 的 resolved-critical 括号否定漏掉「部分/拟」，部分修复仍全量豁免 CRITICAL | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1209](BUG-1209-review-contract-round-heading-variants.md) | review-contract 的轮次标题正则漏掉「第2轮（复审）/：终局/终局审查」，回退整篇致第1轮覆盖表夺权 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1208](BUG-1208-review-readiness-double-backtick-parenthetical.md) | review-readiness 仍把带短尾注的双反引号代码引用当终局判定（BUG-1153 邻接） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1201](BUG-1201-bundle-date-sanity-nested-symlink-dir.md) | bundle-date-sanity 静默跳过 evidence 下 symlink 子目录，未来日期证据逃过日期门（BUG-1186 邻接） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1196](BUG-1196-write-boundary-archived-notes-case-bypass.md) | write-boundary ARCHIVED_NOTE_RE 区分大小写，macOS 上可用 Notes/Archived/ 绕过冻结守卫 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1195](BUG-1195-listeners-on-lsof-stderr-failopen.md) | port-reclaim listenersOn 与 run-driver listenPids 在 macOS lsof status=1 带报错时 fail-open | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1194](BUG-1194-export-handoff-embeds-secret-repo-url.md) | export-handoff 将含明文 token 的 repoUrl 原样写入 HANDOFF.md 且校验前覆盖 outPath | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1193](BUG-1193-find-session-dir-path-traversal.md) | findSessionDir 未校验 sessionId 允许 ../../../ 逃逸 sessionsRoot 且空串返回分组目录 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1192](BUG-1192-e2e-sandbox-materialize-symlink-escape.md) | e2e-sandbox materializeSymlinks 无 sourceHome 边界校验与环检测可越界复制宿主文件 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1191](BUG-1191-runtime-clean-untitled-empty-session-loss.md) | isUntitledEmptyProjcache 仅凭空标题/缺 metadata 将有效会话判为可删垃圾 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1190](BUG-1190-mirror-sync-path-traversal.md) | mirror-sync 与 boot-run-body.sh sync_mirror 未校验 .. 可向 $PROFDIR 外部写文件 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1189](BUG-1189-md-anchors-urierror-and-md-links-abs.md) | md-anchors 对 #100% 裸调 decodeURIComponent 抛 URIError 崩停 verify（md-links 放行 /etc/hosts） | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1188](BUG-1188-findings-core-overwrite-dup-f01-and-gap-card.md) | findings-core 重复支撑证据行覆盖前者且允许 F1/F01 重号 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1187](BUG-1187-review-contract-r1-fallback-and-resolved-paren.md) | review-contract 尾缀标题回退 r1 覆盖表且 resolved-critical 剥括号放行未决 C1 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1186](BUG-1186-bundle-date-sanity-misses-iso-and-symlink.md) | bundle-date-sanity 仅认纯 YYYY-MM-DD，漏检 ISO 未来时间戳与 symlink 证据卡 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1185](BUG-1185-delivery-gate-escalation-negation-bypass.md) | deliveryGate A1 escalationNoted 扫描全文且漏检「不要按上限升级到裁决」 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1184](BUG-1184-protocol-audit-hash-unanchored-and-delete-downgrade.md) | auditHashOf 缺少行首锚点取首个命中且删除 protocol-audit.md 将历史链降为 warning | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1183](BUG-1183-protocol-audit-final-sections-composite-heading.md) | checkFinalSections 以单个组合标题放行全部 6 项必填章节且空正文返回 PASS | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1182](BUG-1182-protocol-audit-negated-deviation-waives-card.md) | checkEvidenceThreshold 对 deviations[].why 中的否定句（「禁止豁免 e1」）误降级为 warning | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1181](BUG-1181-mcp-reply-question-drops-selected-custom.md) | mcp/service.ts reply_question 在同时传 answers[] 时静默丢弃 selected 与 custom | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1180](BUG-1180-mcp-doctor-yaml-comment-and-dsh-bin-fallback.md) | mcp/doctor.ts 将 # 注释误判为有效密钥、无效 DSH_BIN 静默回退 PATH | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1179](BUG-1179-mcp-stdio-client-oom-string-id-hang.md) | StdioMcpClient 行缓冲无上限、丢弃字符串 JSON-RPC ID 致挂死且 callTool 强转类型 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1178](BUG-1178-mcp-whitespace-final-false-delivered.md) | mcp/artifacts.ts 选定纯空白 final/v2.md 致假交付与读取报 ARTIFACT_NOT_FOUND | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1177](BUG-1177-mcp-claims-symlink-masked-as-absent.md) | mcp/artifacts.ts 将 symlink/不可读的 review/claims.json 静默折叠为 absent | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1176](BUG-1176-doctor-core-double-quote-and-ws-arg.md) | doctor-core evaluateDumpConfig 不认双引号包名且空白 --workspace 遮蔽 env/settings | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1175](BUG-1175-session-log-fallback-symlink-and-oom.md) | session-log-fallback 跟随 symlink 越界读取宿主任意文件且无 raw 体积上限 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1174](BUG-1174-dsh-home-doctor-vs-settings-drift.md) | doctor/dsh-home 与 startup/settings resolveDshHome 漂移（未 trim、HOME=""、相对 .dsh） | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1173](BUG-1173-credentials-status-yaml-flow-scalar-parsegap.md) | credentials-status 手写 YAML 解析存在引号逗号误红、尾随垃圾误绿与多行 flow-map 静默回退 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1172](BUG-1172-guards-owner-misses-nested-verdicts-claims.md) | LEAD_OWNED_DELIVERY_REL_RE 遗漏 review/verdicts/*.json 与 review/claims-*.json | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1171](BUG-1171-guards-is-repo-scaffold-bypass.md) | isRepoScaffoldPath 豁免 docs/content/templates/drt_*/... 与 bundle 根 docs/* 绕过写守卫 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1170](BUG-1170-fetch-fallback-redirect-ssrf-unchecked.md) | fetch-fallback 忽略重定向后 localOutcome.url 的 SSRF 安全校验即发起 API 回退 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1169](BUG-1169-fetch-fallback-visible-text-redos.md) | fetch-fallback/policy.ts visibleTextOf 的 /<[^>]+>/g 存在 O(N²) ReDoS | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1168](BUG-1168-validate-present-same-bundle-symlink-order.md) | validatePresentGuard 优先使用 physicalPaths 导致同 bundle symlink 颠倒首位校验 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1167](BUG-1167-sandbox-escalation-omits-multiedit-strreplace.md) | validateSandboxEscalationGuard 遗漏 multiedit 与 str_replace_editor | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1166](BUG-1166-multiedit-bypasses-pre-execute-write-guards.md) | multiedit 绕过全部五道 pre-execute 写守卫（toolWritePathsOf 未读 args.edits） | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1165](BUG-1165-operation-queue-late-sendcoach-failure-cross-session.md) | useOperationQueue sendCoach 拒绝/抛错分支缺失陈旧守卫致跨会话串写状态 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1164](BUG-1164-root-final-ancestor-slash-final-and-pill-flash.md) | ResearchHeaderPill/useStatusFeed 用绝对路径判 /final/ 误判根交付悬垂且每事件闪清胶囊 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1163](BUG-1163-citation-hover-close-and-cache-reqid-race.md) | CitationHoverLayer closeImmediate 与缓存命中未递增 reqIdRef 致旧文档响应覆盖新卡 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1162](BUG-1162-graph-feed-follow-attempt-reset-abort-loop.md) | useGraphFeed 重置作为 effect 依赖的 followAttempt 导致流恢复成功即自中断 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1161](BUG-1161-session-follow-nontransitive-sort.md) | historyEventsAfter 排序比较器违反严格弱序（非传递）打乱混合事件时序 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1160](BUG-1160-builtin-display-prototype-key-crash.md) | builtin-display.ts 原型键查找导致自定义方法名 toString 抛 TypeError | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1159](BUG-1159-safe-external-url-allows-double-quote.md) | safeExternalUrl 放行含未转义双引号与事件属性的字符串 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1158](BUG-1158-method-cmd-cf-format-chars-drift.md) | parseMethodLibraryCommand 仅做 NFC 未剥离 \p{Cf} 致合法操作 claim 被静默丢弃 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1157](BUG-1157-citation-linkify-dos-escape-backslash.md) | citation-linkify 存在 O(N²) DoS、忽略转义反引号且放行反斜杠路径穿越 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1156](BUG-1156-plan-index-self-dep-wave-prefix-cascade.md) | plan-index 自依赖跳过环检测却在 waveOf 返回 1 导致级联误报 wave-prefix | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1155](BUG-1155-journal-wire-raw-json-and-proto-leak.md) | journal-wire.ts 裸 JSON.parse 允许重复键劫持 HITL 分类且 argValueOf 泄漏原型属性 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1154](BUG-1154-health-false-circuit-open-on-ok-tool-result.md) | health.ts 在 isError:false 的成功 tool/result 正文匹配 Error: 误锁 circuit_open | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1153](BUG-1153-review-readiness-double-backtick-backtrack.md) | review-readiness 行内代码正则在双反引号处回溯泄漏引用态 FAIL 并判 ambiguous | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1152](BUG-1152-belongs-to-write-slug-non-bundle-reopen.md) | belongsToWriteSlug 未排除 notes/drafts 等容器，写草稿误将已交付 run 标为 reopened | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1151](BUG-1151-timed-pending-substring-regex-lock.md) | hitl-fold 与 research-projection 以子串正则匹配 "pending":true 致用户答复永久锁死 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1150](BUG-1150-run-lock-takeover-toctou-and-finally-unlink.md) | run-lock.ts acquireTakeover 非原子创建与 finally 无条件删除 takeoverDir 破坏互斥 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1149](BUG-1149-run-gates-cli-no-review-and-unknown-flags.md) | secret-scan/node-gate/silent-zone 等门禁 CLI 静默吞没拼错旗标并暴露无鉴权 --no-review | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1148](BUG-1148-protocol-audit-dup-json-and-forged-accepted-at.md) | protocol-audit/run-accept 使用裸 JSON.parse 允许重复键且凭未校验 acceptedAt 跳过审计 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1147](BUG-1147-protocol-audit-evidence-threshold-failopen.md) | protocol-audit 在 claims.json 缺失/损坏或关键卡大小写不符时静默禁用 evidence_threshold | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1146](BUG-1146-vendor-links-pnpm-v9-quoted-dead-code.md) | vendor-links 门禁正则未兼容 pnpm v9 单引号键名导致 registry 泄漏校验 100% 死代码 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1145](BUG-1145-mcp-bootstrap-tarball-symlink-stamp-bypass.md) | mcp/bootstrap.ts 未校验 tarball/symlink 并将 evil.patch.yml 符号链接写入 patches[] | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1144](BUG-1144-mcp-hitl-negation-fullwidth-bypass.md) | hitl-resolver 漏检中文否定后缀、后置否定与全角 ＮＯＴ 导致误选反对选项 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1143](BUG-1143-mcp-hitl-mixed-card-plan-and-hitl2.md) | hitl-resolver 在 hitl1_plan 与 hitl2_delivery 缺失混合卡守卫自动代答澄清子题 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1142](BUG-1142-guards-empty-composed-preset-failopen.md) | guards/index.ts resolveAgentPreset 对空串 "" 短路回退链导致守卫全失灵 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1141](BUG-1141-settings-symlink-read-and-chmod-target.md) | startup/settings.ts 跟随 settings.json symlink 读取并 chmod 0600 篡改外部目标权限 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1140](BUG-1140-research-projection-cross-bundle-split-brain.md) | deliverables/presented 在写过 drt_a 后呈现 drt_b 造成跨 bundle 分裂脑 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1139](BUG-1139-delivered-receipt-template-slug-abs-null.md) | decodeDeliveredReceipt 放行 <slug> 与工作区外绝对路径且 sessionFileOf 放行 %00 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1138](BUG-1138-artifact-policy-prototype-key-bypass.md) | artifactPolicyOf 原型键查找绕过 fail-closed 守卫放行空文件 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1137](BUG-1137-markdown-mask-list-tab-stop-width.md) | markdown-mask 列表标记后制表符（-\t）硬编码宽度 4 而非 tab-stop | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1136](BUG-1136-markdown-mask-nested-quote-fence-unclosed.md) | markdown-mask 列表内嵌套引用块围栏（- > ```）永不闭合吞没后续行 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
| [BUG-1135](BUG-1135-method-library-provenance-injection.md) | upsertMethodEntry 未校验 entry.provenance，可注入默认标记与伪造条目 | 2026-12-23 classics 第七轮批 | 2026-12-23 |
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
