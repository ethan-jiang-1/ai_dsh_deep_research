# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-1267](BUG-1267-delivery-claim-verdict-coverage-unenforced.md) | 交付门不核 claim-verdict 覆盖：跳过 review_record_verdicts 仍可 present/freeze | 2026-12-27 审计修复 | 2026-12-27 |
| [BUG-1268](BUG-1268-readiness-legacy-created-date-bypass.md) | readiness v2 legacy 断代信任可编辑 run.md created，日期回拨可跳过 v3 哈希绑定 | 2026-12-27 审计修复 | 2026-12-27 |
| [BUG-1264](BUG-1264-client-readiness-does-not-verify-v3-binding.md) | 驾驶舱不核 v3 哈希：Critic PASS 后 final.md 改 1 字节，客户端仍显示 reviewVerdict=pass（guards/MCP 已经 conflict） | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1266](BUG-1266-unified-zstd-decoder-32mb-cap-breaks-large-sessions.md) | 统一 zstd 解码后 checks 读取面多出 8MiB/帧、32MiB/累计上限：合法的大会话 JSONL.zstd 现在整份 unreadable | 2026-12-27 批 E（开发工具链） | 2026-12-27 |
| [BUG-1265](BUG-1265-dsh-dev-home-relative-base-mismatch.md) | DSH_DEV_HOME 相对路径的解析基准不一致：env.sh 按 shell cwd，run-dsh 的 resolveDshHome 按 repoRoot（且不传 cwd）→ 两个 home | 2026-12-27 批 E（开发工具链） | 2026-12-27 |
| [BUG-1262](BUG-1262-pnpm-dsh-silent-noop-import-meta-main.md) | `pnpm dsh` 被改成动态 import 后静默空跑：退出 0 无任何输出（vendor bin 只在 import.meta.main 下跑 runCli） | 2026-12-27 批 E（开发工具链） | 2026-12-27 |
| [BUG-1261](BUG-1261-exploratory-page-type-missing-screenshot.md) | withExploratorySession 的 ExploratoryPage 类型面缺 screenshot/emulateMedia/reload：所有探索脚本被迫 `as any` | 2026-12-27 批 E（开发工具链） | 2026-12-27 |
| [BUG-1260](BUG-1260-final-inspect-token-not-bumped-on-version-switch.md) | 终稿状态机重构丢了 inspectTokenRef 的每次 load 自增：版本切换时在途证据预览可迟到落到新版「检查器」 | 2026-12-27 批 D（终稿 UI 状态与 print） | 2026-12-27 |
| [BUG-1259](BUG-1259-final-print-tabbody-dead-selector.md) | 终稿 print CSS 里 `[data-sidebar-right-panel] .tabBody` 是 CSS Modules 哈希类名（实际 FIQYxa_tabBody）：死选择器 | 2026-12-27 批 D（终稿 UI 状态与 print） | 2026-12-27 |
| [BUG-1258](BUG-1258-print-nonfinal-pages-blank.md) | print 规则全局生效：非终稿页面（空白首屏 / 普通对话）C·P 打印为 0 字空白页 + body 横向溢出 | 2026-12-27 批 D（终稿 UI 状态与 print） | 2026-12-27 |
| [BUG-1238](BUG-1238-final-deleted-version-dead-end.md) | 终稿页签删除当前选中版本后陷入失败态：重试永远失败、版本切换器消失，无法回到其它可用版本 | 2026-12-27 批 D（终稿 UI 状态与 print） | 2026-12-27 |
| [BUG-1256](BUG-1256-freeze-delivery-three-writes-not-atomic.md) | bundle_freeze_delivery 的「原子冻结」是三次独立 writeWorkspaceFileAtomic，无事务：中途失败留半成品且挡住重试（版本自动取号仍为 1） | 2026-12-27 批 C（bundle_freeze_delivery 完整性） | 2026-12-27 |
| [BUG-1255](BUG-1255-freeze-canonical-pointer-not-first-paragraph.md) | bundle_freeze_delivery 的 canonical 指针替换不锚「首段」且只替第一处：可留下真正首段的 final.md 指针而门 C 仍 PASS | 2026-12-27 批 C（bundle_freeze_delivery 完整性） | 2026-12-27 |
| [BUG-1249](BUG-1249-freeze-delivery-mangles-non-utf8-final.md) | bundle_freeze_delivery 对非 UTF-8 的 final.md：哈希按原始字节、写出用 toString(utf8) 重编码 → 冻结副本与哈希不一致，present 必红 | 2026-12-27 批 C（bundle_freeze_delivery 完整性） | 2026-12-27 |
| [BUG-1248](BUG-1248-freeze-delivery-gate-c-weaker-than-reader-gate.md) | bundle_freeze_delivery 的「门 C」只跑 validateReadableDocument：可成功冻结 readerGate 必 RED 的读者版（坏链接 / brief evidenceRef 缺失） | 2026-12-27 批 C（bundle_freeze_delivery 完整性） | 2026-12-27 |
| [BUG-1263](BUG-1263-mcp-readiness-binding-checks-frozen-final-not-draft.md) | MCP 的 v3 readiness 哈希校验对象接错：签的是 final.md，MCP 却校验最新 final/vN.md → rerun（v2）时假 conflict | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1257](BUG-1257-record-verdicts-missing-lead-boundslugs-check.md) | review_record_verdicts 没验 parent Lead 的 boundSlugs 含本 bundle：写出的 verdicts 被 audit 的 session-owner 判红（跨 bundle Critic 可重放） | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1254](BUG-1254-review-submit-readiness-no-terminal-verdict.md) | review_submit_readiness 允许 review.md 完全没有终局判定行，也照样写 PASS 声明（「声明为准」把散文核对架空） | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1253](BUG-1253-record-verdicts-miss-rechecked-urls-rule.md) | review_record_verdicts 的成功自检漏掉 audit 的 rechecked_urls 规则：带 URL 的 supported 裁决无 rechecked_urls → 工具成功、audit 立即红 | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1252](BUG-1252-record-verdicts-empty-batch-accepted.md) | review_record_verdicts 接受空裁决批次（raw="[]"）：total=0 也成功落盘，与 «每批至少一条裁决» 的参数描述矛盾 | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1251](BUG-1251-record-verdicts-duplicate-claim-double-counts.md) | review_record_verdicts 接受同一 claim_id 跨批重复（同值）：total / counts 翻倍，且校验全绿 | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1250](BUG-1250-record-verdicts-cross-round-child-reuse.md) | review_record_verdicts 允许跨轮复用同一 Critic child 会话：写出不可覆写的 verdicts-r2.json，audit 立即 not-verbatim（轮次坏掉无法修） | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1239](BUG-1239-present-guard-readiness-v2-no-epoch-exemption.md) | present 守卫对历史 v2 PASS 无断代豁免：pre-contract 的 bundle 被拒，与门 A / hitl-answer 的 PRE-CONTRACT 口径冲突 | 2026-12-27 批 B（readiness/verdicts 判据同源） | 2026-12-27 |
| [BUG-1247](BUG-1247-ask-guard-rejected-write-becomes-binding.md) | HITL2 写绑定取「最后一条 tool/call」而不看是否被拒/失败：一次被守卫拒掉的写会改掉绑定 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1246](BUG-1246-readiness-target-any-cwd-review-readiness.md) | isReadinessDeclarationTarget 兜底过宽：任何 cwd 下的 review/readiness.json（非 bundle 也）都被判为「禁裸写」 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1245](BUG-1245-ask-guard-quick-factual-ambiguous-unreachable.md) | HITL2 守卫多 bundle fail-closed 抢在 quick_factual 豁免之前：fail-closed 场景下豁免不可达，与注释 «显式不拦截» 矛盾 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1244](BUG-1244-ask-guard-empty-review-counts-as-reviewed.md) | HITL2 守卫的 review 工件只查 existsSync：0 字节 review.md 或 {} readiness.json 也算「已审查」 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1243](BUG-1243-ask-guard-fork-inherited-write-binding.md) | fork/rewind 继承前缀未过滤：父会话的最后一次写被当成本会话写绑定 → HITL2 查错 bundle | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1242](BUG-1242-extract-slug-ancestor-drt-segment.md) | extractSlugFromToolArgs 取祖先 drt_* 段当 slug：绝对路径写永远绑定错地方，多 bundle 下 HITL2 永远 ambiguous | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1241](BUG-1241-ask-guard-symlink-bundle-skipped.md) | HITL2 守卫的 listDrtBundlesSync 过滤掉符号链接 bundle：写绑定丢失 → 查错 bundle 或直接漏审放行 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
| [BUG-1240](BUG-1240-ask-guard-cwd-drt-basename-false-block.md) | HITL2 守卫把基名为 drt_* 的普通工作区根当 bundle：drt_projects 下所有 HITL2 被误挡 | 2026-12-27 批 A（HITL2 守卫/写绑定） | 2026-12-27 |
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
