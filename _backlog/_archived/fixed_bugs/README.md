# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-909](BUG-909-follow-clean-end-silently-stops-multiple-client-consumers.md) | follow 流 clean-end 后多路消费者静默停更（watchDelivery 已执行复现；useStatusFeed / HeaderPill / FinalTab / MemberActi | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-908](BUG-908-version-range-caret-zero-zero-accepts-past-semver-bound.md) | `satisfiesVersion` 的 caret 对 `^0.0.x` 只比 minor 不比 patch——`^0.0.3` 错误接受 `0.0.4`/`0.0.9` | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-907](BUG-907-graph-5s-poll-plan-loading-blanks-loaded-plan.md) | 研究图 5 秒轮询每次都 `plan-loading` 把已加载 plan 清成 null——图/节点每 5 秒闪空一次 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-906](BUG-906-finalmissing-gate-only-partial-other-status-projections-say-delivered.md) | BUG-887 的 `finalMissing` 门控只补了一部分——状态页的 focusPhase / 步骤条 / 版本面 / anchor / stalled / graph 仍把「终稿已删盘」当 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-905](BUG-905-final-path-of-within-windows-containment-case-sensitive.md) | `finalPathOfWithin` 的 Windows cwd containment 大小写敏感——盘符/路径大小写不同即拒（合法交付被丢） | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-904](BUG-904-doctor-credentials-parser-false-greens-vendor-rejected-yaml.md) | doctor 的手写凭据解析器仍把 vendor 会拒绝的 YAML 判绿——重复键 / 非字符串标量 / 带额外键的平面布局 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-903](BUG-903-seeded-fork-inherited-hitl-ask-lead-candidate.md) | seeded fork 继承的未答 HITL ask 仍被 `runStateOf` / `leadHitlCandidate` 当成本会话挂起——`hitl-answer` 会把答复投给 fork  | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-902](BUG-902-run-trajectory-tool-errors-reads-pre-v4-iserror.md) | `run-trajectory` 的 `toolErrors` 读 `data.isError`（v4 在 `data.message.isError`）——真实 v4 日志上工具错误恒 0 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-901](BUG-901-event-summary-reads-pre-v4-field-paths.md) | `eventSummary` 读 v3 字段路径（`data.isError` / `data.message.content` / `data.agentPreset`）——v4 真日志上错误/用户 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-900](BUG-900-hitl-fold-late-user-question-reply-never-clears-pending.md) | HITL 两套折叠器只把 `source.kind==='user'` 当「已应」——迟到的 `user-question-reply` 永不清 pending，普通 user 消息反而清掉 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-899](BUG-899-final-path-of-within-dot-slash-absolute-bypass.md) | `finalPathOfWithin` 对 `./` 前缀的绝对路径不走 cwd containment → 跨 workspace 同 slug 终稿被别名成当前 cwd 的 bundle | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-898](BUG-898-eof-name-case-sensitive-evidence-md-truncated-unreadable.md) | `EOF_NAME` 对 `evidence/*.md` 大小写敏感，而 discovery/policy 都接受 `.MD` → 大写证据卡被 40 行截断成 unreadable | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-897](BUG-897-witness-scan-binds-slug-without-cwd-cross-workspace-hitl2-pass.md) | 门③ witness 扫描只按 slug 绑定、不按 cwd/工作区——另一工作区同名 `drt_x` 的 lead HITL2 答复可给本 bundle 判 PASS | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-896](BUG-896-hygiene-abs-path-regex-misses-windows-forward-slash.md) | `hygieneOf` 的 `ABS_PATH_RE` 不认 Windows 正斜杠绝对路径 `C:/Users/…`（guard 自己归一出的形态） | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-895](BUG-895-secret-scan-all-misses-review-json-and-zero-file-green.md) | `secret-scan --all` 从不枚举 `review/*.json`（claims/readiness/verdicts），且 0 文件时仍 exit 0「干净」 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-894](BUG-894-portable-bundle-path-symlink-realpath-basename-label.md) | `portableBundlePath` 对 symlink 的 bundle 目录用 realpath basename 当标签（`data-v2/…` 而非 `drt_x/…`）→ symlink | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-893](BUG-893-home-path-regex-misses-json-escaped-windows-paths.md) | `HOME_PATH` 不认 JSON 转义后的 Windows 本机路径（`C:\\Users\\…`）与 `<`/`[` 边界——path-hygiene 漏放 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-892](BUG-892-markdown-structure-predicates-accept-fenced-headings-and-decisions.md) | Markdown 结构判据不过 `maskMarkdownLines`——代码围栏里的标题/决策行能冒充真实 §Protocol、§Decisions、final 六节 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-891](BUG-891-parse-session-facts-ignores-selected-after-header.md) | `parseSessionFacts` 只在 header 缺席时才读 `agent-preset/selected`，preset 切换后仍返回 header 旧值 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-890](BUG-890-lead-log-and-run-state-ignore-agent-preset-selected.md) | `isLeadLog` / `runStateOf` 只看会话头 `agentPreset`，不认 `agent-preset/selected` → 合法 lead 会话的 HITL/present | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-889](BUG-889-runtype-fenced-field-and-template-placeholder-quick-factual.md) | `runTypeFromQuestionText` 把代码围栏内的「研究类型」字段与未填模板默认值判成 `quick_factual`，打开整套编制/审查豁免 | （2026-12-21 classics 第二轮批） | 2026-12-21 |
| [BUG-888](BUG-888-method-watcher-clean-end-loop-and-stream-store-subscriber-leak.md) | clean-end 指数退避+上限；stream-store 错误路径 cleanup | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-887](BUG-887-inbox-hub-sidebar-status-drift-on-version-and-workspace.md) | brief 版本排序/收件台过滤；sidebar cwd+slug；Hub 版本/状态；悬空回执与 finalMissing | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-886](BUG-886-final-html-view-unreachable-in-studio-and-policy-split.md) | Studio 渲染 HTML；发现/policy 同源（非 ASCII/大写）；按版本选 HTML/watch | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-885](BUG-885-final-tab-hitl-notice-never-wired-and-header-pill-misses-cwd.md) | final tab 注入 follow（全屏 HITL 提示条）；HeaderPill 折事件带 cwd | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-884](BUG-884-nonhuman-user-message-and-tool-outcome-unknown-clear-hitl.md) | 真人 source 才关 HITL、TOOL_OUTCOME_UNKNOWN 保持 pending、失败 write 回滚锁、dot isLiveRunning | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-883](BUG-883-session-log-fallback-drops-title-and-sanitize-patch-dead-check.md) | hasTitle 后置、encodeSegment、zstd 逐帧容错、sanitizePatch 空对象报错 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-882](BUG-882-doctor-misjudges-credentials-and-content-root-points-at-src.md) | 凭据 version refs/权限/env 链、settings stripBom、content 源码态 PACK_ROOT | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-881](BUG-881-startup-boot-orphans-sessions-and-cold-reconcile-leaks-agents.md) | workspaceId、startup inject 等 controller、冷对账不 rename/写缓存/summary 过滤、preset 切换清 team/mode | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-880](BUG-880-method-library-remove-corrupts-neighbor-entry-and-cf-blocks-default.md) | method-library 边界同源、Cf 默认清除、remove verify 存活全等 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-879](BUG-879-windows-paths-break-guard-owner-and-final-path.md) | Windows 盘符/反斜杠路径：expand 顺序、resolvePhysicalAbsolute、finalPathOfWithin 全修 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-878](BUG-878-research-wave-recursive-workflow-and-failure-streak-brick.md) | workflow delegationDepth≥2 拒递归；failureStreak 熔断放行 send_message/structured_output | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-877](BUG-877-hitl-answer-ignores-readiness-json-and-pairing-rename-bypass.md) | hitl-answer readinessOfBundle、pairing R/C 状态过滤、schema-scan --workspace 值跳过 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-876](BUG-876-verdict-audit-cross-run-replay-and-citation-strip-gaps.md) | 引用剥离中英全角、selected preset、parentSession Lead 写绑 slug 归属 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-875](BUG-875-protocol-evidence-threshold-deviation-filter-is-dead-code.md) | checkEvidenceThreshold 解析结构化 gates deviation；死过滤恢复 effective | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-874](BUG-874-question-type-detection-misclassifies-quick-factual.md) | runType 只认中英文字段/节（跳空行），去全文子串兜底 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-873](BUG-873-delivery-gate-escalation-and-negative-hitl2-bypass.md) | HITL2 否定句/escalation 限 Decisions/all 整值/approvalLabelOf 否定词表 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-872](BUG-872-readiness-pass-accepts-nonzero-critical-and-unverified-counts.md) | readiness PASS ⇒ counts.critical=0 且 unverified=0；present/deliveryGate 同源拒绝 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-871](BUG-871-runtime-clean-symlink-escape-and-run-driver-kills-unowned-pid.md) | runtime-clean realpath+活锁、hitl-provenance safeWriteFile、run-driver 仅杀归属 PID | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-870](BUG-870-llm-socket-isolation-drops-redirect-and-skips-tools-endpoints.md) | redirect 透传、/v1/tools 隔离、EnvHttpProxyAgent、clearTimeout | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-869](BUG-869-fetch-fallback-ipv6-and-url-boundary-bypasses.md) | IPv6/6to4/Teredo 保留段、全尾点、userinfo 拒；HTML soft_blocked 转 text | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-868](BUG-868-secret-scan-path-hygiene-skip-html-brief-and-uppercase.md) | final 的 HTML/JSON/.MD 扫描面补齐；OPS 相对路径、全角来源冒号 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-867](BUG-867-provenance-local-file-traversal-and-acceptance-gate-escape.md) | bundle 路径 containment：provenance/reader-gate/acceptance-check 拒 ../ 与 symlink 外逃 | （2026-12-20 classics 探索批 B） | 2026-12-20 |
| [BUG-856](BUG-856-workflow-vm-escape-bypasses-all-write-guards.md) | guards workflow 固定配方 allowlist：任意 script 在工具体前拒（VM 逃逸面） | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-866](BUG-866-run-driver-rebuild-wipes-user-profile-patch.md) | rebuild 不 rmSync profile，DSH_RUN_REBUILD=1 走备份重建；restore mkdir+失败保备份 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-865](BUG-865-vendor-pin-gate-drops-plus-prefix-and-write-boundary-skips-old-path.md) | submodule pin 走 --cached index 且拒 +/-/U；write-boundary 覆盖 rename oldPath | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-864](BUG-864-delivered-receipt-null-sha-and-placeholder-path-bypass.md) | receipt sha256 必填比对、placeholder 只认模板形状、非法 <...> 路径拒收 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-863](BUG-863-evidence-audit-spill-self-attestation-and-path-traversal.md) | spill 限定真 locator、final 引用 containment+realpath+isFile、slug 窗 token 边界 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-862](BUG-862-protocol-gates-self-waiver-disables-review-and-claim-gates.md) | quick 豁免以 question runKind 为准；protocol-audit CLI 对 {} 结构化红不崩 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-860](BUG-860-host-plane-tool-present-leaks-to-non-lead-presets.md) | 移除 host 根 bundle 的 tool-present insert，只在 lead preset 声明 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-861](BUG-861-run-anchor-never-registers-in-real-cordis-boot.md) | run-anchor 注册改 ctx.inject 等 systemPrompt；reopenedAt 归一 running/not-delivered | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-857](BUG-857-critic-identity-escalation-via-loaded-skills-and-teammate-name.md) | critic 身份只认 preset，删 loadedSkills/teamMemberName 提权路径 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-858](BUG-858-present-guard-cwd-split-bypasses-delivery-prereqs.md) | present 前置守卫按会话 cwd 解析并用 workspaceRoot 判 bundle 归属 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-859](BUG-859-ancestor-drt-path-breaks-artifact-owner-guard.md) | bundle 相对路径取最末 `drt_` 段，祖先 drt_* 不再夺权 | （2026-12-20 classics 探索批 A） | 2026-12-20 |
| [BUG-822](BUG-822-coach-watch-clean-end-deaf-coach-never-resubscribes.md) | `watchCoach` clean end 复位句柄与在途操作并给出失败回执 | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-823](BUG-823-mutation-watcher-clean-end-no-resubscribe-same-session.md) | `watchMethodLibraryMutations` clean end 在同会话在屏下自动去抖重订 | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-824](BUG-824-sidebar-shell-panel-trailing-row-dom-contract-drift.md) | `ResearchSidebarShell` 面板行补齐 `aria-describedby` 与 `.panelTrailing` DOM/CSS | （0.3.0 扫尾 C5 批） | 2026-12-16 |
| [BUG-813](BUG-813-cold-reconcile-no-longer-warms-projcache-and-misses-lower-format-rows.md) | 冷对账 miss 回落 `acceptLowerFormatVersion` 并校准 `folded` 日志/注释 | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-814](BUG-814-cold-snapshot-lastpromptat-counts-non-human-messages.md) | `coldSnapshotFromEvents` 过滤 `source.kind === 'user'` 对齐 `lastPromptAt` | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-852](BUG-852-fork-child-inherits-delivery-events-outclaims-and-duplicates-bookshelf-row.md) | `isSeeded`/rewind 继承会话让出认领、退入 `other` 且跳过 Teams | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-827](BUG-827-guards-cwd-get-vs-tool-ensure-drift-on-deleted-dir.md) | deleted `cwd` 时写守卫回退 `header.cwd` 对齐 0.3.0 `ensure()`（P0） | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-853](BUG-853-abort-results-count-into-failure-streak-circuit.md) | `ToolFailureStreakTracker` 排除 caller abort 类错误（`WorkflowTimeoutError` 仍计） | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-854](BUG-854-failure-streak-guard-check-lags-post-execute-in-parallel-dispatch.md) | `pre-execute` 在飞等清 + `execute` `finally` 即时记账，并发批当步触达熔断 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-855](BUG-855-noncritic-identities-can-write-critic-owned-delivery-artifacts.md) | `[guard:artifact-owner]` 单调守护 critic 审查件与顶层 lead 交付族 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-828](BUG-828-fetch-fallback-credential-env-fallback-violates-service-authority.md) | `resolveCredential` 对齐 vendor「服务在场即权威」，无值/空串不回落 env | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-829](BUG-829-fetch-fallback-endpoint-construction-skips-vendor-baseurl-guard.md) | `resolveFetchEndpoint` 复刻 `baseURL` parse/origin/userinfo 守卫防凭据外泄 | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-832](BUG-832-retry-closed-set-misses-invalid-tool-arguments.md) | `INVALID_TOOL_ARGUMENTS` 并入 `llm-deepseek` 重试集与 `STREAM_FAILURE_CODES` | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-833](BUG-833-fetch-fallback-closed-set-misses-web-fetch-transport-codes.md) | `fallbackForError` 改开集语义覆盖 `WEB_FETCH_*` 运输码并守住 `NEVER` 黑名单 | （0.3.0 扫尾 C2 批） | 2026-12-16 |
| [BUG-847](BUG-847-method-library-smoke-still-drives-removed-working-directory-tool.md) | `method-library-tool` 夹具迁移 0.3.0 `workingDirectory.set()` 并禁止已删工具 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-848](BUG-848-stream-fault-smoke-composition-missing-deepseekauth.md) | `stream-fault.e2e` 补挂 `DeepSeekAuth` 与 `deepseek-official` 前置断言 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-850](BUG-850-boot-composition-check-wipes-profile-patch-and-vacuous.md) | `boot-run-body.sh` 改 plain `--dump-config`、禁静默重建并备份恢复用户 patch | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-851](BUG-851-team-preflight-tdz-kills-real-model-team-lane.md) | `team-preflight` 消除 `isUnknownArray` 顶层 TDZ + 全 smoke AST TDZ 守卫 | （0.3.0 扫尾 C1 批） | 2026-12-16 |
| [BUG-810](BUG-810-llm-socket-isolation-misses-request-lowercase-method-and-spaced-root.md) | Request/string/URL 全形态、大小写无关 POST、精确 host/path、纯 fs 扫描 undici | （W13 批） | 2026-12-13 |
| [BUG-801](BUG-801-method-library-ignores-agent-preset-selected-transitions.md) | 投影消费 `agent-preset/selected`；工具经 `agentPresets.presetForSession` 授权 | （W12 批） | 2026-12-13 |
| [BUG-802](BUG-802-startup-settings-clobbers-saved-on-env-override-and-misses-tilde.md) | env 覆盖不覆写持久 settings；`~/` 复用 `expandHomePath` | （W11 批） | 2026-12-13 |
| [BUG-809](BUG-809-defaults-command-skips-dangling-symlink-and-doctor-credentials-false-green.md) | `safeTarget` lstat 先行；doctor 顶层/refs/trim/启动目录 `.env` | （W11 批） | 2026-12-13 |
| [BUG-796](BUG-796-final-tab-dedupe-collides-on-parent-drt-substring.md) | 页签去重改用段锚定 `finalFamilyPathOf`/`bundleDirOf` | （W10 批） | 2026-12-13 |
| [BUG-799](BUG-799-research-final-misses-brief-json-and-receipt-allows-cross-bundle-path.md) | `brief*.json` 认领 + 回执 `present.path` 同 slug 终稿族校验 | （W10 批） | 2026-12-13 |
| [BUG-795](BUG-795-watch-method-mutations-skips-reconnect-and-deadlocks-after-stream-end.md) | watcher 流结束复位、重连 history 按高水位补一次增量 | （W9 批） | 2026-12-13 |
| [BUG-797](BUG-797-defaults-store-pending-stuck-loading-drop-and-dispose-leak.md) | defaults store pending 计数、loading 写等待、dispose 清理 | （W9 批） | 2026-12-13 |
| [BUG-798](BUG-798-session-stream-store-yields-after-abort-and-leaks-listener.md) | session-stream-store 终态先于缓冲、清队列与 abort 监听 | （W9 批） | 2026-12-13 |
| [BUG-803](BUG-803-health-wipes-error-on-interrupted-turn-and-research-turn-ignores-v4-result-and-delete.md) | interrupted/aborted turn 保留错误；v4 `message.toolCallId`/`isError` 撤里程碑；delete 不算产物 | （W8 批） | 2026-12-13 |
| [BUG-804](BUG-804-multi-file-apply-patch-triggers-false-reopened-and-drops-second-bundle.md) | 多 bundle 补丁按当前 `writeSlug` 过滤；前缀空白与 `parsePatch` 一致 | （W8 批） | 2026-12-13 |
| [BUG-805](BUG-805-node-gates-reject-dotted-slug-and-hitl-ask-gate-misses-apply-patch-or-cross-session.md) | 点号 slug 对齐 `RUN_SLUG_RE`；HITL writer 用 `WRITE_TOOLS`/`toolWritePathsOf` | （W7 批） | 2026-12-13 |
| [BUG-806](BUG-806-protocol-audit-crashes-on-missing-method-and-skips-tampered-fields-or-blank-quality.md) | method 缺失结构化红、哈希下明文仍核对、空白评级红、deviations 精确 token | （W7 批） | 2026-12-13 |
| [BUG-807](BUG-807-schema-scan-fails-delivered-quick-factual-and-frontmatter-drops-yaml-list.md) | `quick_factual` 交付段继承豁免；YAML 块列表折叠为标量 | （W7 批） | 2026-12-13 |
| [BUG-808](BUG-808-verdict-audit-accepts-citation-only-claim-non-critic-preset-and-missing-final.md) | 空壳 claim / 非 critic 验证批 / 交付态缺终稿均红 | （W7 批） | 2026-12-13 |
| [BUG-789](BUG-789-research-final-blob-window-open-xss.md) | 终稿 HTML 只沙盒内嵌 + `<a download>`，删除同源 `window.open` 出口 | （W6 批） | 2026-12-13 |
| [BUG-794](BUG-794-fetch-fallback-exfiltrates-non-public-urls-to-api.md) | 回退外发前校验公网主机/IP（含 DNS all），非公网目标跳过并原样返回本地结果 | （W5 批） | 2026-12-13 |
| [BUG-790](BUG-790-fallback-session-title-breaks-v4-relationships.md) | fallback title 引用真实 `user/message` seq，`restoreReleasedV4Artifact` 可恢复 | （W4 批） | 2026-12-13 |
| [BUG-800](BUG-800-projection-safe-events-emits-dataless-turn-start-crashing-projections.md) | 冷恢复合成 canonical `turn/start|end` 与 `session/title`，投影不崩 | （W4 批） | 2026-12-13 |
| [BUG-791](BUG-791-guards-fail-to-expand-tilde-home-prefix.md) | 写守卫 `~/` 展开对齐 DSH `fs-local`，Critic/MethodEditor/工作区配置四面收口 | （W3 批） | 2026-12-13 |
| [BUG-792](BUG-792-guards-collapse-dotdot-lexically-before-symlink.md) | 写守卫逐段物理 `namei`：symlink 先解引用再消费 `..` | （W3 批） | 2026-12-13 |
| [BUG-812](BUG-812-playwright-enotdir-guard-red-prefix-bypass-and-ledger-unhashed-epoch-injection.md) | 浏览器缓存普通文件不再抛 `ENOTDIR`；历史 epoch 冻结、新 epoch 必须带哈希；留证正则加边界与注释锚定 | （W2 批） | 2026-12-13 |
| [BUG-793](BUG-793-staged-change-pairing-strips-git-index-file-env.md) | `staged-change-pairing` 保留 `GIT_INDEX_FILE`、隔离索引/部分提交真实检查 | （W1 批） | 2026-12-13 |
| [BUG-811](BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md) | `md-utf8-newline` 去掉 `EF BF BD` 死代码前置；`pin-agreement` 子模块调用剥 `GIT_*` | （W1 批） | 2026-12-13 |
| [BUG-788](BUG-788-browser-entries-exit-1-instead-of-2-when-chromium-missing.md) | `playwright.ts` `BrowserPrerequisiteError` + 全浏览器入口缺 Chromium 统一 `NOT-RUN` exit 2 | （Wave 6 入口契约） | 2026-12-13 |
| [BUG-786](BUG-786-protocol-audit-skips-method-library-check-when-sha256-is-null.md) | `protocol-audit` 对 `kind=library`（含 `sha256=null`）核对库条目与四字段，非 `library` 禁带库字段 | `07515efb` | 2026-12-13 |
| [BUG-779](BUG-779-goal-a-quick-factual-readback-fails-silent-zone-audit.md) | `silent-zone-core` 增加 `quick_factual` 派工前单条有界约束回读豁免并钉住五重负控 | `07515efb` | 2026-12-13 |
| [BUG-787](BUG-787-lead-method-library-tools-missing-client-toolview-and-i18n.md) | `keys.ts`/`apply.ts`/`MethodLibraryToolCard` 接入 3 枚 Lead 工具卡 + 英文 `presentCall` | `d8fac807` | 2026-12-13 |
| [BUG-783](BUG-783-method-library-tool-lead-mode-deadlocks-without-session-projections.md) | `method-library-tool` 顶层 `inject` 收窄 `['tools']`，避免 headless `lead` 死锁 | `d8fac807` | 2026-12-13 |
| [BUG-782](BUG-782-official-method-guide-demo-heading-violates-library-syntax.md) | 示范方法名与 `method-library-guide.md` / locale 同源规范化为无括号名 | `d8fac807` | 2026-12-13 |
| [BUG-781](BUG-781-defaults-store-stale-after-lead-method-library-mutation.md) | `defaultsStore`、`watch-method-mutations.ts` 与 `MethodLibraryView` 写库联动刷新 | `d8fac807` | 2026-12-13 |
| [BUG-780](BUG-780-method-library-readback-runs-after-commit-no-rollback-and-cf-mismatch.md) | `mutateMethodLibrary` 锁内 `verify` 回滚、`provenance` `\p{Cf}` 剥除与本地日期 | `d8fac807` | 2026-12-13 |
| [BUG-785](BUG-785-defaults-context-conflict-silence-corrupt-drop-and-stale-cache.md) | `defaults/context` 多默认冲突显式警示、坏 JSON 保留库默认与 `ino`/`ctimeMs` 缓存 | `044e1ab9` | 2026-12-13 |
| [BUG-784](BUG-784-research-defaults-prompt-leaks-lead-hitl1-to-all-presets.md) | `host/assembly-preset.ts` 单源解析，`research:defaults` 仅注入 top-level `lead` | `044e1ab9` | 2026-12-13 |
| [BUG-776](BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md) | `cwd` 切入 `drt_<slug>/` 后 Critic / Method Editor 相对路径结合 `cwd` 校验 | `487b2ce9` | 2026-12-13 |
| [BUG-775](BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md) | 全预设禁止裸写工作区根 `method-library.md` 与 `research-defaults.json` | `487b2ce9` | 2026-12-13 |
| [BUG-774](BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md) | `WRITE_TOOLS`、`toolWritePathsOf` 与 `post-execute` 全链路纳入 `apply_patch` | `487b2ce9` | 2026-12-13 |
| [BUG-773](BUG-773-apply-patch-leading-whitespace-bypasses-guards.md) | `patch-targets.ts` 对齐 DSH `parsePatch` 剪枝/heredoc/Move-to 封堵 P0 绕过 | `487b2ce9` | 2026-12-13 |
| [BUG-778](BUG-778-pruned-bug-pointer-ignores-slug.md) | `ledger.json` `fixed_bug_hashes` 精确核对冷归档 slug 哈希并 fail-closed | `28fcb78f` | 2026-12-13 |
| [BUG-777](BUG-777-three-digit-bug-regex-breaks-bug-1000-pairing-and-liveness.md) | 全仓 BUG 编号/暂存配对正则统一收口为 `BUG-\d{3,5}` | `28fcb78f` | 2026-12-13 |
| [BUG-772](BUG-772-delivered-final-missing-still-shows-report-ready.md) | 终稿文件已不在盘的交付不再亮「报告已就绪」/不再占书架（可用性单一事实） | （单张） | 2026-12-09 |
| [BUG-771](BUG-771-delivered-rerun-still-shows-report-ready.md) | 交付后重跑：侧栏/圆点/胶囊同源显示「重跑中」 | （单张） | 2026-12-09 |
