# _fixed_bugs/ · 已修复缺陷卡

> 归档层宪章与容错速查 = [`../AGENTS.md`](../AGENTS.md)；冷史（已出树编号区间与永久守卫）见 [冷归档账本](../ledger.json)，按需还原正文：`pnpm backlog:history <BUG-NNN>`。
> 从 [`../../bugs/`](../../bugs/README.md) `git mv` 迁入；文件名不变、内容不重写。
> 编号规则唯一权威 = [../../bugs/README](../../bugs/README.md)（新号 = `max(活跃 bugs/ ∪ fixed/suspended 热窗 ∪ ../ledger.json watermark.nextBugIdFloor) + 1`，运行 `pnpm backlog:gc --next-bug-id`）；本表维护工作树热窗内已修卡，历史守卫路径由 `ledger.permanentGuards` 持续护卫。

| Bug | 标题 | 修复 commit | 日期 |
|---|---|---|---|
| [BUG-944](BUG-944-present-reader-first-order-not-enforced.md) | present guard 不检查 reader-first 顺序——audit-first 的 files 也能过，但报错文案/技能契约都说读者版「须置首位」 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-943](BUG-943-cold-snapshot-preset-ignores-selected.md) | cold reconcile 的 fallback snapshot 只读 header.agentPreset、忽略 agent-preset/selected——冷会话摘要停在 method-editor，占位标题「方法编辑」永不升级 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-942](BUG-942-nested-drt-owner-guard-scope-reset.md) | guards 的 owner/critic 作用域被嵌套 `drt_*` 目录重置——`drt_demo/final/drt_notes/v1.md` 对非 lead 变成可写（BUG-859 修复的反向洞） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-941](BUG-941-evidence-audit-quote-section-fence-suppresses-major.md) | evidence-audit 的「原文摘录」节扫描不 mask 围栏——围栏里的 `## 其他` 标题能吞掉其后真实摘录，伪造引文不再报 MAJOR 转写不符 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-940](BUG-940-startcard-recent-runs-seeded-fork-duplicate.md) | StartCard「最近研究」仍把 seeded fork 当独立最近 Run——BUG-852 同类修复漏掉的第 4 个消费面（同 slug 两行、fork 在前） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-939](BUG-939-count-workspace-runs-inflated-by-drt-prefix.md) | countWorkspaceRuns 把任意 `drt_` 前缀条目（普通文件、空/非法 slug）都算研究档案——首屏计数 4 而 Hub 合法 run 仅 1 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-938](BUG-938-inbox-migrated-method-coach-missing.md) | 收件台用「锚点专用」isInternalMethodSession 判据，把已迁入正式研究的 method-coach 报告挡在首屏之外（侧栏书架仍展示） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-937](BUG-937-evidence-feedback-timer-shared-stuck-copied.md) | ResearchEvidenceTab 的 copy / insert 共用同一个 feedbackTimerRef——copy 后 insert 会清掉 copy 的重置计时，「已复制」永久卡住 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-936](BUG-936-graph-follow-error-hidden-once-bound.md) | 已绑定 slug 后 graph follow 错误不可见，且 followAttempt 成功后永不重置——重试预算耗尽后的流错误既无横幅也无重试 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-935](BUG-935-focus-reading-scroll-restore-lost.md) | 「专注阅读」→ 返回丢失阅读位置——保存的 scrollTop 在进入切换时被对旧 body 消费并清空 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-934](BUG-934-defaults-panel-stale-family-toggle-lost.md) | DefaultsPanel 用陈旧渲染快照算下一次 source-family 补丁——快速连点 academic→official，academic 被静默覆盖 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-933](BUG-933-set-default-method-malformed-duplicate-accepted.md) | setDefaultMethodEntry 只数 well-formed 同名标题——1 合法 + 1 畸形同名时接受设默认，产出 2 条同名条目（upsert 对同文本拒绝） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-932](BUG-932-parse-method-section-fenced-heading.md) | parseMethodSection 不 mask 代码围栏——围栏里的 `## 研究方法` / `- 采用:` 冒充「本次研究」采用方法 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-931](BUG-931-method-library-edit-during-save-lost.md) | 保存 pending 期间表单仍可编辑——verified 结算时 `setDraft(null)` 静默吞掉这段编辑 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-930](BUG-930-method-library-save-preflight-discard-still-sends.md) | 保存预检在途（preparing）不受 operationLocked 保护——用户选另一条目确认丢弃草稿后，旧草稿的保存指令仍被派发 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-929](BUG-929-seeded-fork-projection-inherited-state.md) | BUG-903 只修了 run-state，research-projection 的 seeded fork 仍折叠继承前缀——fork 投影仍报 hitl_pending / delivered | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-928](BUG-928-evidence-ref-uppercase-md-unresolved.md) | research-references 拒绝大写 `.MD` 证据卡——`@drt_x/evidence/Evidence.MD` 永远解析不出，但 discovery/read policy 都接受它 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-927](BUG-927-rerun-kind-case-label-undefined.md) | run-version 的 RERUN_DECLARATION_RE 有 /i 但 kind 不归一化——`Polish` 原样进入大小写敏感字典，标签渲染成 `undefined` | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-926](BUG-926-research-projection-null-data-throw.md) | research-projection 在 pending HITL ask 有真实 callId 时遇到 `tool/result data:null` 直接抛 TypeError（契约说 malformed → 原样返回） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-925](BUG-925-follow-retry-tail-snapshot-resets-pending-hitl.md) | BUG-909 的 clean-end 重订把 useStatusFeed 的 events 换成了 50 条尾部快照（hasMore 被丢）——更早的 HITL ask 静默消失 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-924](BUG-924-precommit-route-skips-doc-budgets-owner-file.md) | pre-commit 改动面路由漏了 doc-budgets 的 owner 文件——改 `checks/doc-budgets.json` 后钩子不跑已红的 doc-budgets | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-923](BUG-923-dist-manual-source-missing-vacuous-pass.md) | dist-manual-version 在源手册缺席时静默跳过正文比较——删掉 `tools/release/product-manual.md` 后门禁仍 PASS | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-922](BUG-922-dist-manual-marker-missing-vacuous-body-check.md) | dist-manual-version 的正文新鲜度在 `## 一、` 锚点缺席时变空跑——indexOf -1 → slice(-1) 只比最后一个字符 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-921](BUG-921-version-range-spaced-operator-build-metadata.md) | satisfiesVersion 把 `>= 0.3.0`（运算符后空格）与带 `+build` 的合法 semver 判 false | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-920](BUG-920-doctor-whitespace-workspace-env-mismatch.md) | 纯空白 DEEP_RESEARCH_WORKSPACE——doctor 当成已设置并报不存在，startup trim 后回落 settings 工作区 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-919](BUG-919-doctor-profile-name-rejects-vendor-valid.md) | doctor 的 validateProfileName 比 vendor 严——合法 profile 名（含空格/中文/_ 开头）直接 exit 2，且反向接受 node_modules | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-918](BUG-918-doctor-workspace-accepts-startup-rejected.md) | doctor 的工作区校验只 existsSync——startup 会拒绝的 HOME / DSH_HOME / packRoot / 非目录，doctor 仍报 ok | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-917](BUG-917-brief-schema-silent-enum-coercion.md) | parseBriefDocument 对非法枚举/类型静默改写成合法值——`stance:"bullish"`→mixed、`verifiedCount:"12"`→0、`blindspot.status:"made_up"`→unavailable | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-916](BUG-916-review-coverage-gap-cards-counted.md) | review-contract 的 coverage 统计把 gap 卡当有效证据——矩阵说 0 张卡，覆盖门禁却接受「1 卡」 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-915](BUG-915-evidence-matrix-duplicate-supports-double-count.md) | foldEvidenceMatrix 按 supports 逐项累加不去重——同一张卡写两次 T1 被计为 2 张（cellCards 也重复） | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-914](BUG-914-plan-gate-deps-only-snapshot-false-red.md) | planGate 的 factsOf 漏 deps（及 question/output/owner_role/task_id）——只改依赖的 v2 计划重写被当成「同图快照」误红 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-913](BUG-913-research-status-title-clean-end-stops-updates.md) | BUG-909 漏了活标题 ResearchStatusTitle——follow clean end 后 HITL 标题永不重订，停在 tabStatus | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-912](BUG-912-audit-critical-count-fenced-report-accepted.md) | auditCriticalCount 不剥 markdown 围栏——整份结构化审计报告放进代码块仍判 valid / CRITICAL=0 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-911](BUG-911-strategy-wave-fence-workflow-without-wave.md) | strategyOf 的 hasWave 正则不剥围栏——plan 里的示例 `## Wave 执行` + `research-wave` 把 spawn 计划派生为 workflow，并让「workflow 无 Wave 拓扑」判据放行 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
| [BUG-910](BUG-910-verdict-audit-fenced-topic-claim-bypass.md) | verdict-audit 的 topicIds 仍裸扫 topicsText——围栏里的 `## T9` 能冒充合法 topic 让 claim-topic 判据放行 | （2026-12-21 classics 第三轮批） | 2026-12-21 |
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
| [BUG-852](BUG-852-fork-child-inherits-delivery-events-outclaims-and-duplicates-bookshelf-row.md) | `isSeeded`/rewind 继承会话让出认领、退入 `other` 且跳过 Teams | （0.3.0 扫尾 C4 批） | 2026-12-16 |
| [BUG-853](BUG-853-abort-results-count-into-failure-streak-circuit.md) | `ToolFailureStreakTracker` 排除 caller abort 类错误（`WorkflowTimeoutError` 仍计） | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-854](BUG-854-failure-streak-guard-check-lags-post-execute-in-parallel-dispatch.md) | `pre-execute` 在飞等清 + `execute` `finally` 即时记账，并发批当步触达熔断 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
| [BUG-855](BUG-855-noncritic-identities-can-write-critic-owned-delivery-artifacts.md) | `[guard:artifact-owner]` 单调守护 critic 审查件与顶层 lead 交付族 | （0.3.0 扫尾 C3 批） | 2026-12-16 |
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
| [BUG-793](BUG-793-staged-change-pairing-strips-git-index-file-env.md) | `staged-change-pairing` 保留 `GIT_INDEX_FILE`、隔离索引/部分提交真实检查 | （W1 批） | 2026-12-13 |
| [BUG-811](BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md) | `md-utf8-newline` 去掉 `EF BF BD` 死代码前置；`pin-agreement` 子模块调用剥 `GIT_*` | （W1 批） | 2026-12-13 |
| [BUG-776](BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md) | `cwd` 切入 `drt_<slug>/` 后 Critic / Method Editor 相对路径结合 `cwd` 校验 | `487b2ce9` | 2026-12-13 |
| [BUG-775](BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md) | 全预设禁止裸写工作区根 `method-library.md` 与 `research-defaults.json` | `487b2ce9` | 2026-12-13 |
| [BUG-774](BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md) | `WRITE_TOOLS`、`toolWritePathsOf` 与 `post-execute` 全链路纳入 `apply_patch` | `487b2ce9` | 2026-12-13 |
| [BUG-773](BUG-773-apply-patch-leading-whitespace-bypasses-guards.md) | `patch-targets.ts` 对齐 DSH `parsePatch` 剪枝/heredoc/Move-to 封堵 P0 绕过 | `487b2ce9` | 2026-12-13 |
