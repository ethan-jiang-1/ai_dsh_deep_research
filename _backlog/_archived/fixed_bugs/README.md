# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-1236](BUG-1236-locale-tab-title-freeze.md) | live 切 en 后已打开的终稿页签标题仍「终稿」——只有状态页签的 title 是响应式的 | 2026-12-25 story-e2e-round1 批 | 2026-12-25 |
| [BUG-1237](BUG-1237-cockpit-locale-shortcuts-regex-false-red.md) | cockpit-locale S30 的 Settings 泄漏正则 /Shortcuts/i 误伤通用设置分组「Interaction and shortcuts」→ 恒假红 | 2026-12-25 story-e2e-round1 批 | 2026-12-25 |
| [BUG-1235](BUG-1235-showcase-readiness-contradiction.md) | showcase-home 标杆夹具 readiness.json 自相矛盾（PASS + unverified=1）→ 驾驶舱「审查未定」；C6 补 partial + cheap 守卫 | 2026-12-25 story-e2e-round1 批 | 2026-12-25 |
| [BUG-1198](BUG-1198-extract-fenced-false-closed.md) | extractFencedBlocks 按末行 endsWith 围栏字符误报 closed，截断 body 并让未闭合围栏过门禁 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1197](BUG-1197-markdown-mask-inline-html-in-inline-container.md) | markdown-mask 把 emphasis/strong/link 内的行内 HTML 注释当块级遮罩，整行清空并静默截断 plan 表 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1234](BUG-1234-walk-note-tree-symlinked-class-skipped.md) | walkNoteTree 静默跳过 symlink 的 Note class 目录：note-tree/format/owner/seal 门全看不见其中 Note | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1233](BUG-1233-lint-rule-fingerprint-drops-override-plugins.md) | lint-rule-fingerprint 丢弃 override 级 plugins/jsPlugins：关掉 typescript/unicorn/oxc 插件规则后指纹仍绿、pack-lint 也绿 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1230](BUG-1230-extract-slug-multiedit-edits.md) | extractSlugFromToolArgs 不下探 multiedit args.edits[]：宿主 researchRun 投影忽略全部 multiedit 写入（slug 不绑、交付后不重开） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1219](BUG-1219-waiver-metadata-ledger-route-missing.md) | waiver-metadata.test 未路由到它读取的三本账本：改 type-escape/unknown-cast/redirect 账本时 pre-commit 仍绿 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1218](BUG-1218-json-ratchet-regex-spelling-bypass.md) | JSON 棘轮只认 `JSON.parse` 字面：空白/换行/可选链/方括号/注释/Unicode 转义写法全部漏检（worktree + 索引同源） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1213](BUG-1213-research-projection-reopen-container-denylist.md) | research-projection 的 reopen 容器黑名单只挡 7 个名字，docs/out/tmp/packages/sandbox 写入仍重开已交付 bundle | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1203](BUG-1203-prepush-nice-invalid-env.md) | pre-push 把原始 DR_TEST_NICE 直接交给 renice 并吞错，垃圾值让让路静默失效且不回退 10 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1202](BUG-1202-lint-gomaxprocs-env-bypass.md) | run-lint 的 GOMAXPROCS 被继承的高值/非法值覆盖，tsgolint 线程预算可被环境绕过 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1199](BUG-1199-session-log-symlink-leaf-escape.md) | session-log 的 canonical 日志读者跟随叶日志 symlink 越界读宿主文件（BUG-1175 邻接） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1229](BUG-1229-html-views-comparator-invalid-order.md) | htmlViewNamesOf 比较器对同版本 HTML 视图不是反对称：排序结果/“最新”选择随目录列举顺序漂移，签名违反顺序无关 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1228](BUG-1228-research-header-pill-delivery-effect-loop.md) | ResearchHeaderPill 把每渲染新建的 delivery 对象放进 effect 依赖 → 交付后无限重渲染并反复读 question.md（BUG-1164 回归） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1227](BUG-1227-mcp-sanitize-host-paths-cjk-boundary.md) | sanitizeHostPaths 只认 ASCII 边界：中文标点/汉字紧邻的宿主绝对路径原样泄漏到 research_status | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1226](BUG-1226-mcp-doctor-credentials-parser-drift.md) | mcp doctor 手写凭据解析与 canonical DSH credentials-local 加载链漂移：支持 .env 层被判 FAIL，version:2/重复键/644 文件却被判 OK | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1225](BUG-1225-mcp-option-function-matcher-skips-conflict-filter.md) | optionTextMatches 的 function matcher 分支早返回，跳过 HIGH_RISK_CONFLICT_RE → 「推荐，暂缓确认」选项被自动选中 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1224](BUG-1224-mcp-recommended-negation-bypass.md) | hasRecommendedMarker 把「不推荐（默认项）」「not recommended」「un-recommended」当推荐，HITL1 intake 自动答错选项 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1223](BUG-1223-mcp-evidence-list-id-roundtrip.md) | evidence_list 输出的 evidenceId 回读不到：api.md.md 被削成 api.md，带空格文件名被 trim 后找错文件 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1222](BUG-1222-mcp-hitl-anchor-first-match-ambiguity.md) | hitl-resolver 的 anchor 命中多个选项时取 allowed.find 第一个（多个 finalize/plan 选项被自动选中） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1221](BUG-1221-mcp-whitespace-final-large-masks-older.md) | mcp artifacts 的空白 final 过滤按 4096 字节截断：>4KB 的纯空白 final/v2.md 仍遮蔽旧版并致交付读取 ARTIFACT_NOT_FOUND | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1220](BUG-1220-mcp-research-answer-drops-conflicting-extras.md) | research_answer 工具在 abort/use_recommended 分支静默丢弃 answers/selected/custom，服务层 INVALID_ARGUMENT 守卫不可达 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1232](BUG-1232-run-driver-probe-stale-banner-not-alive.md) | run-driver probe 不检查 channelState().alive：死通道的陈旧 web.log 横幅也被当真，起浏览器探针后 RED exit 1 而非 NOT-RUN exit 2 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1231](BUG-1231-rebuild-guard-readdir-failopen.md) | rebuild-guard 在 sessions 组目录不可读时 fail-open：在飞回合被隐藏，自愈重建放行（会截断在写日志尾） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1207](BUG-1207-run-lock-pid-reuse-stale.md) | run-lock 陈旧判定仅 kill(pid,0)：死属主 pid 被无关活进程复用时锁永久不可接管且误报「另一实例在跑」 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1206](BUG-1206-client-load-stale-port-reclaim.md) | client-load 外层 boot catch 对从未使用的初始 PORT 调 reclaimPort——可能 SIGKILL 无关 DSH web | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1205](BUG-1205-process-group-undefined-pid-unconfirmed.md) | stopProcessGroup 对从未 spawn 成功（pid undefined）的 child 报「无法确认」，把普通 spawn 失败误判为清理未确认并永久留锁 | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1204](BUG-1204-replay-lifecycle-orphan-stop-window.md) | replay-lifecycle 在清理孤儿期间把 canStartScene/mustRetainLock 报成安全并可 attach 新 child | 2026-12-25 classics 第八轮批 | 2026-12-25 |
| [BUG-1200](BUG-1200-port-reclaim-final-lsof-null-success.md) | reclaimPort 收尾最后一次 listenersOn 返回 null（lsof 不可读）时静默当端口已释放（BUG-1195 邻接） | 2026-12-25 classics 第八轮批 | 2026-12-25 |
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
